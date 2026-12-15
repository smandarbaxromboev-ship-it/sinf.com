import React, { useState } from 'react';
import { Book, Lesson, TashkentInfo, UserRole } from '../types';
import { UI_TEXT, getLocalizedSubjectName } from '../i18n';
import { Mascot } from './Mascot';
import {
  CheckCircle2,
  Circle,
  BookOpen,
  Users,
  Edit3,
  Clock,
  UserCheck,
  RefreshCw,
  Sparkles,
  X,
  Check,
  Plus,
  Trash2,
  Bot,
} from 'lucide-react';

interface Props {
  lessons: Lesson[];
  books: Book[];
  activeGrade: number;
  tashkentInfo: TashkentInfo | null;
  selectedDay: number;
  onSelectDay: (day: number) => void;
  userRole: UserRole;
  preferredLang: 'ru' | 'uz' | 'en';
  onToggleComplete: (lessonId: string) => Promise<void>;
  onOpenLessonHomework: (lesson: Lesson, overrideBook?: Book) => void;
  onAskAiForLesson: (lesson: Lesson) => void;
  onSaveLessonEdit: (
    lessonId: string | null,
    data: {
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
  ) => Promise<void>;
  onDeleteLesson: (lessonId: string) => Promise<void>;
}

const DEFAULT_TIMES: Record<number, [string, string]> = {
  1: ['08:00', '08:45'],
  2: ['08:50', '09:35'],
  3: ['09:45', '10:30'],
  4: ['10:35', '11:20'],
  5: ['11:30', '12:15'],
  6: ['12:20', '13:05'],
  7: ['13:15', '14:00'],
};

export const ScheduleView: React.FC<Props> = ({
  lessons,
  books,
  activeGrade,
  tashkentInfo,
  selectedDay,
  onSelectDay,
  userRole,
  preferredLang,
  onToggleComplete,
  onOpenLessonHomework,
  onAskAiForLesson,
  onSaveLessonEdit,
  onDeleteLesson,
}) => {
  const t = UI_TEXT[preferredLang];
  const bookLabel = (b: Book) => getLocalizedSubjectName(b, preferredLang);
  const trackLang: 'ru' | 'uz' = preferredLang === 'uz' ? 'uz' : 'ru';

  const gradeBooks = books.filter((b) => b.grade === activeGrade);
  const langBooks = gradeBooks.filter((b) =>
    preferredLang === 'uz'
      ? b.language === 'uz'
      : preferredLang === 'en'
      ? true
      : b.language === 'ru' || b.subjectKey === 'uzbek_lang' || b.subjectKey === 'uzbek_lit'
  );

  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [formLessonNumber, setFormLessonNumber] = useState<number>(1);
  const [formStartTime, setFormStartTime] = useState<string>('08:00');
  const [formEndTime, setFormEndTime] = useState<string>('08:45');
  const [formSubjectName, setFormSubjectName] = useState<string>('');
  const [formBookId, setFormBookId] = useState<string>('');
  const [formRoom, setFormRoom] = useState<string>('');
  const [formPage, setFormPage] = useState<string>('');
  const [formTasks, setFormTasks] = useState<string>('');
  const [formIsReplaced, setFormIsReplaced] = useState<boolean>(false);
  const [formReplacementNote, setFormReplacementNote] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);

  const dayLessons = lessons
    .filter((l) => l.dayOfWeek === selectedDay)
    .sort((a, b) => a.lessonNumber - b.lessonNumber);
  const doneCount = dayLessons.filter((l) => l.completed).length;
  const totalCount = dayLessons.length;
  const progressPercent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const activeDayMeta = t.days.find((d) => d.id === selectedDay) || t.days[0];
  const isSmartDay = tashkentInfo?.smartDay === selectedDay;

  // Быстрый выбор всех нужных книг на спаренных уроках и на ВСЕХ уроках Узбекского и Английского языков!
  const getCompanionBooks = (lesson: Lesson): Book[] => {
    if (lesson.subjectKey === 'uzbek_lang' || lesson.subjectKey === 'uzbek_lit') {
      if (preferredLang === 'uz') {
        return gradeBooks.filter(
          (b) =>
            b.language === 'uz' &&
            (b.subjectKey === 'uzbek_lang' || b.subjectKey === 'uzbek_lit')
        );
      }
      return gradeBooks.filter(
        (b) => b.subjectKey === 'uzbek_lang' || b.subjectKey === 'uzbek_lit'
      );
    }
    if (lesson.subjectKey === 'english' || lesson.subjectKey === 'english_wb') {
      return gradeBooks.filter(
        (b) =>
          b.language === trackLang &&
          (b.subjectKey === 'english' || b.subjectKey === 'english_wb')
      );
    }
    if (lesson.subjectKey === 'algebra' || lesson.subjectKey === 'geometry') {
      return gradeBooks.filter(
        (b) =>
          b.language === trackLang &&
          (b.subjectKey === 'algebra' || b.subjectKey === 'geometry')
      );
    }
    if (lesson.subjectKey === 'math' || lesson.subjectKey === 'math_wb') {
      return gradeBooks.filter(
        (b) =>
          b.language === trackLang &&
          (b.subjectKey === 'math' || b.subjectKey === 'math_wb')
      );
    }
    if (lesson.subjectKey === 'russian' || lesson.subjectKey === 'literature') {
      return gradeBooks.filter(
        (b) =>
          b.language === trackLang &&
          (b.subjectKey === 'russian' || b.subjectKey === 'literature')
      );
    }
    if (lesson.subjectKey === 'uz_history' || lesson.subjectKey === 'world_history') {
      return gradeBooks.filter(
        (b) =>
          b.language === trackLang &&
          (b.subjectKey === 'uz_history' || b.subjectKey === 'world_history')
      );
    }
    return [];
  };

  const startEdit = (lesson: Lesson) => {
    setEditingLesson(lesson);
    setFormLessonNumber(lesson.lessonNumber);
    setFormStartTime(lesson.startTime);
    setFormEndTime(lesson.endTime);
    setFormSubjectName(lesson.subjectName);
    if (lesson.subjectKey === 'pe' && !lesson.bookId) {
      setFormBookId('');
    } else {
      const defaultBook =
        books.find((b) => b.id === lesson.bookId) ||
        langBooks.find((b) => b.subjectKey === lesson.subjectKey) ||
        langBooks[0];
      setFormBookId(defaultBook ? defaultBook.id : '');
    }
    setFormRoom(lesson.room);
    setFormPage(lesson.homeworkPage ? String(lesson.homeworkPage) : '');
    setFormTasks(lesson.homeworkText);
    setFormIsReplaced(lesson.isReplaced);
    setFormReplacementNote(lesson.replacementNote || '');
    setModalOpen(true);
  };

  const startAddLesson = () => {
    setEditingLesson(null);
    const nextNum = dayLessons.length > 0 ? dayLessons[dayLessons.length - 1].lessonNumber + 1 : 1;
    const [st, et] = DEFAULT_TIMES[nextNum] || ['13:15', '14:00'];
    const firstBook = langBooks[0];
    setFormLessonNumber(nextNum);
    setFormStartTime(st);
    setFormEndTime(et);
    setFormBookId(firstBook ? firstBook.id : '');
    setFormSubjectName(firstBook ? firstBook.subjectName : '');
    setFormRoom('');
    setFormPage('');
    setFormTasks('');
    setFormIsReplaced(false);
    setFormReplacementNote('');
    setModalOpen(true);
  };

  const handleBookSelectChange = (newBookId: string) => {
    setFormBookId(newBookId);
    if (!newBookId) return;
    const b = books.find((item) => item.id === newBookId);
    if (b) {
      setFormSubjectName(bookLabel(b));
    }
  };

  const handleAutoFormatHomework = (pageStr: string, currentText: string) => {
    setFormPage(pageStr);
    const num = parseInt(pageStr, 10);
    if (!isNaN(num) && num > 0) {
      if (preferredLang === 'uz') {
        if (!currentText.trim()) {
          setFormTasks(`${num}-bet, `);
        } else if (/^\d+-bet/i.test(currentText)) {
          setFormTasks(currentText.replace(/^\d+-bet/i, `${num}-bet`));
        }
      } else if (preferredLang === 'en') {
        if (!currentText.trim()) {
          setFormTasks(`Page ${num}, Ex. `);
        } else if (/^Page\s*\d+/i.test(currentText)) {
          setFormTasks(currentText.replace(/^Page\s*\d+/i, `Page ${num}`));
        }
      } else {
        if (!currentText.trim()) {
          setFormTasks(`Стр. ${num}, № `);
        } else if (/^Стр\.\s*\d+/i.test(currentText)) {
          setFormTasks(currentText.replace(/^Стр\.\s*\d+/i, `Стр. ${num}`));
        }
      }
    }
  };

  const handleSubmitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const selectedBook = formBookId ? books.find((b) => b.id === formBookId) : undefined;
      const parsedPage = formPage.trim() ? parseInt(formPage.trim(), 10) : null;
      await onSaveLessonEdit(editingLesson ? editingLesson.id : null, {
        dayOfWeek: selectedDay,
        lessonNumber: formLessonNumber,
        startTime: formStartTime,
        endTime: formEndTime,
        subjectName:
          formSubjectName.trim() ||
          (selectedBook
            ? bookLabel(selectedBook)
            : preferredLang === 'uz'
            ? 'Dars'
            : preferredLang === 'en'
            ? 'Lesson'
            : 'Урок'),
        subjectKey: selectedBook ? selectedBook.subjectKey : formBookId === '' ? 'pe' : editingLesson?.subjectKey || 'algebra',
        bookId: selectedBook ? selectedBook.id : null,
        room: formRoom,
        homeworkPage: parsedPage && !isNaN(parsedPage) ? parsedPage : null,
        homeworkText: formTasks,
        isReplaced: formIsReplaced,
        replacementNote: formIsReplaced ? formReplacementNote : '',
      });
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClick = async () => {
    if (!editingLesson) return;
    if (!window.confirm(t.confirmDeleteLesson)) return;
    setSaving(true);
    try {
      await onDeleteLesson(editingLesson.id);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const previewAutoBook = formBookId ? books.find((b) => b.id === formBookId) : null;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Верхняя карточка прогресса, маскота Доно и ташкентского времени */}
      <div className="bg-gradient-to-r from-indigo-600 via-indigo-700 to-violet-700 dark:from-indigo-900 dark:via-indigo-950 dark:to-violet-950 rounded-3xl p-4 sm:p-6 text-white shadow-lg border border-white/10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3.5 sm:mb-4">
          <div className="flex items-center gap-3">
            <Mascot
              mood={progressPercent === 100 && totalCount > 0 ? 'celebrate' : 'wave'}
              size={54}
              lang={preferredLang}
              grade={activeGrade}
              showBubble={false}
              interactive={false}
              className="hidden sm:inline-flex"
            />
            <div>
              <div className="inline-flex flex-wrap items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-[11px] sm:text-xs font-semibold mb-1.5">
                <span className="font-extrabold text-amber-300">{t.gradeFull(activeGrade)}</span>
                <span>•</span>
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>{tashkentInfo?.currentTimeFormatted || 'UTC+5'}</span>
                {isSmartDay && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-extrabold text-[10px] uppercase">
                    {tashkentInfo?.smartLabel}
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-2.5">
                <h2 className="text-xl sm:text-3xl font-extrabold tracking-tight">
                  {activeDayMeta.full}
                </h2>
                <span className="text-xs sm:text-sm text-indigo-200 font-semibold">
                  ({t.lessonsCountBadge(totalCount)})
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white/15 rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 sm:text-right sm:min-w-[210px]">
            <div className="text-[11px] sm:text-xs text-indigo-100 font-medium">{t.personalProgress}</div>
            <div className="text-sm sm:text-lg font-extrabold mt-0.5">
              {t.progressSummary(doneCount, totalCount, activeDayMeta.target)}
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="h-2.5 sm:h-3 w-full rounded-full bg-black/25 overflow-hidden p-0.5">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                progressPercent === 100
                  ? 'bg-gradient-to-r from-emerald-300 to-emerald-400'
                  : 'bg-gradient-to-r from-amber-300 via-sky-300 to-emerald-300'
              }`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-indigo-100">
            <span className="line-clamp-2">
              {progressPercent === 100 && totalCount > 0 ? t.allDoneBanner : t.clickHwHint}
            </span>
            <span className="font-bold shrink-0">{progressPercent}%</span>
          </div>
        </div>

        {/* Живая ежедневная реплика маскота Доно на базе Gemini API */}
        <div className="mt-3.5 pt-3 border-t border-white/15">
          <Mascot
            mood={progressPercent === 100 && totalCount > 0 ? 'celebrate' : 'wave'}
            size={48}
            lang={preferredLang}
            grade={activeGrade}
            context="schedule"
            doneCount={doneCount}
            totalCount={totalCount}
            lightBubble
            bubbleText={t.mascotScheduleBubble(activeGrade)}
            className="w-full"
          />
        </div>
      </div>

      {/* Переключатель дней недели Пн–Сб: идеально чёткий на любом телефоне и планшете */}
      <div className="grid grid-cols-6 gap-1 sm:gap-2 bg-white dark:bg-slate-900 p-1 sm:p-1.5 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs">
        {t.days.map((d) => {
          const isSelected = d.id === selectedDay;
          const isTomorrowAuto = tashkentInfo?.smartDay === d.id;
          const lessonsForTab = lessons.filter((l) => l.dayOfWeek === d.id);
          const allTabDone =
            lessonsForTab.length > 0 && lessonsForTab.every((l) => l.completed);

          return (
            <button
              key={d.id}
              type="button"
              onClick={() => onSelectDay(d.id)}
              className={`relative min-h-[46px] py-2 px-1 sm:px-2 rounded-xl text-center transition active:scale-95 font-bold text-xs sm:text-sm flex flex-col items-center justify-center cursor-pointer ${
                isSelected
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-1">
                <span>{d.short}</span>
                {allTabDone && (
                  <span
                    className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${
                      isSelected ? 'bg-emerald-300' : 'bg-emerald-500'
                    }`}
                  />
                )}
              </div>
              {isTomorrowAuto && (
                <span
                  className={`text-[9px] sm:text-[10px] font-semibold leading-none mt-1 truncate max-w-full ${
                    isSelected ? 'text-amber-300' : 'text-indigo-600 dark:text-indigo-400'
                  }`}
                >
                  {t.tomorrowBadge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Панель управления расписанием для Старосты */}
      {userRole === 'starosta' && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200/90 dark:border-amber-800/70 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950 dark:text-amber-200">
          <div className="flex items-center gap-2 flex-1 min-w-[220px]">
            <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t.starostaBanner}</span>
          </div>
          <button
            type="button"
            onClick={startAddLesson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold text-xs shadow-2xs transition cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t.addLessonBtn}
          </button>
        </div>
      )}

      {/* Карточки уроков */}
      <div className="space-y-3.5">
        {dayLessons.map((lesson) => {
          const accentColor = lesson.book?.color || (lesson.subjectKey === 'pe' ? '#16a34a' : '#4f46e5');
          const companionBooks = getCompanionBooks(lesson);
          const hasBook = Boolean(lesson.book || lesson.bookId);

          return (
            <div
              key={lesson.id}
              className={`bg-white dark:bg-slate-900 rounded-2xl border transition-all shadow-xs hover:shadow-md overflow-hidden ${
                lesson.completed
                  ? 'border-emerald-300/90 dark:border-emerald-800/80 bg-emerald-50/15 dark:bg-emerald-950/20'
                  : 'border-slate-200/90 dark:border-slate-800'
              }`}
            >
              <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex-1 min-w-0 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg text-xs font-extrabold text-white"
                      style={{ backgroundColor: accentColor }}
                    >
                      {t.lessonBadge(lesson.lessonNumber)}
                    </span>

                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg">
                      <Clock className="w-3.5 h-3.5" />
                      {lesson.startTime} – {lesson.endTime}
                    </span>

                    {lesson.room && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-800 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1 rounded-lg">
                        <UserCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        {lesson.room}
                      </span>
                    )}

                    {lesson.isReplaced && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-900 dark:text-amber-200 bg-amber-100 dark:bg-amber-950/70 px-2.5 py-1 rounded-lg">
                        <RefreshCw className="w-3.5 h-3.5" />
                        {t.replacementBadge}
                        {lesson.replacementNote ? `: ${lesson.replacementNote}` : ''}
                      </span>
                    )}
                  </div>

                  <h3
                    className={`text-lg font-extrabold leading-snug ${
                      lesson.completed
                        ? 'text-slate-500 dark:text-slate-400 line-through decoration-emerald-500/60'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {lesson.subjectName}
                  </h3>

                  {/* Строчка ДЗ: открывает оригинальный учебник или аккуратно показывает урок без книги */}
                  {hasBook ? (
                    <button
                      type="button"
                      onClick={() => onOpenLessonHomework(lesson)}
                      className="w-full text-left group flex items-center justify-between gap-3 p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100/80 dark:hover:bg-indigo-900/50 border border-indigo-200/70 dark:border-indigo-800/60 transition cursor-pointer"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-indigo-950 dark:text-indigo-100 break-words">
                            {lesson.homeworkText || t.openBookDefault}
                          </div>
                          <div className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80 mt-0.5 flex flex-wrap items-center gap-2">
                            <span>📘 {lesson.book?.title || t.openBookDefault}</span>
                            {lesson.homeworkPage && (
                              <span className="font-semibold text-indigo-800 dark:text-indigo-300">
                                {t.jumpToPageHint(lesson.homeworkPage)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <span className="shrink-0 px-3 py-1.5 rounded-lg bg-indigo-600 group-hover:bg-indigo-700 text-white text-xs font-bold shadow-2xs">
                        {t.pageBtn(lesson.homeworkPage)}
                      </span>
                    </button>
                  ) : (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between gap-2">
                      <span>{lesson.homeworkText || t.noBookLessonLabel}</span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {t.noBookLessonLabel}
                      </span>
                    </div>
                  )}

                  {/* Быстрые кнопки ВСЕХ книг предмета (Узбекский: O‘zbek tili / Ona tili / Adabiyot; Английский: Prepare SB / Workbook; Алгебра/Геометрия; Рус/Лит; История) */}
                  {companionBooks.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {companionBooks.map((cb) => (
                        <button
                          key={cb.id}
                          type="button"
                          onClick={() => onOpenLessonHomework(lesson, cb)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                            lesson.book?.id === cb.id
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-slate-50 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          📖 {bookLabel(cb)}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium">
                        <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>{t.classDoneCount(lesson.completedCount)}</span>
                      </div>

                      {hasBook && (
                        <button
                          type="button"
                          onClick={() => onAskAiForLesson(lesson)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-50 dark:bg-violet-950/60 hover:bg-violet-100 dark:hover:bg-violet-900/70 text-violet-700 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800 text-[11px] font-bold transition cursor-pointer"
                        >
                          <Bot className="w-3.5 h-3.5" />
                          {t.solveWithAiBtn}
                        </button>
                      )}
                    </div>

                    {userRole === 'starosta' && (
                      <button
                        type="button"
                        onClick={() => startEdit(lesson)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/70 hover:bg-amber-200 dark:hover:bg-amber-900 text-amber-900 dark:text-amber-200 text-xs font-bold transition cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        {t.editHwBtn}
                      </button>
                    )}
                  </div>
                </div>

                {/* Интерактивная галочка «Сделано» (доступна и Ученику, и Старосте!) */}
                <div className="sm:border-l sm:border-slate-100 dark:sm:border-slate-800 sm:pl-4 flex sm:flex-col items-center justify-end">
                  <button
                    type="button"
                    onClick={() => onToggleComplete(lesson.id)}
                    className={`w-full sm:w-auto min-w-[142px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl font-bold text-sm transition active:scale-95 cursor-pointer ${
                      lesson.completed
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-300 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {lesson.completed ? (
                      <>
                        <CheckCircle2 className="w-5 h-5" />
                        <span>{t.doneBtn}</span>
                      </>
                    ) : (
                      <>
                        <Circle className="w-5 h-5 text-slate-400" />
                        <span>{t.doneBtn}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Модальное окно Старосты: нижняя шторка на телефоне, центрированное окно на планшете и ПК */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl max-w-lg w-full max-h-[92dvh] overflow-y-auto p-5 sm:p-6 safe-bottom shadow-2xl border-t sm:border border-slate-200 dark:border-slate-800 animate-sheet-up">
            <div className="sm:hidden w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mb-3" />
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <span className="text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-300">
                  {t.starostaModalBadge(formLessonNumber, activeDayMeta.short)}
                </span>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white mt-1.5">
                  {editingLesson ? t.starostaModalTitle : t.addLessonModalTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitEdit} className="space-y-3.5">
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t.lessonNumLabel}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={formLessonNumber}
                    onChange={(e) => {
                      const n = Number(e.target.value) || 1;
                      setFormLessonNumber(n);
                      if (DEFAULT_TIMES[n] && !editingLesson) {
                        setFormStartTime(DEFAULT_TIMES[n][0]);
                        setFormEndTime(DEFAULT_TIMES[n][1]);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t.startTimeLabel}
                  </label>
                  <input
                    type="time"
                    value={formStartTime}
                    onChange={(e) => setFormStartTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t.endTimeLabel}
                  </label>
                  <input
                    type="time"
                    value={formEndTime}
                    onChange={(e) => setFormEndTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t.bookChoiceLabel}
                  </label>
                  <select
                    value={formBookId}
                    onChange={(e) => handleBookSelectChange(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white"
                  >
                    <option value="">{t.noBookOption}</option>
                    {langBooks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {bookLabel(b)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t.customSubjectLabel}
                  </label>
                  <input
                    type="text"
                    value={formSubjectName}
                    onChange={(e) => setFormSubjectName(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {t.teacherRoomLabel}
                </label>
                <input
                  type="text"
                  value={formRoom}
                  onChange={(e) => setFormRoom(e.target.value)}
                  placeholder={t.teacherRoomPlaceholder}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </div>

              {previewAutoBook && (
                <div className="px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-800 text-xs text-indigo-900 dark:text-indigo-200 flex items-center justify-between">
                  <span className="truncate">
                    📘 {t.autoBoundLabel} <b>{previewAutoBook.title}</b>
                  </span>
                  <span className="font-semibold shrink-0 ml-2">
                    {t.offsetShort}{' '}
                    {previewAutoBook.pageOffset >= 0
                      ? `+${previewAutoBook.pageOffset}`
                      : previewAutoBook.pageOffset}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t.bookPageLabel}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={formPage}
                    onChange={(e) => handleAutoFormatHomework(e.target.value, formTasks)}
                    placeholder={t.bookPagePlaceholder}
                    className="w-full px-3 py-2.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50/30 dark:bg-indigo-950/40 text-sm font-bold text-slate-900 dark:text-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t.hwTasksLabel}
                  </label>
                  <input
                    type="text"
                    value={formTasks}
                    onChange={(e) => setFormTasks(e.target.value)}
                    placeholder={t.hwTasksPlaceholder}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formIsReplaced}
                    onChange={(e) => setFormIsReplaced(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600"
                  />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    {t.replacementCheckbox}
                  </span>
                </label>

                {formIsReplaced && (
                  <input
                    type="text"
                    value={formReplacementNote}
                    onChange={(e) => setFormReplacementNote(e.target.value)}
                    placeholder={t.replacementPlaceholder}
                    className="w-full px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                  />
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                {editingLesson ? (
                  <button
                    type="button"
                    onClick={handleDeleteClick}
                    disabled={saving}
                    className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    {t.deleteLessonBtn}
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {t.cancelBtn}
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    {saving ? t.savingBtn : t.saveForClassBtn}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
