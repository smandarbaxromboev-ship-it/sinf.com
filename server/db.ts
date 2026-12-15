import mongoose, { Schema, InferSchemaType } from 'mongoose';
import fs from 'node:fs';
import path from 'node:path';
import { SEED_BOOKS, SEED_SCHEDULE } from './seedData.js';

// На Vercel файловая система только для чтения, писать можно лишь в /tmp
export const IS_VERCEL = Boolean(process.env.VERCEL);
const BASE_DIR = IS_VERCEL ? '/tmp/sinfdosh' : process.cwd();

export const DATA_DIR = path.resolve(BASE_DIR, 'data');
export const MONGO_LOCAL_PATH = path.join(DATA_DIR, 'mongodb');
export const UPLOADS_DIR = path.resolve(BASE_DIR, 'uploads');
export const BOOKS_UPLOAD_DIR = path.join(UPLOADS_DIR, 'books');
export const CACHE_PDF_DIR = path.join(UPLOADS_DIR, 'cache');

for (const dir of [DATA_DIR, MONGO_LOCAL_PATH, UPLOADS_DIR, BOOKS_UPLOAD_DIR, CACHE_PDF_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// Очистка временных и устаревших кеш-файлов PDF (гарантирует отсутствие старых книг 2019 г. в кеше)
function cleanStalePdfCache() {
  const seedUrlMap = new Map(SEED_BOOKS.map((b) => [b.id, b.pdfUrl]));
  for (const file of fs.readdirSync(CACHE_PDF_DIR)) {
    if (file.startsWith('preview-') || file.endsWith('.tmp')) {
      try {
        fs.unlinkSync(path.join(CACHE_PDF_DIR, file));
      } catch {
        // ignore
      }
      continue;
    }
    if (file.endsWith('.pdf')) {
      const bookId = file.slice(0, -4);
      const expectedUrl = seedUrlMap.get(bookId);
      const urlMetaPath = path.join(CACHE_PDF_DIR, `${bookId}.url`);
      const cachedUrl = fs.existsSync(urlMetaPath)
        ? fs.readFileSync(urlMetaPath, 'utf8').trim()
        : '';
      // Если книга удалена или у неё обновился URL (нет совпадающего .url маркера) — удаляем старый PDF
      if (!expectedUrl || cachedUrl !== expectedUrl) {
        try {
          fs.unlinkSync(path.join(CACHE_PDF_DIR, file));
          if (fs.existsSync(urlMetaPath)) fs.unlinkSync(urlMetaPath);
        } catch {
          // ignore
        }
      }
    }
  }
}

cleanStalePdfCache();

// ==================== MONGOOSE SCHEMAS & MODELS ====================

const userSchema = new Schema(
  {
    googleId: { type: String, required: true, unique: true, index: true },
    username: { type: String, default: '', index: true },
    passwordHash: { type: String, default: '' },
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, index: true },
    avatarUrl: { type: String, default: '' },
    role: { type: String, enum: ['student', 'starosta'], default: 'student' },
    grade: { type: Number, min: 1, max: 11, default: 8 },
    isOwner: { type: Boolean, default: true },
    preferredLang: { type: String, enum: ['ru', 'uz', 'en'], default: 'ru' },
  },
  { timestamps: true }
);

const bookSchema = new Schema(
  {
    bookId: { type: String, required: true, unique: true, index: true },
    grade: { type: Number, min: 1, max: 11, default: 8, index: true },
    year: { type: Number, default: 2025 },
    subjectKey: { type: String, required: true, index: true },
    subjectName: { type: String, required: true },
    subjectNameRu: { type: String, default: '' },
    subjectNameUz: { type: String, default: '' },
    title: { type: String, required: true },
    authors: { type: String, default: '' },
    language: { type: String, enum: ['ru', 'uz'], default: 'ru', index: true },
    pdfUrl: { type: String, default: '' },
    coverUrl: { type: String, default: '' },
    hasWebpPages: { type: Boolean, default: true },
    localFile: { type: String, default: null },
    portalSource: { type: String, default: '' },
    pageOffset: { type: Number, default: 0 },
    totalPages: { type: Number, default: 200 },
    color: { type: String, default: '#4f46e5' },
    isNewGeneration: { type: Boolean, default: false },
    editionBadge: { type: String, default: '' },
  },
  { timestamps: true }
);

const lessonSchema = new Schema(
  {
    grade: { type: Number, min: 1, max: 11, default: 8, index: true },
    dayOfWeek: { type: Number, required: true, min: 1, max: 6, index: true },
    lessonNumber: { type: Number, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    subjectKey: { type: String, required: true },
    subjectNameRu: { type: String, required: true },
    subjectNameUz: { type: String, required: true },
    room: { type: String, default: '' },
    roomRu: { type: String, default: '' },
    roomUz: { type: String, default: '' },
    bookId: { type: String, default: null },
    homeworkTextRu: { type: String, default: '' },
    homeworkTextUz: { type: String, default: '' },
    customHomeworkText: { type: String, default: '' },
    homeworkPage: { type: Number, default: null },
    isReplaced: { type: Boolean, default: false },
    replacementNote: { type: String, default: '' },
    baseCompletedCount: { type: Number, default: 12 },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true }
);
lessonSchema.index({ grade: 1, dayOfWeek: 1, lessonNumber: 1 });

const completionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    lessonId: { type: Schema.Types.ObjectId, ref: 'Lesson', required: true, index: true },
    weekKey: { type: String, required: true, index: true },
  },
  { timestamps: true }
);
completionSchema.index({ userId: 1, lessonId: 1, weekKey: 1 }, { unique: true });

const chatSessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, default: 'Новый диалог' },
  },
  { timestamps: true }
);

const chatMessageSchema = new Schema(
  {
    sessionId: { type: Schema.Types.ObjectId, ref: 'ChatSession', required: true, index: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
    imageData: { type: String, default: null },
    quiz: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

export type UserDoc = InferSchemaType<typeof userSchema> & { _id: mongoose.Types.ObjectId };
export type BookDoc = InferSchemaType<typeof bookSchema> & { _id: mongoose.Types.ObjectId };
export type LessonDoc = InferSchemaType<typeof lessonSchema> & { _id: mongoose.Types.ObjectId };

export const UserModel = mongoose.models.User || mongoose.model('User', userSchema);
export const BookModel = mongoose.models.Book || mongoose.model('Book', bookSchema);
export const LessonModel = mongoose.models.Lesson || mongoose.model('Lesson', lessonSchema);
export const CompletionModel =
  mongoose.models.Completion || mongoose.model('Completion', completionSchema);
export const ChatSessionModel =
  mongoose.models.ChatSession || mongoose.model('ChatSession', chatSessionSchema);
export const ChatMessageModel =
  mongoose.models.ChatMessage || mongoose.model('ChatMessage', chatMessageSchema);

// ==================== АВТОНОМНОЕ ХРАНИЛИЩЕ (ДЛЯ VERCEL БЕЗ MONGODB_URI) ====================

export interface FallbackUser {
  id: string;
  googleId: string;
  username: string;
  passwordHash: string;
  name: string;
  email: string;
  avatarUrl: string;
  role: 'student' | 'starosta';
  grade: number;
  isOwner: boolean;
  preferredLang: 'ru' | 'uz' | 'en';
}

export interface FallbackLesson {
  _id: string;
  grade: number;
  dayOfWeek: number;
  lessonNumber: number;
  startTime: string;
  endTime: string;
  subjectKey: string;
  subjectNameRu: string;
  subjectNameUz: string;
  room: string;
  roomRu: string;
  roomUz: string;
  bookId: string | null;
  homeworkTextRu: string;
  homeworkTextUz: string;
  customHomeworkText: string;
  homeworkPage: number | null;
  isReplaced: boolean;
  replacementNote: string;
  baseCompletedCount: number;
  updatedBy: string;
}

export interface FallbackStoreData {
  users: FallbackUser[];
  bookOverrides: Record<string, { pageOffset?: number; pdfUrl?: string; localFile?: string | null }>;
  lessons: FallbackLesson[];
  completions: Record<string, string[]>;
  sessions: Array<{ id: string; userId: string; title: string; createdAt: string; updatedAt: string }>;
  messages: Array<{
    id: string;
    sessionId: string;
    role: 'user' | 'assistant';
    content: string;
    imageData: string | null;
    quiz: any;
    createdAt: string;
  }>;
}

const FALLBACK_FILE = path.join(DATA_DIR, 'fallback-store.json');
let fallbackCache: FallbackStoreData | null = null;
let usingFallbackMode = false;

export function isMongoReady(): boolean {
  return !usingFallbackMode && mongoose.connection.readyState === 1;
}

export function getFallbackStore(): FallbackStoreData {
  if (fallbackCache) return fallbackCache;
  if (fs.existsSync(FALLBACK_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(FALLBACK_FILE, 'utf8'));
      if (parsed && Array.isArray(parsed.lessons) && parsed.lessons.length > 0) {
        fallbackCache = parsed;
        return fallbackCache!;
      }
    } catch {
      // ignore corrupted /tmp file
    }
  }
  fallbackCache = {
    users: [],
    bookOverrides: {},
    lessons: SEED_SCHEDULE.map((l, idx) => ({
      _id: `seed-${l.grade}-${l.dayOfWeek}-${l.lessonNumber}-${idx}`,
      grade: l.grade,
      dayOfWeek: l.dayOfWeek,
      lessonNumber: l.lessonNumber,
      startTime: l.startTime,
      endTime: l.endTime,
      subjectKey: l.subjectKey,
      subjectNameRu: l.subjectNameRu,
      subjectNameUz: l.subjectNameUz,
      room: '',
      roomRu: l.roomRu,
      roomUz: l.roomUz,
      bookId: l.bookId,
      homeworkTextRu: l.homeworkTextRu,
      homeworkTextUz: l.homeworkTextUz,
      customHomeworkText: '',
      homeworkPage: l.homeworkPage,
      isReplaced: false,
      replacementNote: '',
      baseCompletedCount: l.baseCompletedCount,
      updatedBy: '',
    })),
    completions: {},
    sessions: [],
    messages: [],
  };
  saveFallbackStore();
  return fallbackCache;
}

export function saveFallbackStore(): void {
  if (!fallbackCache) return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(FALLBACK_FILE, JSON.stringify(fallbackCache), 'utf8');
  } catch {
    // ignore read-only fs errors
  }
}

export function getSeedBooksAsDocs(): any[] {
  const store = getFallbackStore();
  return SEED_BOOKS.map((b) => {
    const ov = store.bookOverrides[b.id];
    return {
      bookId: b.id,
      grade: b.grade,
      year: b.year,
      subjectKey: b.subjectKey,
      subjectName: b.subjectName,
      subjectNameRu: b.subjectNameRu,
      subjectNameUz: b.subjectNameUz,
      title: b.title,
      authors: b.authors,
      language: b.language,
      pdfUrl: ov?.pdfUrl ?? b.pdfUrl,
      coverUrl: b.coverUrl,
      hasWebpPages: b.hasWebpPages,
      localFile: ov?.localFile !== undefined ? ov.localFile : null,
      portalSource: b.portalSource,
      pageOffset: ov?.pageOffset ?? b.pageOffset,
      totalPages: b.totalPages,
      color: b.color,
      isNewGeneration: b.isNewGeneration,
      editionBadge: b.editionBadge,
    };
  });
}

// ==================== ПОДКЛЮЧЕНИЕ К MONGODB И СИНХРОНИЗАЦИЯ ОРИГИНАЛЬНЫХ КНИГ ====================

let connectPromise: Promise<void> | null = null;

// Идемпотентное подключение: безопасно вызывать на каждый запрос (serverless) и при старте
export function connectMongoDB(): Promise<void> {
  if (usingFallbackMode) return Promise.resolve();
  if (mongoose.connection.readyState === 1 && connectPromise) return connectPromise;
  if (!connectPromise) {
    connectPromise = connectMongoDBInternal().catch((err) => {
      connectPromise = null;
      throw err;
    });
  }
  return connectPromise;
}

async function connectMongoDBInternal(): Promise<void> {
  const rawEnvUri = (process.env.MONGODB_URI || '').trim();
  const isEnvLocal =
    !rawEnvUri || rawEnvUri.includes('127.0.0.1:27017') || rawEnvUri.includes('localhost:27017');

  // На Vercel без внешней облачной базы работаем автономно (0 настроек, никаких ошибок 503!)
  if (IS_VERCEL && isEnvLocal) {
    usingFallbackMode = true;
    getFallbackStore();
    console.log('⚡ Vercel: активен автономный режим хранения без настройки MongoDB Atlas');
    return;
  }

  const configuredUri = rawEnvUri || 'mongodb://127.0.0.1:27017/sinf8';

  try {
    await mongoose.connect(configuredUri, {
      serverSelectionTimeoutMS: 4000,
    });
    console.log(`🍃 Подключено к MongoDB: ${configuredUri.replace(/:([^@/]+)@/, ':***@')}`);
  } catch (err: any) {
    if (!isEnvLocal || IS_VERCEL) {
      console.warn(
        '⚠️ Внешний MONGODB_URI недоступен, переключаемся на автономное хранилище:',
        err?.message || err
      );
      usingFallbackMode = true;
      getFallbackStore();
      return;
    }

    console.log(
      '⚠️ Локальная служба mongod на 27017 не запущена — запускаем встроенный сервер MongoDB (./data/mongodb)...'
    );
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    let mongod: InstanceType<typeof MongoMemoryServer>;
    try {
      mongod = await MongoMemoryServer.create({
        instance: {
          port: 27017,
          dbPath: MONGO_LOCAL_PATH,
          storageEngine: 'wiredTiger',
        },
      });
    } catch {
      mongod = await MongoMemoryServer.create({
        instance: {
          dbPath: MONGO_LOCAL_PATH,
          storageEngine: 'wiredTiger',
        },
      });
    }
    const fallbackUri = mongod.getUri('sinf8');
    await mongoose.connect(fallbackUri);
    console.log(`🍃 Встроенный сервер MongoDB активен: ${fallbackUri}`);
  }

  await seedMongoDatabaseIfNeeded();
}

export async function seedMongoDatabaseIfNeeded(): Promise<void> {
  // Мгновенная проверка (<40 мс): если база уже заполнена всеми 406 книгами и расписанием 1–11 кл.,
  // не блокируем старт сервера тяжёлым bulkWrite по сети!
  try {
    const [existingBooksCount, existingLessonsCount] = await Promise.all([
      BookModel.estimatedDocumentCount(),
      LessonModel.estimatedDocumentCount(),
    ]);
    if (existingBooksCount === SEED_BOOKS.length && existingLessonsCount >= 330) {
      // Проверяем лишь одну запись на обновлённый формат 2026–2027
      const sample = await BookModel.findOne({ bookId: SEED_BOOKS[0].id })
        .select('editionBadge')
        .lean();
      if (sample?.editionBadge === '2026–2027') {
        console.log(`⚡ Каталог уже синхронизирован (${existingBooksCount} книг, ${existingLessonsCount} уроков)`);
        return;
      }
    }
  } catch {
    // продолжаем полную синхронизацию
  }

  const validBookIds = SEED_BOOKS.map((b) => b.id);

  // Полностью удаляем старые, отменённые и ненужные книги (Физкультура 2017, ИНН, немецкий, французский, экономика и т.д.)
  await BookModel.deleteMany({
    bookId: { $nin: validBookIds },
    localFile: null,
  });

  // Быстрая синхронизация всех 406 проверенных учебников 1–11 классов (bulkWrite за ~50 мс)
  await BookModel.bulkWrite(
    SEED_BOOKS.map((b) => ({
      updateOne: {
        filter: { bookId: b.id },
        update: {
          $set: {
            grade: b.grade,
            year: b.year,
            subjectKey: b.subjectKey,
            subjectName: b.subjectName,
            subjectNameRu: b.subjectNameRu,
            subjectNameUz: b.subjectNameUz,
            title: b.title,
            authors: b.authors,
            language: b.language,
            coverUrl: b.coverUrl,
            hasWebpPages: b.hasWebpPages,
            portalSource: b.portalSource,
            totalPages: b.totalPages,
            color: b.color,
            isNewGeneration: b.isNewGeneration,
            editionBadge: b.editionBadge,
            pdfUrl: b.pdfUrl,
          },
          $setOnInsert: {
            bookId: b.id,
            pageOffset: b.pageOffset,
            localFile: null,
          },
        },
        upsert: true,
      },
    }))
  );

  await UserModel.updateMany({ grade: { $exists: false } }, { $set: { grade: 8 } });
  await LessonModel.updateMany({ grade: { $exists: false } }, { $set: { grade: 8 } });

  // Удаляем старый уникальный индекс от версии только для 8 класса (dayOfWeek_1_lessonNumber_1),
  // который мешал созданию уроков для остальных 1–11 классов (E11000 duplicate key error)
  try {
    await LessonModel.collection.dropIndex('dayOfWeek_1_lessonNumber_1');
    console.log('🧹 Удалён устаревший индекс dayOfWeek_1_lessonNumber_1');
  } catch {
    // индекса уже нет — всё ок
  }
  await LessonModel.syncIndexes().catch(() => {});

  // Починка ссылок на удалённые книги в существующем расписании
  await LessonModel.updateMany(
    { bookId: { $in: ['ru-literature-1-8', 'ru-literature-2-8'] } },
    { $set: { bookId: 'ru-literature-8', subjectKey: 'literature' } }
  );
  await LessonModel.updateMany(
    { bookId: 'ru-future-hour-8' },
    { $set: { bookId: 'ru-tarbiya-8', subjectKey: 'tarbiya' } }
  );
  await LessonModel.updateMany(
    { bookId: { $in: ['ru-pe-8', 'uz-pe-8'] } },
    { $set: { bookId: null, homeworkPage: null } }
  );

  // Загружаем расписание для каждого из 1–11 классов, если для данного класса ещё нет уроков в MongoDB
  for (let g = 1; g <= 11; g++) {
    const countForGrade = await LessonModel.countDocuments({ grade: g });
    const gradeSeeds = SEED_SCHEDULE.filter((l) => l.grade === g);
    if (countForGrade === 0 && gradeSeeds.length > 0) {
      await LessonModel.insertMany(
        gradeSeeds.map((l) => ({
          grade: l.grade,
          dayOfWeek: l.dayOfWeek,
          lessonNumber: l.lessonNumber,
          startTime: l.startTime,
          endTime: l.endTime,
          subjectKey: l.subjectKey,
          subjectNameRu: l.subjectNameRu,
          subjectNameUz: l.subjectNameUz,
          room: '',
          roomRu: l.roomRu,
          roomUz: l.roomUz,
          bookId: l.bookId,
          homeworkTextRu: l.homeworkTextRu,
          homeworkTextUz: l.homeworkTextUz,
          customHomeworkText: '',
          homeworkPage: l.homeworkPage,
          isReplaced: false,
          replacementNote: '',
          baseCompletedCount: l.baseCompletedCount,
        }))
      );
    }
  }
  console.log(`📚 Каталог 1–11 классов синхронизирован (${SEED_BOOKS.length} проверенных книг)`);
}
