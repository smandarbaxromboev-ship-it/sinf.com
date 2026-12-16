import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Book, Lesson, QuizQuestion } from '../types';
import { UI_TEXT, getLocalizedSubjectName, sanitizeClientAiError } from '../i18n';
import { MarkdownRenderer } from './MarkdownRenderer';
import { QuizWidget } from './QuizWidget';
import { Mascot } from './Mascot';
import {
  X,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Crop,
  Sparkles,
  CheckCircle2,
  Upload,
  Loader2,
  Send,
  SlidersHorizontal,
  Moon,
  Sun,
  FileSearch,
  Copy,
  Check,
  Trash2,
  RotateCcw,
  BookOpen,
  FileText,
  Square,
  Download,
} from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const FLIP_MS = 700;

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
type DragAction = 'draw' | 'move' | 'nw' | 'ne' | 'sw' | 'se' | null;
type CropAiMode =
  | 'explain'
  | 'notebook_ready'
  | 'simpler'
  | 'translate_uz_ru'
  | 'page_quiz'
  | 'similar'
  | 'followup';

interface AiTurn {
  role: 'user' | 'assistant';
  content: string;
  quiz?: QuizQuestion[] | null;
  isError?: boolean;
  streaming?: boolean;
}

interface Spread {
  l: number;
  r: number;
}

const spreadOf = (p: number, double: boolean): Spread => {
  if (!double) return { l: 0, r: p };
  if (p <= 1) return { l: 0, r: 1 };
  const l = p % 2 === 0 ? p : p - 1;
  return { l, r: l + 1 };
};

// ---------- Источник страниц: готовые картинки (мгновенно) или PDF-файл (если свой/офлайн) ----------
function usePageSource(book: Book, reload: number) {
  const imageMode = book.pagesMode === 'images';
  const [total, setTotal] = useState<number>(book.totalPages || 0);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pdfImgs, setPdfImgs] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState<boolean>(!imageMode);
  const [error, setError] = useState<string | null>(null);
  const inflight = useRef<Set<number>>(new Set());
  const preloaded = useRef<Set<number>>(new Set());

  useEffect(() => {
    let cancelled = false;
    let task: pdfjsLib.PDFDocumentLoadingTask | null = null;
    inflight.current.clear();
    preloaded.current.clear();
    setPdfImgs({});
    setPdfDoc(null);
    setError(null);
    setTotal(book.totalPages || 0);

    if (imageMode) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const open = async () => {
      const candidateUrls =
        !book.localFile && /^https:\/\//i.test(book.pdfUrl || '')
          ? [book.pdfUrl, `/api/books/${book.id}/pdf?v=${reload}`]
          : [`/api/books/${book.id}/pdf?v=${reload}`];

      for (const candidateUrl of candidateUrls) {
        try {
          task = pdfjsLib.getDocument({
            url: candidateUrl,
            rangeChunkSize: 1048576,
            disableAutoFetch: false,
          });
          const doc = await task.promise;
          if (cancelled) return;
          setPdfDoc(doc);
          setTotal(doc.numPages);
          setLoading(false);
          return;
        } catch {
          try {
            task?.destroy();
          } catch {
            // ignore
          }
        }
      }
      if (!cancelled) {
        setError('pdf');
        setLoading(false);
      }
    };
    open();
    return () => {
      cancelled = true;
      try {
        task?.destroy();
      } catch {
        // ignore
      }
    };
  }, [book.id, imageMode, reload]);

  const get = (n: number): string | null => {
    if (n < 1 || (total > 0 && n > total)) return null;
    return imageMode ? `/api/books/${book.id}/page/${n}` : pdfImgs[n] || null;
  };

  const request = useCallback(
    (n: number) => {
      if (n < 1 || (total > 0 && n > total)) return;
      if (imageMode) {
        if (preloaded.current.has(n)) return;
        preloaded.current.add(n);
        const img = new Image();
        img.src = `/api/books/${book.id}/page/${n}`;
        return;
      }
      if (!pdfDoc || pdfImgs[n] || inflight.current.has(n)) return;
      inflight.current.add(n);
      (async () => {
        try {
          const page = await pdfDoc.getPage(n);
          const vp = page.getViewport({ scale: 1.7 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(vp.width);
          canvas.height = Math.floor(vp.height);
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          const url = canvas.toDataURL('image/jpeg', 0.84);
          setPdfImgs((prev) => ({ ...prev, [n]: url }));
        } catch {
          // ignore
        } finally {
          inflight.current.delete(n);
        }
      })();
    },
    [imageMode, pdfDoc, pdfImgs, total, book.id]
  );

  const markMissing = useCallback(
    (n: number) => {
      // Никогда не обрезаем книгу, если у неё известно точное число страниц в каталоге!
      if (imageMode && (!book.totalPages || n > book.totalPages) && n > 1) {
        setTotal((t) => (t > 0 ? Math.min(t, n - 1) : t));
      }
    },
    [imageMode, book.totalPages]
  );

  return { total, loading, error, get, request, markMissing };
}

// ---------- Лицо страницы ----------
const PageFace: React.FC<{
  n: number;
  src: string | null;
  w: number;
  h: number;
  side: 'left' | 'right' | 'single';
  register: (n: number, el: HTMLImageElement | null) => void;
  onRatio: (r: number) => void;
  onMissing: (n: number) => void;
}> = ({ n, src, w, h, side, register, onRatio, onMissing }) => {
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    setRetryCount(0);
  }, [src, n]);

  const effectiveSrc =
    src && retryCount > 0
      ? `${src}${src.includes('?') ? '&' : '?'}retry=${retryCount}`
      : src;

  return (
    <div className="relative bg-[#fdfcf8] overflow-hidden" style={{ width: w, height: h }}>
      {n > 0 && effectiveSrc && (
        <img
          ref={(el) => register(n, el)}
          src={effectiveSrc}
          alt=""
          draggable={false}
          onLoad={(e) => {
            const img = e.currentTarget;
            img.style.opacity = '1';
            if (img.naturalWidth > 0) onRatio(img.naturalWidth / img.naturalHeight);
          }}
          onError={() => {
            if (retryCount < 2) {
              window.setTimeout(() => setRetryCount((r) => r + 1), 350);
            } else {
              onMissing(n);
            }
          }}
          className="absolute inset-0 w-full h-full object-fill select-none transition-opacity duration-200"
          style={{ opacity: 0 }}
        />
      )}
      {n > 0 && !effectiveSrc && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-slate-300" />
        </div>
      )}
      <div
        className="absolute inset-y-0 pointer-events-none"
        style={
          side === 'left'
            ? { right: 0, width: '9%', background: 'linear-gradient(to left, rgba(0,0,0,0.22), transparent)' }
            : side === 'right'
            ? { left: 0, width: '9%', background: 'linear-gradient(to right, rgba(0,0,0,0.22), transparent)' }
            : { left: 0, width: '4%', background: 'linear-gradient(to right, rgba(0,0,0,0.14), transparent)' }
        }
      />
    </div>
  );
};

interface Props {
  initialBook: Book;
  initialBookPage: number;
  activeLesson: Lesson | null;
  allBooks: Book[];
  lang: 'ru' | 'uz' | 'en';
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  onClose: () => void;
  onToggleLessonComplete?: (lessonId: string) => Promise<void>;
  onUpdateBookOffset: (bookId: string, newOffset: number) => Promise<void>;
  onUploadBookPdf: (bookId: string, file: File) => Promise<void>;
}

export const PdfReaderModal: React.FC<Props> = ({
  initialBook,
  initialBookPage,
  activeLesson,
  allBooks,
  lang,
  darkMode = false,
  onToggleDarkMode,
  onClose,
  onToggleLessonComplete,
  onUpdateBookOffset,
  onUploadBookPdf,
}) => {
  const t = UI_TEXT[lang];
  const [currentBook, setCurrentBook] = useState<Book>(initialBook);
  const [reload, setReload] = useState(0);
  const source = usePageSource(currentBook, reload);
  const { total } = source;

  const [cur, setCur] = useState<number>(Math.max(1, initialBookPage + initialBook.pageOffset));
  const curRef = useRef(cur);
  curRef.current = cur;

  const [zoom, setZoom] = useState(1);
  const [spreadPref, setSpreadPref] = useState<'auto' | 'double' | 'single'>('auto');
  const [ratio, setRatio] = useState(0.72);
  const [box, setBox] = useState({ w: 900, h: 600 });
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const imgRefs = useRef<Map<number, HTMLImageElement>>(new Map());

  const [flip, setFlip] = useState<{ dir: 'next' | 'prev'; from: Spread; to: Spread; anchor: number } | null>(null);
  const [flipActive, setFlipActive] = useState(false);
  const flipRef = useRef(flip);
  flipRef.current = flip;
  const flipTimer = useRef<number | null>(null);

  const [pageInput, setPageInput] = useState('');
  const [showOffsetBar, setShowOffsetBar] = useState(false);

  // обводка
  const [cropMode, setCropMode] = useState(false);
  const [dragAction, setDragAction] = useState<DragAction>(null);
  const [dragOrigin, setDragOrigin] = useState<{ mx: number; my: number; rect: CropRect } | null>(null);
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const pinchRef = useRef<{ dist: number; startZoom: number } | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // ИИ
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiImage, setAiImage] = useState<string | null>(null);
  const [aiPageNum, setAiPageNum] = useState(1);
  const [aiConversation, setAiConversation] = useState<AiTurn[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStage, setAiStage] = useState<'scan' | 'solve'>('scan');
  const [aiSeconds, setAiSeconds] = useState(0);
  const [followupInput, setFollowupInput] = useState('');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const lastAiRef = useRef<{ mode: CropAiMode; custom?: string } | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const aiScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const updated = allBooks.find((b) => b.id === currentBook.id);
    if (updated) setCurrentBook(updated);
  }, [allBooks, currentBook.id]);

  // размеры области чтения
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [aiPanelOpen]);

  // На портретном телефоне — 1 крупная страница во весь экран; на планшете и в горизонтальном режиме — разворот на 2 страницы!
  const isCompactPhone = box.w < 640;
  const double =
    spreadPref === 'double'
      ? true
      : spreadPref === 'single'
      ? false
      : box.w >= 740 || (box.w >= 620 && box.w > box.h * 1.05);
  const pad = isCompactPhone ? 6 : 22;
  const framePad = isCompactPhone ? 16 : 24;
  const availW = Math.max(190, box.w - pad * 2 - framePad);
  const availH = Math.max(200, box.h - pad * 2 - (isCompactPhone ? 54 : 60));
  const pageW = Math.floor(
    Math.min(double ? availW / 2 : availW, availH * ratio) * zoom
  );
  const pageH = Math.floor(pageW / ratio);
  const bookW = double ? pageW * 2 : pageW;

  const spread = spreadOf(cur, double);
  const pn = (n: number) => (n >= 1 && (total === 0 || n <= total) ? n : 0);
  const bookPageOf = (n: number) => Math.max(1, n - currentBook.pageOffset);

  const finishFlip = useCallback(() => {
    if (flipTimer.current) {
      window.clearTimeout(flipTimer.current);
      flipTimer.current = null;
    }
    const f = flipRef.current;
    if (f) {
      setCur(f.anchor);
      curRef.current = f.anchor;
    }
    setFlip(null);
    setFlipActive(false);
  }, []);

  const go = useCallback(
    (anchorRaw: number) => {
      const max = total > 0 ? total : 9999;
      const anchor = Math.min(Math.max(1, anchorRaw), max);
      if (flipRef.current) finishFlip();
      const from = spreadOf(curRef.current, double);
      const to = spreadOf(anchor, double);
      setCropRect(null);
      if (from.l === to.l && from.r === to.r) {
        setCur(anchor);
        return;
      }
      const dir: 'next' | 'prev' = anchor > curRef.current ? 'next' : 'prev';
      setFlip({ dir, from, to, anchor });
      setFlipActive(false);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => setFlipActive(true))
      );
      flipTimer.current = window.setTimeout(() => {
        setCur(anchor);
        curRef.current = anchor;
        setFlip(null);
        setFlipActive(false);
        flipTimer.current = null;
      }, FLIP_MS + 40);
    },
    [double, total, finishFlip]
  );

  const goNext = useCallback(() => {
    const s = spreadOf(curRef.current, double);
    const next = double ? Math.max(s.l, s.r) + 1 : curRef.current + 1;
    if (total > 0 && next > total) return;
    go(next);
  }, [double, go, total]);

  const goPrev = useCallback(() => {
    const s = spreadOf(curRef.current, double);
    const prev = double ? (s.l >= 1 ? s.l - 1 : 0) : curRef.current - 1;
    if (prev < 1) return;
    go(prev);
  }, [double, go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'Escape' && !cropMode) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goNext, goPrev, cropMode, onClose]);

  useEffect(() => () => {
    if (flipTimer.current) window.clearTimeout(flipTimer.current);
    aiAbortRef.current?.abort();
  }, []);

  // заранее грузим страницы вокруг текущей
  useEffect(() => {
    const s = spreadOf(cur, double);
    const start = Math.max(1, Math.min(s.l || s.r, s.r) - 2);
    for (let n = start; n <= start + 8; n++) source.request(n);
  }, [cur, double, source.request, source.loading]);

  useEffect(() => {
    const s = spreadOf(cur, double);
    const first = pn(s.l) || pn(s.r);
    setPageInput(String(bookPageOf(first || cur)));
  }, [cur, double, currentBook.pageOffset]);

  const jumpToBookPage = (bp: number) => go(bp + currentBook.pageOffset);

  const handleBookSwitch = (id: string) => {
    const b = allBooks.find((x) => x.id === id);
    if (!b) return;
    if (flipTimer.current) window.clearTimeout(flipTimer.current);
    setFlip(null);
    setFlipActive(false);
    setCurrentBook(b);
    setCur(Math.max(1, 1 + b.pageOffset));
    setCropMode(false);
    setCropRect(null);
  };

  const registerImg = useCallback((n: number, el: HTMLImageElement | null) => {
    if (el) imgRefs.current.set(n, el);
    else imgRefs.current.delete(n);
  }, []);

  // ---------- рисование страницы / листа ----------
  const face = (n: number, side: 'left' | 'right' | 'single') => (
    <PageFace
      n={pn(n)}
      src={pn(n) ? source.get(n) : null}
      w={pageW}
      h={pageH}
      side={side}
      register={registerImg}
      onRatio={(r) => setRatio((prev) => (Math.abs(prev - r) > 0.01 ? r : prev))}
      onMissing={source.markMissing}
    />
  );

  const shade = (opacityFrom: number, opacityTo: number, toRight: boolean) => (
    <div
      className="absolute inset-0 pointer-events-none"
      style={{
        background: toRight
          ? 'linear-gradient(to right, rgba(0,0,0,0.5), rgba(0,0,0,0.05))'
          : 'linear-gradient(to left, rgba(0,0,0,0.5), rgba(0,0,0,0.05))',
        opacity: flipActive ? opacityTo : opacityFrom,
        transition: `opacity ${FLIP_MS}ms ease-in-out`,
      }}
    />
  );

  const renderBook = () => {
    // неподвижные страницы
    let leftPage = spread.l;
    let rightPage = spread.r;
    if (flip) {
      if (double) {
        if (flip.dir === 'next') {
          leftPage = flip.from.l;
          rightPage = flip.to.r;
        } else {
          leftPage = flip.to.l;
          rightPage = flip.from.r;
        }
      } else {
        rightPage = flip.dir === 'next' ? flip.to.r : flip.from.r;
      }
    }

    let leaf: React.ReactNode = null;
    if (flip) {
      const common: React.CSSProperties = {
        position: 'absolute',
        top: 0,
        width: pageW,
        height: pageH,
        transformStyle: 'preserve-3d',
        zIndex: 30,
        transition: flipActive ? `transform ${FLIP_MS}ms cubic-bezier(.4,.05,.2,1)` : 'none',
        willChange: 'transform',
      };
      const faceStyle: React.CSSProperties = {
        position: 'absolute',
        inset: 0,
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden',
        overflow: 'hidden',
        boxShadow: '0 0 30px rgba(0,0,0,0.35)',
      };
      const blank = (
        <div className="w-full h-full bg-[#f3f0e6]" />
      );

      if (double && flip.dir === 'next') {
        leaf = (
          <div style={{ ...common, left: pageW, transformOrigin: 'left center', transform: `rotateY(${flipActive ? -180 : 0}deg)` }}>
            <div style={faceStyle}>
              {face(flip.from.r, 'right')}
              {shade(0, 0.6, true)}
            </div>
            <div style={{ ...faceStyle, transform: 'rotateY(180deg)' }}>
              {face(flip.to.l, 'left')}
              {shade(0.6, 0, false)}
            </div>
          </div>
        );
      } else if (double) {
        leaf = (
          <div style={{ ...common, left: 0, transformOrigin: 'right center', transform: `rotateY(${flipActive ? 180 : 0}deg)` }}>
            <div style={faceStyle}>
              {face(flip.from.l, 'left')}
              {shade(0, 0.6, false)}
            </div>
            <div style={{ ...faceStyle, transform: 'rotateY(180deg)' }}>
              {face(flip.to.r, 'right')}
              {shade(0.6, 0, true)}
            </div>
          </div>
        );
      } else if (flip.dir === 'next') {
        leaf = (
          <div style={{ ...common, left: 0, transformOrigin: 'left center', transform: `rotateY(${flipActive ? -180 : 0}deg)` }}>
            <div style={faceStyle}>
              {face(flip.from.r, 'single')}
              {shade(0, 0.6, true)}
            </div>
            <div style={{ ...faceStyle, transform: 'rotateY(180deg)' }}>{blank}</div>
          </div>
        );
      } else {
        leaf = (
          <div style={{ ...common, left: 0, transformOrigin: 'left center', transform: `rotateY(${flipActive ? 0 : -180}deg)` }}>
            <div style={faceStyle}>
              {face(flip.to.r, 'single')}
              {shade(0.6, 0, true)}
            </div>
            <div style={{ ...faceStyle, transform: 'rotateY(180deg)' }}>{blank}</div>
          </div>
        );
      }
    }

    const canPrev = cur > 1;
    const canNext = total === 0 || (pn(spread.r) || pn(spread.l) || cur) < total;

    return (
      <div className="relative flex items-center justify-center" style={{ perspective: Math.max(1500, pageW * 4) }}>
        {/* Видимая левая кнопка перелистывания книги */}
        {!cropMode && (
          <button
            type="button"
            aria-label="prev"
            disabled={!canPrev}
            onClick={goPrev}
            className="hidden sm:flex items-center justify-center w-10 h-10 rounded-full bg-slate-900/75 hover:bg-indigo-600 disabled:opacity-25 text-white border border-white/15 shadow-xl transition mr-3 shrink-0 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {/* Обложка и стопка бумажных страниц реальной открытой книги */}
        <div className="p-1.5 sm:p-2 rounded-xl bg-gradient-to-b from-slate-700 via-slate-800 to-slate-900 shadow-[0_30px_70px_rgba(0,0,0,0.65)] border border-white/10">
          <div
            className="relative rounded-[2px] bg-[#f5f2e8]"
            style={{
              width: bookW,
              height: pageH,
              boxShadow: double
                ? '-3px 0 0 #e6e2d6, -6px 0 0 #d4cfc2, 3px 0 0 #e6e2d6, 6px 0 0 #d4cfc2'
                : '3px 0 0 #e6e2d6, 6px 0 0 #d4cfc2',
            }}
          >
            {double ? (
              <>
                <div className="absolute top-0 left-0">
                  {leftPage ? (
                    face(leftPage, 'left')
                  ) : (
                    <div
                      className="bg-gradient-to-br from-slate-800 to-slate-900 flex items-center justify-center text-white/20"
                      style={{ width: pageW, height: pageH }}
                    >
                      <BookOpen className="w-12 h-12" />
                    </div>
                  )}
                </div>
                <div className="absolute top-0" style={{ left: pageW }}>
                  {face(rightPage, 'right')}
                </div>
              </>
            ) : (
              <div className="absolute top-0 left-0">{face(rightPage, 'single')}</div>
            )}
            {leaf}

            {/* Центральный корешок разворота книги */}
            {double && (
              <div
                className="absolute top-0 bottom-0 pointer-events-none z-40"
                style={{
                  left: pageW - 2,
                  width: 4,
                  background:
                    'linear-gradient(to right, rgba(0,0,0,0.22), rgba(255,255,255,0.18), rgba(0,0,0,0.28))',
                }}
              />
            )}

            {/* Зоны клика по краям страниц с живым уголком */}
            {!cropMode && (
              <>
                <button
                  type="button"
                  aria-label="prev-edge"
                  disabled={!canPrev}
                  onClick={goPrev}
                  className="group absolute left-0 top-0 bottom-0 z-40 w-[13%] cursor-pointer disabled:pointer-events-none flex items-center justify-start pl-2 hover:bg-gradient-to-r hover:from-black/15 hover:to-transparent transition"
                >
                  <span className="opacity-0 group-hover:opacity-100 transition p-1.5 rounded-full bg-slate-900/70 text-white shadow">
                    <ChevronLeft className="w-5 h-5" />
                  </span>
                </button>
                <button
                  type="button"
                  aria-label="next-edge"
                  disabled={!canNext}
                  onClick={goNext}
                  className="group absolute right-0 top-0 bottom-0 z-40 w-[13%] cursor-pointer disabled:pointer-events-none flex items-center justify-end pr-2 hover:bg-gradient-to-l hover:from-black/15 hover:to-transparent transition"
                >
                  <span className="opacity-0 group-hover:opacity-100 transition p-1.5 rounded-full bg-slate-900/70 text-white shadow">
                    <ChevronRight className="w-5 h-5" />
                  </span>
                </button>
              </>
            )}

            {/* слой обводки */}
            <div
              ref={overlayRef}
              onPointerDown={startOverlayDraw}
              onPointerMove={handlePointerMove}
              onPointerUp={() => setDragAction(null)}
              style={{ touchAction: cropMode ? 'none' : 'auto' }}
              className={`absolute inset-0 z-50 ${cropMode ? 'cursor-crosshair bg-indigo-950/10' : 'pointer-events-none'}`}
            >
              {cropRect && cropRect.w > 10 && cropRect.h > 10 && (
                <div
                  onPointerDown={(e) => startBoxTransform('move', e)}
                  style={{ left: cropRect.x, top: cropRect.y, width: cropRect.w, height: cropRect.h }}
                  className="absolute border-2 border-indigo-500 bg-indigo-500/10 shadow-[0_0_0_9999px_rgba(2,6,23,0.5)] cursor-move pointer-events-auto rounded-md"
                >
                  {(['nw', 'ne', 'sw', 'se'] as const).map((c) => (
                    <div
                      key={c}
                      onPointerDown={(e) => startBoxTransform(c, e)}
                      className={`absolute w-6 h-6 sm:w-5 sm:h-5 rounded-full bg-white border-2 border-indigo-600 shadow-md ${
                        c === 'nw'
                          ? '-top-3 -left-3 sm:-top-2.5 sm:-left-2.5 cursor-nwse-resize'
                          : c === 'ne'
                          ? '-top-3 -right-3 sm:-top-2.5 sm:-right-2.5 cursor-nesw-resize'
                          : c === 'sw'
                          ? '-bottom-3 -left-3 sm:-bottom-2.5 sm:-left-2.5 cursor-nesw-resize'
                          : '-bottom-3 -right-3 sm:-bottom-2.5 sm:-right-2.5 cursor-nwse-resize'
                      }`}
                    />
                  ))}

                  {!dragAction && (
                    <div
                      style={{
                        left: Math.max(-cropRect.x + 4, Math.min(0, bookW - cropRect.x - Math.min(bookW - 8, 360))),
                        maxWidth: Math.max(200, bookW - 8),
                      }}
                      className={`hidden sm:flex absolute ${
                        cropRect.y + cropRect.h > pageH - 90 ? '-top-12' : '-bottom-12'
                      } flex-wrap items-center gap-1.5 z-30 min-w-max`}
                    >
                      {([
                        ['explain', t.explainBtn, 'bg-indigo-600 hover:bg-indigo-700'],
                        ['notebook_ready', t.notebookReadyBtn, 'bg-emerald-600 hover:bg-emerald-700'],
                        ['translate_uz_ru', t.translateUzRuBtn, 'bg-sky-600 hover:bg-sky-700'],
                      ] as const).map(([mode, label, cls]) => (
                        <button
                          key={mode}
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            explainSelection(mode);
                          }}
                          className={`px-3 py-2 rounded-xl text-white text-xs font-extrabold shadow-xl whitespace-nowrap cursor-pointer ${cls}`}
                        >
                          {label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setCropRect(null);
                        }}
                        className="px-2.5 py-2 rounded-xl bg-white text-slate-800 text-xs font-bold shadow-xl cursor-pointer"
                      >
                        {t.resetCropBtn}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Видимая правая кнопка перелистывания книги */}
        {!cropMode && (
          <button
            type="button"
            aria-label="next"
            disabled={!canNext}
            onClick={goNext}
            className="hidden sm:flex items-center justify-center w-10 h-10 rounded-full bg-slate-900/75 hover:bg-indigo-600 disabled:opacity-25 text-white border border-white/15 shadow-xl transition ml-3 shrink-0 cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>
    );
  };

  // ---------- обводка ----------
  const getRel = (e: React.PointerEvent<HTMLElement>) => {
    const r = overlayRef.current?.getBoundingClientRect();
    if (!r) return { x: 0, y: 0, maxW: 1, maxH: 1 };
    return {
      x: Math.max(0, Math.min(e.clientX - r.left, r.width)),
      y: Math.max(0, Math.min(e.clientY - r.top, r.height)),
      maxW: r.width,
      maxH: r.height,
    };
  };
  function startOverlayDraw(e: React.PointerEvent<HTMLDivElement>) {
    if (!cropMode) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = getRel(e);
    setDragAction('draw');
    const init = { x: p.x, y: p.y, w: 0, h: 0 };
    setDragOrigin({ mx: p.x, my: p.y, rect: init });
    setCropRect(init);
  }
  function startBoxTransform(action: DragAction, e: React.PointerEvent<HTMLElement>) {
    if (!cropMode || !cropRect) return;
    e.stopPropagation();
    overlayRef.current?.setPointerCapture(e.pointerId);
    const p = getRel(e);
    setDragAction(action);
    setDragOrigin({ mx: p.x, my: p.y, rect: { ...cropRect } });
  }
  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!cropMode || !dragAction || !dragOrigin) return;
    const p = getRel(e);
    const dx = p.x - dragOrigin.mx;
    const dy = p.y - dragOrigin.my;
    const o = dragOrigin.rect;
    const MIN = 24;
    if (dragAction === 'draw') {
      setCropRect({ x: Math.min(dragOrigin.mx, p.x), y: Math.min(dragOrigin.my, p.y), w: Math.abs(p.x - dragOrigin.mx), h: Math.abs(p.y - dragOrigin.my) });
    } else if (dragAction === 'move') {
      setCropRect({ ...o, x: Math.max(0, Math.min(o.x + dx, p.maxW - o.w)), y: Math.max(0, Math.min(o.y + dy, p.maxH - o.h)) });
    } else if (dragAction === 'se') {
      setCropRect({ ...o, w: Math.max(MIN, Math.min(o.w + dx, p.maxW - o.x)), h: Math.max(MIN, Math.min(o.h + dy, p.maxH - o.y)) });
    } else if (dragAction === 'nw') {
      const nx = Math.max(0, Math.min(o.x + dx, o.x + o.w - MIN));
      const ny = Math.max(0, Math.min(o.y + dy, o.y + o.h - MIN));
      setCropRect({ x: nx, y: ny, w: o.w + (o.x - nx), h: o.h + (o.y - ny) });
    } else if (dragAction === 'ne') {
      const ny = Math.max(0, Math.min(o.y + dy, o.y + o.h - MIN));
      setCropRect({ x: o.x, y: ny, w: Math.max(MIN, Math.min(o.w + dx, p.maxW - o.x)), h: o.h + (o.y - ny) });
    } else if (dragAction === 'sw') {
      const nx = Math.max(0, Math.min(o.x + dx, o.x + o.w - MIN));
      setCropRect({ x: nx, y: o.y, w: o.w + (o.x - nx), h: Math.max(MIN, Math.min(o.h + dy, p.maxH - o.y)) });
    }
  }

  const handleTouchStart = (e: React.TouchEvent) => {
    if (cropMode) return;
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = { dist: Math.hypot(dx, dy), startZoom: zoom };
      swipeStartRef.current = null;
      return;
    }
    if (e.touches.length === 1 && zoom <= 1.05) {
      swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    if (cropMode || e.touches.length !== 2 || !pinchRef.current) return;
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    const dist = Math.hypot(dx, dy);
    if (pinchRef.current.dist > 10) {
      const nextZ = Math.min(2.4, Math.max(0.7, +(pinchRef.current.startZoom * (dist / pinchRef.current.dist)).toFixed(2)));
      setZoom(nextZ);
    }
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) {
      pinchRef.current = null;
    }
    if (cropMode || !swipeStartRef.current || e.changedTouches.length !== 1 || zoom > 1.05) {
      swipeStartRef.current = null;
      return;
    }
    const dx = e.changedTouches[0].clientX - swipeStartRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) goNext();
      else goPrev();
    }
  };

  // ---------- вырезка для ИИ (JPEG до 1600 px, чтобы запрос не зависал) ----------
  const toJpeg = (canvas: HTMLCanvasElement, maxSide = 1600): string => {
    const k = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
    if (k >= 1) return canvas.toDataURL('image/jpeg', 0.86);
    const out = document.createElement('canvas');
    out.width = Math.round(canvas.width * k);
    out.height = Math.round(canvas.height * k);
    const ctx = out.getContext('2d');
    ctx?.drawImage(canvas, 0, 0, out.width, out.height);
    return out.toDataURL('image/jpeg', 0.86);
  };

  const cropToDataUrl = (): { url: string; page: number } | null => {
    if (!cropRect || cropRect.w < 16 || cropRect.h < 16) return null;

    // Если обводка захватывает сразу обе страницы разворота — склеиваем разворот и вырезаем с запасом 18px
    if (double && spread.l > 0 && cropRect.x < pageW - 14 && cropRect.x + cropRect.w > pageW + 14) {
      const leftImg = imgRefs.current.get(spread.l);
      const rightImg = imgRefs.current.get(spread.r);
      if (leftImg?.naturalWidth && rightImg?.naturalWidth) {
        const fullW = leftImg.naturalWidth + rightImg.naturalWidth;
        const fullH = Math.max(leftImg.naturalHeight, rightImg.naturalHeight);
        const fullCanvas = document.createElement('canvas');
        fullCanvas.width = fullW;
        fullCanvas.height = fullH;
        const fctx = fullCanvas.getContext('2d');
        if (fctx) {
          fctx.fillStyle = '#fff';
          fctx.fillRect(0, 0, fullW, fullH);
          fctx.drawImage(leftImg, 0, 0);
          fctx.drawImage(rightImg, leftImg.naturalWidth, 0);
          const kx = fullW / (pageW * 2);
          const ky = fullH / pageH;
          const padPx = Math.round(18 * kx);
          const sx = Math.max(0, Math.floor(cropRect.x * kx - padPx));
          const sy = Math.max(0, Math.floor(cropRect.y * ky - padPx));
          const ex = Math.min(fullW, Math.ceil((cropRect.x + cropRect.w) * kx + padPx));
          const ey = Math.min(fullH, Math.ceil((cropRect.y + cropRect.h) * ky + padPx));
          const out = document.createElement('canvas');
          out.width = Math.max(16, ex - sx);
          out.height = Math.max(16, ey - sy);
          const octx = out.getContext('2d');
          if (octx) {
            octx.fillStyle = '#fff';
            octx.fillRect(0, 0, out.width, out.height);
            octx.drawImage(fullCanvas, sx, sy, out.width, out.height, 0, 0, out.width, out.height);
            return { url: toJpeg(out, 1750), page: bookPageOf(spread.l) };
          }
        }
      }
    }

    const cx = cropRect.x + cropRect.w / 2;
    const isRight = !double || cx > pageW || !pn(spread.l);
    const pageNo = double ? (isRight ? spread.r : spread.l) : spread.r;
    const img = imgRefs.current.get(pageNo);
    if (!img || !img.naturalWidth) return null;
    const x0 = double && isRight ? pageW : 0;
    const kx = img.naturalWidth / pageW;
    const ky = img.naturalHeight / pageH;
    // Запас 18px сверху и по краям, чтобы заголовок 1-го упражнения и 1-й рисунок никогда не обрезались
    const padPx = Math.round(18 * kx);
    const sx = Math.max(0, Math.floor((cropRect.x - x0) * kx - padPx));
    const sy = Math.max(0, Math.floor(cropRect.y * ky - padPx));
    const ex = Math.min(img.naturalWidth, Math.ceil((cropRect.x - x0 + cropRect.w) * kx + padPx));
    const ey = Math.min(img.naturalHeight, Math.ceil((cropRect.y + cropRect.h) * ky + padPx));
    const sw = ex - sx;
    const sh = ey - sy;
    if (sw < 8 || sh < 8) return null;
    const c = document.createElement('canvas');
    c.width = sw;
    c.height = sh;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return { url: toJpeg(c, 1650), page: bookPageOf(pageNo) };
  };

  const wholeSpreadToDataUrl = (): { url: string; page: number } | null => {
    const nums = (double ? [spread.l, spread.r] : [spread.r]).filter((n) => pn(n));
    const imgs = nums.map((n) => imgRefs.current.get(n)).filter((i): i is HTMLImageElement => !!i && i.naturalWidth > 0);
    if (imgs.length === 0) return null;
    const c = document.createElement('canvas');
    c.width = imgs.reduce((s, i) => s + i.naturalWidth, 0);
    c.height = Math.max(...imgs.map((i) => i.naturalHeight));
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    let x = 0;
    for (const i of imgs) {
      ctx.drawImage(i, x, 0);
      x += i.naturalWidth;
    }
    return { url: toJpeg(c, 1800), page: bookPageOf(nums[0]) };
  };

  // ---------- запросы к ИИ (живой стриминг по шагам) ----------
  useEffect(() => {
    if (!aiLoading) return;
    setAiSeconds(0);
    const id = window.setInterval(() => setAiSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [aiLoading]);

  useEffect(() => {
    const el = aiScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [aiConversation, aiLoading]);

  const stopAi = () => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setAiLoading(false);
    setAiConversation((p) =>
      p
        .map((turn) => (turn.streaming ? { ...turn, streaming: false } : turn))
        .filter((turn) => turn.content.trim().length > 0 || turn.isError)
    );
  };

  const copySafe = async (text: string, idx: number) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx((c) => (c === idx ? null : c)), 1800);
    } catch {
      // ignore
    }
  };

  const callAi = async (
    image: string,
    pageNum: number,
    mode: CropAiMode,
    custom: string | undefined,
    prev: AiTurn[]
  ) => {
    aiAbortRef.current?.abort();
    const ctrl = new AbortController();
    aiAbortRef.current = ctrl;

    lastAiRef.current = { mode, custom };
    setAiStage('scan');
    setAiLoading(true);
    setAiConversation((p) => [...p, { role: 'assistant', content: '', streaming: true }]);

    const updateLastTurn = (patch: Partial<AiTurn>) => {
      setAiConversation((p) => {
        if (p.length === 0) return p;
        const copy = [...p];
        copy[copy.length - 1] = { ...copy[copy.length - 1], ...patch };
        return copy;
      });
    };

    try {
      const res = await fetch('/api/ai/explain-crop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          stream: true,
          imageBase64: image,
          bookTitle: currentBook.title,
          pageNumber: pageNum,
          homeworkText: activeLesson?.homeworkText || '',
          grade: currentBook.grade || 8,
          lang,
          mode,
          previousConversation:
            prev.length > 0
              ? prev
                  .filter((x) => !x.isError && x.content.trim())
                  .map((x) => ({ role: x.role, content: x.content }))
              : undefined,
          customQuestion: custom,
        }),
      });

      if (!res.ok) {
        let errText = '';
        try {
          const j = await res.json();
          if (j?.error) errText = j.error;
        } catch {
          // ignore
        }
        throw new Error(sanitizeClientAiError(errText, lang));
      }

      if (!res.body) {
        const data = await res.json();
        updateLastTurn({ content: data.answer, quiz: data.quiz || null, streaming: false });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let gotDone = false;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          let evt: any;
          try {
            evt = JSON.parse(line);
          } catch {
            continue;
          }
          if (evt.type === 'stage') {
            setAiStage(evt.stage === 'solve' ? 'solve' : 'scan');
          } else if (evt.type === 'chunk') {
            setAiStage('solve');
            updateLastTurn({ content: evt.content || '', streaming: true });
          } else if (evt.type === 'done') {
            gotDone = true;
            updateLastTurn({
              content: evt.answer || '',
              quiz: evt.quiz || null,
              streaming: false,
            });
          } else if (evt.type === 'error') {
            throw new Error(sanitizeClientAiError(evt.error, lang));
          }
        }
      }

      if (!gotDone) {
        updateLastTurn({ streaming: false });
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      updateLastTurn({
        content: sanitizeClientAiError(err?.message, lang),
        isError: true,
        streaming: false,
      });
    } finally {
      if (aiAbortRef.current === ctrl) {
        aiAbortRef.current = null;
        setAiLoading(false);
      }
    }
  };

  const modeLabel = (mode: CropAiMode, custom?: string) =>
    mode === 'notebook_ready' ? t.notebookReadyBtn
    : mode === 'translate_uz_ru' ? t.translateUzRuBtn
    : mode === 'page_quiz' ? t.pageQuizBtn
    : mode === 'simpler' ? t.explainSimplerBtn
    : mode === 'similar' ? t.similarExampleBtn
    : mode === 'followup' ? custom || ''
    : t.explainBtn;

  const startAi = (shot: { url: string; page: number } | null, mode: CropAiMode) => {
    if (!shot) return;
    setAiImage(shot.url);
    setAiPageNum(shot.page);
    setAiPanelOpen(true);
    setCropMode(false);
    setCropRect(null);
    const first: AiTurn = { role: 'user', content: `${modeLabel(mode)} • ${t.pageShort} ${shot.page}` };
    setAiConversation([first]);
    callAi(shot.url, shot.page, mode, undefined, []);
  };

  const explainSelection = (mode: CropAiMode) => startAi(cropToDataUrl(), mode);
  const explainWhole = (mode: CropAiMode = 'explain') => startAi(wholeSpreadToDataUrl(), mode);

  const askFollowup = (mode: CropAiMode, custom?: string) => {
    if (!aiImage || aiLoading) return;
    const label = modeLabel(mode, custom);
    if (!label.trim()) return;
    const prev = aiConversation;
    setAiConversation([...prev, { role: 'user', content: label }]);
    if (mode === 'followup') setFollowupInput('');
    callAi(aiImage, aiPageNum, mode, custom, prev);
  };

  const retryAi = () => {
    const last = lastAiRef.current;
    if (!last || !aiImage || aiLoading) return;
    const cleaned = aiConversation.filter((x) => !x.isError);
    setAiConversation(cleaned);
    callAi(aiImage, aiPageNum, last.mode, last.custom, cleaned.slice(0, -1));
  };

  const handleUploadChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await onUploadBookPdf(currentBook.id, file);
    setReload((c) => c + 1);
    e.target.value = '';
  };

  const selectableBooks = allBooks.filter(
    (b) =>
      b.grade === currentBook.grade &&
      (b.id === currentBook.id
        ? true
        : lang === 'uz'
        ? b.language === 'uz'
        : lang === 'en'
        ? true
        : b.language === 'ru' || b.subjectKey === 'uzbek_lang' || b.subjectKey === 'uzbek_lit')
  );

  const shownFirst = pn(spread.l) || pn(spread.r) || cur;
  const shownLast = pn(spread.r) || pn(spread.l) || cur;

  return (
    <div className="fixed inset-0 z-50 h-dvh bg-slate-950 flex flex-col">
      <input ref={uploadInputRef} type="file" accept="application/pdf" className="hidden" onChange={handleUploadChange} />

      {/* Адаптивная верхняя панель для телефона, планшета и ПК */}
      <div className="safe-top bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-2.5 sm:px-5 py-2 z-20 space-y-2">
        {/* Строка 1: выбор книги, перелистывание и закрытие — идеально влезает даже на экран 320px! */}
        <div className="flex items-center justify-between gap-1.5 sm:gap-2">
          <select
            value={currentBook.id}
            onChange={(e) => handleBookSwitch(e.target.value)}
            className="min-w-0 flex-1 sm:flex-initial max-w-[140px] sm:max-w-[240px] md:max-w-[280px] min-h-[36px] px-2 sm:px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate"
          >
            {(selectableBooks.length > 0 ? selectableBooks : allBooks).map((b) => (
              <option key={b.id} value={b.id}>
                {getLocalizedSubjectName(b, lang)}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-0.5 sm:gap-1 bg-slate-100 dark:bg-slate-800 px-1 sm:px-1.5 py-1 rounded-xl shrink-0">
            <button type="button" onClick={goPrev} disabled={cur <= 1} className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 active:scale-90 cursor-pointer">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const v = parseInt(pageInput, 10);
                if (!isNaN(v)) jumpToBookPage(v);
              }}
              className="flex items-center gap-0.5 sm:gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              <input
                type="number"
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                className="w-10 sm:w-14 text-center py-0.5 sm:py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white"
              />
              <span className="text-[11px] text-slate-500 dark:text-slate-400">/{total ? Math.max(1, total - currentBook.pageOffset) : '…'}</span>
            </form>
            <button type="button" onClick={goNext} disabled={total > 0 && shownLast >= total} className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 active:scale-90 cursor-pointer">
              <ChevronRight className="w-4 h-4" />
            </button>
            <div className="hidden sm:flex items-center gap-1 pl-1 border-l border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setSpreadPref(double ? 'single' : 'double')}
                title={
                  double
                    ? lang === 'uz'
                      ? '1 sahifa rejimi'
                      : lang === 'en'
                      ? 'Switch to single page'
                      : 'Переключить на 1 страницу'
                    : lang === 'uz'
                    ? 'Kitob kabi 2 sahifa rejimi'
                    : lang === 'en'
                    ? 'Open 2-page book spread'
                    : 'Открыть разворот на 2 страницы как книгу'
                }
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  double
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {double ? <BookOpen className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
                <span>
                  {double
                    ? lang === 'uz'
                      ? '2 bet'
                      : lang === 'en'
                      ? '2 pp.'
                      : '2 стр.'
                    : lang === 'uz'
                    ? '1 bet'
                    : lang === 'en'
                    ? '1 p.'
                    : '1 стр.'}
                </span>
              </button>
              <button type="button" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))} className="p-1 rounded hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer">
                <ZoomOut className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.15).toFixed(2)))} className="p-1 rounded hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer">
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* На ПК и широких планшетах главные кнопки прямо в 1-й строке */}
            <button
              type="button"
              onClick={() => {
                setCropMode((v) => !v);
                setCropRect(null);
              }}
              className={`hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition shadow-xs cursor-pointer ${
                cropMode ? 'bg-amber-400 text-slate-950 ring-2 ring-amber-300' : 'bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white'
              }`}
            >
              <Crop className="w-4 h-4" />
              <span>{cropMode ? t.selectTaskActiveBtn : t.dontUnderstandBtn}</span>
            </button>
            {activeLesson && onToggleLessonComplete && (
              <button
                type="button"
                onClick={() => onToggleLessonComplete(activeLesson.id)}
                className={`hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  activeLesson.completed ? 'bg-emerald-700 text-white ring-2 ring-emerald-400' : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{activeLesson.completed ? t.hwMarkedDoneBtn : t.iDidHwBtn}</span>
              </button>
            )}
            {onToggleDarkMode && (
              <button type="button" onClick={onToggleDarkMode} className="hidden sm:inline-flex p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-amber-300 cursor-pointer">
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}
            {currentBook.pdfUrl && (
              <a
                href={currentBook.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={t.downloadPdfTitle}
                className="hidden sm:inline-flex p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-indigo-600 dark:text-indigo-400 cursor-pointer"
              >
                <Download className="w-4 h-4" />
              </a>
            )}
            <button type="button" onClick={() => setShowOffsetBar((v) => !v)} className="hidden sm:inline-flex p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer">
              <SlidersHorizontal className="w-4 h-4" />
            </button>
            <button type="button" onClick={onClose} className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 active:scale-95 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Строка 2 для телефона и портретного планшета: все действия удобно под палец без вылезания за экран */}
        <div className="flex md:hidden items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              setCropMode((v) => !v);
              setCropRect(null);
            }}
            className={`flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold transition active:scale-[0.98] shadow-xs whitespace-nowrap cursor-pointer ${
              cropMode ? 'bg-amber-400 text-slate-950 ring-2 ring-amber-300' : 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white'
            }`}
          >
            <Crop className="w-4 h-4 shrink-0" />
            <span>{cropMode ? t.selectTaskActiveBtn : t.dontUnderstandBtn}</span>
          </button>

          {activeLesson && onToggleLessonComplete && (
            <button
              type="button"
              onClick={() => onToggleLessonComplete(activeLesson.id)}
              className={`min-h-[38px] inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap transition active:scale-[0.98] cursor-pointer shrink-0 ${
                activeLesson.completed ? 'bg-emerald-700 text-white' : 'bg-emerald-600 text-white'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{activeLesson.completed ? t.hwMarkedDoneBtn : t.doneBtn}</span>
            </button>
          )}

          <div className="flex sm:hidden items-center gap-1 shrink-0">
            <button type="button" onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.2).toFixed(2)))} className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
              <ZoomOut className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(2)))} className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
              <ZoomIn className="w-4 h-4" />
            </button>
            {currentBook.pdfUrl && (
              <a
                href={currentBook.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={t.downloadPdfTitle}
                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-indigo-600 dark:text-indigo-400"
              >
                <Download className="w-4 h-4" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setShowOffsetBar((v) => !v)}
              className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>

        {activeLesson && (
          <div className="px-3 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 text-[11px] sm:text-xs font-bold text-indigo-950 dark:text-indigo-200 truncate">
            {t.hwPrefix} {activeLesson.homeworkText || t.bySchedule}
          </div>
        )}

        {showOffsetBar && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-300">
              <span className="font-semibold">{t.offsetBarLabel}</span>
              <button type="button" onClick={() => onUpdateBookOffset(currentBook.id, currentBook.pageOffset - 1)} className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-bold cursor-pointer">−1</button>
              <span className="font-bold text-indigo-600 dark:text-indigo-400 px-2">{currentBook.pageOffset >= 0 ? `+${currentBook.pageOffset}` : currentBook.pageOffset}</span>
              <button type="button" onClick={() => onUpdateBookOffset(currentBook.id, currentBook.pageOffset + 1)} className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-bold cursor-pointer">+1</button>
              <span className="text-slate-500 dark:text-slate-400">{t.sheetMappingInfo(bookPageOf(shownFirst), shownFirst)}</span>
            </div>
            <button type="button" onClick={() => uploadInputRef.current?.click()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-bold cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {t.uploadOwnPdfBtn}
            </button>
          </div>
        )}

        {cropMode && (
          <div className="bg-amber-50 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-100 px-3.5 py-2 rounded-xl text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
            <span className="flex-1 min-w-[200px]">{t.cropHint}</span>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button type="button" onClick={() => explainWhole('explain')} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer">
                <FileSearch className="w-3.5 h-3.5" />
                {t.explainFullPageBtn}
              </button>
              <button type="button" onClick={() => explainWhole('page_quiz')} className="px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-bold cursor-pointer">
                {t.pageQuizBtn}
              </button>
              <button type="button" onClick={() => { setCropMode(false); setCropRect(null); }} className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-amber-300 dark:border-slate-600 text-amber-900 dark:text-slate-200 font-bold cursor-pointer">
                {t.cancelBtn}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Рабочая зона */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden relative">
        <div
          ref={viewportRef}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className={`flex-1 overflow-y-auto ${
            zoom > 1.02 ? 'overflow-x-auto' : 'overflow-x-hidden'
          } bg-gradient-to-b from-slate-800 to-slate-950 relative`}
        >
          {source.loading ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-white">
              <Loader2 className="w-10 h-10 animate-spin text-indigo-400" />
              <span className="text-sm font-semibold">{t.loadingBookMsg}</span>
            </div>
          ) : source.error ? (
            <div className="h-full flex items-center justify-center p-4">
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 max-w-md text-center space-y-3">
                <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">
                  {lang === 'uz'
                    ? 'Darslikni ochib bo‘lmadi.'
                    : lang === 'en'
                    ? 'Could not open textbook.'
                    : 'Не удалось открыть учебник.'}
                </p>
                <button type="button" onClick={() => setReload((c) => c + 1)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">
                  <RotateCcw className="w-4 h-4" /> {t.retryBtn}
                </button>
              </div>
            </div>
          ) : (
            <div
              className="min-h-full flex flex-col items-center justify-center py-2 sm:py-5 gap-2.5 sm:gap-4 safe-bottom"
              style={zoom > 1.02 ? { minWidth: bookW + pad * 2 + 16 } : undefined}
            >
              {renderBook()}

              <div className="px-3.5 py-2 rounded-2xl bg-slate-900/90 border border-white/10 text-white flex items-center gap-3 w-[calc(100%-16px)] max-w-lg">
                <span className="text-[11px] font-bold text-indigo-300 shrink-0">
                  {t.pageShort} {bookPageOf(shownFirst)}
                  {shownLast !== shownFirst ? `–${bookPageOf(shownLast)}` : ''}
                </span>
                <input
                  type="range"
                  min={1}
                  max={Math.max(1, total)}
                  value={Math.min(cur, Math.max(1, total))}
                  onChange={(e) => go(Number(e.target.value))}
                  className="flex-1 accent-indigo-500 cursor-pointer"
                />
                <span className="text-[11px] text-slate-400 shrink-0">{Math.max(1, total - currentBook.pageOffset)}</span>
              </div>
            </div>
          )}
        </div>

        {/* Мобильная нижняя панель кнопок после обводки рамки (никогда не уезжает за край экрана телефона!) */}
        {cropMode && cropRect && cropRect.w > 12 && cropRect.h > 12 && !dragAction && (
          <div className="sm:hidden fixed inset-x-2.5 bottom-3 safe-bottom z-50 p-2 rounded-2xl bg-slate-900 border border-white/15 shadow-lg flex flex-wrap items-center justify-center gap-1.5 animate-sheet-up">
            {([
              ['explain', t.explainBtn, 'bg-indigo-600'],
              ['notebook_ready', t.notebookReadyBtn, 'bg-emerald-600'],
              ['translate_uz_ru', t.translateUzRuBtn, 'bg-sky-600'],
            ] as const).map(([mode, label, cls]) => (
              <button
                key={mode}
                type="button"
                onClick={() => explainSelection(mode)}
                className={`px-3 py-2 rounded-xl text-white text-xs font-extrabold shadow ${cls}`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCropRect(null)}
              className="px-3 py-2 rounded-xl bg-white text-slate-900 text-xs font-bold"
            >
              {t.resetCropBtn}
            </button>
          </div>
        )}

        {/* Кнопка возврата к открытому разбору ИИ на телефоне/планшете */}
        {!aiPanelOpen && aiConversation.length > 0 && (
          <button
            type="button"
            onClick={() => setAiPanelOpen(true)}
            className="fixed bottom-16 right-4 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-2xl active:scale-95 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>{t.aiExplainHeader(aiPageNum)}</span>
          </button>
        )}

        {aiPanelOpen && (
          <>
            <div
              onClick={() => setAiPanelOpen(false)}
              className="lg:hidden fixed inset-0 z-40 bg-slate-950/60"
            />
            <div className="fixed lg:static inset-x-0 bottom-0 z-50 lg:z-auto w-full lg:w-[450px] xl:w-[500px] h-[78dvh] sm:h-[70dvh] lg:h-auto rounded-t-3xl lg:rounded-none bg-white dark:bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 flex flex-col shrink-0 shadow-xl safe-bottom animate-sheet-up">
              <div className="lg:hidden pt-2 bg-gradient-to-r from-indigo-50 to-violet-50 dark:from-indigo-950/60 dark:to-violet-950/60 rounded-t-3xl">
                <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600 mx-auto" />
              </div>
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-indigo-50 to-violet-50 dark:from-indigo-950/60 dark:to-violet-950/60">
              <div className="flex items-center gap-2">
                <Mascot mood={aiLoading ? 'thinking' : 'read'} size={34} lang={lang} showBubble={false} interactive={false} />
                <span className="font-extrabold text-sm text-slate-900 dark:text-white">{t.aiExplainHeader(aiPageNum)}</span>
              </div>
              <div className="flex items-center gap-1">
                {aiConversation.length > 0 && (
                  <button type="button" onClick={() => setAiConversation([])} title={t.clearChatBtn} className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-500 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button type="button" onClick={() => setAiPanelOpen(false)} className="p-1 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-slate-500 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div ref={aiScrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
              {aiImage && (
                <div className="p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5">{t.croppedFragmentLabel(aiPageNum)}</div>
                  <img src={aiImage} alt="" className="max-h-40 rounded-lg border border-slate-200 dark:border-slate-700 mx-auto object-contain bg-white" />
                </div>
              )}

              {/* Видимая панель текущей операции ИИ */}
              {aiLoading && (
                <div className="p-3.5 rounded-2xl bg-indigo-50/90 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-950 dark:text-indigo-100 space-y-2.5 shadow-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-extrabold">
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span>
                        {aiStage === 'scan'
                          ? lang === 'uz'
                            ? '1/2 • 1-mashqdan oxirigacha o‘qilmoqda...'
                            : lang === 'en'
                            ? 'Step 1/2 • Reading all exercises top to bottom...'
                            : 'Шаг 1/2 • Чтение всех заданий сверху вниз...'
                          : lang === 'uz'
                          ? '2/2 • Tartib bilan jonli yechilmoqda...'
                          : lang === 'en'
                          ? 'Step 2/2 • Writing live step-by-step solutions...'
                          : 'Шаг 2/2 • Живое пошаговое решение по порядку...'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="tabular-nums text-[11px] font-bold text-indigo-600 dark:text-indigo-300">
                        {aiSeconds} {t.secShort}
                      </span>
                      <button
                        type="button"
                        onClick={stopAi}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Square className="w-3 h-3" />
                        <span>{t.stopSpeakBtnLabel}</span>
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[10px] font-bold">
                    <div
                      className={`px-2 py-1 rounded-lg flex items-center gap-1.5 ${
                        aiStage === 'scan'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      <span>{aiStage === 'scan' ? '⏳' : '✅'}</span>
                      <span className="truncate">
                        {lang === 'uz'
                          ? '1-rasm va barcha ustunlar'
                          : lang === 'en'
                          ? '1st figure & all columns'
                          : '1-й рисунок и обе колонки'}
                      </span>
                    </div>
                    <div
                      className={`px-2 py-1 rounded-lg flex items-center gap-1.5 ${
                        aiStage === 'solve'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      <span>{aiStage === 'solve' ? '✍️' : '2'}</span>
                      <span className="truncate">
                        {lang === 'uz'
                          ? 'Batafsil javob yozish'
                          : lang === 'en'
                          ? 'Complete solutions'
                          : 'Запись всех ответов'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {aiConversation.map((turn, index) => {
                if (turn.streaming && !turn.content) return null;
                return (
                  <div
                    key={index}
                    className={`rounded-2xl p-3.5 ${
                      turn.role === 'user'
                        ? 'bg-indigo-600 text-white ml-8 text-xs font-semibold'
                        : turn.isError
                        ? 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200'
                        : 'bg-slate-50 dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {turn.isError ? (
                      <div className="space-y-2.5">
                        <div className="text-sm font-semibold">⚠️ {turn.content}</div>
                        <button type="button" onClick={retryAi} disabled={aiLoading} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50">
                          <RotateCcw className="w-3.5 h-3.5" /> {t.retryBtn}
                        </button>
                      </div>
                    ) : turn.role === 'assistant' ? (
                      <>
                        <MarkdownRenderer content={turn.content} />
                        {turn.streaming && (
                          <span className="inline-block w-2 h-4 ml-1 align-middle bg-indigo-500 animate-pulse rounded-xs" />
                        )}
                        {turn.quiz && turn.quiz.length > 0 && <QuizWidget questions={turn.quiz} lang={lang} />}
                        {!turn.streaming && (
                          <div className="mt-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-700 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => copySafe(turn.content, index)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-700 cursor-pointer"
                            >
                              {copiedIdx === index ? <><Check className="w-3.5 h-3.5 text-emerald-500" /><span>{t.copiedBtnLabel}</span></> : <><Copy className="w-3.5 h-3.5" /><span>{t.copyBtnLabel}</span></>}
                            </button>
                            <button type="button" onClick={() => setAiConversation((p) => p.filter((_, i) => i !== index))} title={t.deleteMsgTitle} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-rose-500 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer">
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{t.deleteMsgBtnLabel}</span>
                            </button>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <span className="flex-1 whitespace-pre-wrap">{turn.content}</span>
                        <button type="button" onClick={() => setAiConversation((p) => p.filter((_, i) => i !== index))} title={t.deleteMsgTitle} className="p-1 rounded-md text-rose-200 hover:bg-rose-500/30 hover:text-white shrink-0 cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 space-y-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {([
                  ['notebook_ready', t.notebookReadyBtn, 'bg-emerald-100 dark:bg-emerald-950/70 hover:bg-emerald-200 text-emerald-950 dark:text-emerald-200'],
                  ['simpler', `💡 ${t.explainSimplerBtn}`, 'bg-amber-100 dark:bg-amber-950/70 hover:bg-amber-200 text-amber-950 dark:text-amber-200'],
                  ['translate_uz_ru', t.translateUzRuBtn, 'bg-sky-100 dark:bg-sky-950/70 hover:bg-sky-200 text-sky-950 dark:text-sky-200'],
                  ['page_quiz', t.pageQuizBtn, 'bg-violet-100 dark:bg-violet-950/70 hover:bg-violet-200 text-violet-950 dark:text-violet-200'],
                  ['similar', `🔁 ${t.similarExampleBtn}`, 'bg-indigo-100 dark:bg-indigo-950/70 hover:bg-indigo-200 text-indigo-950 dark:text-indigo-200'],
                ] as const).map(([mode, label, cls]) => (
                  <button key={mode} type="button" disabled={aiLoading} onClick={() => askFollowup(mode)} className={`px-2.5 py-1.5 rounded-xl disabled:opacity-50 text-[11px] font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${cls}`}>
                    {label}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (followupInput.trim()) askFollowup('followup', followupInput.trim());
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={followupInput}
                  onChange={(e) => setFollowupInput(e.target.value)}
                  placeholder={t.followupPlaceholder}
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button type="submit" disabled={aiLoading || !followupInput.trim()} className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white cursor-pointer">
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
