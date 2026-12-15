import React, { useState, useRef, useEffect } from 'react';
import { Book } from '../types';
import { UI_TEXT } from '../i18n';
import { Mascot } from './Mascot';
import {
  BookOpen,
  Upload,
  Settings2,
  Search,
  CheckCircle2,
  Zap,
  Link2,
  X,
  RotateCcw,
  Sparkles,
  Download,
} from 'lucide-react';

interface Props {
  books: Book[];
  activeGrade: number;
  preferredLang: 'ru' | 'uz' | 'en';
  onSelectGrade?: (grade: number) => void;
  onOpenBook: (book: Book, targetBookPage?: number) => void;
  onUpdateBook: (
    bookId: string,
    payload: { pageOffset?: number; pdfUrl?: string; resetLocal?: boolean }
  ) => Promise<void>;
  onUploadBookPdf: (bookId: string, file: File) => Promise<void>;
  onCacheOffline?: (bookId: string) => Promise<void>;
}

type CatalogFilter = 'ru' | 'uz' | 'all';
const GRADES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;

const isUzbekSubjectBook = (b: Book) =>
  b.subjectKey === 'uzbek_lang' || b.subjectKey === 'uzbek_lit';

export const BooksCatalog: React.FC<Props> = ({
  books,
  activeGrade,
  preferredLang,
  onSelectGrade,
  onOpenBook,
  onUpdateBook,
  onUploadBookPdf,
}) => {
  const t = UI_TEXT[preferredLang];
  const [gradeFilter, setGradeFilter] = useState<number | 'all'>(activeGrade);
  const [langFilter, setLangFilter] = useState<CatalogFilter>(
    preferredLang === 'en' ? 'all' : preferredLang
  );
  const [only2026, setOnly2026] = useState<boolean>(false);
  const [search, setSearch] = useState('');
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [offsetVal, setOffsetVal] = useState<number>(0);
  const [urlVal, setUrlVal] = useState<string>('');
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadTargetId, setUploadTargetId] = useState<string | null>(null);

  useEffect(() => {
    setGradeFilter(activeGrade);
    setOnly2026(false);
  }, [activeGrade]);

  useEffect(() => {
    setLangFilter(preferredLang === 'en' ? 'all' : preferredLang);
  }, [preferredLang]);

  const getLocalizedSubject = (b: Book) =>
    preferredLang === 'uz'
      ? b.subjectNameUz || b.subjectName
      : b.subjectNameRu || b.subjectName;

  const gradeScopedBooks =
    gradeFilter === 'all' ? books : books.filter((b) => b.grade === gradeFilter);

  const ruClassBooks = gradeScopedBooks.filter(
    (b) => b.language === 'ru' || isUzbekSubjectBook(b)
  );
  const uzClassBooks = gradeScopedBooks.filter((b) => b.language === 'uz');

  const langScopedBooks = gradeScopedBooks.filter((b) => {
    if (langFilter === 'ru') return b.language === 'ru' || isUzbekSubjectBook(b);
    if (langFilter === 'uz') return b.language === 'uz';
    return true;
  });

  const count2026 = langScopedBooks.filter((b) => b.year === 2026).length;
  const total2026All = books.filter((b) => b.year === 2026).length;

  const filteredBooks = langScopedBooks
    .filter((b) => (only2026 && count2026 > 0 ? b.year === 2026 : true))
    .filter((b) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        b.title.toLowerCase().includes(q) ||
        b.subjectName.toLowerCase().includes(q) ||
        (b.subjectNameRu || '').toLowerCase().includes(q) ||
        (b.subjectNameUz || '').toLowerCase().includes(q) ||
        String(b.year || '').includes(q)
      );
    })
    .sort((a, b) => {
      if (a.grade !== b.grade) return a.grade - b.grade;
      if ((b.year || 0) !== (a.year || 0) && (a.year === 2026 || b.year === 2026)) {
        return (b.year || 0) - (a.year || 0);
      }
      return getLocalizedSubject(a).localeCompare(getLocalizedSubject(b));
    });

  const openSettings = (book: Book) => {
    setEditingBook(book);
    setOffsetVal(book.pageOffset);
    setUrlVal(book.pdfUrl);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBook) return;
    setSavingSettings(true);
    try {
      await onUpdateBook(editingBook.id, {
        pageOffset: offsetVal,
        pdfUrl: urlVal,
      });
      setEditingBook(null);
    } finally {
      setSavingSettings(false);
    }
  };

  const triggerUpload = (bookId: string) => {
    setUploadTargetId(bookId);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uploadTargetId) return;
    setUploadingId(uploadTargetId);
    try {
      await onUploadBookPdf(uploadTargetId, file);
    } finally {
      setUploadingId(null);
      setUploadTargetId(null);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Шапка библиотеки с маскотом Доно и быстрым выбором 1–11 класса */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 shadow-sm border border-slate-200/80 dark:border-slate-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="space-y-1.5">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
              {t.libraryTitleForGrade(gradeFilter)}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t.librarySubtitle}
            </p>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/70 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{t.catalogVerifiedBanner(books.length, total2026All)}</span>
            </div>
          </div>

          <Mascot
            mood="read"
            size={54}
            lang={preferredLang}
            grade={gradeFilter === 'all' ? activeGrade : gradeFilter}
            context="books"
            bubbleText={t.mascotCatalogBubble(gradeFilter)}
          />
        </div>

        {/* Переключатель классов 1–11 */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {GRADES.map((g) => {
            const isSelected = gradeFilter === g;
            return (
              <button
                key={g}
                type="button"
                onClick={() => {
                  setGradeFilter(g);
                  setOnly2026(false);
                  onSelectGrade?.(g);
                }}
                className={`min-h-[38px] px-3 sm:px-3.5 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap transition active:scale-95 cursor-pointer shrink-0 ${
                  isSelected
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-700'
                }`}
              >
                {t.gradeShort(g)}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setGradeFilter('all');
              setOnly2026(false);
            }}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap transition active:scale-95 cursor-pointer shrink-0 ${
              gradeFilter === 'all'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-700'
            }`}
          >
            {t.allGradesBtn} ({books.length})
          </button>
        </div>

        {/* Фильтр языка + быстрый чип изданий 2026 года */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setLangFilter('ru')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition active:scale-95 cursor-pointer shrink-0 ${
              langFilter === 'ru'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {t.filterRu(ruClassBooks.length)}
          </button>

          <button
            type="button"
            onClick={() => setLangFilter('uz')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition active:scale-95 cursor-pointer shrink-0 ${
              langFilter === 'uz'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {t.filterUz(uzClassBooks.length)}
          </button>

          <button
            type="button"
            onClick={() => setLangFilter('all')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition active:scale-95 cursor-pointer shrink-0 ${
              langFilter === 'all'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {t.filterAll(gradeScopedBooks.length)}
          </button>

          {count2026 > 0 && (
            <button
              type="button"
              onClick={() => setOnly2026((v) => !v)}
              className={`inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap transition active:scale-95 cursor-pointer shrink-0 ${
                only2026
                  ? 'bg-amber-400 text-slate-950 shadow-sm ring-2 ring-amber-300'
                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {t.filter2026(count2026)}
            </button>
          )}
        </div>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t.searchPlaceholder}
          className="w-full pl-11 pr-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
        {filteredBooks.map((book) => (
          <div
            key={book.id}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm hover:shadow-md transition flex flex-col justify-between overflow-hidden"
          >
            <div>
              <div className="h-1.5 w-full" style={{ backgroundColor: book.color || '#4f46e5' }} />
              <div className="p-4 flex gap-3.5">
                {/* Официальная обложка учебника */}
                {book.coverUrl ? (
                  <button
                    type="button"
                    onClick={() => onOpenBook(book, 1)}
                    className="w-16 h-22 sm:w-18 sm:h-24 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0 shadow-xs hover:scale-105 transition cursor-pointer"
                  >
                    <img
                      src={book.coverUrl}
                      alt={book.title}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ) : null}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300">
                      {t.gradeShort(book.grade)}
                    </span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {book.language === 'ru' ? t.langBadgeRu : t.langBadgeUz} • {book.totalPages}{' '}
                      {t.pagesCountSuffix}
                    </span>
                    {book.year === 2026 ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-400/95 text-slate-950 shadow-2xs">
                        {t.edition2026Badge}
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300">
                        {t.editionActive2026Badge(book.year || 2024)}
                      </span>
                    )}
                  </div>

                  <h3 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base leading-snug line-clamp-2">
                    {book.title}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                    {book.authors}
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    {book.pagesMode === 'images' || book.localFile ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold">
                        <Zap className="w-3 h-3" />
                        {t.instantBadge}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-semibold">
                        <CheckCircle2 className="w-3 h-3" /> {book.portalSource}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-bold">
                      <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                      {t.pdfVerifiedBadge}
                    </span>
                    {book.pageOffset !== 0 && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                        {t.offsetBadge(book.pageOffset)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="px-4 pb-3.5 pt-2 flex items-center gap-1.5 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => onOpenBook(book, 1)}
                className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white text-xs font-bold transition cursor-pointer"
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                {t.openPdfBtn}
              </button>

              {book.pdfUrl && (
                <a
                  href={book.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={t.downloadPdfTitle}
                  className="min-h-[42px] inline-flex items-center justify-center px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-95 text-indigo-600 dark:text-indigo-400 transition"
                >
                  <Download className="w-4 h-4" />
                </a>
              )}

              <button
                type="button"
                onClick={() => triggerUpload(book.id)}
                disabled={uploadingId === book.id}
                title={t.uploadOwnPdfBtn}
                className="min-h-[42px] inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-95 text-slate-700 dark:text-slate-300 text-xs font-medium transition cursor-pointer"
              >
                <Upload className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => openSettings(book)}
                title={t.settingsModalTitle}
                className="min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-95 text-slate-600 dark:text-slate-400 transition cursor-pointer"
              >
                <Settings2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {editingBook && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl max-w-lg w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 safe-bottom shadow-xl border-t sm:border border-slate-200 dark:border-slate-800 animate-sheet-up">
            <div className="sm:hidden w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mb-3" />
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {t.settingsModalTitle}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {editingBook.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBook(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.offsetBarLabel}
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setOffsetVal((v) => v - 1)}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold cursor-pointer"
                  >
                    −1
                  </button>
                  <input
                    type="number"
                    value={offsetVal}
                    onChange={(e) => setOffsetVal(Number(e.target.value))}
                    className="w-24 text-center py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setOffsetVal((v) => v + 1)}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold cursor-pointer"
                  >
                    +1
                  </button>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {t.pageMapPreview(84, 84 + offsetVal)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                  {t.offsetModalDesc}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  {t.pdfUrlLabel}
                </label>
                <input
                  type="url"
                  value={urlVal}
                  onChange={(e) => setUrlVal(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {editingBook.localFile && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                  <span>{t.usingUploadedText}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await onUpdateBook(editingBook.id, { resetLocal: true });
                      setEditingBook(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-semibold cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> {t.restoreLinkBtn}
                  </button>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingBook(null)}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {t.cancelBtn}
                </button>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm cursor-pointer"
                >
                  {savingSettings ? t.savingBtn : t.saveSettingsBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
