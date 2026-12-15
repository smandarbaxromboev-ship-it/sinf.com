export type UserRole = 'student' | 'starosta';

export type AiTutorMode =
  | 'step_by_step'
  | 'check_notebook'
  | 'eli5'
  | 'bsb_chsb_quiz'
  | 'uzbek_tutor'
  | 'code_python';

export type AppLang = 'ru' | 'uz' | 'en';

export interface User {
  id: string;
  googleId: string;
  name: string;
  email: string;
  avatarUrl: string;
  role: UserRole;
  grade: number;
  isOwner: boolean;
  preferredLang: AppLang;
}

export interface Book {
  id: string;
  grade: number;
  year?: number;
  subjectKey: string;
  subjectName: string;
  subjectNameRu?: string;
  subjectNameUz?: string;
  title: string;
  authors: string;
  language: 'ru' | 'uz';
  pdfUrl: string;
  coverUrl?: string;
  localFile: string | null;
  portalSource: string;
  pageOffset: number;
  totalPages: number;
  color: string;
  isNewGeneration?: boolean;
  editionBadge?: string;
  pagesMode?: 'images' | 'pdf';
}

export interface Lesson {
  id: string;
  dayOfWeek: number;
  lessonNumber: number;
  startTime: string;
  endTime: string;
  subjectKey: string;
  subjectName: string;
  room: string;
  bookId: string | null;
  homeworkText: string;
  homeworkPage: number | null;
  isReplaced: boolean;
  replacementNote: string;
  completed: boolean;
  completedCount: number;
  updatedBy: string;
  book?: {
    id: string;
    title: string;
    pageOffset: number;
    language: 'ru' | 'uz';
    color: string;
    pdfUrl?: string;
    localFile?: string | null;
  } | null;
}

export interface TashkentInfo {
  currentTimeFormatted: string;
  tashkentWeekday: number;
  smartDay: number;
  smartLabel: string;
  weekKey: string;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant';
  content: string;
  imageData?: string | null;
  quiz?: QuizQuestion[] | null;
  createdAt: string;
}
