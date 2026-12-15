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
  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });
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
  const idPrefix = uidRef.current;

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Math.max(-15, Math.min(15, -ny * 26)),
      ry: Math.max(-18, Math.min(18, nx * 30)),
    });
  };

  const handlePointerLeave = () => {
    if (tilt.rx !== 0 || tilt.ry !== 0) {
      setTilt({ rx: 0, ry: 0 });
    }
  };

  const hasCustomTilt = tilt.rx !== 0 || tilt.ry !== 0;
  const pupilOffsetX = effectiveMood === 'thinking' ? 2.8 : tilt.ry * 0.14;
  const pupilOffsetY = effectiveMood === 'thinking' ? -3.2 : -tilt.rx * 0.14;

  return (
    <div className={`inline-flex items-start sm:items-center gap-3 select-none max-w-full ${className}`}>
      <div className="mascot-3d-stage shrink-0" style={{ width: size, height: size }}>
        <button
          type="button"
          onClick={handleMascotClick}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          aria-label="3D Mascot Dono AI"
          title={
            lang === 'uz'
              ? 'Yangi AI fikr yoki topishmoq uchun 3D Dononi bosing!'
              : lang === 'en'
              ? 'Tap 3D Dono for a fresh AI fact or riddle!'
              : 'Нажмите на 3D-совёнка Доно для новой мысли или загадки!'
          }
          style={{
            width: size,
            height: size,
            transform: bouncing
              ? 'translateY(-7px) scale(1.11) rotateX(6deg)'
              : hasCustomTilt
              ? `rotateX(${tilt.rx.toFixed(1)}deg) rotateY(${tilt.ry.toFixed(1)}deg) scale(1.06)`
              : undefined,
          }}
          className={`relative w-full h-full transition-transform duration-200 ease-out ${
            interactive ? 'cursor-pointer active:scale-95' : 'cursor-default'
          } ${!bouncing && !hasCustomTilt ? 'mascot-float' : ''}`}
        >
          <svg
            viewBox="0 0 160 160"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-full h-full overflow-visible"
            style={{ filter: 'drop-shadow(0 8px 14px rgba(30, 27, 75, 0.34))' }}
          >
            <defs>
              {/* 3D контактная тень под лапками */}
              <radialGradient id={`${idPrefix}-ground`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#0F172A" stopOpacity="0.55" />
                <stop offset="65%" stopColor="#1E1B4B" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#1E1B4B" stopOpacity="0" />
              </radialGradient>

              {/* 3D золотое свечение вокруг маскота */}
              <radialGradient id={`${idPrefix}-aura`} cx="50%" cy="48%" r="50%">
                <stop offset="0%" stopColor="#FDE047" stopOpacity="0.48" />
                <stop offset="55%" stopColor="#818CF8" stopOpacity="0.2" />
                <stop offset="100%" stopColor="#6366F1" stopOpacity="0" />
              </radialGradient>

              {/* 3D сферический корпус совёнка (трёхточечный студийный свет) */}
              <radialGradient
                id={`${idPrefix}-body3d`}
                cx="36%"
                cy="26%"
                r="72%"
                fx="32%"
                fy="22%"
              >
                <stop offset="0%" stopColor="#C7D2FE" />
                <stop offset="18%" stopColor="#818CF8" />
                <stop offset="52%" stopColor="#4F46E5" />
                <stop offset="82%" stopColor="#312E81" />
                <stop offset="100%" stopColor="#1E1B4B" />
              </radialGradient>

              {/* 3D контровой неоновый свет справа-снизу (Rim Light) */}
              <linearGradient id={`${idPrefix}-rim`} x1="28" y1="36" x2="134" y2="136" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#E0E7FF" stopOpacity="0.55" />
                <stop offset="45%" stopColor="#6366F1" stopOpacity="0" />
                <stop offset="82%" stopColor="#38BDF8" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#C084FC" stopOpacity="0.7" />
              </linearGradient>

              {/* 3D объёмные крылья */}
              <radialGradient id={`${idPrefix}-wingL`} cx="35%" cy="25%" r="78%">
                <stop offset="0%" stopColor="#A5B4FC" />
                <stop offset="48%" stopColor="#4F46E5" />
                <stop offset="100%" stopColor="#1E1B4B" />
              </radialGradient>
              <radialGradient id={`${idPrefix}-wingR`} cx="65%" cy="25%" r="78%">
                <stop offset="0%" stopColor="#818CF8" />
                <stop offset="52%" stopColor="#4338CA" />
                <stop offset="100%" stopColor="#17153B" />
              </radialGradient>

              {/* 3D плюшевое светлое брюшко */}
              <radialGradient id={`${idPrefix}-belly3d`} cx="42%" cy="28%" r="72%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="55%" stopColor="#EEF2FF" />
                <stop offset="85%" stopColor="#C7D2FE" />
                <stop offset="100%" stopColor="#A5B4FC" />
              </radialGradient>

              {/* 3D лицевые диски вокруг глаз */}
              <radialGradient id={`${idPrefix}-disc`} cx="42%" cy="32%" r="70%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="68%" stopColor="#F1F5F9" />
                <stop offset="100%" stopColor="#CBD5E1" />
              </radialGradient>

              {/* 3D глубокая стеклянная радужка глаз */}
              <radialGradient id={`${idPrefix}-iris`} cx="38%" cy="72%" r="68%">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="38%" stopColor="#4F46E5" />
                <stop offset="75%" stopColor="#1E1B4B" />
                <stop offset="100%" stopColor="#090D16" />
              </radialGradient>

              {/* 3D румянец на щёчках */}
              <radialGradient id={`${idPrefix}-blush`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FB7185" stopOpacity="0.72" />
                <stop offset="100%" stopColor="#FB7185" stopOpacity="0" />
              </radialGradient>

              {/* 3D золотой клюв и лапки */}
              <radialGradient id={`${idPrefix}-gold3d`} cx="36%" cy="24%" r="75%">
                <stop offset="0%" stopColor="#FEF9C3" />
                <stop offset="32%" stopColor="#FACC15" />
                <stop offset="72%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#B45309" />
              </radialGradient>

              {/* 3D академическая шапочка магистра */}
              <linearGradient id={`${idPrefix}-capTop`} x1="34" y1="10" x2="126" y2="38" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#4338CA" />
                <stop offset="48%" stopColor="#1E1B4B" />
                <stop offset="100%" stopColor="#0F172A" />
              </linearGradient>
              <linearGradient id={`${idPrefix}-capBase`} x1="52" y1="24" x2="108" y2="46" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#4F46E5" />
                <stop offset="50%" stopColor="#312E81" />
                <stop offset="100%" stopColor="#17153B" />
              </linearGradient>

              {/* Блик на стеклянных линзах очков */}
              <linearGradient id={`${idPrefix}-lens`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.52" />
                <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.08" />
                <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.18" />
              </linearGradient>
            </defs>

            {/* Мягкое 3D-свечение позади Доно */}
            <circle
              cx="80"
              cy="82"
              r={effectiveMood === 'thinking' || effectiveMood === 'celebrate' ? 68 : 58}
              fill={`url(#${idPrefix}-aura)`}
              className={effectiveMood === 'thinking' || effectiveMood === 'celebrate' ? 'animate-pulse' : ''}
            />

            {/* Реалистичная 3D тень на поверхности */}
            <ellipse
              cx="80"
              cy="148"
              rx="42"
              ry="8.5"
              fill={`url(#${idPrefix}-ground)`}
              className="mascot-ground-shadow"
            />

            {/* 3D объёмные ушки-перья (задний и передний скос) */}
            <g>
              <path d="M44 48L30 24C29 22 32 20 35 21L58 35Z" fill="#312E81" />
              <path d="M43 45L33 25L51 35Z" fill="#818CF8" opacity="0.78" />

              <path d="M116 48L130 24C131 22 128 20 125 21L102 35Z" fill="#1E1B4B" />
              <path d="M117 45L127 25L109 35Z" fill="#6366F1" opacity="0.82" />
            </g>

            {/* 3D левое крыло (машет при приветствии и радости) */}
            <g className={effectiveMood === 'wave' || effectiveMood === 'celebrate' ? 'mascot-wing-wave' : ''}>
              <path
                d="M35 76C18 79 12 98 22 113C28 122 39 120 43 109L45 83C43 78 39 75 35 76Z"
                fill={`url(#${idPrefix}-wingL)`}
              />
              <path
                d="M23 94C27 98 33 99 39 96M24 104C29 107 35 107 40 104"
                stroke="#A5B4FC"
                strokeOpacity="0.45"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d="M34 78C22 81 17 94 21 105"
                stroke="#E0E7FF"
                strokeOpacity="0.55"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </g>

            {/* 3D правое крыло */}
            <g>
              <path
                d="M125 76C142 79 148 98 138 113C132 122 121 120 117 109L115 83C117 78 121 75 125 76Z"
                fill={`url(#${idPrefix}-wingR)`}
              />
              <path
                d="M137 94C133 98 127 99 121 96M136 104C131 107 125 107 120 104"
                stroke="#818CF8"
                strokeOpacity="0.38"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </g>

            {/* Главный сферический 3D-корпус совёнка */}
            <path
              d="M80 32C49 32 32 53 32 86C32 118 50 137 80 137C110 137 128 118 128 86C128 53 111 32 80 32Z"
              fill={`url(#${idPrefix}-body3d)`}
            />
            {/* Контровой 3D Rim-контур */}
            <path
              d="M80 32C49 32 32 53 32 86C32 118 50 137 80 137C110 137 128 118 128 86C128 53 111 32 80 32Z"
              fill={`url(#${idPrefix}-rim)`}
            />
            {/* Верхний глянцевый блик на голове */}
            <ellipse
              cx="63"
              cy="44"
              rx="18"
              ry="7"
              transform="rotate(-14 63 44)"
              fill="#FFFFFF"
              opacity="0.26"
            />

            {/* Внутренняя тень и выпуклое 3D-брюшко с пёрышками */}
            <ellipse cx="80" cy="107" rx="32" ry="26" fill="#1E1B4B" opacity="0.28" />
            <ellipse cx="80" cy="105" rx="30.5" ry="24.5" fill={`url(#${idPrefix}-belly3d)`} />
            <path
              d="M64 98Q70 104 76 98M84 98Q90 104 96 98M59 109Q65 115 71 109M74 110Q80 116 86 110M89 109Q95 115 101 109M69 120Q75 125 81 120M81 120Q87 125 93 120"
              stroke="#818CF8"
              strokeOpacity="0.65"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M64 96.8Q70 102.8 76 96.8M84 96.8Q90 102.8 96 96.8M74 108.8Q80 114.8 86 108.8"
              stroke="#FFFFFF"
              strokeOpacity="0.85"
              strokeWidth="1.6"
              strokeLinecap="round"
            />

            {/* 3D лапки с отдельными объёмными пальчиками и бликами */}
            <g>
              <ellipse cx="61" cy="138" rx="13" ry="5.5" fill="#1E1B4B" opacity="0.35" />
              <ellipse cx="54" cy="138" rx="5" ry="6.2" fill={`url(#${idPrefix}-gold3d)`} />
              <ellipse cx="61" cy="139" rx="5.4" ry="6.8" fill={`url(#${idPrefix}-gold3d)`} />
              <ellipse cx="68" cy="138" rx="5" ry="6.2" fill={`url(#${idPrefix}-gold3d)`} />
              <circle cx="53" cy="135.5" r="1.4" fill="#FEF9C3" opacity="0.85" />
              <circle cx="60" cy="136" r="1.5" fill="#FEF9C3" opacity="0.9" />
              <circle cx="67" cy="135.5" r="1.4" fill="#FEF9C3" opacity="0.85" />

              <ellipse cx="99" cy="138" rx="13" ry="5.5" fill="#1E1B4B" opacity="0.35" />
              <ellipse cx="92" cy="138" rx="5" ry="6.2" fill={`url(#${idPrefix}-gold3d)`} />
              <ellipse cx="99" cy="139" rx="5.4" ry="6.8" fill={`url(#${idPrefix}-gold3d)`} />
              <ellipse cx="106" cy="138" rx="5" ry="6.2" fill={`url(#${idPrefix}-gold3d)`} />
              <circle cx="91" cy="135.5" r="1.4" fill="#FEF9C3" opacity="0.85" />
              <circle cx="98" cy="136" r="1.5" fill="#FEF9C3" opacity="0.9" />
              <circle cx="105" cy="135.5" r="1.4" fill="#FEF9C3" opacity="0.85" />
            </g>

            {/* 3D лицевая маска совёнка (утопленная тень + выпуклые перламутровые диски) */}
            <path
              d="M60 51C47 51 39 60 39 72C39 84 48 93 61 93C70 93 76 89 80 83C84 89 90 93 99 93C112 93 121 84 121 72C121 60 113 51 100 51C91 51 84 55 80 61C76 55 69 51 60 51Z"
              fill="#1E1B4B"
              opacity="0.36"
            />
            <circle cx="61" cy="71" r="20" fill={`url(#${idPrefix}-disc)`} />
            <circle cx="99" cy="71" r="20" fill={`url(#${idPrefix}-disc)`} />

            {/* Мягкий 3D румянец */}
            <ellipse cx="43" cy="85" rx="7.5" ry="4.5" fill={`url(#${idPrefix}-blush)`} />
            <ellipse cx="117" cy="85" rx="7.5" ry="4.5" fill={`url(#${idPrefix}-blush)`} />

            {/* 3D живые стеклянные глаза */}
            {effectiveMood === 'celebrate' ? (
              <g>
                <path
                  d="M50 72C53 63 69 63 72 72"
                  stroke="#1E1B4B"
                  strokeWidth="4.4"
                  strokeLinecap="round"
                />
                <path
                  d="M88 72C91 63 107 63 110 72"
                  stroke="#1E1B4B"
                  strokeWidth="4.4"
                  strokeLinecap="round"
                />
              </g>
            ) : (
              <g className="mascot-blink">
                {/* Глубокая радужка */}
                <circle
                  cx={61 + pupilOffsetX}
                  cy={71 + pupilOffsetY}
                  r="12.5"
                  fill={`url(#${idPrefix}-iris)`}
                />
                <circle
                  cx={99 + pupilOffsetX}
                  cy={71 + pupilOffsetY}
                  r="12.5"
                  fill={`url(#${idPrefix}-iris)`}
                />
                {/* Бархатный зрачок */}
                <circle cx={61 + pupilOffsetX} cy={71 + pupilOffsetY} r="6.8" fill="#090D16" />
                <circle cx={99 + pupilOffsetX} cy={71 + pupilOffsetY} r="6.8" fill="#090D16" />
                {/* Двойные студийные 3D-блики роговицы */}
                <ellipse
                  cx={65.2 + pupilOffsetX * 0.6}
                  cy={65.8 + pupilOffsetY * 0.6}
                  rx="4.2"
                  ry="3.4"
                  transform={`rotate(-22 ${65.2 + pupilOffsetX * 0.6} ${65.8 + pupilOffsetY * 0.6})`}
                  fill="#FFFFFF"
                />
                <ellipse
                  cx={103.2 + pupilOffsetX * 0.6}
                  cy={65.8 + pupilOffsetY * 0.6}
                  rx="4.2"
                  ry="3.4"
                  transform={`rotate(-22 ${103.2 + pupilOffsetX * 0.6} ${65.8 + pupilOffsetY * 0.6})`}
                  fill="#FFFFFF"
                />
                <circle cx={56.5 + pupilOffsetX * 0.4} cy={75.8 + pupilOffsetY * 0.4} r="2" fill="#BAE6FD" opacity="0.9" />
                <circle cx={94.5 + pupilOffsetX * 0.4} cy={75.8 + pupilOffsetY * 0.4} r="2" fill="#BAE6FD" opacity="0.9" />
              </g>
            )}

            {/* Надбровные 3D-дуги для выразительности */}
            <path
              d="M44 56C51 51 64 52 73 58"
              stroke="#312E81"
              strokeWidth="3"
              strokeLinecap="round"
              opacity="0.85"
            />
            <path
              d="M116 56C109 51 96 52 87 58"
              stroke="#312E81"
              strokeWidth="3"
              strokeLinecap="round"
              opacity="0.85"
            />

            {/* 3D золотые очки со стеклянными бликами в режимах чтения и размышления */}
            {(effectiveMood === 'read' || effectiveMood === 'thinking') && (
              <g>
                <circle cx="61" cy="71" r="19.5" fill={`url(#${idPrefix}-lens)`} />
                <circle cx="99" cy="71" r="19.5" fill={`url(#${idPrefix}-lens)`} />
                <circle cx="61" cy="71" r="19.5" stroke={`url(#${idPrefix}-gold3d)`} strokeWidth="3.4" />
                <circle cx="99" cy="71" r="19.5" stroke={`url(#${idPrefix}-gold3d)`} strokeWidth="3.4" />
                <path
                  d="M79.5 70C80 68.5 80 68.5 80.5 70"
                  stroke="#F59E0B"
                  strokeWidth="3.6"
                  strokeLinecap="round"
                />
                <path d="M49 61L56 68" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="2.2" strokeLinecap="round" />
                <path d="M87 61L94 68" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="2.2" strokeLinecap="round" />
              </g>
            )}

            {/* 3D скульптурный золотой клюв с тенью и верхним бликом */}
            <path d="M72 81Q80 78 88 81L80 95Z" fill="#1E1B4B" opacity="0.3" transform="translate(0, 2.5)" />
            <path
              d="M72.5 79.5C75.5 76.5 84.5 76.5 87.5 79.5C89 81 84.5 91.5 80 92.5C75.5 91.5 71 81 72.5 79.5Z"
              fill={`url(#${idPrefix}-gold3d)`}
            />
            <ellipse cx="78" cy="80.5" rx="3.4" ry="1.6" fill="#FEFCE8" opacity="0.9" />

            {/* 3D академическая шапочка магистра (с толщиной граней и живой золотой кисточкой) */}
            <g>
              {/* Тень шапочки на лбу */}
              <path d="M51 37C59 43 101 43 109 37C104 45 56 45 51 37Z" fill="#0F172A" opacity="0.45" />
              {/* Тулья шапочки */}
              <path
                d="M54 27V36.5C54 41 65.5 44.5 80 44.5C94.5 44.5 106 41 106 36.5V27Z"
                fill={`url(#${idPrefix}-capBase)`}
              />
              <path
                d="M54 36.2C54 40.6 65.5 44 80 44C94.5 44 106 40.6 106 36.2"
                stroke="#FBBF24"
                strokeOpacity="0.7"
                strokeWidth="1.8"
              />
              {/* Толщина 3D-ромба конфедератки */}
              <polygon points="34,22 80,37 126,22 126,25.5 80,40.5 34,25.5" fill="#090D16" />
              {/* Верхняя площадка конфедератки */}
              <polygon
                points="80,8 126,22 80,37 34,22"
                fill={`url(#${idPrefix}-capTop)`}
                stroke="#6366F1"
                strokeOpacity="0.45"
                strokeWidth="1.2"
              />
              {/* 3D золотая пуговка и качающаяся шёлковая кисточка */}
              <ellipse cx="80" cy="22" rx="4.6" ry="2.6" fill={`url(#${idPrefix}-gold3d)`} />
              <path
                d="M80 22C94 24 108 26.5 117 31"
                stroke="#FACC15"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <g className="mascot-tassel-swing">
                <line x1="117" y1="31" x2="117" y2="46" stroke="#F59E0B" strokeWidth="2.8" strokeLinecap="round" />
                <circle cx="117" cy="46" r="3.8" fill={`url(#${idPrefix}-gold3d)`} />
                <path d="M114.5 48L113 54M117 48.5V55M119.5 48L121 54" stroke="#FBBF24" strokeWidth="1.8" strokeLinecap="round" />
              </g>
            </g>

            {/* 3D раскрытая светящаяся книга в режиме чтения */}
            {effectiveMood === 'read' && (
              <g transform="translate(50, 111)">
                <path
                  d="M0 8Q15 2 30 9Q45 2 60 8V27Q45 21 30 28Q15 21 0 27Z"
                  fill="#B45309"
                />
                <path
                  d="M2 5.5Q16 0 30 7Q44 0 58 5.5V23.5Q44 18 30 25Q16 18 2 23.5Z"
                  fill="#FEF9C3"
                  stroke="#F59E0B"
                  strokeWidth="1.6"
                />
                <line x1="30" y1="7" x2="30" y2="25" stroke="#D97706" strokeWidth="2" />
                <path d="M8 11H23M8 16H21M37 11H52M39 16H52" stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" />
              </g>
            )}

            {/* 3D искорка интеллекта */}
            <path
              d="M138 30L141.2 37.2L148.5 40.5L141.2 43.8L138 51L134.8 43.8L127.5 40.5L134.8 37.2Z"
              fill={`url(#${idPrefix}-gold3d)`}
              className="animate-pulse"
            />
          </svg>
        </button>
      </div>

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
                {lang === 'ru' ? 'Доно AI:' : 'Dono AI:'}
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
