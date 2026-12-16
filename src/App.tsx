import React, { useEffect, useState, useCallback, Suspense, lazy } from 'react';
import { AiTutorMode, AppLang, Book, Lesson, TashkentInfo, User, UserRole } from './types';
import { UI_TEXT } from './i18n';
import { LoginScreen } from './components/LoginScreen';
import { ScheduleView } from './components/ScheduleView';
import { BrandLogo } from './components/BrandLogo';

const BooksCatalog = lazy(() =>
  import('./components/BooksCatalog').then((m) => ({ default: m.BooksCatalog }))
);
const PdfReaderModal = lazy(() =>
  import('./components/PdfReaderModal').then((m) => ({ default: m.PdfReaderModal }))
);
const UniversalAiChat = lazy(() =>
  import('./components/UniversalAiChat').then((m) => ({ default: m.UniversalAiChat }))
);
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

  const [guestLang, setGuestLang] = useState<AppLang>(() => {
    if (typeof window === 'undefined') return 'ru';
    const s = localStorage.getItem('sinf8_lang');
    return s === 'uz' ? 'uz' : s === 'en' ? 'en' : 'ru';
  });
  const [guestGrade, setGuestGrade] = useState<number>(() => {
    if (typeof window === 'undefined') return 8;
    const saved = Number(localStorage.getItem('sinf8_grade'));
    return Number.isInteger(saved) && saved >= 1 && saved <= 11 ? saved : 8;
  });

  const [user, setUser] = useState<User | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const cached = localStorage.getItem('sinf8_user_cache');
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });
  const [googleClientId, setGoogleClientId] = useState<string>(
    '621738199730-nf6ljqm51m0doo4c30ino66u664asb9t.apps.googleusercontent.com'
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [bootLoading, setBootLoading] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return !localStorage.getItem('sinf8_user_cache');
  });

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
    async (langOverride?: AppLang, gradeOverride?: number) => {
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

    // 1 быстрый запрос /api/bootstrap вместо 3 последовательных запросов!
    let bootUrl = '/api/bootstrap';
    try {
      const cachedRaw = localStorage.getItem('sinf8_user_cache');
      const savedLang = localStorage.getItem('sinf8_lang') || 'ru';
      const savedGrade = localStorage.getItem('sinf8_grade') || '8';
      const qs = new URLSearchParams({ lang: savedLang, grade: savedGrade });
      if (cachedRaw) {
        const parsedUser = JSON.parse(cachedRaw);
        qs.set('restoreGuest', '1');
        if (parsedUser?.role) qs.set('role', parsedUser.role);
        if (parsedUser?.preferredLang) qs.set('lang', parsedUser.preferredLang);
        if (parsedUser?.grade) qs.set('grade', String(parsedUser.grade));
      }
      bootUrl = `/api/bootstrap?${qs.toString()}`;
    } catch {
      // ignore
    }

    fetch(bootUrl)
      .then((r) => r.json())
      .then((data) => {
        if (data.googleClientId) setGoogleClientId(data.googleClientId);
        if (data.lessons) setLessons(data.lessons);
        if (data.tashkentInfo) {
          setTashkentInfo(data.tashkentInfo);
          if (data.tashkentInfo.smartDay) {
            setSelectedDay(data.tashkentInfo.smartDay);
            setDayInitialized(true);
          }
        }
        if (data.books) setBooks(data.books);
        if (data.user) {
          const freshLocalLang = localStorage.getItem('sinf8_lang') as AppLang | null;
          const mergedLang: AppLang =
            freshLocalLang === 'ru' || freshLocalLang === 'uz' || freshLocalLang === 'en'
              ? freshLocalLang
              : data.user.preferredLang || 'ru';
          const syncedUser = { ...data.user, preferredLang: mergedLang };
          setUser(syncedUser);
          localStorage.setItem('sinf8_user_cache', JSON.stringify(syncedUser));
          localStorage.setItem('sinf8_lang', mergedLang);
          localStorage.setItem('sinf8_grade', String(syncedUser.grade || 8));
          if (mergedLang !== data.user.preferredLang) {
            fetch('/api/auth/lang', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ preferredLang: mergedLang }),
            }).catch(() => {});
          }
        } else {
          setUser(null);
          localStorage.removeItem('sinf8_user_cache');
        }
      })
      .catch(() => {})
      .finally(() => setBootLoading(false));
  }, []);

  // Мгновенный Optimistic UI при переключении роли (0 мс задержка)
  const handleSwitchRole = (nextRole: UserRole) => {
    if (!user || user.role === nextRole) return;
    const prevUser = user;
    const optimistic = { ...user, role: nextRole };
    setUser(optimistic);
    localStorage.setItem('sinf8_user_cache', JSON.stringify(optimistic));

    fetch('/api/auth/role', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: nextRole }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => {
        if (data?.user) {
          setUser(data.user);
          localStorage.setItem('sinf8_user_cache', JSON.stringify(data.user));
        }
      })
      .catch(() => {
        setUser(prevUser);
        localStorage.setItem('sinf8_user_cache', JSON.stringify(prevUser));
      });
  };

  // Мгновенный Optimistic UI при переключении языка Рус / O'zb / Eng
  const handleSwitchLang = (preferredLang: AppLang) => {
    localStorage.setItem('sinf8_lang', preferredLang);
    setGuestLang(preferredLang);
    if (!user) return;
    const optimistic = { ...user, preferredLang };
    setUser(optimistic);
    localStorage.setItem('sinf8_user_cache', JSON.stringify(optimistic));

    fetch('/api/auth/lang', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preferredLang }),
    }).catch(() => {});
    fetchAllData(preferredLang, user.grade || 8);
  };

  // Мгновенный Optimistic UI при переключении класса 1–11
  const handleSwitchGrade = (nextGrade: number) => {
    localStorage.setItem('sinf8_grade', String(nextGrade));
    setGuestGrade(nextGrade);
    if (!user) return;
    const optimistic = { ...user, grade: nextGrade };
    setUser(optimistic);
    localStorage.setItem('sinf8_user_cache', JSON.stringify(optimistic));

    fetch('/api/auth/grade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grade: nextGrade }),
    }).catch(() => {});
    fetchAllData(user.preferredLang, nextGrade);
  };

  const activeDocLang = user?.preferredLang || guestLang;
  useEffect(() => {
    document.documentElement.lang = activeDocLang;
    document.title = `Sinfdosh • ${UI_TEXT[activeDocLang].portalSubtitle}`;
  }, [activeDocLang]);

  const handleLogout = async () => {
    setUser(null);
    localStorage.removeItem('sinf8_user_cache');
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  };

  // Мгновенный Optimistic UI для галочки «Сделано» (прогресс-бар обновляется за 0 мс!)
  const handleToggleComplete = async (lessonId: string) => {
    const target = lessons.find((l) => l.id === lessonId);
    if (!target) return;
    const nextDone = !target.completed;
    const delta = nextDone ? 1 : -1;

    setLessons((prev) =>
      prev.map((l) =>
        l.id === lessonId
          ? { ...l, completed: nextDone, completedCount: Math.max(0, l.completedCount + delta) }
          : l
      )
    );

    try {
      const res = await fetch(`/api/lessons/${lessonId}/toggle-complete`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('toggle failed');
      const data = await res.json();
      setLessons((prev) =>
        prev.map((l) =>
          l.id === lessonId
            ? { ...l, completed: data.completed, completedCount: data.completedCount }
            : l
        )
      );
    } catch {
      setLessons((prev) =>
        prev.map((l) =>
          l.id === lessonId
            ? { ...l, completed: target.completed, completedCount: target.completedCount }
            : l
        )
      );
    }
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
          b.language === (user?.preferredLang === 'uz' ? 'uz' : 'ru')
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
    const curLang = user?.preferredLang || 'ru';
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

    const prompt =
      curLang === 'uz'
        ? `${curGrade}-sinf «${lesson.subjectName}» (${lesson.book?.title || ''}) fanidan uy vazifasini bajarishga yordam ber: ${
            lesson.homeworkText || `${lesson.homeworkPage || ''}-bet`
          }. Daftarga ko‘chirish uchun qadamma-qadam, aniq va tushunarli tahlil qilib ber.`
        : curLang === 'en'
        ? `Help me complete Grade ${curGrade} "${lesson.subjectName}" homework: ${
            lesson.homeworkText || `Page ${lesson.homeworkPage || ''}`
          }. Show clear step-by-step notebook solutions.`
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
          const data = await (await fetch('/api/bootstrap')).json();
          if (data.user) {
            setUser(data.user);
            localStorage.setItem('sinf8_user_cache', JSON.stringify(data.user));
            localStorage.setItem('sinf8_lang', data.user.preferredLang || 'ru');
            localStorage.setItem('sinf8_grade', String(data.user.grade || 8));
            if (data.lessons) setLessons(data.lessons);
            if (data.tashkentInfo) setTashkentInfo(data.tashkentInfo);
            if (data.books) setBooks(data.books);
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
        : lang === 'en'
        ? true
        : b.language === 'ru' || b.subjectKey === 'uzbek_lang' || b.subjectKey === 'uzbek_lit')
  ).length;

  const activeReaderLesson = readerState?.lessonId
    ? lessons.find((l) => l.id === readerState.lessonId) || null
    : null;

  return (
    <div
      className={`min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 ${
        activeTab === 'ai' ? 'pb-0 lg:pb-6' : 'pb-22 lg:pb-10'
      }`}
    >
      <header className="sticky top-0 z-30 safe-top bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-2.5 sm:px-5 py-2 sm:py-2.5 space-y-2 sm:space-y-0">
          {/* Строка 1: бренд слева + быстрые элементы без переполнения даже на экране 320px */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BrandLogo size={34} />
              <div className="min-w-0">
                <div className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base leading-tight truncate">
                  {t.portalTitle}
                </div>
                <div className="hidden md:block text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[230px] lg:max-w-xs">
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

            <div className="flex items-center gap-1.5 shrink-0">
              {/* Переключатель 1–11 класса в 1 клик */}
              <select
                value={activeGrade}
                onChange={(e) => handleSwitchGrade(Number(e.target.value))}
                aria-label={t.selectGradeLabel}
                className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((g) => (
                  <option key={g} value={g}>
                    {t.gradeShort(g)}
                  </option>
                ))}
              </select>

              {/* На планшете и ПК переключатели языка и роли стоят в первой строке */}
              <div className="hidden sm:flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl text-[11px] font-bold">
                {(['ru', 'uz', 'en'] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => handleSwitchLang(code)}
                    className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                      lang === code
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {code === 'ru' ? 'Рус' : code === 'uz' ? 'O‘zb' : 'Eng'}
                  </button>
                ))}
              </div>

              <div className="hidden sm:flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl">
                <button
                  type="button"
                  onClick={() => handleSwitchRole('student')}
                  title={t.roleStudent}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    user.role === 'student'
                      ? 'bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{t.roleStudent}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchRole('starosta')}
                  title={t.roleStarosta}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    user.role === 'starosta'
                      ? 'bg-amber-400 text-slate-950 shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{t.roleStarosta}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                title={t.darkModeTitle}
                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-amber-300 transition active:scale-95 cursor-pointer"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <div className="flex items-center gap-1">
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
                  className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 active:scale-95 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Строка 2 ТОЛЬКО НА ТЕЛЕФОНЕ (<640px): удобные крупные кнопки языка и роли с подписями! */}
          <div className="flex sm:hidden items-center justify-between gap-1.5 pt-0.5">
            <div className="grid grid-cols-3 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl text-[11px] font-extrabold shrink-0">
              {(['ru', 'uz', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleSwitchLang(code)}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    lang === code
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {code === 'ru' ? 'Рус' : code === 'uz' ? 'O‘zb' : 'Eng'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 flex-1 max-w-[205px] bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl">
              <button
                type="button"
                onClick={() => handleSwitchRole('student')}
                className={`min-h-[32px] inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer truncate ${
                  user.role === 'student'
                    ? 'bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.roleStudent}</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchRole('starosta')}
                className={`min-h-[32px] inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer truncate ${
                  user.role === 'starosta'
                    ? 'bg-amber-400 text-slate-950 shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.roleStarosta}</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-2.5 sm:px-5 pt-2.5 sm:pt-5">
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
          <Suspense
            fallback={
              <div className="py-16 flex justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
              </div>
            }
          >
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
          </Suspense>
        )}

        {activeTab === 'ai' && (
          <Suspense
            fallback={
              <div className="py-16 flex justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
              </div>
            }
          >
            <UniversalAiChat
              lang={lang}
              grade={activeGrade}
              initialPromptRequest={aiPromptRequest}
              onConsumeInitialPrompt={() => setAiPromptRequest(null)}
            />
          </Suspense>
        )}
      </main>

      {/* Нижняя панель навигации: лёгкая и мгновенная без тяжёлого blur */}
      <div className="lg:hidden fixed bottom-0 md:bottom-3 inset-x-0 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 md:w-[460px] z-30 bg-white dark:bg-slate-900 border-t md:border border-slate-200 dark:border-slate-800 md:rounded-2xl md:shadow-lg px-2.5 pt-1.5 safe-bottom md:pb-1.5 grid grid-cols-3 gap-1.5">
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

      {/* Плавающая кнопка быстрого вызова шторки ИИ только на ПК (на телефоне и планшете уже есть нижняя навигация, чтобы не перекрывать кнопки уроков!) */}
      {activeTab !== 'ai' && !floatingAiOpen && (
        <button
          type="button"
          onClick={() => setFloatingAiOpen(true)}
          className="hidden lg:inline-flex fixed bottom-6 right-6 z-40 items-center gap-2 px-4 py-3 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white font-extrabold text-sm shadow-xl active:scale-95 transition cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-amber-300" />
          <span>{t.askAiFloating}</span>
        </button>
      )}

      {floatingAiOpen && (
        <div className="fixed inset-0 z-[60] bg-slate-950/60 flex justify-end">
          <div className="w-full sm:max-w-md md:max-w-lg h-dvh bg-white dark:bg-slate-900 shadow-xl animate-sheet-up">
            <Suspense
              fallback={
                <div className="h-full flex items-center justify-center">
                  <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
                </div>
              }
            >
              <UniversalAiChat
                lang={lang}
                grade={activeGrade}
                isCompactDrawer
                onCloseDrawer={() => setFloatingAiOpen(false)}
              />
            </Suspense>
          </div>
        </div>
      )}

      {readerState && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}
    </div>
  );
}
