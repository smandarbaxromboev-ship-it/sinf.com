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
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  connectMongoDB,
  isMongoReady,
  getFallbackStore,
  saveFallbackStore,
  getSeedBooksAsDocs,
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
  localizeAiError,
  MascotContextKind,
  SupportedLang,
  normalizeLang,
} from './gemini.js';

const SUBJECT_NAMES_EN: Record<string, string> = {
  alphabet: 'Primer (Alphabet)',
  alphabet_wb: 'Primer (Workbook)',
  writing: 'Handwriting',
  reading: 'Reading Literacy',
  reading_wb: 'Reading (Workbook)',
  math: 'Mathematics',
  math_wb: 'Mathematics (Workbook)',
  algebra: 'Algebra',
  geometry: 'Geometry',
  physics: 'Physics',
  physics_wb: 'Physics (Workbook)',
  chemistry: 'Chemistry',
  chemistry_wb: 'Chemistry (Workbook)',
  biology: 'Biology',
  biology_wb: 'Biology (Workbook)',
  science: 'Natural Science',
  science_wb: 'Natural Science (Workbook)',
  informatics: 'Computer Science & IT',
  informatics_wb: 'Computer Science (Workbook)',
  english: 'English Language',
  english_wb: 'English (Workbook)',
  russian: 'Russian Language',
  uzbek_lang: 'Uzbek Language',
  uzbek_lit: 'Uzbek Literature',
  literature: 'Literature',
  history: 'History',
  world_history: 'World History',
  uz_history: 'History of Uzbekistan',
  geography: 'Geography',
  law: 'State & Law Fundamentals',
  drawing: 'Technical Drawing',
  technology: 'Technology',
  tarbiya: 'Ethics & Upbringing',
  tarbiya_wb: 'Upbringing (Workbook)',
  music: 'Music',
  art: 'Fine Arts',
  astronomy: 'Astronomy',
  business: 'Entrepreneurship',
  defense: 'Pre-Service Training',
  pe: 'Physical Education',
};

const PORT = Number(process.env.PORT || 3000);
const APP_URL = (process.env.APP_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const JWT_SECRET =
  process.env.JWT_SECRET?.trim() ||
  crypto
    .createHash('sha256')
    .update(
      `sinfdosh-jwt-v3:${process.env.GEMINI_API_KEY || ''}:${process.env.GOOGLE_CLIENT_SECRET || ''}:${
        process.env.MONGODB_URI || ''
      }:uz-portal-salt`
    )
    .digest('hex');
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const CURL_BIN = process.platform === 'win32' ? 'curl.exe' : 'curl';

const IS_VERCEL = Boolean(process.env.VERCEL);

export function redactSecrets(input: unknown): string {
  let out = String(input ?? '');
  if (!out) return '';

  const secretValues = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_CLIENT_ID,
    process.env.MONGODB_URI,
    process.env.JWT_SECRET,
  ];
  for (const val of secretValues) {
    const trimmed = val?.trim();
    if (trimmed && trimmed.length >= 6) {
      out = out.split(trimmed).join('[REDACTED]');
    }
  }

  return out
    .replace(/AIza[0-9A-Za-z_-]{15,}/g, '[REDACTED]')
    .replace(/AQ\.[0-9A-Za-z_.-]{15,}/g, '[REDACTED]')
    .replace(/GOCSPX-[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/\b\d{8,}-[0-9a-zA-Z_-]+\.apps\.googleusercontent\.com\b/gi, '[REDACTED]')
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi, '[REDACTED]')
    .replace(/_mongodb\._tcp\.[^\s"'<>]+/gi, '[REDACTED]')
    .replace(/\b(?:GEMINI_API_KEY|GOOGLE_CLIENT_SECRET|GOOGLE_CLIENT_ID|MONGODB_URI|JWT_SECRET)\b/g, '[SECRET]');
}

const BLOCKED_PATH_REGEX =
  /(?:^|\/)(?:\.env(?:\.|$)|\.git(?:\/|$)|\.vercel(?:\/|$)|\.vscode(?:\/|$)|\.npmrc|server(?:\/|$)|data(?:\/|$)|fallback-store|package(?:-lock)?\.json|tsconfig\.json|vite\.config|vercel\.json)|(?:\.(?:pem|key|crt|env|log|sqlite|map)$)/i;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Первая линия защиты: строгие заголовки безопасности и 100% блокировка любых попыток чтения .env, .git, конфигов и серверных файлов
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');

  const rawUrl = String(req.originalUrl || req.url || '');
  let decodedPath = req.path || '';
  try {
    decodedPath = decodeURIComponent(rawUrl.split('?')[0]);
  } catch {
    res.status(400).end();
    return;
  }

  if (
    rawUrl.includes('\0') ||
    decodedPath.includes('\0') ||
    decodedPath.includes('..') ||
    /%2e/i.test(rawUrl) ||
    BLOCKED_PATH_REGEX.test(decodedPath)
  ) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).end();
    return;
  }

  next();
});

app.use(express.json({ limit: '35mb' }));
app.use(cookieParser());

// Для serverless: гарантируем подключение к MongoDB перед каждым API-запросом без утечки деталей подключения
app.use('/api', async (_req, res, next) => {
  try {
    await connectMongoDB();
    next();
  } catch (err: any) {
    console.error('Database init error:', redactSecrets(err?.message || err));
    res.status(503).json({ error: 'Сервис временно недоступен' });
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
  username?: string;
  name?: string;
  email?: string;
  role?: 'student' | 'starosta';
  grade?: number;
  preferredLang?: SupportedLang;
}

interface SessionUser {
  id: string;
  googleId: string;
  username?: string;
  name: string;
  email: string;
  avatarUrl: string;
  role: 'student' | 'starosta';
  grade: number;
  isOwner: boolean;
  preferredLang: SupportedLang;
}

function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '30d' });
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return IS_VERCEL || req.secure || proto === 'https';
}

function setSessionCookie(req: Request, res: Response, user: SessionUser) {
  const token = signToken({
    userId: user.id,
    username: user.username || '',
    name: user.name,
    email: user.email,
    role: user.role,
    grade: user.grade,
    preferredLang: user.preferredLang,
  });
  res.cookie('sinf8_token', token, {
    httpOnly: true,
    secure: isHttpsRequest(req),
    sameSite: 'lax',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashHex] = String(stored || '').split(':');
  if (!salt || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hashHex, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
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

async function getCurrentUser(req: Request): Promise<SessionUser | null> {
  const token = req.cookies?.sinf8_token;
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
    if (!decoded?.userId) return null;

    if (isMongoReady() && mongoose.Types.ObjectId.isValid(decoded.userId)) {
      const doc = await UserModel.findById(decoded.userId).lean();
      if (doc) {
        return {
          id: String(doc._id),
          googleId: doc.googleId,
          username: (doc as any).username || '',
          name: doc.name,
          email: doc.email,
          avatarUrl: doc.avatarUrl || '',
          role: (doc.role || 'student') as 'student' | 'starosta',
          grade: Math.min(11, Math.max(1, Number((doc as any).grade || 8))),
          isOwner: Boolean(doc.isOwner),
          preferredLang: normalizeLang(doc.preferredLang),
        };
      }
    }

    if (!isMongoReady()) {
      const store = getFallbackStore();
      const found = store.users.find((u) => u.id === decoded.userId);
      if (found) {
        return {
          id: found.id,
          googleId: found.googleId,
          username: found.username,
          name: found.name,
          email: found.email,
          avatarUrl: found.avatarUrl || '',
          role: found.role,
          grade: found.grade,
          isOwner: found.isOwner,
          preferredLang: found.preferredLang,
        };
      }
    }

    // Автономная JWT-сессия (вход без аккаунта или после холодного старта serverless на Vercel)
    if (decoded.name) {
      return {
        id: decoded.userId,
        googleId: `session:${decoded.userId}`,
        username: decoded.username || '',
        name: decoded.name,
        email: decoded.email || `${decoded.userId}@sinfdosh.local`,
        avatarUrl: '',
        role: decoded.role === 'starosta' ? 'starosta' : 'student',
        grade: Math.min(11, Math.max(1, Number(decoded.grade || 8))),
        isOwner: true,
        preferredLang: normalizeLang(decoded.preferredLang),
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function createSeamlessGuestUser(req: Request, res: Response): Promise<SessionUser> {
  const preferredLang = normalizeLang(
    req.body?.lang || req.body?.preferredLang || (req.query?.lang as string)
  );
  const role: 'student' | 'starosta' =
    req.body?.role === 'starosta' || req.query?.role === 'starosta' ? 'starosta' : 'student';
  const rawGrade = Number(req.body?.grade || req.query?.grade || 8);
  const grade = Number.isInteger(rawGrade) ? Math.min(11, Math.max(1, rawGrade)) : 8;
  const guestUuid = crypto.randomUUID().slice(0, 12);
  const displayName =
    role === 'starosta'
      ? preferredLang === 'uz'
        ? `Sardor (${grade}-sinf)`
        : preferredLang === 'en'
        ? `Class Leader (Gr. ${grade})`
        : `Староста (${grade} кл.)`
      : preferredLang === 'uz'
      ? `O‘quvchi (${grade}-sinf)`
      : preferredLang === 'en'
      ? `Student (Gr. ${grade})`
      : `Ученик (${grade} кл.)`;

  const sessionUser: SessionUser = {
    id: `guest-${guestUuid}`,
    googleId: `guest:${guestUuid}`,
    username: '',
    name: displayName,
    email: `guest-${guestUuid}@sinfdosh.local`,
    avatarUrl: '',
    role,
    grade,
    isOwner: true,
    preferredLang,
  };

  if (!isMongoReady()) {
    const store = getFallbackStore();
    store.users.push({ ...sessionUser, username: '', passwordHash: '' });
    saveFallbackStore();
  }

  setSessionCookie(req, res, sessionUser);
  return sessionUser;
}

async function requireAuth(req: Request, res: Response, next: NextFunction) {
  let user = await getCurrentUser(req);
  if (!user) {
    // Бесшовное авто-восстановление гостевой сессии (никаких ошибок «Требуется вход в аккаунт»!)
    user = await createSeamlessGuestUser(req, res);
  }
  (req as any).user = user;
  next();
}

function getTashkentSmartInfo(lang: SupportedLang = 'ru') {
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
  let smartLabel =
    lang === 'uz' ? 'Ertaga uchun' : lang === 'en' ? 'For tomorrow' : 'На завтра';
  if (weekday === 0 || weekday === 6 || (weekday === 5 && hours >= 15)) {
    smartDay = 1;
    smartLabel =
      lang === 'uz' ? 'Dushanba uchun' : lang === 'en' ? 'For Monday' : 'На понедельник';
  } else {
    smartDay = weekday + 1;
  }

  const jan1 = Date.UTC(year, 0, 1);
  const dayOfYear = Math.floor((Date.UTC(year, month, date) - jan1) / 86400000) + 1;
  const weekNum = Math.ceil(dayOfYear / 7);
  const weekKey = `${year}-W${String(weekNum).padStart(2, '0')}`;

  const pad = (n: number) => String(n).padStart(2, '0');
  const weekdayNamesRu = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  const weekdayNamesUz = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
  const weekdayNamesEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dayStr =
    lang === 'uz'
      ? weekdayNamesUz[weekday]
      : lang === 'en'
      ? weekdayNamesEn[weekday]
      : weekdayNamesRu[weekday];
  const cityStr =
    lang === 'uz'
      ? 'Toshkent UTC+5'
      : lang === 'en'
      ? 'Tashkent UTC+5'
      : 'Ташкент UTC+5';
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
  req: Request,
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
  const validLang: SupportedLang | null =
    requestedLang === 'uz' || requestedLang === 'ru' || requestedLang === 'en'
      ? requestedLang
      : null;
  const parsedGrade = Number(requestedGrade);
  const validGrade =
    Number.isInteger(parsedGrade) && parsedGrade >= 1 && parsedGrade <= 11
      ? parsedGrade
      : null;

  let sessionUser: SessionUser;
  if (isMongoReady()) {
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
      if (validRole) userDoc.role = validRole;
      if (validLang) userDoc.preferredLang = validLang;
      if (validGrade) (userDoc as any).grade = validGrade;
      await userDoc.save();
    }
    sessionUser = {
      id: String(userDoc._id),
      googleId: userDoc.googleId,
      username: (userDoc as any).username || '',
      name: userDoc.name,
      email: userDoc.email,
      avatarUrl: userDoc.avatarUrl || '',
      role: (userDoc.role || 'student') as 'student' | 'starosta',
      grade: Number((userDoc as any).grade || 8),
      isOwner: Boolean(userDoc.isOwner),
      preferredLang: normalizeLang(userDoc.preferredLang),
    };
  } else {
    const store = getFallbackStore();
    let u = store.users.find((x) => x.googleId === profile.sub || x.email === profile.email);
    if (!u) {
      u = {
        id: `usr-${crypto.randomUUID()}`,
        googleId: profile.sub,
        username: '',
        passwordHash: '',
        name: profile.name || profile.email.split('@')[0],
        email: profile.email,
        avatarUrl: profile.picture || '',
        role: validRole || 'student',
        grade: validGrade || 8,
        preferredLang: validLang || 'ru',
        isOwner: true,
      };
      store.users.push(u);
    } else {
      u.name = profile.name || u.name;
      u.avatarUrl = profile.picture || '';
      if (validRole) u.role = validRole;
      if (validLang) u.preferredLang = validLang;
      if (validGrade) u.grade = validGrade;
    }
    saveFallbackStore();
    sessionUser = { ...u };
  }

  res.clearCookie('sinf8_pending_role');
  res.clearCookie('sinf8_pending_lang');
  res.clearCookie('sinf8_pending_grade');
  setSessionCookie(req, res, sessionUser);
  return sessionUser;
}

// ==================== GOOGLE OAUTH 2.0 ====================
app.get('/api/auth/google', (req, res) => {
  const { clientId } = getGoogleCreds();
  if (!clientId) {
    res.redirect('/?auth_error=google_unavailable');
    return;
  }
  const redirectUri = getDynamicRedirectUri(req);
  const responseType = req.query.flow === 'code' ? 'code' : 'token';
  if (req.query.role === 'starosta' || req.query.role === 'student') {
    res.cookie('sinf8_pending_role', String(req.query.role), {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 10 * 60 * 1000,
    });
  }
  if (req.query.lang === 'uz' || req.query.lang === 'ru' || req.query.lang === 'en') {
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
        error: 'Токен доступа Google недействителен',
      });
      return;
    }

    const tokenInfo = tokenInfoResp.data;
    if (clientId && tokenInfo.aud !== clientId && tokenInfo.azp !== clientId) {
      res.status(401).json({ error: 'Недействительный токен авторизации Google' });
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
      req,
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
    console.error('Google OAuth error:', redactSecrets(err?.message || err));
    res.status(500).json({ error: 'Ошибка авторизации через Google' });
  }
});

app.post('/api/auth/google/gsi', async (req, res) => {
  try {
    const { clientId } = getGoogleCreds();
    const credential = String(req.body?.credential || '').trim();
    if (!credential) {
      res.status(400).json({ error: 'Не передан токен авторизации' });
      return;
    }

    const verifyResp = await fetchJsonReliable(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    const payload = verifyResp.data;

    if (!verifyResp.ok || !payload?.sub || !payload?.email) {
      res.status(401).json({ error: 'Недействительный токен авторизации Google' });
      return;
    }

    if (clientId && payload.aud !== clientId) {
      res.status(401).json({ error: 'Недействительный токен авторизации Google' });
      return;
    }

    const requestedRole = String(req.body?.role || req.cookies?.sinf8_pending_role || '');
    const requestedLang = String(req.body?.lang || req.cookies?.sinf8_pending_lang || '');
    const requestedGrade = req.body?.grade ?? req.cookies?.sinf8_pending_grade;
    await upsertGoogleUserAndSetCookie(
      req,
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
    console.error('Google GSI error:', redactSecrets(err?.message || err));
    res.status(500).json({ error: 'Ошибка проверки токена Google' });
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

// ==================== БЫСТРЫЙ ВХОД БЕЗ АККАУНТА + ЛОГИН И ПАРОЛЬ ====================
app.post('/api/auth/guest', async (req, res) => {
  try {
    const preferredLang = normalizeLang(req.body?.lang);
    const role: 'student' | 'starosta' = req.body?.role === 'starosta' ? 'starosta' : 'student';
    const rawGrade = Number(req.body?.grade);
    const grade = Number.isInteger(rawGrade) ? Math.min(11, Math.max(1, rawGrade)) : 8;
    const customName = String(req.body?.name || '').trim().slice(0, 40);
    const defaultName =
      role === 'starosta'
        ? preferredLang === 'uz'
          ? `Sardor (${grade}-sinf)`
          : preferredLang === 'en'
          ? `Class Leader (Gr. ${grade})`
          : `Староста (${grade} кл.)`
        : preferredLang === 'uz'
        ? `O‘quvchi (${grade}-sinf)`
        : preferredLang === 'en'
        ? `Student (Gr. ${grade})`
        : `Ученик (${grade} кл.)`;
    const displayName = customName || defaultName;
    const guestUuid = crypto.randomUUID().slice(0, 12);

    let sessionUser: SessionUser;
    if (isMongoReady()) {
      const created = await UserModel.create({
        googleId: `guest:${guestUuid}`,
        username: '',
        passwordHash: '',
        name: displayName,
        email: `guest-${guestUuid}@sinfdosh.local`,
        avatarUrl: '',
        role,
        grade,
        preferredLang,
        isOwner: true,
      });
      sessionUser = {
        id: String(created._id),
        googleId: created.googleId,
        username: '',
        name: created.name,
        email: created.email,
        avatarUrl: '',
        role,
        grade,
        isOwner: true,
        preferredLang,
      };
    } else {
      const store = getFallbackStore();
      const u = {
        id: `guest-${guestUuid}`,
        googleId: `guest:${guestUuid}`,
        username: '',
        passwordHash: '',
        name: displayName,
        email: `guest-${guestUuid}@sinfdosh.local`,
        avatarUrl: '',
        role,
        grade,
        isOwner: true,
        preferredLang,
      };
      store.users.push(u);
      saveFallbackStore();
      sessionUser = { ...u };
    }

    setSessionCookie(req, res, sessionUser);
    res.json({ user: sessionUser });
  } catch (err: any) {
    console.error('Guest auth error:', redactSecrets(err?.message || err));
    res.status(500).json({ error: 'Ошибка быстрого входа' });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const preferredLang = normalizeLang(req.body?.lang);
    const role: 'student' | 'starosta' = req.body?.role === 'starosta' ? 'starosta' : 'student';
    const rawGrade = Number(req.body?.grade);
    const grade = Number.isInteger(rawGrade) ? Math.min(11, Math.max(1, rawGrade)) : 8;

    const rawLogin = String(req.body?.username || '').trim();
    const normalizedLogin = rawLogin.toLowerCase();
    const password = String(req.body?.password || '');
    const customName = String(req.body?.name || '').trim().slice(0, 50);

    if (normalizedLogin.length < 3 || normalizedLogin.length > 32) {
      res.status(400).json({
        error:
          preferredLang === 'uz'
            ? 'Login 3 tadan 32 tagacha belgidan iborat bo‘lishi kerak'
            : preferredLang === 'en'
            ? 'Username must be between 3 and 32 characters'
            : 'Логин должен содержать от 3 до 32 символов',
      });
      return;
    }
    if (password.length < 4) {
      res.status(400).json({
        error:
          preferredLang === 'uz'
            ? 'Parol kamida 4 ta belgidan iborat bo‘lishi kerak'
            : preferredLang === 'en'
            ? 'Password must be at least 4 characters'
            : 'Пароль должен быть не короче 4 символов',
      });
      return;
    }

    const pwHash = hashPassword(password);
    const displayName = customName || rawLogin;
    const syntheticGoogleId = `local:${normalizedLogin}`;
    const syntheticEmail = `${normalizedLogin}@sinfdosh.local`;

    let sessionUser: SessionUser;
    if (isMongoReady()) {
      const exists = await UserModel.findOne({
        $or: [
          { username: normalizedLogin },
          { googleId: syntheticGoogleId },
          { email: syntheticEmail },
        ],
      }).lean();
      if (exists) {
        res.status(409).json({
          error:
            preferredLang === 'uz'
              ? 'Bu login band. Boshqa login tanlang yoki «Kirish» tugmasini bosing.'
              : preferredLang === 'en'
              ? 'This username is already taken. Choose another or sign in.'
              : 'Этот логин уже занят. Придумайте другой или войдите в существующий аккаунт.',
        });
        return;
      }
      const created = await UserModel.create({
        googleId: syntheticGoogleId,
        username: normalizedLogin,
        passwordHash: pwHash,
        name: displayName,
        email: syntheticEmail,
        avatarUrl: '',
        role,
        grade,
        preferredLang,
        isOwner: true,
      });
      sessionUser = {
        id: String(created._id),
        googleId: created.googleId,
        username: normalizedLogin,
        name: created.name,
        email: created.email,
        avatarUrl: '',
        role,
        grade,
        isOwner: true,
        preferredLang,
      };
    } else {
      const store = getFallbackStore();
      const exists = store.users.find((u) => u.username === normalizedLogin);
      if (exists) {
        res.status(409).json({
          error:
            preferredLang === 'uz'
              ? 'Bu login band. Boshqa login tanlang yoki «Kirish» tugmasini bosing.'
              : preferredLang === 'en'
              ? 'This username is already taken. Choose another or sign in.'
              : 'Этот логин уже занят. Придумайте другой или войдите в существующий аккаунт.',
        });
        return;
      }
      const u = {
        id: `usr-${crypto.randomUUID()}`,
        googleId: syntheticGoogleId,
        username: normalizedLogin,
        passwordHash: pwHash,
        name: displayName,
        email: syntheticEmail,
        avatarUrl: '',
        role,
        grade,
        isOwner: true,
        preferredLang,
      };
      store.users.push(u);
      saveFallbackStore();
      sessionUser = { ...u };
    }

    setSessionCookie(req, res, sessionUser);
    res.json({ user: sessionUser });
  } catch (err: any) {
    console.error('Register error:', redactSecrets(err?.message || err));
    res.status(500).json({ error: 'Ошибка регистрации' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const preferredLang = normalizeLang(req.body?.lang);
    const normalizedLogin = String(req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!normalizedLogin || !password) {
      res.status(400).json({
        error:
          preferredLang === 'uz'
            ? 'Login va parolni kiriting'
            : preferredLang === 'en'
            ? 'Please enter your username and password'
            : 'Введите логин и пароль',
      });
      return;
    }

    let sessionUser: SessionUser | null = null;
    if (isMongoReady()) {
      const doc = await UserModel.findOne({
        $or: [{ username: normalizedLogin }, { googleId: `local:${normalizedLogin}` }],
      });
      if (doc && verifyPassword(password, (doc as any).passwordHash || '')) {
        if (req.body?.lang === 'uz' || req.body?.lang === 'ru' || req.body?.lang === 'en') {
          doc.preferredLang = req.body.lang;
          await doc.save();
        }
        sessionUser = {
          id: String(doc._id),
          googleId: doc.googleId,
          username: (doc as any).username || normalizedLogin,
          name: doc.name,
          email: doc.email,
          avatarUrl: doc.avatarUrl || '',
          role: (doc.role || 'student') as 'student' | 'starosta',
          grade: Math.min(11, Math.max(1, Number((doc as any).grade || 8))),
          isOwner: Boolean(doc.isOwner),
          preferredLang: normalizeLang(doc.preferredLang || preferredLang),
        };
      }
    } else {
      const store = getFallbackStore();
      const u = store.users.find((x) => x.username === normalizedLogin);
      if (u && verifyPassword(password, u.passwordHash)) {
        if (req.body?.lang === 'uz' || req.body?.lang === 'ru' || req.body?.lang === 'en') {
          u.preferredLang = req.body.lang;
          saveFallbackStore();
        }
        sessionUser = { ...u };
      }
    }

    if (!sessionUser) {
      res.status(401).json({
        error:
          preferredLang === 'uz'
            ? 'Login yoki parol noto‘g‘ri'
            : preferredLang === 'en'
            ? 'Incorrect username or password'
            : 'Неверный логин или пароль',
      });
      return;
    }

    setSessionCookie(req, res, sessionUser);
    res.json({ user: sessionUser });
  } catch (err: any) {
    console.error('Login error:', redactSecrets(err?.message || err));
    res.status(500).json({ error: 'Ошибка входа' });
  }
});

app.get('/api/auth/me', async (req, res) => {
  const user = await getCurrentUser(req);
  const { clientId } = getGoogleCreds();
  res.json({
    user,
    googleEnabled: Boolean(clientId),
  });
});

app.post('/api/auth/role', requireAuth, async (req, res) => {
  const user = (req as any).user as SessionUser;
  const nextRole: 'student' | 'starosta' = req.body?.role === 'starosta' ? 'starosta' : 'student';
  if (isMongoReady() && mongoose.Types.ObjectId.isValid(user.id)) {
    await UserModel.findByIdAndUpdate(user.id, { role: nextRole });
  } else if (!isMongoReady()) {
    const store = getFallbackStore();
    const u = store.users.find((x) => x.id === user.id);
    if (u) {
      u.role = nextRole;
      saveFallbackStore();
    }
  }
  const updated = { ...user, role: nextRole };
  setSessionCookie(req, res, updated);
  res.json({ user: updated });
});

app.post('/api/auth/lang', requireAuth, async (req, res) => {
  const user = (req as any).user as SessionUser;
  const preferredLang = normalizeLang(req.body?.preferredLang);
  if (isMongoReady() && mongoose.Types.ObjectId.isValid(user.id)) {
    await UserModel.findByIdAndUpdate(user.id, { preferredLang });
  } else if (!isMongoReady()) {
    const store = getFallbackStore();
    const u = store.users.find((x) => x.id === user.id);
    if (u) {
      u.preferredLang = preferredLang;
      saveFallbackStore();
    }
  }
  const updated = { ...user, preferredLang };
  setSessionCookie(req, res, updated);
  res.json({ user: updated });
});

app.post('/api/auth/grade', requireAuth, async (req, res) => {
  const user = (req as any).user as SessionUser;
  const parsed = Number(req.body?.grade);
  const grade = Number.isInteger(parsed) ? Math.min(11, Math.max(1, parsed)) : user.grade || 8;
  if (isMongoReady() && mongoose.Types.ObjectId.isValid(user.id)) {
    await UserModel.findByIdAndUpdate(user.id, { grade });
  } else if (!isMongoReady()) {
    const store = getFallbackStore();
    const u = store.users.find((x) => x.id === user.id);
    if (u) {
      u.grade = grade;
      saveFallbackStore();
    }
  }
  const updated = { ...user, grade };
  setSessionCookie(req, res, updated);
  res.json({ user: updated });
});

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('sinf8_token');
  res.json({ ok: true });
});

// ==================== СВЕРХБЫСТРЫЙ IN-MEMORY КЕШ КНИГ И УРОКОВ (<2 МС ОТКЛИК) ====================
let cachedBookDocs: { ts: number; docs: any[] } | null = null;
const cachedLessonsByGrade = new Map<number, { ts: number; docs: any[] }>();

function invalidateBooksCache() {
  cachedBookDocs = null;
}

function invalidateLessonsCache(grade?: number) {
  if (grade) cachedLessonsByGrade.delete(grade);
  else cachedLessonsByGrade.clear();
}

async function getAllBookDocsFast(): Promise<any[]> {
  if (!isMongoReady()) return getSeedBooksAsDocs();
  if (cachedBookDocs && Date.now() - cachedBookDocs.ts < 60_000) {
    return cachedBookDocs.docs;
  }
  const docs = await BookModel.find({}).sort({ grade: 1, language: 1, title: 1 }).lean();
  cachedBookDocs = { ts: Date.now(), docs };
  return docs;
}

async function getGradeLessonsFast(grade: number): Promise<any[]> {
  if (!isMongoReady()) {
    return getFallbackStore()
      .lessons.filter((l) => l.grade === grade)
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.lessonNumber - b.lessonNumber);
  }
  const hit = cachedLessonsByGrade.get(grade);
  if (hit && Date.now() - hit.ts < 45_000) return hit.docs;
  const docs = await LessonModel.find({ grade }).sort({ dayOfWeek: 1, lessonNumber: 1 }).lean();
  cachedLessonsByGrade.set(grade, { ts: Date.now(), docs });
  return docs;
}

app.get('/api/books', async (req, res) => {
  const qGrade = Number(req.query.grade);
  const validGrade = Number.isInteger(qGrade) && qGrade >= 1 && qGrade <= 11 ? qGrade : null;
  const allDocs = await getAllBookDocsFast();
  const filtered = validGrade ? allDocs.filter((b) => b.grade === validGrade) : allDocs;
  res.json({ books: filtered.map(formatBook) });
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
  if (!isMongoReady()) {
    const store = getFallbackStore();
    const base = getSeedBooksAsDocs().find((b) => b.bookId === id);
    if (!base) {
      res.status(404).json({ error: 'Учебник не найден' });
      return;
    }
    const pageOffset =
      typeof req.body.pageOffset === 'number' ? Math.trunc(req.body.pageOffset) : base.pageOffset;
    const pdfUrl =
      typeof req.body.pdfUrl === 'string' ? normalizeDirectPdfUrl(req.body.pdfUrl) : base.pdfUrl;
    const resetLocal = Boolean(req.body.resetLocal);
    store.bookOverrides[id] = {
      ...store.bookOverrides[id],
      pageOffset,
      pdfUrl,
      ...(resetLocal ? { localFile: null } : {}),
    };
    saveFallbackStore();
    const updatedDoc = getSeedBooksAsDocs().find((b) => b.bookId === id);
    res.json({ book: formatBook(updatedDoc) });
    return;
  }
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
  invalidateBooksCache();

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
  invalidateBooksCache();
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
    console.error('Offline cache error:', redactSecrets(err?.message || err));
    res.status(500).json({ error: 'Не удалось сохранить книгу офлайн' });
  }
});

// Страницы учебника как лёгкие картинки (~100 КБ): открываются мгновенно, кешируются на диске сервера
const PAGES_CACHE_DIR = path.join(path.dirname(CACHE_PDF_DIR), 'pages');
fs.mkdirSync(PAGES_CACHE_DIR, { recursive: true });
const pageInflight = new Map<string, Promise<Buffer | null>>();

async function findBookDoc(bookId: string): Promise<any | null> {
  const all = await getAllBookDocsFast();
  return all.find((b) => b.bookId === bookId) || null;
}

async function loadPageImage(grade: number, slug: string, n: number): Promise<Buffer | null> {
  const dir = path.join(PAGES_CACHE_DIR, `${grade}-${slug}`);
  const file = path.join(dir, `${n}.webp`);
  if (fs.existsSync(file)) {
    try {
      const stat = fs.statSync(file);
      if (stat.size > 120) return fs.readFileSync(file);
      fs.unlinkSync(file);
    } catch {
      // ignore
    }
  }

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
        if (buf.length < 120) continue;
        try {
          fs.mkdirSync(dir, { recursive: true });
          const tmpFile = `${file}.${process.pid}.${Date.now()}.tmp`;
          fs.writeFileSync(tmpFile, buf);
          fs.renameSync(tmpFile, file);
        } catch {
          // ignore cache write issues on serverless
        }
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
  const book = await findBookDoc(req.params.id);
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

  // На локальном сервере заранее подгружаем соседние страницы; на Vercel фоновые записи после ответа пропускаем
  if (!IS_VERCEL) {
    for (const next of [n - 1, n + 1, n + 2, n + 3, n + 4, n + 5]) {
      if (next >= 1) loadPageImage(pageRef.grade, pageRef.slug, next).catch(() => {});
    }
  }
});

// Сверхбыстрый Keep-Alive прокси с поддержкой HTTP 206 Byte-Range (на Vercel редирект на прямой CDN с CORS *, чтобы обойти лимит 4.5 МБ!)
app.all('/api/books/:id/pdf', async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).end();
    return;
  }

  const { id } = req.params;
  const book = await findBookDoc(id);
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
  if (!IS_VERCEL && fs.existsSync(cachedPath)) {
    res.setHeader('X-PDF-Source', 'offline-cache');
    res.sendFile(cachedPath);
    return;
  }

  const directUrl = normalizeDirectPdfUrl(book.pdfUrl);
  if (IS_VERCEL) {
    res.redirect(302, directUrl);
    return;
  }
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
    console.error('PDF stream error:', redactSecrets(err?.message || err));
    if (!res.headersSent) {
      res.status(502).json({ error: 'Ошибка загрузки PDF' });
    }
  }
});

async function buildScheduleResponse(
  user: SessionUser | null,
  preferredLang: SupportedLang,
  activeGrade: number
) {
  const tashkentInfo = getTashkentSmartInfo(preferredLang);
  const bookCatalogLang: 'ru' | 'uz' = preferredLang === 'uz' ? 'uz' : 'ru';

  const countMap = new Map<string, number>();
  const userCompletedSet = new Set<string>();

  const [rawLessons, allBooks] = await Promise.all([
    getGradeLessonsFast(activeGrade),
    getAllBookDocsFast(),
  ]);
  const gradeBooks = allBooks.filter((b) => b.grade === activeGrade);

  if (isMongoReady()) {
    const [completionAgg, userDocs] = await Promise.all([
      CompletionModel.aggregate([
        { $match: { weekKey: tashkentInfo.weekKey } },
        { $group: { _id: '$lessonId', cnt: { $sum: 1 } } },
      ]),
      user && mongoose.Types.ObjectId.isValid(user.id)
        ? CompletionModel.find({
            userId: new mongoose.Types.ObjectId(user.id),
            weekKey: tashkentInfo.weekKey,
          })
            .select('lessonId')
            .lean()
        : Promise.resolve([]),
    ]);
    for (const c of completionAgg) {
      countMap.set(String(c._id), c.cnt as number);
    }
    userDocs.forEach((d: any) => userCompletedSet.add(String(d.lessonId)));
  } else {
    const store = getFallbackStore();
    for (const l of rawLessons) {
      const key = `${tashkentInfo.weekKey}:${l._id}`;
      const arr = store.completions[key] || [];
      countMap.set(l._id, arr.length);
      if (user && arr.includes(user.id)) {
        userCompletedSet.add(l._id);
      }
    }
  }

  const bookById = new Map(gradeBooks.map((b) => [b.bookId, b]));

  const lessons = rawLessons.map((l) => {
    const lessonIdStr = String(l._id);
    let matchedBook = l.bookId ? bookById.get(l.bookId) : null;
    if (l.subjectKey !== 'pe' && l.bookId !== null) {
      const langSpecificBook = gradeBooks.find(
        (b) => b.subjectKey === l.subjectKey && b.language === bookCatalogLang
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
        : preferredLang === 'en'
        ? SUBJECT_NAMES_EN[l.subjectKey] || l.subjectNameRu || l.subjectNameUz
        : l.subjectNameRu || matchedBook?.subjectName || l.subjectNameUz;

    const localizedHomework = l.customHomeworkText
      ? l.customHomeworkText
      : preferredLang === 'uz'
      ? l.homeworkTextUz || l.homeworkTextRu
      : preferredLang === 'en'
      ? l.homeworkPage
        ? `Page ${l.homeworkPage} — review the topic and complete exercises`
        : 'Review class notes and complete exercises'
      : l.homeworkTextRu || l.homeworkTextUz;

    const localizedRoom = l.room
      ? l.room
      : preferredLang === 'uz' || preferredLang === 'en'
      ? (l as any).roomUz || (l as any).roomRu || ''
      : (l as any).roomRu || (l as any).roomUz || '';

    const localizedUpdatedBy =
      l.updatedBy && l.updatedBy !== 'Староста класса'
        ? l.updatedBy
        : preferredLang === 'uz'
        ? 'Sinf sardori'
        : preferredLang === 'en'
        ? 'Class Leader'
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

  return { lessons, tashkentInfo, allBooks };
}

// Единый мгновенный запрос загрузки сайта (1 HTTP-запрос вместо 3 последовательных!)
app.get('/api/bootstrap', async (req, res) => {
  let user = await getCurrentUser(req);
  if (!user && req.query.restoreGuest === '1') {
    user = await createSeamlessGuestUser(req, res);
  }
  const { clientId } = getGoogleCreds();
  const qLang = req.query.lang ? normalizeLang(String(req.query.lang)) : null;
  const preferredLang = qLang || user?.preferredLang || 'ru';
  const qGrade = Number(req.query.grade);
  const activeGrade =
    Number.isInteger(qGrade) && qGrade >= 1 && qGrade <= 11
      ? qGrade
      : user?.grade || 8;

  const { lessons, tashkentInfo, allBooks } = await buildScheduleResponse(
    user,
    preferredLang,
    activeGrade
  );

  res.json({
    user,
    googleEnabled: Boolean(clientId),
    lessons,
    tashkentInfo,
    books: allBooks.map(formatBook),
  });
});

// ==================== УМНОЕ РАСПИСАНИЕ + ПОЛНОЕ УПРАВЛЕНИЕ РАСПИСАНИЕМ ДЛЯ СТАРОСТЫ ====================
app.get('/api/schedule', async (req, res) => {
  const user = await getCurrentUser(req);
  const qLang =
    req.query.lang === 'uz' || req.query.lang === 'ru' || req.query.lang === 'en'
      ? (req.query.lang as SupportedLang)
      : null;
  const preferredLang = qLang || user?.preferredLang || 'ru';
  const qGrade = Number(req.query.grade);
  const activeGrade =
    Number.isInteger(qGrade) && qGrade >= 1 && qGrade <= 11
      ? qGrade
      : user?.grade || 8;

  const { lessons, tashkentInfo } = await buildScheduleResponse(user, preferredLang, activeGrade);
  res.json({ lessons, tashkentInfo });
});

// И Ученик, и Староста могут отмечать «Сделано» для своего личного прогресса!
app.post('/api/lessons/:id/toggle-complete', requireAuth, async (req, res) => {
  const user = (req as any).user as SessionUser;
  const lessonId = req.params.id;
  const { weekKey } = getTashkentSmartInfo(user.preferredLang);

  if (!isMongoReady()) {
    const store = getFallbackStore();
    const lesson = store.lessons.find((l) => l._id === lessonId);
    if (!lesson) {
      res.status(404).json({ error: 'Урок не найден' });
      return;
    }
    const key = `${weekKey}:${lessonId}`;
    const list = store.completions[key] || [];
    const idx = list.indexOf(user.id);
    let completed = false;
    if (idx >= 0) {
      list.splice(idx, 1);
      completed = false;
    } else {
      list.push(user.id);
      completed = true;
    }
    store.completions[key] = list;
    saveFallbackStore();
    res.json({
      lessonId,
      completed,
      completedCount: lesson.baseCompletedCount + list.length,
    });
    return;
  }

  if (!mongoose.Types.ObjectId.isValid(lessonId)) {
    res.status(400).json({ error: 'Некорректный ID урока' });
    return;
  }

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

  if (!isMongoReady()) {
    const store = getFallbackStore();
    const allBooks = getSeedBooksAsDocs();
    const existingDay = store.lessons
      .filter((l) => l.grade === lessonGrade && l.dayOfWeek === dayOfWeek)
      .sort((a, b) => b.lessonNumber - a.lessonNumber);
    const nextNumber =
      Number(req.body.lessonNumber) || (existingDay.length > 0 ? existingDay[0].lessonNumber + 1 : 1);
    const bookId = String(req.body.bookId || '');
    const chosenBook = bookId ? allBooks.find((b) => b.bookId === bookId) : null;
    const subjectKey = chosenBook?.subjectKey || String(req.body.subjectKey || 'algebra');
    const ruBook = allBooks.find((b) => b.grade === lessonGrade && b.subjectKey === subjectKey && b.language === 'ru');
    const uzBook = allBooks.find((b) => b.grade === lessonGrade && b.subjectKey === subjectKey && b.language === 'uz');
    const customSubjectName = String(req.body.subjectName || '').trim();
    const newId = `lesson-${crypto.randomUUID().slice(0, 12)}`;
    store.lessons.push({
      _id: newId,
      grade: lessonGrade,
      dayOfWeek,
      lessonNumber: nextNumber,
      startTime: String(req.body.startTime || '13:10').trim(),
      endTime: String(req.body.endTime || '13:55').trim(),
      subjectKey,
      subjectNameRu:
        user.preferredLang === 'ru' && customSubjectName
          ? customSubjectName
          : ruBook?.subjectName || customSubjectName || 'Урок',
      subjectNameUz:
        user.preferredLang === 'uz' && customSubjectName
          ? customSubjectName
          : uzBook?.subjectName || customSubjectName || 'Dars',
      room: String(req.body.room || '').trim(),
      roomRu: '',
      roomUz: '',
      bookId: chosenBook?.bookId || ruBook?.bookId || null,
      homeworkTextRu: '',
      homeworkTextUz: '',
      customHomeworkText: String(req.body.homeworkText || '').trim(),
      homeworkPage:
        req.body.homeworkPage === null || req.body.homeworkPage === ''
          ? null
          : Number.isFinite(Number(req.body.homeworkPage))
          ? Number(req.body.homeworkPage)
          : null,
      isReplaced: Boolean(req.body.isReplaced),
      replacementNote: String(req.body.replacementNote || '').trim(),
      baseCompletedCount: 0,
      updatedBy: user.name,
    });
    saveFallbackStore();
    res.json({ ok: true, id: newId });
    return;
  }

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

  invalidateLessonsCache(lessonGrade);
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
  if (!isMongoReady()) {
    const store = getFallbackStore();
    const existing = store.lessons.find((l) => l._id === lessonId);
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
    const allBooks = getSeedBooksAsDocs();
    const subjectKey = req.body.subjectKey || existing.subjectKey;
    const ruBook = allBooks.find((b) => b.grade === existing.grade && b.subjectKey === subjectKey && b.language === 'ru');
    const uzBook = allBooks.find((b) => b.grade === existing.grade && b.subjectKey === subjectKey && b.language === 'uz');
    if (typeof req.body.subjectName === 'string' && req.body.subjectName.trim()) {
      if (user.preferredLang === 'uz') existing.subjectNameUz = req.body.subjectName.trim();
      else existing.subjectNameRu = req.body.subjectName.trim();
    }
    existing.subjectKey = subjectKey;
    if (typeof req.body.room === 'string') existing.room = req.body.room.trim();
    const preferredBook = user.preferredLang === 'uz' ? uzBook : ruBook;
    existing.bookId = req.body.bookId || preferredBook?.bookId || existing.bookId;
    if (typeof req.body.homeworkText === 'string') {
      existing.customHomeworkText = req.body.homeworkText.trim();
    }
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
    saveFallbackStore();
    res.json({ ok: true });
    return;
  }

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
  invalidateLessonsCache(lessonGrade);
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
  if (!isMongoReady()) {
    const store = getFallbackStore();
    store.lessons = store.lessons.filter((l) => l._id !== lessonId);
    saveFallbackStore();
    res.json({ ok: true });
    return;
  }
  if (mongoose.Types.ObjectId.isValid(lessonId)) {
    await LessonModel.findByIdAndDelete(lessonId);
    await CompletionModel.deleteMany({ lessonId: new mongoose.Types.ObjectId(lessonId) });
  }
  invalidateLessonsCache();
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
        lang: normalizeLang(lang || user?.preferredLang),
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
    console.error('Gemini explain-crop error:', redactSecrets(err?.message || err));
    const errLang = normalizeLang(req.body?.lang || user?.preferredLang);
    const localizedErr = localizeAiError(err, errLang);
    if (wantStream) {
      if (!res.headersSent) {
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      }
      if (!res.writableEnded) {
        res.write(
          JSON.stringify({
            type: 'error',
            error: localizedErr,
          }) + '\n'
        );
        res.end();
      }
      return;
    }
    res.status(500).json({
      error: localizedErr,
    });
  }
});

// ==================== ЖИВОЙ ИИ-МАСКОТ ДОНО НА БАЗЕ GEMINI API ====================
app.post('/api/ai/mascot', async (req, res) => {
  try {
    const user = await getCurrentUser(req);
    const reqLang =
      req.body?.lang === 'uz' || req.body?.lang === 'ru' || req.body?.lang === 'en'
        ? (req.body.lang as SupportedLang)
        : null;
    const activeLang: SupportedLang = normalizeLang(reqLang || user?.preferredLang);
    const rawGrade = Number(req.body?.grade || user?.grade || 8);
    const activeGrade = Math.min(11, Math.max(1, Number.isFinite(rawGrade) ? rawGrade : 8));

    const tashkent = getTashkentSmartInfo(activeLang);
    const dayNamesRu = ['', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
    const dayNamesUz = ['', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
    const dayNamesEn = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

    const allGradeLessons = await getGradeLessonsFast(activeGrade);
    const todayLessons = allGradeLessons.filter((l) => l.dayOfWeek === tashkent.smartDay);

    const todaySubjects = todayLessons.map((l) =>
      activeLang === 'uz'
        ? l.subjectNameUz
        : activeLang === 'en'
        ? SUBJECT_NAMES_EN[l.subjectKey] || l.subjectNameRu
        : l.subjectNameRu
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
          : activeLang === 'en'
          ? dayNamesEn[tashkent.smartDay] || ''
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
    console.error('Gemini mascot error:', redactSecrets(err?.message || err));
    res.status(500).json({
      error: 'Ошибка генерации реплики маскота',
    });
  }
});

app.get('/api/ai/sessions', requireAuth, async (req, res) => {
  const user = (req as any).user as SessionUser;
  if (!isMongoReady() || !mongoose.Types.ObjectId.isValid(user.id)) {
    const store = getFallbackStore();
    const list = store.sessions
      .filter((s) => s.userId === user.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json({ sessions: list });
    return;
  }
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
  const user = (req as any).user as SessionUser;
  const title = String(req.body?.title || 'Новый диалог').slice(0, 80);
  if (!isMongoReady() || !mongoose.Types.ObjectId.isValid(user.id)) {
    const store = getFallbackStore();
    const now = new Date().toISOString();
    const session = {
      id: `sess-${crypto.randomUUID().slice(0, 12)}`,
      userId: user.id,
      title,
      createdAt: now,
      updatedAt: now,
    };
    store.sessions.push(session);
    saveFallbackStore();
    res.json({ session });
    return;
  }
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
  const user = (req as any).user as SessionUser;
  const sessionId = req.params.id;
  if (!isMongoReady() || !mongoose.Types.ObjectId.isValid(user.id)) {
    const store = getFallbackStore();
    const owned = store.sessions.find((s) => s.id === sessionId && s.userId === user.id);
    if (owned) {
      store.sessions = store.sessions.filter((s) => s.id !== sessionId);
      store.messages = store.messages.filter((m) => m.sessionId !== sessionId);
      saveFallbackStore();
    }
    res.json({ ok: true });
    return;
  }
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
  const user = (req as any).user as SessionUser;
  const sessionId = req.params.id;
  if (!isMongoReady() || !mongoose.Types.ObjectId.isValid(user.id)) {
    const store = getFallbackStore();
    const owned = store.sessions.find((s) => s.id === sessionId && s.userId === user.id);
    if (owned) {
      store.messages = store.messages.filter((m) => m.sessionId !== sessionId);
      saveFallbackStore();
    }
    res.json({ ok: true });
    return;
  }
  if (mongoose.Types.ObjectId.isValid(sessionId)) {
    const owned = await ChatSessionModel.findOne({ _id: sessionId, userId: user.id }).lean();
    if (owned) {
      await ChatMessageModel.deleteMany({ sessionId: owned._id });
    }
  }
  res.json({ ok: true });
});

// Удаление любого отдельного сообщения (как своего, так и ответа ИИ)
app.delete('/api/ai/messages/:id', requireAuth, async (req, res) => {
  const user = (req as any).user as SessionUser;
  const messageId = req.params.id;
  if (!isMongoReady() || !mongoose.Types.ObjectId.isValid(user.id)) {
    const store = getFallbackStore();
    const msg = store.messages.find((m) => m.id === messageId);
    if (msg) {
      const owned = store.sessions.find((s) => s.id === msg.sessionId && s.userId === user.id);
      if (!owned) {
        res.status(403).json({ error: 'Нет доступа к удалению этого сообщения' });
        return;
      }
      store.messages = store.messages.filter((m) => m.id !== messageId);
      saveFallbackStore();
    }
    res.json({ ok: true });
    return;
  }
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
  const user = (req as any).user as SessionUser;
  const sessionId = req.params.id;
  if (!isMongoReady() || !mongoose.Types.ObjectId.isValid(user.id)) {
    const store = getFallbackStore();
    const session = store.sessions.find((s) => s.id === sessionId && s.userId === user.id);
    if (!session) {
      res.status(404).json({ error: 'Диалог не найден' });
      return;
    }
    const msgs = store.messages.filter((m) => m.sessionId === sessionId);
    res.json({ messages: msgs });
    return;
  }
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

    const userLang: SupportedLang = normalizeLang(req.body?.lang || user?.preferredLang);
    const activeGrade = Math.min(11, Math.max(1, Number(req.body?.grade || user?.grade || 8)));
    const tashkent = getTashkentSmartInfo(userLang);
    const allGradeLessons = await getGradeLessonsFast(activeGrade);
    const smartLessons = allGradeLessons.filter((l) => l.dayOfWeek === tashkent.smartDay);

    const dayNamesRu = ['', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
    const dayNamesUz = ['', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
    const dayNamesEn = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const scheduleContext = smartLessons
      .map((l) => {
        const hw = l.customHomeworkText || (userLang === 'uz' ? l.homeworkTextUz : l.homeworkTextRu);
        const subj =
          userLang === 'uz'
            ? l.subjectNameUz
            : userLang === 'en'
            ? SUBJECT_NAMES_EN[l.subjectKey] || l.subjectNameRu
            : l.subjectNameRu;
        const teacher =
          l.room || (userLang === 'uz' || userLang === 'en' ? (l as any).roomUz || '' : (l as any).roomRu || '');
        if (userLang === 'uz') {
          return `${l.lessonNumber}) ${subj}${teacher ? ` (${teacher})` : ''} — Vazifa: ${
            hw || 'yozilmagan'
          }${l.homeworkPage ? ` [${l.homeworkPage}-bet]` : ''}`;
        }
        if (userLang === 'en') {
          return `${l.lessonNumber}) ${subj}${teacher ? ` (${teacher})` : ''} — HW: ${
            l.homeworkPage ? `Page ${l.homeworkPage}` : hw || 'none'
          }`;
        }
        return `${l.lessonNumber}) ${subj}${teacher ? ` (${teacher})` : ''} — ДЗ: ${
          hw || 'без записи'
        }${l.homeworkPage ? ` [стр. ${l.homeworkPage}]` : ''}`;
      })
      .join('\n');
    const fullScheduleBlock =
      userLang === 'uz'
        ? `Jadval bo‘yicha kun (${dayNamesUz[tashkent.smartDay] || ''}, ${tashkent.currentTimeFormatted}):\n${scheduleContext}`
        : userLang === 'en'
        ? `Smart schedule day (${dayNamesEn[tashkent.smartDay] || ''}, ${tashkent.currentTimeFormatted}):\n${scheduleContext}`
        : `День по умному расписанию (${dayNamesRu[tashkent.smartDay] || ''}, ${tashkent.currentTimeFormatted}):\n${scheduleContext}`;

    const defaultPhotoTitle =
      userLang === 'uz' ? 'Daftar rasmi' : userLang === 'en' ? 'Notebook Photo' : 'Фото тетради';
    let sessionMeta: { id: string; title: string; createdAt: any; updatedAt: any };
    let history: Array<{ role: 'user' | 'assistant'; content: string; imageData: string | null }> = [];
    let formattedUserMsg: {
      id: string;
      sessionId: string;
      role: 'user';
      content: string;
      imageData: string | null;
      createdAt: any;
    };
    let sessionDoc: any = null;

    if (isMongoReady() && mongoose.Types.ObjectId.isValid(user.id)) {
      sessionDoc =
        sessionId && mongoose.Types.ObjectId.isValid(sessionId)
          ? await ChatSessionModel.findOne({ _id: sessionId, userId: user.id })
          : null;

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

      history = prevDocs.map((d) => ({
        role: d.role as 'user' | 'assistant',
        content: d.content as string,
        imageData: (d.imageData || null) as string | null,
      }));
      if (history.length === 0 && Array.isArray(req.body?.clientHistory)) {
        history = req.body.clientHistory
          .filter((item: any) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string')
          .slice(-10)
          .map((item: any) => ({
            role: item.role as 'user' | 'assistant',
            content: String(item.content).slice(0, 1500),
            imageData: null,
          }));
      }

      const userMsgDoc = await ChatMessageModel.create({
        sessionId: sessionDoc._id,
        role: 'user',
        content: cleanText || (userLang === 'uz' ? '📷 Daftar rasmi' : '📷 Фото тетради'),
        imageData: imageBase64 || null,
      });

      sessionMeta = {
        id: String(sessionDoc._id),
        title: sessionDoc.title,
        createdAt: sessionDoc.createdAt,
        updatedAt: sessionDoc.updatedAt,
      };

      formattedUserMsg = {
        id: String(userMsgDoc._id),
        sessionId: String(sessionDoc._id),
        role: 'user' as const,
        content: userMsgDoc.content,
        imageData: userMsgDoc.imageData || null,
        createdAt: userMsgDoc.createdAt,
      };
    } else {
      const store = getFallbackStore();
      let fbSession = sessionId
        ? store.sessions.find((s) => s.id === sessionId && s.userId === user.id)
        : undefined;
      const nowIso = new Date().toISOString();
      if (!fbSession) {
        fbSession = {
          id: sessionId && String(sessionId).startsWith('sess-') ? String(sessionId) : `sess-${crypto.randomUUID().slice(0, 12)}`,
          userId: user.id,
          title: (cleanText || defaultPhotoTitle).slice(0, 60),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        store.sessions.push(fbSession);
      } else if (
        (fbSession.title === 'Новый диалог' || fbSession.title === 'Yangi suhbat') &&
        cleanText
      ) {
        fbSession.title = cleanText.slice(0, 60);
      }
      history = store.messages
        .filter((m) => m.sessionId === fbSession!.id)
        .map((m) => ({
          role: m.role,
          content: m.content,
          imageData: m.imageData,
        }));
      if (history.length === 0 && Array.isArray(req.body?.clientHistory)) {
        history = req.body.clientHistory
          .filter((item: any) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string')
          .slice(-10)
          .map((item: any) => ({
            role: item.role as 'user' | 'assistant',
            content: String(item.content).slice(0, 1500),
            imageData: null,
          }));
      }
      formattedUserMsg = {
        id: `msg-${crypto.randomUUID().slice(0, 12)}`,
        sessionId: fbSession.id,
        role: 'user' as const,
        content: cleanText || (userLang === 'uz' ? '📷 Daftar rasmi' : '📷 Фото тетради'),
        imageData: imageBase64 || null,
        createdAt: nowIso,
      };
      store.messages.push({ ...formattedUserMsg, quiz: null });
      saveFallbackStore();
      sessionMeta = { ...fbSession };
    }

    if (wantStream) {
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
      res.write(
        JSON.stringify({
          type: 'meta',
          session: sessionMeta,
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

    let assistantMsgOut: any;
    if (sessionDoc) {
      const aiMsgDoc = await ChatMessageModel.create({
        sessionId: sessionDoc._id,
        role: 'assistant',
        content: aiResult.content,
        quiz: aiResult.quiz || null,
      });
      sessionDoc.updatedAt = new Date();
      await sessionDoc.save();
      sessionMeta.updatedAt = sessionDoc.updatedAt;
      assistantMsgOut = {
        id: String(aiMsgDoc._id),
        sessionId: String(sessionDoc._id),
        role: 'assistant' as const,
        content: aiMsgDoc.content,
        quiz: (aiMsgDoc as any).quiz || null,
        createdAt: aiMsgDoc.createdAt,
      };
    } else {
      const store = getFallbackStore();
      const nowIso = new Date().toISOString();
      assistantMsgOut = {
        id: `msg-${crypto.randomUUID().slice(0, 12)}`,
        sessionId: sessionMeta.id,
        role: 'assistant' as const,
        content: aiResult.content,
        imageData: null,
        quiz: aiResult.quiz || null,
        createdAt: nowIso,
      };
      store.messages.push(assistantMsgOut);
      const fbSession = store.sessions.find((s) => s.id === sessionMeta.id);
      if (fbSession) {
        fbSession.updatedAt = nowIso;
        sessionMeta.updatedAt = nowIso;
      }
      saveFallbackStore();
    }

    const payload = {
      session: sessionMeta,
      userMessage: formattedUserMsg,
      assistantMessage: assistantMsgOut,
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
    console.error('Gemini chat error:', redactSecrets(err?.message || err));
    const errLang = normalizeLang(req.body?.lang || user?.preferredLang);
    const localizedErr = localizeAiError(err, errLang);
    if (wantStream) {
      if (!res.headersSent) {
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      }
      if (!res.writableEnded) {
        res.write(
          JSON.stringify({
            type: 'error',
            error: localizedErr,
          }) + '\n'
        );
        res.end();
      }
      return;
    }
    res.status(500).json({
      error: localizedErr,
    });
  }
});

// Любой неизвестный /api-маршрут отвечает JSON, а не HTML-страницей
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API-маршрут не найден' });
});

// Глобальный перехватчик ошибок Express: никогда не отдаёт стек-трейсы, пути файлов или переменные окружения
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled request error:', redactSecrets(err?.message || err));
  if (!res.headersSent) {
    res.status(err?.status === 413 ? 413 : 400).json({
      error: err?.status === 413 ? 'Слишком большой размер запроса' : 'Некорректный запрос',
    });
  }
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
    app.use(express.static(distPath, { dotfiles: 'deny', index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, () => {
    console.log(`🚀 Портал Sinfdosh (1–11 классы • 2026) запущен на порту ${PORT}`);
  });
}

// На Vercel сервер запускает платформа (api/index.ts), локально — слушаем порт
if (!IS_VERCEL) {
  startServer();
}
