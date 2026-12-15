import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Sparkles, Volume2, VolumeX, Send, Loader2 } from 'lucide-react';
import { Lang, UI_TEXT } from '../i18n';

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
  size = 60,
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
  const uidRef = useRef(`dono-${Math.random().toString(36).slice(2, 8)}`);
  const [aiText, setAiText] = useState<string | null>(null);
  const [aiMood, setAiMood] = useState<MascotMood | null>(null);
  const [loading, setLoading] = useState(false);
  const [bouncing, setBouncing] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const clickCounterRef = useRef(0);

  const fetchGeminiPhrase = useCallback(
    async (overrideMode?: MascotContext | 'ask', customQuestion?: string) => {
      const targetMode = overrideMode || context;
      setLoading(true);
      setBouncing(true);
      window.setTimeout(() => setBouncing(false), 420);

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

      // Гарантированный мгновенный ответ даже без сети или ключа на Vercel
      const fallback = pickLocalFallback(lang, targetMode, customQuestion);
      setAiText(fallback);
      setAiMood(targetMode === 'riddle' || targetMode === 'fact' ? 'thinking' : mood);
      pushRecentPhrase(fallback);
    },
    [lang, grade, context, doneCount, totalCount, bookTitle, pageNumber, mood]
  );

  // При каждом открытии экрана, смене языка или класса Доно генерирует СВЕЖУЮ неповторяющуюся мысль!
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
  const bodyGradId = `${uidRef.current}-body`;
  const bellyGradId = `${uidRef.current}-belly`;
  const goldGradId = `${uidRef.current}-gold`;

  return (
    <div className={`inline-flex items-start sm:items-center gap-3 select-none max-w-full ${className}`}>
      <button
        type="button"
        onClick={handleMascotClick}
        aria-label="Mascot Dono AI"
        title={lang === 'uz' ? 'Yangi AI fikr uchun Dononi bosing!' : 'Нажмите на Доно для новой мысли от ИИ!'}
        style={{ width: size, height: size }}
        className={`relative shrink-0 transition-transform duration-300 ${
          interactive ? 'cursor-pointer hover:scale-105 active:scale-95' : 'cursor-default'
        } ${bouncing ? '-translate-y-1.5 scale-110' : 'mascot-float'}`}
      >
        <svg
          viewBox="0 0 120 120"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full drop-shadow-md overflow-visible"
        >
          <defs>
            <linearGradient id={bodyGradId} x1="20" y1="22" x2="100" y2="108" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6366F1" />
              <stop offset="55%" stopColor="#4F46E5" />
              <stop offset="100%" stopColor="#7C3AED" />
            </linearGradient>
            <linearGradient id={bellyGradId} x1="36" y1="54" x2="84" y2="102" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#EEF2FF" />
              <stop offset="100%" stopColor="#E0E7FF" />
            </linearGradient>
            <linearGradient id={goldGradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FDE047" />
              <stop offset="100%" stopColor="#F59E0B" />
            </linearGradient>
          </defs>

          {(effectiveMood === 'thinking' || effectiveMood === 'celebrate') && (
            <circle
              cx="60"
              cy="64"
              r="48"
              fill={`url(#${goldGradId})`}
              opacity="0.22"
              className="animate-pulse"
            />
          )}

          <ellipse cx="45" cy="105" rx="9" ry="5" fill="#F59E0B" />
          <ellipse cx="75" cy="105" rx="9" ry="5" fill="#F59E0B" />

          <path
            d="M25 60C14 63 11 77 19 86C24 91 31 89 33 82L34 64C32 61 29 59 25 60Z"
            fill="#4338CA"
            className={effectiveMood === 'wave' || effectiveMood === 'celebrate' ? 'mascot-wing-wave' : ''}
          />

          <path
            d="M95 60C106 63 109 77 101 86C96 91 89 89 87 82L86 64C88 61 91 59 95 60Z"
            fill="#4338CA"
          />

          <rect x="25" y="30" width="70" height="75" rx="34" fill={`url(#${bodyGradId})`} />

          <path d="M31 38L23 24L41 31Z" fill="#4F46E5" />
          <path d="M89 38L97 24L79 31Z" fill="#4F46E5" />

          <ellipse cx="60" cy="79" rx="23" ry="20" fill={`url(#${bellyGradId})`} />
          <path
            d="M49 75Q53 79 57 75M63 75Q67 79 71 75M54 84Q60 89 66 84"
            stroke="#A5B4FC"
            strokeWidth="2.2"
            strokeLinecap="round"
          />

          <circle cx="45" cy="54" r="14" fill="#FFFFFF" />
          <circle cx="75" cy="54" r="14" fill="#FFFFFF" />

          {effectiveMood === 'celebrate' ? (
            <>
              <path
                d="M38 55C40 49 50 49 52 55"
                stroke="#1E1B4B"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <path
                d="M68 55C70 49 80 49 82 55"
                stroke="#1E1B4B"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            </>
          ) : (
            <g className="mascot-blink">
              <circle
                cx={effectiveMood === 'thinking' ? 47 : 46}
                cy={effectiveMood === 'thinking' ? 52 : 54}
                r="7.5"
                fill="#1E1B4B"
              />
              <circle
                cx={effectiveMood === 'thinking' ? 77 : 76}
                cy={effectiveMood === 'thinking' ? 52 : 54}
                r="7.5"
                fill="#1E1B4B"
              />
              <circle cx="49" cy="50" r="2.6" fill="#FFFFFF" />
              <circle cx="79" cy="50" r="2.6" fill="#FFFFFF" />
              <circle cx="43" cy="57" r="1.3" fill="#FFFFFF" />
              <circle cx="73" cy="57" r="1.3" fill="#FFFFFF" />
            </g>
          )}

          {(effectiveMood === 'read' || effectiveMood === 'thinking') && (
            <g stroke="#FBBF24" strokeWidth="2.4">
              <circle cx="45" cy="54" r="15" fill="none" />
              <circle cx="75" cy="54" r="15" fill="none" />
              <path d="M59 53H61" strokeLinecap="round" />
            </g>
          )}

          <ellipse cx="33" cy="64" rx="4.5" ry="2.5" fill="#FB7185" opacity="0.65" />
          <ellipse cx="87" cy="64" rx="4.5" ry="2.5" fill="#FB7185" opacity="0.65" />

          <path d="M55 60H65L60 68Z" fill={`url(#${goldGradId})`} />

          <polygon points="60,8 92,20 60,31 28,20" fill="#1E1B4B" />
          <path d="M42 24V31C42 34 50 37 60 37C70 37 78 34 78 31V24" fill="#312E81" />
          <path d="M60 19L86 23V36" stroke="#FBBF24" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="86" cy="38" r="3.2" fill="#FBBF24" />

          {effectiveMood === 'read' && (
            <g transform="translate(38, 84)">
              <path
                d="M0 4Q11 0 22 5Q33 0 44 4V20Q33 16 22 21Q11 16 0 20Z"
                fill="#FEF08A"
                stroke="#CA8A04"
                strokeWidth="1.8"
              />
              <line x1="22" y1="5" x2="22" y2="21" stroke="#CA8A04" strokeWidth="1.8" />
            </g>
          )}

          <path
            d="M102 20L104.5 25.5L110 28L104.5 30.5L102 36L99.5 30.5L94 28L99.5 25.5Z"
            fill={`url(#${goldGradId})`}
            className="animate-pulse"
          />
        </svg>
      </button>

      {showBubble && (activeText || loading) && (
        <div
          className={`relative min-w-0 flex-1 max-w-xl px-3.5 py-2.5 rounded-2xl border text-xs leading-snug shadow-sm transition ${
            lightBubble
              ? 'bg-indigo-950/60 border-white/25 text-white'
              : 'bg-white dark:bg-slate-800 border-indigo-200/80 dark:border-indigo-700/70 text-slate-800 dark:text-slate-100'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div
              onClick={handleMascotClick}
              className="min-w-0 flex-1 cursor-pointer"
            >
              <span
                className={`inline-flex items-center gap-1 font-extrabold mr-1.5 ${
                  lightBubble ? 'text-amber-300' : 'text-indigo-600 dark:text-indigo-400'
                }`}
              >
                <Sparkles className="w-3 h-3 inline shrink-0" />
                {lang === 'uz' ? 'Dono AI:' : 'Доно AI:'}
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
                {speaking ? <VolumeX className="w-3.5 h-3.5 text-amber-400" /> : <Volume2 className="w-3.5 h-3.5" />}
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
            <form onSubmit={handleAskSubmit} onClick={(e) => e.stopPropagation()} className="mt-2 flex items-center gap-1.5">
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
