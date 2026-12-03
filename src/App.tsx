import React, { useEffect, useState, useCallback } from 'react';
import { AiTutorMode, Book, Lesson, TashkentInfo, User, UserRole } from './types';
import { UI_TEXT } from './i18n';
import { LoginScreen } from './components/LoginScreen';
import { ScheduleView } from './components/ScheduleView';
import { BooksCatalog } from './components/BooksCatalog';
import { PdfReaderModal } from './components/PdfReaderModal';
import { UniversalAiChat } from './components/UniversalAiChat';
import { BrandLogo } from './components/BrandLogo';
import {
  CalendarDays,
  BookOpen,
  Sparkles,
  ShieldCheck,
  GraduationCap,
  LogOut,
  Loader2,
  Moon,
  Sun,
} from 'lucide-react';

type ActiveTab = 'schedule' | 'books' | 'ai';

export function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('sinf8_theme') === 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('sinf8_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const [guestLang, setGuestLang] = useState<'ru' | 'uz'>(() => {
    if (typeof window === 'undefined') return 'ru';
    return localStorage.getItem('sinf8_lang') === 'uz' ? 'uz' : 'ru';
  });
  const [guestGrade, setGuestGrade] = useState<number>(() => {
    if (typeof window === 'undefined') return 8;
    const saved = Number(localStorage.getItem('sinf8_grade'));
    return Number.isInteger(saved) && saved >= 1 && saved <= 11 ? saved : 8;
  });

  const [user, setUser] = useState<User | null>(null);
  const [googleClientId, setGoogleClientId] = useState<string>(
    '621738199730-nf6ljqm51m0doo4c30ino66u664asb9t.apps.googleusercontent.com'
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [bootLoading, setBootLoading] = useState<boolean>(true);

  const [activeTab, setActiveTab] = useState<ActiveTab>('schedule');
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [tashkentInfo, setTashkentInfo] = useState<TashkentInfo | null>(null);
  const [selectedDay, setSelectedDay] = useState<number>(1);
  const [dayInitialized, setDayInitialized] = useState<boolean>(false);
  const [books, setBooks] = useState<Book[]>([]);

  const [readerState, setReaderState] = useState<{
    book: Book;
    targetPage: number;
    lessonId: string | null;
  } | null>(null);

  const [floatingAiOpen, setFloatingAiOpen] = useState<boolean>(false);
  const [aiPromptRequest, setAiPromptRequest] = useState<{
    id: number;
    prompt: string;
    mode?: AiTutorMode;
  } | null>(null);

  const fetchAllData = useCallback(
    async (langOverride?: 'ru' | 'uz', gradeOverride?: number) => {
      const qs = new URLSearchParams();
      if (langOverride) qs.set('lang', langOverride);
      if (gradeOverride) qs.set('grade', String(gradeOverride));
      const queryStr = qs.toString() ? `?${qs.toString()}` : '';

      const [schedRes, booksRes] = await Promise.all([
        fetch(`/api/schedule${queryStr}`),
        fetch('/api/books'),
      ]);
      if (schedRes.ok) {
        const schedData = await schedRes.json();
        setLessons(schedData.lessons || []);
        setTashkentInfo(schedData.tashkentInfo || null);
        if (!dayInitialized && schedData.tashkentInfo?.smartDay) {
          setSelectedDay(schedData.tashkentInfo.smartDay);
          setDayInitialized(true);
        }
      }
      if (booksRes.ok) {
        const booksData = await booksRes.json();
        setBooks(booksData.books || []);
      }
    },
    [dayInitialized]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get('auth_error');
    if (err) {
      setAuthError(err);
      window.history.replaceState({}, '', '/');
    }

    fetch('/api/auth/me')
      .then((r) => r.json())
      .then(async (data) => {
        if (data.googleClientId) setGoogleClientId(data.googleClientId);
        if (data.user) {
          setUser(data.user);
          localStorage.setItem('sinf8_lang', data.user.preferredLang || 'ru');
          localStorage.setItem('sinf8_grade', String(data.user.grade || 8));
          await fetchAllData(data.user.preferredLang, data.user.grade || 8);
        }
      })
      .finally(() => setBootLoading(false));
  }, [fetchAllData]);

  const handleSwitchRole = async (nextRole: UserRole) => {
    if (!user) return;
    const res = await fetch('/api/auth/role', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: nextRole }),
    });
    if (res.ok) {
      const data = await res.json();
      setUser(data.user);
    }
  };

  const handleSwitchLang = async (preferredLang: 'ru' | 'uz') => {
    localStorage.setItem('sinf8_lang', preferredLang);
    setGuestLang(preferredLang);
    if (!user) return;
    const res = await fetch('/api/auth/lang', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preferredLang }),
    });
    if (res.ok) {
      const data = await res.json();
      setUser(data.user);
      await fetchAllData(preferredLang, data.user.grade || user.grade || 8);
    }
  };

  const handleSwitchGrade = async (nextGrade: number) => {
    localStorage.setItem('sinf8_grade', String(nextGrade));
    setGuestGrade(nextGrade);
    if (!user) return;
    const res = await fetch('/api/auth/grade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grade: nextGrade }),
    });
    if (res.ok) {
      const data = await res.json();
      setUser(data.user);
      await fetchAllData(user.preferredLang, nextGrade);
    }
  };

  const activeDocLang = user?.preferredLang || guestLang;
  useEffect(() => {
    document.documentElement.lang = activeDocLang;
    document.title = `Sinfdosh • ${UI_TEXT[activeDocLang].portalSubtitle}`;
  }, [activeDocLang]);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
  };

  const handleToggleComplete = async (lessonId: string) => {
    const res = await fetch(`/api/lessons/${lessonId}/toggle-complete`, {
      method: 'POST',
    });
    if (!res.ok) return;
    const data = await res.json();
    setLessons((prev) =>
      prev.map((l) =>
        l.id === lessonId
          ? { ...l, completed: data.completed, completedCount: data.completedCount }
          : l
      )
    );
  };

  const handleSaveLessonEdit = async (
    lessonId: string | null,
    payload: {
      dayOfWeek: number;
      lessonNumber: number;
      startTime: string;
      endTime: string;
      subjectName: string;
      subjectKey: string;
      room: string;
      bookId?: string | null;
      homeworkPage: number | null;
      homeworkText: string;
      isReplaced: boolean;
      replacementNote: string;
    }
  ) => {
    const url = lessonId ? `/api/lessons/${lessonId}` : '/api/lessons';
    const method = lessonId ? 'PUT' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, grade: user?.grade || 8 }),
    });
    if (res.ok) {
      await fetchAllData(user?.preferredLang, user?.grade || 8);
    }
  };

  const handleDeleteLesson = async (lessonId: string) => {
    const res = await fetch(`/api/lessons/${lessonId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await fetchAllData(user?.preferredLang, user?.grade || 8);
    }
  };

  const handleOpenLessonHomework = (lesson: Lesson, overrideBook?: Book) => {
    if (lesson.subjectKey === 'pe' && !lesson.bookId && !overrideBook) return;
    const curGrade = user?.grade || 8;
    const matchedBook =
      overrideBook ||
      books.find((b) => b.id === lesson.bookId) ||
      books.find(
        (b) =>
          b.grade === curGrade &&
          b.subjectKey === lesson.subjectKey &&
          b.language === (user?.preferredLang || 'ru')
      ) ||
      books.find((b) => b.grade === curGrade) ||
      books[0];

    if (!matchedBook) return;
    setReaderState({
      book: matchedBook,
      targetPage: lesson.homeworkPage || 1,
      lessonId: lesson.id,
    });
  };

  const handleAskAiForLesson = (lesson: Lesson) => {
    const isUz = user?.preferredLang === 'uz';
    const curGrade = user?.grade || 8;
    const mode: AiTutorMode =
      lesson.subjectKey === 'uzbek_lang' ||
      lesson.subjectKey === 'uzbek_lit' ||
      lesson.subjectKey === 'english' ||
      lesson.subjectKey === 'english_wb'
        ? 'uzbek_tutor'
        : lesson.subjectKey === 'informatics'
        ? 'code_python'
        : 'step_by_step';

    const prompt = isUz
      ? `${curGrade}-sinf «${lesson.subjectName}» (${lesson.book?.title || ''}) fanidan uy vazifasini bajarishga yordam ber: ${
          lesson.homeworkText || `${lesson.homeworkPage || ''}-bet`
        }. Daftarga ko‘chirish uchun qadamma-qadam, aniq va tushunarli tahlil qilib ber.`
      : `Помоги подробно и без ошибок выполнить домашнее задание ${curGrade} класса по предмету «${
          lesson.subjectName
        }» (${lesson.book?.title || 'школьная программа РУз'}): ${
          lesson.homeworkText || `стр. ${lesson.homeworkPage || ''}`
        }. Оформи решение понятно и аккуратно для школьной тетради.`;

    setAiPromptRequest({ id: Date.now(), prompt, mode });
    setActiveTab('ai');
  };

  const handleUpdateBook = async (
    bookId: string,
    payload: { pageOffset?: number; pdfUrl?: string; resetLocal?: boolean }
  ) => {
    const res = await fetch(`/api/books/${bookId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = await res.json();
      setBooks((prev) => prev.map((b) => (b.id === bookId ? data.book : b)));
      await fetchAllData(user?.preferredLang, user?.grade || 8);
    }
  };

  const handleUploadBookPdf = async (bookId: string, file: File) => {
    const formData = new FormData();
    formData.append('pdf', file);
    const res = await fetch(`/api/books/${bookId}/upload`, {
      method: 'POST',
      body: formData,
    });
    if (res.ok) {
      const data = await res.json();
      setBooks((prev) => prev.map((b) => (b.id === bookId ? data.book : b)));
    }
  };

  const handleCacheOffline = async (bookId: string) => {
    const res = await fetch(`/api/books/${bookId}/cache-offline`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = await res.json();
      setBooks((prev) => prev.map((b) => (b.id === bookId ? data.book : b)));
    }
  };

  if (bootLoading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!user) {
    return (
      <LoginScreen
        googleClientId={googleClientId}
        authError={authError}
        lang={guestLang}
        onChangeLang={(next) => {
          localStorage.setItem('sinf8_lang', next);
          setGuestLang(next);
        }}
        initialGrade={guestGrade}
        onChangeGrade={(g) => {
          localStorage.setItem('sinf8_grade', String(g));
          setGuestGrade(g);
        }}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onGoogleSuccess={async () => {
          const me = await (await fetch('/api/auth/me')).json();
          if (me.user) {
            setUser(me.user);
            localStorage.setItem('sinf8_lang', me.user.preferredLang || 'ru');
            localStorage.setItem('sinf8_grade', String(me.user.grade || 8));
            await fetchAllData(me.user.preferredLang, me.user.grade || 8);
          }
        }}
      />
    );
  }

  const lang = user.preferredLang || 'ru';
  const activeGrade = user.grade || 8;
  const t = UI_TEXT[lang];
  const visibleBooksCount = books.filter(
    (b) =>
      b.grade === activeGrade &&
      (lang === 'uz'
        ? b.language === 'uz'
        : b.language === 'ru' || b.subjectKey === 'uzbek_lang' || b.subjectKey === 'uzbek_lit')
  ).length;

  const activeReaderLesson = readerState?.lessonId
    ? lessons.find((l) => l.id === readerState.lessonId) || null
    : null;

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors pb-24 lg:pb-10">
      <header className="sticky top-0 z-30 safe-top bg-white/92 dark:bg-slate-900/92 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BrandLogo size={36} />
            <div className="min-w-0">
              <div className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base leading-tight truncate">
                {t.portalTitle}
              </div>
              <div className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[230px] md:max-w-xs">
                {t.portalSubtitle}
              </div>
            </div>
          </div>

          <nav className="hidden lg:flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('schedule')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                activeTab === 'schedule'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <CalendarDays className="w-4 h-4" />
              {t.tabSchedule}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('books')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                activeTab === 'books'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              {t.tabBooks} ({visibleBooksCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ai')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                activeTab === 'ai'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              {t.tabAi}
            </button>
          </nav>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {/* Переключатель 1–11 класса в 1 клик */}
            <select
              value={activeGrade}
              onChange={(e) => handleSwitchGrade(Number(e.target.value))}
              aria-label={t.selectGradeLabel}
              className="px-2 sm:px-2.5 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((g) => (
                <option key={g} value={g}>
                  {t.gradeShort(g)}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              title={t.darkModeTitle}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-amber-300 transition active:scale-95 cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl text-[11px] font-bold">
              <button
                type="button"
                onClick={() => handleSwitchLang('ru')}
                className={`px-2 sm:px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                  lang === 'ru'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Рус
              </button>
              <button
                type="button"
                onClick={() => handleSwitchLang('uz')}
                className={`px-2 sm:px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                  lang === 'uz'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                O‘zb
              </button>
            </div>

            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl">
              <button
                type="button"
                onClick={() => handleSwitchRole('student')}
                title={t.roleStudent}
                className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  user.role === 'student'
                    ? 'bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                <GraduationCap className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="hidden md:inline">{t.roleStudent}</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchRole('starosta')}
                title={t.roleStarosta}
                className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  user.role === 'starosta'
                    ? 'bg-amber-400 text-slate-950 shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                <ShieldCheck className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="hidden md:inline">{t.roleStarosta}</span>
              </button>
            </div>

            <div className="flex items-center gap-1 pl-0.5">
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  className="hidden sm:block w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 object-cover"
                />
              ) : (
                <div className="hidden sm:flex w-8 h-8 rounded-full bg-indigo-600 text-white text-xs font-bold items-center justify-center">
                  {user.name.slice(0, 1).toUpperCase()}
                </div>
              )}
              <button
                type="button"
                onClick={handleLogout}
                title={t.logoutTitle}
                className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 active:scale-95 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3 sm:px-5 pt-3.5 sm:pt-5">
        {activeTab === 'schedule' && (
          <ScheduleView
            lessons={lessons}
            books={books}
            activeGrade={activeGrade}
            tashkentInfo={tashkentInfo}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            userRole={user.role}
            preferredLang={lang}
            onToggleComplete={handleToggleComplete}
            onOpenLessonHomework={handleOpenLessonHomework}
            onAskAiForLesson={handleAskAiForLesson}
            onSaveLessonEdit={handleSaveLessonEdit}
            onDeleteLesson={handleDeleteLesson}
          />
        )}

        {activeTab === 'books' && (
          <BooksCatalog
            books={books}
            activeGrade={activeGrade}
            preferredLang={lang}
            onSelectGrade={handleSwitchGrade}
            onOpenBook={(book, targetPage = 1) =>
              setReaderState({ book, targetPage, lessonId: null })
            }
            onUpdateBook={handleUpdateBook}
            onUploadBookPdf={handleUploadBookPdf}
            onCacheOffline={handleCacheOffline}
          />
        )}

        {activeTab === 'ai' && (
          <UniversalAiChat
            lang={lang}
            grade={activeGrade}
            initialPromptRequest={aiPromptRequest}
            onConsumeInitialPrompt={() => setAiPromptRequest(null)}
          />
        )}
      </main>

      {/* Нижняя панель навигации: на телефоне на всю ширину с safe-bottom, на планшете — парящий док как в iPadOS */}
      <div className="lg:hidden fixed bottom-0 md:bottom-3 inset-x-0 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 md:w-[460px] z-30 bg-white/96 dark:bg-slate-900/96 backdrop-blur-xl border-t md:border border-slate-200/90 dark:border-slate-800 md:rounded-2xl md:shadow-2xl px-2.5 pt-1.5 safe-bottom md:pb-1.5 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('schedule')}
          className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-bold transition active:scale-95 cursor-pointer ${
            activeTab === 'schedule'
              ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/70'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <CalendarDays className="w-5 h-5 mb-0.5" />
          <span className="truncate">{t.tabScheduleShort}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('books')}
          className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-bold transition active:scale-95 cursor-pointer ${
            activeTab === 'books'
              ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/70'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <BookOpen className="w-5 h-5 mb-0.5" />
          <span className="truncate">
            {t.tabBooksShort} ({visibleBooksCount})
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ai')}
          className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-bold transition active:scale-95 cursor-pointer ${
            activeTab === 'ai'
              ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/70'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Sparkles className="w-5 h-5 mb-0.5" />
          <span className="truncate">{t.tabAiShort}</span>
        </button>
      </div>

      {activeTab !== 'ai' && !floatingAiOpen && (
        <button
          type="button"
          onClick={() => setFloatingAiOpen(true)}
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-22 lg:bottom-6 right-3.5 sm:right-6 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white font-extrabold text-xs sm:text-sm shadow-xl active:scale-95 transition cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-amber-300" />
          <span>{t.askAiFloating}</span>
        </button>
      )}

      {floatingAiOpen && (
        <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-2xs flex justify-end">
          <div className="w-full sm:max-w-md md:max-w-lg h-dvh bg-white dark:bg-slate-900 shadow-2xl animate-sheet-up">
            <UniversalAiChat
              lang={lang}
              grade={activeGrade}
              isCompactDrawer
              onCloseDrawer={() => setFloatingAiOpen(false)}
            />
          </div>
        </div>
      )}

      {readerState && (
        <PdfReaderModal
          initialBook={readerState.book}
          initialBookPage={readerState.targetPage}
          activeLesson={activeReaderLesson}
          allBooks={books}
          lang={lang}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onClose={() => setReaderState(null)}
          onToggleLessonComplete={handleToggleComplete}
          onUpdateBookOffset={(bookId, newOffset) =>
            handleUpdateBook(bookId, { pageOffset: newOffset })
          }
          onUploadBookPdf={handleUploadBookPdf}
        />
      )}
    </div>
  );
}
