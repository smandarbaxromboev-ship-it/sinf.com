import React, { useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react';
import { Sparkles, Volume2, VolumeX, Send, Loader2 } from 'lucide-react';
import { Lang, UI_TEXT } from '../i18n';

const Dono3DCanvas = lazy(() =>
  import('./Dono3DCanvas').then((m) => ({ default: m.Dono3DCanvas }))
);

export type MascotMood = 'wave' | 'read' | 'thinking' | 'celebrate';
export type MascotContext =
  | 'login'
  | 'schedule'
  | 'books'
  | 'ai'
  | 'reader'
  | 'fact'
  | 'riddle';

interface Props {
  mood?: MascotMood;
  size?: number;
  lang?: Lang;
  grade?: number;
  context?: MascotContext;
  doneCount?: number;
  totalCount?: number;
  bookTitle?: string;
  pageNumber?: number;
  bubbleText?: string;
  showBubble?: boolean;
  autoFetch?: boolean;
  lightBubble?: boolean;
  interactive?: boolean;
  className?: string;
}

const HISTORY_STORAGE_KEY = 'sinfdosh_dono_recent_phrases_v2';

const CLIENT_FACTS: Record<Lang, string[]> = {
  ru: [
    'Слово «алгоритм» произошло от имени великого математика Аль-Хорезми из Хорезма! 🦉✨',
    'В обсерватории Мирзо Улугбека в Самарканде длину года вычислили с точностью до секунды! 🔭',
    'Свет от Солнца летит до Земли 8 минут 20 секунд — мы видим Солнце немного в прошлом! ☀️',
    'Абу Райхан Беруни за 500 лет до Колумба математически предсказал континент за океаном! 🌍',
    'У осьминога целых три сердца, а молния в 5 раз горячее поверхности Солнца! ⚡',
    'Человеческий мозг во время решения задач вырабатывает энергию для маленькой лампочки! 💡',
  ],
  uz: [
    '«Algoritm» atamasi buyuk vatandoshimiz Muhammad al-Xorazmiy nomidan kelib chiqqan! 🦉✨',
    'Mirzo Ulug‘bek Samarqandda yulduz yilini soniyalar aniqligida hisoblab chiqqan! 🔭',
    'Quyosh nuri Yerga 8 daqiqa-yu 20 soniyada yetib keladi! ☀️',
    'Abu Rayhon Beruniy Kolumbdan 500 yil oldin okean ortidagi qit’ani hisoblab topgan! 🌍',
    'Sakkizoyoqning uchta yuragi bor, chaqmoq esa Quyosh yuzasidan 5 barobar issiq! ⚡',
    'Miyangiz qiziqarli misol yechayotganda kichik chiroqchani yoqadigan quvvat chiqaradi! 💡',
  ],
  en: [
    'The word "algorithm" comes from the great Khwarazmian mathematician Al-Khwarizmi! 🦉✨',
    'Ulugh Beg’s Samarkand observatory measured the solar year within seconds of modern clocks! 🔭',
    'Sunlight takes 8 minutes and 20 seconds to reach Earth — you always see the Sun in the past! ☀️',
    'Al-Biruni mathematically predicted the Americas 500 years before Columbus! 🌍',
    'Octopuses have three hearts, and lightning is five times hotter than the Sun’s surface! ⚡',
    'Your brain generates enough electrical power while solving problems to light a small bulb! 💡',
  ],
};

const CLIENT_RIDDLES: Record<Lang, string[]> = {
  ru: [
    'Что увеличивается в полтора раза, если перевернуть вверх ногами? (Число 6 превращается в 9!) 🧩',
    'Что принадлежит тебе, но другие называют это чаще тебя? (Твоё имя!) ✨',
    'Каких камней не бывает ни в одном море? (Сухих!) 🌊',
    'У какого слона нет хобота? (У шахматного!) ♟️',
    'Чем больше из неё берёшь, тем больше она становится. Что это? (Яма!) 🦉',
    'Что идёт не двигаясь с места? (Время!) ⏳',
  ],
  uz: [
    'Nimani teskari aylantirsangiz, u kattalashadi? (6 raqami 9 ga aylanadi!) 🧩',
    'U sizniki, lekin uni boshqalar sizdan ko‘proq aytadi. Bu nima? (Ismingiz!) ✨',
    'Dengiz tubida qanday tosh bo‘lmaydi? (Quruq tosh!) 🌊',
    'Qaysi filning xartumi bo‘lmaydi? (Shaxmatdagi filning!) ♟️',
    'Undan qancha olsangiz, shuncha kattalashadi. Bu nima? (Chuqur!) 🦉',
    'Oyog‘i yo‘q, ammo to‘xtamay yuradi. Bu nima? (Vaqt!) ⏳',
  ],
  en: [
    'What becomes 50% larger when flipped upside down? (The number 6 turns into 9!) 🧩',
    'What belongs to you, yet others use it far more than you do? (Your name!) ✨',
    'What kind of stones are never found in any sea? (Dry stones!) 🌊',
    'The more you take away from it, the bigger it gets. What is it? (A hole!) 🦉',
    'What has keys that open no locks and space with no room? (A keyboard!) ⌨️',
  ],
};

function getRecentPhrases(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-16) : [];
  } catch {
    return [];
  }
}

function pushRecentPhrase(phrase: string) {
  try {
    const clean = phrase.trim();
    if (!clean) return;
    const prev = getRecentPhrases().filter((p) => p !== clean);
    prev.push(clean);
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(prev.slice(-16)));
  } catch {
    // ignore
  }
}

function pickLocalFallback(lang: Lang, mode: MascotContext | 'ask', customQ?: string): string {
  if (customQ) {
    return lang === 'uz'
      ? 'Zo‘r savol! Batafsil tahlil uchun «AI-repetitor» bo‘limini oching — birga yechamiz! 🦉✨'
      : lang === 'en'
      ? 'Great question! Open the "AI Tutor" tab — we’ll solve it step-by-step! 🦉✨'
      : 'Классный вопрос! Открой вкладку «ИИ-репетитор» — разберём подробно по шагам! 🦉✨';
  }
  const pool = mode === 'riddle' ? CLIENT_RIDDLES[lang] : CLIENT_FACTS[lang];
  const recent = new Set(getRecentPhrases());
  const available = pool.filter((x) => !recent.has(x));
  const list = available.length > 0 ? available : pool;
  return list[Math.floor(Math.random() * list.length)];
}

export const Mascot: React.FC<Props> = ({
  mood = 'wave',
  size = 96,
  lang = 'ru',
  grade = 8,
  context = 'schedule',
  doneCount,
  totalCount,
  bookTitle,
  pageNumber,
  bubbleText,
  showBubble = true,
  autoFetch = true,
  lightBubble = false,
  interactive = true,
  className = '',
}) => {
  const t = UI_TEXT[lang];
  const [aiText, setAiText] = useState<string | null>(null);
  const [aiMood, setAiMood] = useState<MascotMood | null>(null);
  const [loading, setLoading] = useState(false);
  const [jumpTrigger, setJumpTrigger] = useState(0);
  const [askOpen, setAskOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const clickCounterRef = useRef(0);

  useEffect(() => {
    const onResize = () => setIsMobileViewport(window.innerWidth < 640);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const fetchGeminiPhrase = useCallback(
    async (overrideMode?: MascotContext | 'ask', customQuestion?: string) => {
      const targetMode = overrideMode || context;
      setLoading(true);
      setJumpTrigger((c) => c + 1);

      try {
        const avoidPhrases = getRecentPhrases();
        const res = await fetch('/api/ai/mascot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            lang,
            grade,
            context: targetMode,
            doneCount,
            totalCount,
            bookTitle,
            pageNumber,
            question: customQuestion,
            avoidPhrases,
          }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.text) {
          const fresh = String(data.text).trim();
          setAiText(fresh);
          if (data.mood) setAiMood(data.mood as MascotMood);
          pushRecentPhrase(fresh);
          return;
        }
      } catch {
        // fallback below
      } finally {
        setLoading(false);
      }

      const fallback = pickLocalFallback(lang, targetMode, customQuestion);
      setAiText(fallback);
      setAiMood(targetMode === 'riddle' || targetMode === 'fact' ? 'thinking' : mood);
      pushRecentPhrase(fallback);
    },
    [lang, grade, context, doneCount, totalCount, bookTitle, pageNumber, mood]
  );

  useEffect(() => {
    if (!interactive || !autoFetch || !showBubble) return;
    fetchGeminiPhrase(context);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive, autoFetch, showBubble, lang, grade, context]);

  useEffect(() => {
    return () => {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleMascotClick = () => {
    if (!interactive || loading) return;
    clickCounterRef.current += 1;
    const nextMode: MascotContext = clickCounterRef.current % 2 === 1 ? 'fact' : 'riddle';
    fetchGeminiPhrase(nextMode);
  };

  const handleSpeak = (e: React.MouseEvent) => {
    e.stopPropagation();
    const textToRead = aiText || bubbleText;
    if (!textToRead || !('speechSynthesis' in window)) return;

    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(textToRead);
    const voices = window.speechSynthesis.getVoices();
    const targetPrefix = lang === 'uz' ? 'uz' : lang === 'en' ? 'en' : 'ru';
    const matched = voices.find((v) => v.lang?.toLowerCase().startsWith(targetPrefix));
    if (matched) utter.voice = matched;
    utter.lang = lang === 'uz' ? 'uz-UZ' : lang === 'en' ? 'en-US' : 'ru-RU';
    utter.rate = 1.02;
    utter.pitch = 1.1;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const handleAskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const q = question.trim();
    if (!q || loading) return;
    setQuestion('');
    setAskOpen(false);
    fetchGeminiPhrase('ask', q);
  };

  const effectiveMood: MascotMood = loading ? 'thinking' : aiMood || mood;
  const activeText = aiText || bubbleText;
  const renderedSize = isMobileViewport && size >= 84 ? Math.min(size, 74) : size;
  const isHeroSize = renderedSize >= 70;
  const tooltipText =
    lang === 'uz'
      ? '3D Dononi aylantiring yoki yangi AI fikr uchun ustiga bosing!'
      : lang === 'en'
      ? 'Drag to spin 3D Dono 360° or tap for a fresh AI fact!'
      : 'Крути 3D-Доно на 360° мышкой/пальцем или нажми для новой мысли ИИ!';

  return (
    <div
      className={`flex items-center gap-2.5 sm:gap-3.5 select-none max-w-full ${className}`}
    >
      <div className="relative shrink-0 flex flex-col items-center">
        <div
          aria-hidden="true"
          style={{
            width: Math.round(renderedSize * 0.92),
            height: Math.round(renderedSize * 0.92),
            background:
              'radial-gradient(circle, rgba(250,204,21,0.32) 0%, rgba(56,189,248,0.20) 48%, rgba(99,102,241,0) 74%)',
          }}
          className="absolute inset-0 m-auto rounded-full pointer-events-none"
        />
        <Suspense
          fallback={
            <div
              style={{ width: renderedSize, height: renderedSize }}
              className="rounded-full bg-gradient-to-br from-indigo-500/30 to-violet-600/30 animate-pulse"
            />
          }
        >
          <Dono3DCanvas
            mood={effectiveMood}
            size={renderedSize}
            speaking={speaking}
            jumpTrigger={jumpTrigger}
            interactive={interactive}
            onTap={handleMascotClick}
            title={tooltipText}
          />
        </Suspense>

        {interactive && isHeroSize && (
          <span
            className={`-mt-1.5 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-extrabold tracking-wide shadow-xs pointer-events-none whitespace-nowrap ${
              lightBubble
                ? 'bg-amber-400 text-slate-950'
                : 'bg-indigo-600 text-white'
            }`}
          >
            {lang === 'uz' ? '✨ 3D • 360°' : lang === 'en' ? '✨ 3D • Spin' : '✨ 3D • 360°'}
          </span>
        )}
      </div>

      {showBubble && (activeText || loading) && (
        <div
          className={`relative min-w-0 flex-1 max-w-xl px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-2xl border text-xs leading-snug shadow-sm transition text-left ${
            lightBubble
              ? 'bg-indigo-950/60 border-white/25 text-white'
              : 'bg-white dark:bg-slate-800 border-indigo-200/80 dark:border-indigo-700/70 text-slate-800 dark:text-slate-100'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div onClick={handleMascotClick} className="min-w-0 flex-1 cursor-pointer">
              <span
                className={`inline-flex items-center gap-1 font-extrabold mr-1.5 ${
                  lightBubble ? 'text-amber-300' : 'text-indigo-600 dark:text-indigo-400'
                }`}
              >
                <Sparkles className="w-3 h-3 inline shrink-0" />
                {lang === 'ru' ? 'Доно 3D AI:' : 'Dono 3D AI:'}
              </span>
              {loading ? (
                <span className="inline-flex items-center gap-1.5 opacity-85 italic">
                  <Loader2 className="w-3 h-3 animate-spin inline" />
                  {t.mascotThinking}
                </span>
              ) : (
                <span className="font-semibold break-words">{activeText}</span>
              )}
            </div>

            {interactive && !loading && activeText && (
              <button
                type="button"
                onClick={handleSpeak}
                title={t.mascotSpeakTitle}
                className={`p-1 rounded-lg shrink-0 transition cursor-pointer ${
                  lightBubble
                    ? 'hover:bg-white/20 text-indigo-100'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400'
                }`}
              >
                {speaking ? (
                  <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          {interactive && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={loading}
                onClick={(e) => {
                  e.stopPropagation();
                  fetchGeminiPhrase('fact');
                }}
                className={`min-h-[26px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition active:scale-95 disabled:opacity-50 cursor-pointer ${
                  lightBubble
                    ? 'bg-white/20 hover:bg-white/30 text-white'
                    : 'bg-indigo-50 dark:bg-indigo-950/70 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 text-indigo-700 dark:text-indigo-300'
                }`}
              >
                {t.mascotFactBtn}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={(e) => {
                  e.stopPropagation();
                  fetchGeminiPhrase('riddle');
                }}
                className={`min-h-[26px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition active:scale-95 disabled:opacity-50 cursor-pointer ${
                  lightBubble
                    ? 'bg-white/20 hover:bg-white/30 text-white'
                    : 'bg-violet-50 dark:bg-violet-950/70 hover:bg-violet-100 dark:hover:bg-violet-900/70 text-violet-700 dark:text-violet-300'
                }`}
              >
                {t.mascotRiddleBtn}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setAskOpen((v) => !v);
                }}
                className={`min-h-[26px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition active:scale-95 cursor-pointer ${
                  lightBubble
                    ? 'bg-amber-400/95 hover:bg-amber-400 text-slate-950'
                    : 'bg-amber-100 dark:bg-amber-950/70 hover:bg-amber-200 text-amber-900 dark:text-amber-300'
                }`}
              >
                {t.mascotAskBtn}
              </button>
            </div>
          )}

          {askOpen && interactive && (
            <form
              onSubmit={handleAskSubmit}
              onClick={(e) => e.stopPropagation()}
              className="mt-2 flex items-center gap-1.5"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={t.mascotAskPlaceholder}
                autoFocus
                className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-amber-400 ${
                  lightBubble
                    ? 'bg-slate-950/45 border border-white/25 text-white placeholder:text-indigo-200'
                    : 'bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                }`}
              />
              <button
                type="submit"
                disabled={!question.trim() || loading}
                className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Send className="w-3 h-3" />
                {t.mascotSendBtn}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
