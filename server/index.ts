import dotenv from 'dotenv';
dotenv.config({ override: true });
import dns from 'node:dns';
dns.setDefaultResultOrder('ipv4first');
import express, { Request, Response, NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import mongoose from 'mongoose';
import { execFile } from 'node:child_process';
import { Readable } from 'node:stream';
import fs from 'node:fs';
import path from 'node:path';
import {
  connectMongoDB,
  UserModel,
  BookModel,
  LessonModel,
  CompletionModel,
  ChatSessionModel,
  ChatMessageModel,
  BOOKS_UPLOAD_DIR,
  CACHE_PDF_DIR,
} from './db.js';
import {
  explainCroppedTask,
  runUniversalChat,
  generateMascotMessage,
  MascotContextKind,
} from './gemini.js';

const PORT = Number(process.env.PORT || 3000);
const APP_URL = (process.env.APP_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const JWT_SECRET = process.env.JWT_SECRET || 'sinf8-uzbekistan-smart-class-portal-2026-secret';
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const GOOGLE_REDIRECT_URI = `${APP_URL}/api/auth/google/callback`;
const CURL_BIN = process.platform === 'win32' ? 'curl.exe' : 'curl';

const IS_VERCEL = Boolean(process.env.VERCEL);
const COOKIE_SECURE = IS_VERCEL || APP_URL.startsWith('https://');

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '35mb' }));
app.use(cookieParser());

// Для serverless: гарантируем подключение к MongoDB перед каждым API-запросом, ошибки всегда в JSON
app.use('/api', async (_req, res, next) => {
  try {
    await connectMongoDB();
    next();
  } catch (err: any) {
    console.error('MongoDB connect error:', err?.message || err);
    res.status(503).json({ error: err?.message || 'База данных недоступна' });
  }
});

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, BOOKS_UPLOAD_DIR),
    filename: (req, file, cb) => {
      const safeExt = path.extname(file.originalname || '.pdf') || '.pdf';
      cb(null, `${req.params.id}-${Date.now()}${safeExt}`);
    },
  }),
  limits: { fileSize: 200 * 1024 * 1024 },
});

interface JwtPayload {
  userId: string;
}

function signToken(userId: string): string {
  return jwt.sign({ userId } satisfies JwtPayload, JWT_SECRET, { expiresIn: '30d' });
}

async function fetchJsonReliable(url: string, headers?: Record<string, string>): Promise<{ ok: boolean; data: any }> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const r = await fetch(url, { headers, signal: ctrl.signal });
    clearTimeout(t);
    const data = await r.json();
    return { ok: r.ok, data };
  } catch {
    return new Promise((resolve, reject) => {
      const args = ['-s', '-L', '--max-time', '12'];
      if (headers) {
        for (const [k, v] of Object.entries(headers)) {
          args.push('-H', `${k}: ${v}`);
        }
      }
      args.push(url);
      execFile(CURL_BIN, args, { maxBuffer: 5 * 1024 * 1024 }, (err, stdout) => {
        if (err) return reject(err);
        try {
          const parsed = JSON.parse(stdout);
          resolve({ ok: !parsed.error && !parsed.error_description, data: parsed });
        } catch (parseErr) {
          reject(parseErr);
        }
      });
    });
  }
}

function getPageRef(pdfUrl: string): { grade: number; slug: string } | null {
  const m = String(pdfUrl || '').match(
    /^https:\/\/static\.oliygoh\.uz\/uploads\/darsliklar\/(\d+)\/([a-z0-9-]+)\.pdf$/i
  );
  return m ? { grade: Number(m[1]), slug: m[2] } : null;
}

function formatBook(doc: any) {
  const cachedPath = path.join(CACHE_PDF_DIR, `${doc.bookId}.pdf`);
  const isCached = fs.existsSync(cachedPath);
  const pageRef = getPageRef(doc.pdfUrl);
  const canUseWebp = !doc.localFile && doc.hasWebpPages !== false && Boolean(pageRef);
  return {
    id: doc.bookId as string,
    grade: Number(doc.grade || 8),
    year: Number(doc.year || 2025),
    subjectKey: doc.subjectKey as string,
    subjectName: doc.subjectName as string,
    subjectNameRu: (doc.subjectNameRu || doc.subjectName) as string,
    subjectNameUz: (doc.subjectNameUz || doc.subjectName) as string,
    title: doc.title as string,
    authors: doc.authors as string,
    language: doc.language as 'ru' | 'uz',
    pdfUrl: doc.pdfUrl as string,
    coverUrl: (doc.coverUrl || '') as string,
    localFile: (doc.localFile || (!canUseWebp && isCached ? `cached:${doc.bookId}` : null)) as string | null,
    portalSource: doc.portalSource as string,
    pageOffset: doc.pageOffset as number,
    totalPages: doc.totalPages as number,
    color: doc.color as string,
    isNewGeneration: Boolean(doc.isNewGeneration),
    editionBadge: (doc.editionBadge || '') as string,
    // Если у книги есть готовые картинки страниц — читалка открывает их мгновенно, без скачивания PDF
    pagesMode: canUseWebp ? 'images' : 'pdf',
  };
}

async function getCurrentUser(req: Request) {
  const token = req.cookies?.sinf8_token;
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
    if (!mongoose.Types.ObjectId.isValid(decoded.userId)) return null;
    const doc = await UserModel.findById(decoded.userId).lean();
    if (!doc) return null;
    return {
      id: String(doc._id),
      googleId: doc.googleId,
      name: doc.name,
      email: doc.email,
      avatarUrl: doc.avatarUrl || '',
      role: (doc.role || 'student') as 'student' | 'starosta',
      grade: Math.min(11, Math.max(1, Number((doc as any).grade || 8))),
      isOwner: Boolean(doc.isOwner),
      preferredLang: (doc.preferredLang || 'ru') as 'ru' | 'uz',
    };
  } catch {
    return null;
  }
}

async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = await getCurrentUser(req);
  if (!user) {
    res.status(401).json({ error: 'Требуется вход в аккаунт' });
    return;
  }
  (req as any).user = user;
  next();
}

function getTashkentSmartInfo(lang: 'ru' | 'uz' = 'ru') {
  const now = new Date();
  const tashkentMs = now.getTime() + 5 * 60 * 60 * 1000;
  const tashkentDate = new Date(tashkentMs);

  const year = tashkentDate.getUTCFullYear();
  const month = tashkentDate.getUTCMonth();
  const date = tashkentDate.getUTCDate();
  const hours = tashkentDate.getUTCHours();
  const minutes = tashkentDate.getUTCMinutes();
  const weekday = tashkentDate.getUTCDay();

  let smartDay = 1;
  let smartLabel = lang === 'uz' ? 'Ertaga uchun' : 'На завтра';
  if (weekday === 0 || weekday === 6 || (weekday === 5 && hours >= 15)) {
    smartDay = 1;
    smartLabel = lang === 'uz' ? 'Dushanba uchun' : 'На понедельник';
  } else {
    smartDay = weekday + 1;
    smartLabel = lang === 'uz' ? 'Ertaga uchun' : 'На завтра';
  }

  const jan1 = Date.UTC(year, 0, 1);
  const dayOfYear = Math.floor((Date.UTC(year, month, date) - jan1) / 86400000) + 1;
  const weekNum = Math.ceil(dayOfYear / 7);
  const weekKey = `${year}-W${String(weekNum).padStart(2, '0')}`;

  const pad = (n: number) => String(n).padStart(2, '0');
  const weekdayNamesRu = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  const weekdayNamesUz = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
  const dayStr = lang === 'uz' ? weekdayNamesUz[weekday] : weekdayNamesRu[weekday];
  const cityStr = lang === 'uz' ? 'Toshkent UTC+5' : 'Ташкент UTC+5';
  const currentTimeFormatted = `${dayStr}, ${pad(hours)}:${pad(minutes)} (${cityStr})`;

  return {
    currentTimeFormatted,
    tashkentWeekday: weekday,
    smartDay,
    smartLabel,
    weekKey,
  };
}

function getDynamicRedirectUri(req: Request): string {
  if (process.env.GOOGLE_REDIRECT_URI) {
    return process.env.GOOGLE_REDIRECT_URI.trim();
  }
  const host = req.get('host') || `localhost:${PORT}`;
  const proto = req.headers['x-forwarded-proto']
    ? String(req.headers['x-forwarded-proto']).split(',')[0].trim()
    : req.protocol || 'http';
  const normalizedHost = host.replace(/^127\.0\.0\.1(?=:|\/|$)/, 'localhost');
  return `${proto}://${normalizedHost}/api/auth/google/callback`;
}

function getGoogleCreds() {
  dotenv.config({ override: true });
  return {
    clientId: (process.env.GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID).trim(),
    clientSecret: (process.env.GOOGLE_CLIENT_SECRET || GOOGLE_CLIENT_SECRET).trim(),
  };
}

async function upsertGoogleUserAndSetCookie(
  res: Response,
  profile: { sub: string; name?: string; email: string; picture?: string },
  requestedRole?: string,
  requestedLang?: string,
  requestedGrade?: string | number
) {
  const validRole =
    requestedRole === 'starosta'
      ? 'starosta'
      : requestedRole === 'student'
      ? 'student'
      : null;
  const validLang =
    requestedLang === 'uz' ? 'uz' : requestedLang === 'ru' ? 'ru' : null;
  const parsedGrade = Number(requestedGrade);
  const validGrade =
    Number.isInteger(parsedGrade) && parsedGrade >= 1 && parsedGrade <= 11
      ? parsedGrade
      : null;

  let userDoc = await UserModel.findOne({
    $or: [{ googleId: profile.sub }, { email: profile.email }],
  });

  if (!userDoc) {
    userDoc = await UserModel.create({
      googleId: profile.sub,
      name: profile.name || profile.email.split('@')[0],
      email: profile.email,
      avatarUrl: profile.picture || '',
      role: validRole || 'student',
      grade: validGrade || 8,
      preferredLang: validLang || 'ru',
      isOwner: true,
    });
  } else {
    userDoc.googleId = profile.sub;
    userDoc.name = profile.name || profile.email.split('@')[0];
    userDoc.avatarUrl = profile.picture || '';
    if (validRole) {
      userDoc.role = validRole;
    }
    if (validLang) {
      userDoc.preferredLang = validLang;
    }
    if (validGrade) {
      (userDoc as any).grade = validGrade;
    }
    await userDoc.save();
  }

  res.clearCookie('sinf8_pending_role');
  res.clearCookie('sinf8_pending_lang');
  res.clearCookie('sinf8_pending_grade');
  const jwtToken = signToken(String(userDoc._id));
  res.cookie('sinf8_token', jwtToken, {
    httpOnly: true,
    secure: COOKIE_SECURE,
    sameSite: 'lax',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
  return userDoc;
}

// ==================== GOOGLE OAUTH 2.0 ====================
app.get('/api/auth/google', (req, res) => {
  const { clientId } = getGoogleCreds();
  const redirectUri = getDynamicRedirectUri(req);
  const responseType = req.query.flow === 'code' ? 'code' : 'token';
  if (req.query.role === 'starosta' || req.query.role === 'student') {
    res.cookie('sinf8_pending_role', String(req.query.role), {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 10 * 60 * 1000,
    });
  }
  if (req.query.lang === 'uz' || req.query.lang === 'ru') {
    res.cookie('sinf8_pending_lang', String(req.query.lang), {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 10 * 60 * 1000,
    });
  }
  const qGrade = Number(req.query.grade);
  if (Number.isInteger(qGrade) && qGrade >= 1 && qGrade <= 11) {
    res.cookie('sinf8_pending_grade', String(qGrade), {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 10 * 60 * 1000,
    });
  }
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: responseType,
    scope: 'openid email profile',
    prompt: 'select_account',
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

app.post('/api/auth/google/access-token', async (req, res) => {
  try {
    const { clientId } = getGoogleCreds();
    const accessToken = String(req.body?.accessToken || '').trim();
    if (!accessToken) {
      res.status(400).json({ error: 'Не получен access_token от Google' });
      return;
    }

    const [tokenInfoResp, profileResp] = await Promise.all([
      fetchJsonReliable(
        `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
      ),
      fetchJsonReliable('https://www.googleapis.com/oauth2/v3/userinfo', {
        Authorization: `Bearer ${accessToken}`,
      }),
    ]);

    if (!tokenInfoResp.ok) {
      res.status(401).json({
        error: tokenInfoResp.data?.error_description || 'Токен доступа Google недействителен',
      });
      return;
    }

    const tokenInfo = tokenInfoResp.data;
    if (clientId && tokenInfo.aud !== clientId && tokenInfo.azp !== clientId) {
      res.status(401).json({ error: 'Токен выдан для другого GOOGLE_CLIENT_ID' });
      return;
    }

    const profile = profileResp.data;
    if (!profileResp.ok || !profile?.sub || !profile?.email) {
      res.status(401).json({ error: 'Не удалось получить профиль пользователя Google' });
      return;
    }

    const requestedRole = String(req.body?.role || req.cookies?.sinf8_pending_role || '');
    const requestedLang = String(req.body?.lang || req.cookies?.sinf8_pending_lang || '');
    const requestedGrade = req.body?.grade ?? req.cookies?.sinf8_pending_grade;
    await upsertGoogleUserAndSetCookie(
      res,
      {
        sub: profile.sub,
        email: profile.email,
        name: profile.name,
        picture: profile.picture,
      },
      requestedRole,
      requestedLang,
      requestedGrade
    );

    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Ошибка проверки Google OAuth токена' });
  }
});

app.post('/api/auth/google/gsi', async (req, res) => {
  try {
    const { clientId } = getGoogleCreds();
    const credential = String(req.body?.credential || '').trim();
    if (!credential) {
      res.status(400).json({ error: 'Не передан Google credential токен' });
      return;
    }

    const verifyResp = await fetchJsonReliable(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    const payload = verifyResp.data;

    if (!verifyResp.ok || !payload?.sub || !payload?.email) {
      res.status(401).json({ error: payload?.error_description || 'Недействительный токен Google' });
      return;
    }

    if (clientId && payload.aud !== clientId) {
      res.status(401).json({ error: 'Несовпадение GOOGLE_CLIENT_ID в токене' });
      return;
    }

    const requestedRole = String(req.body?.role || req.cookies?.sinf8_pending_role || '');
    const requestedLang = String(req.body?.lang || req.cookies?.sinf8_pending_lang || '');
    const requestedGrade = req.body?.grade ?? req.cookies?.sinf8_pending_grade;
    await upsertGoogleUserAndSetCookie(
      res,
      {
        sub: payload.sub,
        email: payload.email,
        name: payload.name,
        picture: payload.picture,
      },
      requestedRole,
      requestedLang,
      requestedGrade
    );

    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Ошибка проверки Google токена' });
  }
});

const handleGoogleCallback = async (req: Request, res: Response) => {
  const code = String(req.query.code || '');
  const oauthError = String(req.query.error || '');

  if (oauthError) {
    res.redirect(`/?auth_error=${encodeURIComponent(oauthError)}`);
    return;
  }

  if (!code) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Вход через Google...</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0f172a; color: #fff; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
    .box { text-align: center; padding: 28px 36px; border-radius: 20px; background: rgba(255,255,255,0.08); }
  </style>
</head>
<body>
  <div class="box">Завершаем авторизацию Google и открываем портал...</div>
  <script>
    (async () => {
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const accessToken = hash.get('access_token');
      const err = hash.get('error');
      if (err || !accessToken) {
        window.location.replace('/?auth_error=' + encodeURIComponent(err || 'missing_token'));
        return;
      }
      try {
        const resp = await fetch('/api/auth/google/access-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accessToken })
        });
        const data = await resp.json();
        if (resp.ok) {
          window.location.replace('/');
        } else {
          window.location.replace('/?auth_error=' + encodeURIComponent(data.error || 'token_verify_failed'));
        }
      } catch (e) {
        window.location.replace('/?auth_error=network_error');
      }
    })();
  </script>
</body>
</html>`);
    return;
  }

  res.redirect('/api/auth/google');
};

app.get('/api/auth/google/callback', handleGoogleCallback);
app.get('/auth/google/callback', handleGoogleCallback);
app.get('/api/auth/callback/google', handleGoogleCallback);

app.get('/api/auth/me', async (req, res) => {
  const user = await getCurrentUser(req);
  const { clientId } = getGoogleCreds();
  res.json({
    user,
    oauthRedirectUri: getDynamicRedirectUri(req),
    googleClientId: clientId,
    googleClientIdConfigured: Boolean(clientId),
  });
});

app.post('/api/auth/role', requireAuth, async (req, res) => {
  const user = (req as any).user;
  const nextRole = req.body?.role === 'starosta' ? 'starosta' : 'student';
  await UserModel.findByIdAndUpdate(user.id, { role: nextRole });
  res.json({ user: { ...user, role: nextRole } });
});

app.post('/api/auth/lang', requireAuth, async (req, res) => {
  const user = (req as any).user;
  const preferredLang = req.body?.preferredLang === 'uz' ? 'uz' : 'ru';
  await UserModel.findByIdAndUpdate(user.id, { preferredLang });
  res.json({ user: { ...user, preferredLang } });
});

app.post('/api/auth/grade', requireAuth, async (req, res) => {
  const user = (req as any).user;
  const parsed = Number(req.body?.grade);
  const grade = Number.isInteger(parsed) ? Math.min(11, Math.max(1, parsed)) : user.grade || 8;
  await UserModel.findByIdAndUpdate(user.id, { grade });
  res.json({ user: { ...user, grade } });
});

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('sinf8_token');
  res.json({ ok: true });
});

// ==================== СВЕРХБЫСТРЫЙ КАТАЛОГ PDF-УЧЕБНИКОВ 2026 (ОТКРЫТИЕ ЗА 1–3 СЕК) ====================
app.get('/api/books', async (req, res) => {
  const qGrade = Number(req.query.grade);
  const filter =
    Number.isInteger(qGrade) && qGrade >= 1 && qGrade <= 11 ? { grade: qGrade } : {};
  const docs = await BookModel.find(filter).sort({ grade: 1, language: 1, title: 1 }).lean();
  res.json({ books: docs.map(formatBook) });
});

function normalizeDirectPdfUrl(rawUrl: string): string {
  const clean = rawUrl.replace(/&amp;/g, '&').trim();
  const driveIdMatch =
    clean.match(/[?&]id=([a-zA-Z0-9_-]{15,})/) ||
    clean.match(/\/file\/d\/([a-zA-Z0-9_-]{15,})/);
  if (driveIdMatch && (clean.includes('drive.google.com') || clean.includes('drive.usercontent.google.com'))) {
    return `https://drive.usercontent.google.com/download?id=${driveIdMatch[1]}&export=download&confirm=t`;
  }
  return clean;
}

app.put('/api/books/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  const existing = await BookModel.findOne({ bookId: id });
  if (!existing) {
    res.status(404).json({ error: 'Учебник не найден' });
    return;
  }

  const pageOffset =
    typeof req.body.pageOffset === 'number' ? Math.trunc(req.body.pageOffset) : existing.pageOffset;
  const pdfUrl =
    typeof req.body.pdfUrl === 'string'
      ? normalizeDirectPdfUrl(req.body.pdfUrl)
      : existing.pdfUrl;
  const resetLocal = Boolean(req.body.resetLocal);

  if (pdfUrl !== existing.pdfUrl || resetLocal) {
    const cachedFile = path.join(CACHE_PDF_DIR, `${id}.pdf`);
    const cachedMeta = path.join(CACHE_PDF_DIR, `${id}.url`);
    if (fs.existsSync(cachedFile)) fs.unlinkSync(cachedFile);
    if (fs.existsSync(cachedMeta)) fs.unlinkSync(cachedMeta);
  }

  existing.pageOffset = pageOffset;
  existing.pdfUrl = pdfUrl;
  if (resetLocal) {
    existing.localFile = null;
  }
  await existing.save();

  res.json({ book: formatBook(existing) });
});

app.post('/api/books/:id/upload', requireAuth, upload.single('pdf'), async (req, res) => {
  const { id } = req.params;
  if (!req.file) {
    res.status(400).json({ error: 'PDF-файл не получен' });
    return;
  }
  const updated = await BookModel.findOneAndUpdate(
    { bookId: id },
    { localFile: req.file.filename },
    { new: true }
  );
  if (!updated) {
    res.status(404).json({ error: 'Учебник не найден' });
    return;
  }
  res.json({ book: formatBook(updated) });
});

// Опциональное сохранение книги на диск в 1 клик (не мешает мгновенному чтению!)
app.post('/api/books/:id/cache-offline', requireAuth, async (req, res) => {
  const { id } = req.params;
  const book = await BookModel.findOne({ bookId: id }).lean();
  if (!book) {
    res.status(404).json({ error: 'Книга не найдена' });
    return;
  }

  const finalPath = path.join(CACHE_PDF_DIR, `${id}.pdf`);
  if (fs.existsSync(finalPath)) {
    res.json({ ok: true, book: formatBook(book) });
    return;
  }

  try {
    const resp = await fetch(normalizeDirectPdfUrl(book.pdfUrl));
    if (!resp.ok || !resp.body) throw new Error(`HTTP ${resp.status}`);
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new Error('Файл не является PDF');
    }
    fs.writeFileSync(finalPath, buf);
    fs.writeFileSync(path.join(CACHE_PDF_DIR, `${id}.url`), book.pdfUrl, 'utf8');
    res.json({ ok: true, book: formatBook(book) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Не удалось сохранить книгу офлайн' });
  }
});

// Страницы учебника как лёгкие картинки (~100 КБ): открываются мгновенно, кешируются на диске сервера
const PAGES_CACHE_DIR = path.join(path.dirname(CACHE_PDF_DIR), 'pages');
fs.mkdirSync(PAGES_CACHE_DIR, { recursive: true });
const pageInflight = new Map<string, Promise<Buffer | null>>();

async function loadPageImage(grade: number, slug: string, n: number): Promise<Buffer | null> {
  const dir = path.join(PAGES_CACHE_DIR, `${grade}-${slug}`);
  const file = path.join(dir, `${n}.webp`);
  if (fs.existsSync(file)) return fs.readFileSync(file);

  const key = `${grade}:${slug}:${n}`;
  const running = pageInflight.get(key);
  if (running) return running;

  const job = (async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await fetch(`https://dl.oliygoh.uz/darsliklar/pages/${grade}/${slug}/${n}.webp`, {
          headers: { 'User-Agent': 'Mozilla/5.0 Chrome/131.0' },
          signal: AbortSignal.timeout(15000),
        });
        if (r.status === 404) return null;
        if (!r.ok) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(file, buf);
        return buf;
      } catch {
        // повторяем попытку
      }
    }
    return null;
  })().finally(() => pageInflight.delete(key));

  pageInflight.set(key, job);
  return job;
}

app.get('/api/books/:id/page/:n', async (req, res) => {
  const n = Math.trunc(Number(req.params.n));
  const book = await BookModel.findOne({ bookId: req.params.id }).lean();
  const pageRef = book ? getPageRef(book.pdfUrl) : null;
  if (!book || !pageRef || !Number.isFinite(n) || n < 1 || n > 1000) {
    res.status(404).end();
    return;
  }

  const buf = await loadPageImage(pageRef.grade, pageRef.slug, n);
  if (!buf) {
    res.status(404).end();
    return;
  }
  res.setHeader('Content-Type', 'image/webp');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(buf);

  // Заранее подгружаем соседние страницы разворота, чтобы листание вперёд и назад было мгновенным
  for (const next of [n - 1, n + 1, n + 2, n + 3, n + 4, n + 5]) {
    if (next >= 1) loadPageImage(pageRef.grade, pageRef.slug, next).catch(() => {});
  }
});

// Сверхбыстрый Keep-Alive прокси с поддержкой HTTP 206 Byte-Range (отклик ~250 мс без создания лишних процессов!)
app.all('/api/books/:id/pdf', async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).end();
    return;
  }

  const { id } = req.params;
  const book = await BookModel.findOne({ bookId: id }).lean();
  if (!book) {
    res.status(404).json({ error: 'Книга не найдена' });
    return;
  }

  if (book.localFile) {
    const localPath = path.join(BOOKS_UPLOAD_DIR, book.localFile);
    if (fs.existsSync(localPath)) {
      res.setHeader('X-PDF-Source', 'uploaded');
      res.sendFile(localPath);
      return;
    }
  }

  const cachedPath = path.join(CACHE_PDF_DIR, `${id}.pdf`);
  if (fs.existsSync(cachedPath)) {
    res.setHeader('X-PDF-Source', 'offline-cache');
    res.sendFile(cachedPath);
    return;
  }

  const directUrl = normalizeDirectPdfUrl(book.pdfUrl);
  try {
    const upstreamHeaders: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 Chrome/131.0',
    };
    if (req.headers.range) {
      upstreamHeaders['Range'] = req.headers.range;
    }

    const upstream = await fetch(directUrl, {
      method: req.method,
      headers: upstreamHeaders,
      redirect: 'follow',
    });

    res.status(upstream.status);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Accept-Ranges', 'bytes');

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);

    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    const etag = upstream.headers.get('etag');
    if (etag) res.setHeader('ETag', etag);

    if (req.method === 'HEAD' || !upstream.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(upstream.body as any);
    req.on('close', () => {
      nodeStream.destroy();
    });
    nodeStream.pipe(res);
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(502).json({ error: err?.message || 'Ошибка загрузки PDF' });
    }
  }
});

// ==================== УМНОЕ РАСПИСАНИЕ + ПОЛНОЕ УПРАВЛЕНИЕ РАСПИСАНИЕМ ДЛЯ СТАРОСТЫ ====================
app.get('/api/schedule', async (req, res) => {
  const user = await getCurrentUser(req);
  const preferredLang = (
    req.query.lang === 'uz' || req.query.lang === 'ru'
      ? req.query.lang
      : user?.preferredLang || 'ru'
  ) as 'ru' | 'uz';
  const qGrade = Number(req.query.grade);
  const activeGrade =
    Number.isInteger(qGrade) && qGrade >= 1 && qGrade <= 11
      ? qGrade
      : user?.grade || 8;

  const tashkentInfo = getTashkentSmartInfo(preferredLang);

  const [rawLessons, gradeBooks, completionAgg] = await Promise.all([
    LessonModel.find({ grade: activeGrade }).sort({ dayOfWeek: 1, lessonNumber: 1 }).lean(),
    BookModel.find({ grade: activeGrade }).lean(),
    CompletionModel.aggregate([
      { $match: { weekKey: tashkentInfo.weekKey } },
      { $group: { _id: '$lessonId', cnt: { $sum: 1 } } },
    ]),
  ]);

  const bookById = new Map(gradeBooks.map((b) => [b.bookId, b]));
  const countMap = new Map(completionAgg.map((c) => [String(c._id), c.cnt as number]));

  const userCompletedSet = new Set<string>();
  if (user && mongoose.Types.ObjectId.isValid(user.id)) {
    const userDocs = await CompletionModel.find({
      userId: new mongoose.Types.ObjectId(user.id),
      weekKey: tashkentInfo.weekKey,
    })
      .select('lessonId')
      .lean();
    userDocs.forEach((d) => userCompletedSet.add(String(d.lessonId)));
  }

  const lessons = rawLessons.map((l) => {
    const lessonIdStr = String(l._id);
    let matchedBook = l.bookId ? bookById.get(l.bookId) : null;
    if (l.subjectKey !== 'pe' && l.bookId !== null) {
      const langSpecificBook = gradeBooks.find(
        (b) => b.subjectKey === l.subjectKey && b.language === preferredLang
      );
      if (langSpecificBook) {
        matchedBook = langSpecificBook;
      }
    } else if (l.subjectKey === 'pe') {
      matchedBook = null;
    }

    const localizedSubjectName =
      preferredLang === 'uz'
        ? l.subjectNameUz || matchedBook?.subjectName || l.subjectNameRu
        : l.subjectNameRu || matchedBook?.subjectName || l.subjectNameUz;

    const localizedHomework = l.customHomeworkText
      ? l.customHomeworkText
      : preferredLang === 'uz'
      ? l.homeworkTextUz || l.homeworkTextRu
      : l.homeworkTextRu || l.homeworkTextUz;

    const localizedRoom = l.room
      ? l.room
      : preferredLang === 'uz'
      ? (l as any).roomUz || (l as any).roomRu || ''
      : (l as any).roomRu || (l as any).roomUz || '';

    const localizedUpdatedBy =
      l.updatedBy && l.updatedBy !== 'Староста класса'
        ? l.updatedBy
        : preferredLang === 'uz'
        ? 'Sinf sardori'
        : 'Староста класса';

    const dbCount = countMap.get(lessonIdStr) || 0;
    return {
      id: lessonIdStr,
      dayOfWeek: l.dayOfWeek,
      lessonNumber: l.lessonNumber,
      startTime: l.startTime,
      endTime: l.endTime,
      subjectKey: l.subjectKey,
      subjectName: localizedSubjectName,
      room: localizedRoom,
      bookId: matchedBook ? matchedBook.bookId : l.bookId,
      homeworkText: localizedHomework,
      homeworkPage: l.homeworkPage,
      isReplaced: Boolean(l.isReplaced),
      replacementNote: l.replacementNote || '',
      completed: userCompletedSet.has(lessonIdStr),
      completedCount: l.baseCompletedCount + dbCount,
      updatedBy: localizedUpdatedBy,
      book: matchedBook
        ? {
            id: matchedBook.bookId,
            grade: matchedBook.grade || activeGrade,
            title: matchedBook.title,
            pdfUrl: matchedBook.pdfUrl,
            localFile: matchedBook.localFile,
            pageOffset: matchedBook.pageOffset,
            totalPages: matchedBook.totalPages,
            language: matchedBook.language,
            color: matchedBook.color,
            pagesMode:
              !matchedBook.localFile &&
              matchedBook.hasWebpPages !== false &&
              getPageRef(matchedBook.pdfUrl)
                ? 'images'
                : 'pdf',
          }
        : null,
    };
  });

  res.json({ lessons, tashkentInfo });
});

// И Ученик, и Староста могут отмечать «Сделано» для своего личного прогресса!
app.post('/api/lessons/:id/toggle-complete', requireAuth, async (req, res) => {
  const user = (req as any).user;
  const lessonId = req.params.id;
  if (!mongoose.Types.ObjectId.isValid(lessonId)) {
    res.status(400).json({ error: 'Некорректный ID урока' });
    return;
  }

  const { weekKey } = getTashkentSmartInfo(user.preferredLang);
  const lesson = await LessonModel.findById(lessonId).lean();
  if (!lesson) {
    res.status(404).json({ error: 'Урок не найден' });
    return;
  }

  const userObjId = new mongoose.Types.ObjectId(user.id);
  const lessonObjId = new mongoose.Types.ObjectId(lessonId);

  const existing = await CompletionModel.findOne({
    userId: userObjId,
    lessonId: lessonObjId,
    weekKey,
  });

  let completed = false;
  if (existing) {
    await CompletionModel.deleteOne({ _id: existing._id });
    completed = false;
  } else {
    await CompletionModel.create({
      userId: userObjId,
      lessonId: lessonObjId,
      weekKey,
    });
    completed = true;
  }

  const dbCount = await CompletionModel.countDocuments({ lessonId: lessonObjId, weekKey });

  res.json({
    lessonId,
    completed,
    completedCount: lesson.baseCompletedCount + dbCount,
  });
});

// Добавление нового урока в расписание (Староста)
app.post('/api/lessons', requireAuth, async (req, res) => {
  const user = (req as any).user;
  if (user.role !== 'starosta') {
    res.status(403).json({ error: 'Добавлять уроки в расписание может только Староста' });
    return;
  }

  const parsedGrade = Number(req.body.grade || user.grade || 8);
  const lessonGrade = Number.isInteger(parsedGrade) ? Math.min(11, Math.max(1, parsedGrade)) : 8;
  const dayOfWeek = Math.min(6, Math.max(1, Number(req.body.dayOfWeek || 1)));
  const existingDayLessons = await LessonModel.find({ grade: lessonGrade, dayOfWeek })
    .sort({ lessonNumber: -1 })
    .lean();
  const nextNumber =
    Number(req.body.lessonNumber) ||
    (existingDayLessons.length > 0 ? existingDayLessons[0].lessonNumber + 1 : 1);

  const startTime = String(req.body.startTime || '13:10').trim();
  const endTime = String(req.body.endTime || '13:55').trim();
  const bookId = String(req.body.bookId || '');

  const chosenBook = bookId ? await BookModel.findOne({ bookId }).lean() : null;
  const subjectKey = chosenBook?.subjectKey || String(req.body.subjectKey || 'algebra');

  const ruBook = await BookModel.findOne({ grade: lessonGrade, subjectKey, language: 'ru' }).lean();
  const uzBook = await BookModel.findOne({ grade: lessonGrade, subjectKey, language: 'uz' }).lean();

  const customSubjectName = String(req.body.subjectName || '').trim();
  const subjectNameRu =
    user.preferredLang === 'ru' && customSubjectName
      ? customSubjectName
      : ruBook?.subjectName || customSubjectName || 'Урок';
  const subjectNameUz =
    user.preferredLang === 'uz' && customSubjectName
      ? customSubjectName
      : uzBook?.subjectName || customSubjectName || 'Dars';

  const homeworkPage =
    req.body.homeworkPage === null || req.body.homeworkPage === ''
      ? null
      : Number.isFinite(Number(req.body.homeworkPage))
      ? Number(req.body.homeworkPage)
      : null;

  const created = await LessonModel.create({
    grade: lessonGrade,
    dayOfWeek,
    lessonNumber: nextNumber,
    startTime,
    endTime,
    subjectKey,
    subjectNameRu,
    subjectNameUz,
    room: String(req.body.room || '').trim(),
    bookId: chosenBook?.bookId || ruBook?.bookId || null,
    homeworkTextRu: '',
    homeworkTextUz: '',
    customHomeworkText: String(req.body.homeworkText || '').trim(),
    homeworkPage,
    isReplaced: Boolean(req.body.isReplaced),
    replacementNote: String(req.body.replacementNote || '').trim(),
    baseCompletedCount: 0,
    updatedBy: user.name,
  });

  res.json({ ok: true, id: String(created._id) });
});

// Редактирование расписания (номер урока, время, название предмета, учитель/кабинет) + запись ДЗ и замен (Староста)
app.put('/api/lessons/:id', requireAuth, async (req, res) => {
  const user = (req as any).user;
  if (user.role !== 'starosta') {
    res.status(403).json({ error: 'Редактировать расписание и ДЗ может только Староста' });
    return;
  }

  const lessonId = req.params.id;
  if (!mongoose.Types.ObjectId.isValid(lessonId)) {
    res.status(400).json({ error: 'Некорректный ID урока' });
    return;
  }

  const existing = await LessonModel.findById(lessonId);
  if (!existing) {
    res.status(404).json({ error: 'Урок не найден' });
    return;
  }

  if (req.body.lessonNumber && Number.isFinite(Number(req.body.lessonNumber))) {
    existing.lessonNumber = Math.max(1, Number(req.body.lessonNumber));
  }
  if (typeof req.body.startTime === 'string' && req.body.startTime.trim()) {
    existing.startTime = req.body.startTime.trim();
  }
  if (typeof req.body.endTime === 'string' && req.body.endTime.trim()) {
    existing.endTime = req.body.endTime.trim();
  }

  const lessonGrade = Number((existing as any).grade || user.grade || 8);
  const subjectKey = req.body.subjectKey || existing.subjectKey;
  const ruBook = await BookModel.findOne({ grade: lessonGrade, subjectKey, language: 'ru' }).lean();
  const uzBook = await BookModel.findOne({ grade: lessonGrade, subjectKey, language: 'uz' }).lean();

  if (typeof req.body.subjectName === 'string' && req.body.subjectName.trim()) {
    if (user.preferredLang === 'uz') {
      existing.subjectNameUz = req.body.subjectName.trim();
      if (subjectKey !== existing.subjectKey && ruBook) {
        existing.subjectNameRu = ruBook.subjectName;
      }
    } else {
      existing.subjectNameRu = req.body.subjectName.trim();
      if (subjectKey !== existing.subjectKey && uzBook) {
        existing.subjectNameUz = uzBook.subjectName;
      }
    }
  } else if (subjectKey !== existing.subjectKey) {
    if (ruBook) existing.subjectNameRu = ruBook.subjectName;
    if (uzBook) existing.subjectNameUz = uzBook.subjectName;
  }

  existing.subjectKey = subjectKey;
  if (typeof req.body.room === 'string') {
    existing.room = req.body.room.trim();
  }

  const preferredBook = user.preferredLang === 'uz' ? uzBook : ruBook;
  existing.bookId = req.body.bookId || preferredBook?.bookId || existing.bookId;
  existing.customHomeworkText =
    typeof req.body.homeworkText === 'string' ? req.body.homeworkText.trim() : existing.customHomeworkText;
  existing.homeworkPage =
    req.body.homeworkPage === null || req.body.homeworkPage === ''
      ? null
      : Number.isFinite(Number(req.body.homeworkPage))
      ? Number(req.body.homeworkPage)
      : existing.homeworkPage;
  existing.isReplaced = Boolean(req.body.isReplaced);
  existing.replacementNote =
    typeof req.body.replacementNote === 'string' ? req.body.replacementNote.trim() : '';
  existing.updatedBy = user.name;

  await existing.save();
  res.json({ ok: true });
});

// Удаление урока из расписания (Староста)
app.delete('/api/lessons/:id', requireAuth, async (req, res) => {
  const user = (req as any).user;
  if (user.role !== 'starosta') {
    res.status(403).json({ error: 'Удалять уроки может только Староста' });
    return;
  }

  const lessonId = req.params.id;
  if (mongoose.Types.ObjectId.isValid(lessonId)) {
    await LessonModel.findByIdAndDelete(lessonId);
    await CompletionModel.deleteMany({ lessonId: new mongoose.Types.ObjectId(lessonId) });
  }
  res.json({ ok: true });
});

// ==================== ВСТРОЕННЫЙ ULTRA-ИИ GEMINI ====================
app.post('/api/ai/explain-crop', requireAuth, async (req, res) => {
  const user = (req as any).user;
  const wantStream = Boolean(req.body?.stream);
  try {
    const {
      imageBase64,
      bookTitle,
      pageNumber,
      homeworkText,
      mode,
      previousConversation,
      customQuestion,
      lang,
    } = req.body;
    if (!imageBase64) {
      res.status(400).json({ error: 'Не передан выделенный фрагмент страницы' });
      return;
    }

    if (wantStream) {
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
      res.write(JSON.stringify({ type: 'stage', stage: 'scan' }) + '\n');
    }

    let sentSolveStage = false;
    const activeGrade = Number(req.body.grade || user?.grade || 8);
    const result = await explainCroppedTask(
      {
        imageBase64,
        bookTitle: bookTitle || `Учебник ${activeGrade} класса`,
        pageNumber: Number(pageNumber || 1),
        homeworkText,
        grade: activeGrade,
        lang: lang === 'uz' || user?.preferredLang === 'uz' ? 'uz' : 'ru',
        mode: mode || 'explain',
        previousConversation,
        customQuestion,
      },
      wantStream
        ? (_delta, cleanSoFar) => {
            if (!res.writableEnded) {
              if (!sentSolveStage) {
                sentSolveStage = true;
                res.write(JSON.stringify({ type: 'stage', stage: 'solve' }) + '\n');
              }
              res.write(JSON.stringify({ type: 'chunk', content: cleanSoFar }) + '\n');
            }
          }
        : undefined
    );

    if (wantStream) {
      if (!res.writableEnded) {
        res.write(JSON.stringify({ type: 'done', answer: result.answer, quiz: result.quiz }) + '\n');
        res.end();
      }
      return;
    }

    res.json({ answer: result.answer, quiz: result.quiz });
  } catch (err: any) {
    console.error('Gemini explain-crop error:', err);
    if (wantStream) {
      if (!res.headersSent) {
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      }
      if (!res.writableEnded) {
        res.write(
          JSON.stringify({
            type: 'error',
            error: err?.message || 'Ошибка при обращении к Gemini API',
          }) + '\n'
        );
        res.end();
      }
      return;
    }
    res.status(500).json({
      error: err?.message || 'Ошибка при обращении к Gemini API',
    });
  }
});

// ==================== ЖИВОЙ ИИ-МАСКОТ ДОНО НА БАЗЕ GEMINI API ====================
app.post('/api/ai/mascot', async (req, res) => {
  try {
    const user = await getCurrentUser(req);
    const reqLang = req.body?.lang === 'uz' || req.body?.lang === 'ru' ? req.body.lang : null;
    const activeLang: 'ru' | 'uz' = (reqLang || user?.preferredLang) === 'uz' ? 'uz' : 'ru';
    const rawGrade = Number(req.body?.grade || user?.grade || 8);
    const activeGrade = Math.min(11, Math.max(1, Number.isFinite(rawGrade) ? rawGrade : 8));

    const tashkent = getTashkentSmartInfo(activeLang);
    const dayNamesRu = ['', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
    const dayNamesUz = ['', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];

    const todayLessons = await LessonModel.find({
      grade: activeGrade,
      dayOfWeek: tashkent.smartDay,
    })
      .sort({ lessonNumber: 1 })
      .lean();

    const todaySubjects = todayLessons.map((l) =>
      activeLang === 'uz' ? l.subjectNameUz : l.subjectNameRu
    );

    const result = await generateMascotMessage({
      lang: activeLang,
      grade: activeGrade,
      context: (req.body?.context as MascotContextKind) || 'schedule',
      userName: user?.name ? user.name.split(' ')[0] : undefined,
      doneCount: typeof req.body?.doneCount === 'number' ? req.body.doneCount : undefined,
      totalCount: typeof req.body?.totalCount === 'number' ? req.body.totalCount : undefined,
      bookTitle: req.body?.bookTitle ? String(req.body.bookTitle).slice(0, 120) : undefined,
      pageNumber: req.body?.pageNumber ? Number(req.body.pageNumber) : undefined,
      todaySubjects,
      tashkentTimeStr: tashkent.currentTimeFormatted,
      weekdayName:
        activeLang === 'uz'
          ? dayNamesUz[tashkent.smartDay] || ''
          : dayNamesRu[tashkent.smartDay] || '',
      userQuestion: req.body?.question ? String(req.body.question) : undefined,
      avoidPhrases: Array.isArray(req.body?.avoidPhrases) ? req.body.avoidPhrases : [],
    });

    res.json({
      text: result.text,
      mood: result.mood,
      generatedAt: new Date().toISOString(),
      source: 'gemini',
    });
  } catch (err: any) {
    console.error('Gemini mascot error:', err?.message || err);
    res.status(500).json({
      error: err?.message || 'Ошибка генерации реплики маскота',
    });
  }
});

app.get('/api/ai/sessions', requireAuth, async (req, res) => {
  const user = (req as any).user;
  const docs = await ChatSessionModel.find({ userId: user.id }).sort({ updatedAt: -1 }).lean();
  res.json({
    sessions: docs.map((s) => ({
      id: String(s._id),
      title: s.title,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    })),
  });
});

app.post('/api/ai/sessions', requireAuth, async (req, res) => {
  const user = (req as any).user;
  const title = String(req.body?.title || 'Новый диалог').slice(0, 80);
  const created = await ChatSessionModel.create({
    userId: user.id,
    title,
  });
  res.json({
    session: {
      id: String(created._id),
      title: created.title,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    },
  });
});

app.delete('/api/ai/sessions/:id', requireAuth, async (req, res) => {
  const user = (req as any).user;
  const sessionId = req.params.id;
  if (mongoose.Types.ObjectId.isValid(sessionId)) {
    const owned = await ChatSessionModel.findOneAndDelete({ _id: sessionId, userId: user.id });
    if (owned) {
      await ChatMessageModel.deleteMany({ sessionId: owned._id });
    }
  }
  res.json({ ok: true });
});

// Очистка всех сообщений внутри текущего диалога
app.delete('/api/ai/sessions/:id/messages', requireAuth, async (req, res) => {
  const user = (req as any).user;
  const sessionId = req.params.id;
  if (mongoose.Types.ObjectId.isValid(sessionId)) {
    const owned = await ChatSessionModel.findOne({ _id: sessionId, userId: user.id }).lean();
    if (owned) {
      await ChatMessageModel.deleteMany({ sessionId: owned._id });
    }
  }
  res.json({ ok: true });
});

// Удаление любого отдельного сообщения (как своего, так и ответа ИИ) из MongoDB
app.delete('/api/ai/messages/:id', requireAuth, async (req, res) => {
  const user = (req as any).user;
  const messageId = req.params.id;
  if (!mongoose.Types.ObjectId.isValid(messageId)) {
    res.json({ ok: true });
    return;
  }

  const msg = await ChatMessageModel.findById(messageId).lean();
  if (!msg) {
    res.json({ ok: true });
    return;
  }

  const ownedSession = await ChatSessionModel.findOne({
    _id: msg.sessionId,
    userId: user.id,
  }).lean();

  if (!ownedSession) {
    res.status(403).json({ error: 'Нет доступа к удалению этого сообщения' });
    return;
  }

  await ChatMessageModel.findByIdAndDelete(messageId);
  res.json({ ok: true });
});

app.get('/api/ai/sessions/:id/messages', requireAuth, async (req, res) => {
  const user = (req as any).user;
  const sessionId = req.params.id;
  if (!mongoose.Types.ObjectId.isValid(sessionId)) {
    res.status(404).json({ error: 'Диалог не найден' });
    return;
  }

  const session = await ChatSessionModel.findOne({ _id: sessionId, userId: user.id }).lean();
  if (!session) {
    res.status(404).json({ error: 'Диалог не найден' });
    return;
  }

  const msgs = await ChatMessageModel.find({ sessionId }).sort({ createdAt: 1 }).lean();
  res.json({
    messages: msgs.map((m) => ({
      id: String(m._id),
      sessionId: String(m.sessionId),
      role: m.role,
      content: m.content,
      imageData: m.imageData || null,
      quiz: (m as any).quiz || null,
      createdAt: m.createdAt,
    })),
  });
});

app.post('/api/ai/chat', requireAuth, async (req, res) => {
  const user = (req as any).user;
  const wantStream = Boolean(req.body?.stream);
  try {
    const { sessionId, message, imageBase64, model, tutorMode } = req.body;
    const cleanText = String(message || '').trim();
    if (!cleanText && !imageBase64) {
      res.status(400).json({ error: 'Введите сообщение или прикрепите фото тетради' });
      return;
    }

    const userLang: 'ru' | 'uz' = user?.preferredLang === 'uz' ? 'uz' : 'ru';
    const activeGrade = Math.min(11, Math.max(1, Number(req.body?.grade || user?.grade || 8)));
    const tashkent = getTashkentSmartInfo(userLang);
    const smartLessons = await LessonModel.find({
      grade: activeGrade,
      dayOfWeek: tashkent.smartDay,
    })
      .sort({ lessonNumber: 1 })
      .lean();

    const dayNamesRu = ['', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
    const dayNamesUz = ['', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
    const scheduleContext = smartLessons
      .map((l) => {
        const hw = l.customHomeworkText || (userLang === 'uz' ? l.homeworkTextUz : l.homeworkTextRu);
        const subj = userLang === 'uz' ? l.subjectNameUz : l.subjectNameRu;
        const teacher =
          l.room || (userLang === 'uz' ? (l as any).roomUz || '' : (l as any).roomRu || '');
        if (userLang === 'uz') {
          return `${l.lessonNumber}) ${subj}${teacher ? ` (${teacher})` : ''} — Vazifa: ${
            hw || 'yozilmagan'
          }${l.homeworkPage ? ` [${l.homeworkPage}-bet]` : ''}`;
        }
        return `${l.lessonNumber}) ${subj}${teacher ? ` (${teacher})` : ''} — ДЗ: ${
          hw || 'без записи'
        }${l.homeworkPage ? ` [стр. ${l.homeworkPage}]` : ''}`;
      })
      .join('\n');
    const fullScheduleBlock =
      userLang === 'uz'
        ? `Jadval bo‘yicha kun (${dayNamesUz[tashkent.smartDay] || ''}, ${tashkent.currentTimeFormatted}):\n${scheduleContext}`
        : `День по умному расписанию (${dayNamesRu[tashkent.smartDay] || ''}, ${tashkent.currentTimeFormatted}):\n${scheduleContext}`;

    let sessionDoc =
      sessionId && mongoose.Types.ObjectId.isValid(sessionId)
        ? await ChatSessionModel.findOne({ _id: sessionId, userId: user.id })
        : null;

    const defaultPhotoTitle = userLang === 'uz' ? 'Daftar rasmi' : 'Фото тетради';
    if (!sessionDoc) {
      sessionDoc = await ChatSessionModel.create({
        userId: user.id,
        title: (cleanText || defaultPhotoTitle).slice(0, 60),
      });
    } else if (
      (sessionDoc.title === 'Новый диалог' || sessionDoc.title === 'Yangi suhbat') &&
      cleanText
    ) {
      sessionDoc.title = cleanText.slice(0, 60);
      await sessionDoc.save();
    }

    const prevDocs = await ChatMessageModel.find({ sessionId: sessionDoc._id })
      .sort({ createdAt: 1 })
      .lean();

    const history = prevDocs.map((d) => ({
      role: d.role as 'user' | 'assistant',
      content: d.content as string,
      imageData: (d.imageData || null) as string | null,
    }));

    const userMsgDoc = await ChatMessageModel.create({
      sessionId: sessionDoc._id,
      role: 'user',
      content: cleanText || (userLang === 'uz' ? '📷 Daftar rasmi' : '📷 Фото тетради'),
      imageData: imageBase64 || null,
    });

    const formattedUserMsg = {
      id: String(userMsgDoc._id),
      sessionId: String(sessionDoc._id),
      role: 'user' as const,
      content: userMsgDoc.content,
      imageData: userMsgDoc.imageData || null,
      createdAt: userMsgDoc.createdAt,
    };

    if (wantStream) {
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
      res.write(
        JSON.stringify({
          type: 'meta',
          session: {
            id: String(sessionDoc._id),
            title: sessionDoc.title,
            createdAt: sessionDoc.createdAt,
            updatedAt: sessionDoc.updatedAt,
          },
          userMessage: formattedUserMsg,
        }) + '\n'
      );
    }

    const aiResult = await runUniversalChat(
      {
        history,
        message: cleanText,
        imageBase64: imageBase64 || null,
        model,
        tutorMode,
        scheduleContext: fullScheduleBlock,
        lang: userLang,
        grade: activeGrade,
      },
      wantStream
        ? (_delta, cleanSoFar) => {
            if (!res.writableEnded) {
              res.write(JSON.stringify({ type: 'chunk', content: cleanSoFar }) + '\n');
            }
          }
        : undefined
    );

    const aiMsgDoc = await ChatMessageModel.create({
      sessionId: sessionDoc._id,
      role: 'assistant',
      content: aiResult.content,
      quiz: aiResult.quiz || null,
    });

    sessionDoc.updatedAt = new Date();
    await sessionDoc.save();

    const payload = {
      session: {
        id: String(sessionDoc._id),
        title: sessionDoc.title,
        createdAt: sessionDoc.createdAt,
        updatedAt: sessionDoc.updatedAt,
      },
      userMessage: formattedUserMsg,
      assistantMessage: {
        id: String(aiMsgDoc._id),
        sessionId: String(sessionDoc._id),
        role: 'assistant' as const,
        content: aiMsgDoc.content,
        quiz: (aiMsgDoc as any).quiz || null,
        createdAt: aiMsgDoc.createdAt,
      },
    };

    if (wantStream) {
      if (!res.writableEnded) {
        res.write(JSON.stringify({ type: 'done', ...payload }) + '\n');
        res.end();
      }
      return;
    }

    res.json(payload);
  } catch (err: any) {
    console.error('Gemini chat error:', err);
    if (wantStream) {
      if (!res.headersSent) {
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      }
      if (!res.writableEnded) {
        res.write(
          JSON.stringify({
            type: 'error',
            error: err?.message || 'Ошибка при обращении к ИИ Gemini',
          }) + '\n'
        );
        res.end();
      }
      return;
    }
    res.status(500).json({
      error: err?.message || 'Ошибка при обращении к ИИ Gemini',
    });
  }
});

// Любой неизвестный /api-маршрут отвечает JSON, а не HTML-страницей
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API-маршрут не найден' });
});

export default app;

// ==================== ЗАПУСК СЕРВЕРА ====================
async function startServer() {
  await connectMongoDB();

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, () => {
    console.log(`🚀 Портал Sinfdosh (1–11 классы • 2026) запущен: ${APP_URL}`);
    console.log(`🔑 Google OAuth Redirect URI: ${GOOGLE_REDIRECT_URI}`);
  });
}

// На Vercel сервер запускает платформа (api/index.ts), локально — слушаем порт
if (!IS_VERCEL) {
  startServer();
}
