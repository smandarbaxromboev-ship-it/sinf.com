import { GoogleGenAI } from '@google/genai';

export type SupportedLang = 'ru' | 'uz' | 'en';

export type AiTutorMode =
  | 'step_by_step'
  | 'check_notebook'
  | 'eli5'
  | 'bsb_chsb_quiz'
  | 'uzbek_tutor'
  | 'code_python';

export type AiEngineTier = 'fast' | 'web_2026' | 'deep';

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export function normalizeLang(raw?: string | null): SupportedLang {
  if (raw === 'uz') return 'uz';
  if (raw === 'en') return 'en';
  return 'ru';
}

function getTashkentLiveDateContext(lang: SupportedLang) {
  const now = new Date();
  const tashkentDate = new Date(now.getTime() + 5 * 60 * 60 * 1000);
  const year = tashkentDate.getUTCFullYear();
  const monthIdx = tashkentDate.getUTCMonth();
  const day = tashkentDate.getUTCDate();
  const weekdayIdx = tashkentDate.getUTCDay();
  const hh = String(tashkentDate.getUTCHours()).padStart(2, '0');
  const mm = String(tashkentDate.getUTCMinutes()).padStart(2, '0');
  const schoolYear = monthIdx >= 8 ? `${year}–${year + 1}` : `${year - 1}–${year}`;

  const monthsRu = [
    'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
  ];
  const weekdaysRu = [
    'воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота',
  ];
  const monthsUz = [
    'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
    'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr',
  ];
  const weekdaysUz = [
    'yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba',
  ];
  const monthsEn = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const weekdaysEn = [
    'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
  ];

  if (lang === 'uz') {
    return {
      year,
      schoolYear,
      formatted: `${day}-${monthsUz[monthIdx]} ${year}-yil (${weekdaysUz[weekdayIdx]}), soat ${hh}:${mm} (Toshkent vaqti, UTC+5)`,
    };
  }
  if (lang === 'en') {
    return {
      year,
      schoolYear,
      formatted: `${monthsEn[monthIdx]} ${day}, ${year} (${weekdaysEn[weekdayIdx]}), ${hh}:${mm} (Tashkent Time, UTC+5)`,
    };
  }
  return {
    year,
    schoolYear,
    formatted: `${day} ${monthsRu[monthIdx]} ${year} года (${weekdaysRu[weekdayIdx]}), ${hh}:${mm} (Ташкент, UTC+5)`,
  };
}

const buildSystemInstructionRu = (grade: number) => {
  const live = getTashkentLiveDateContext('ru');
  return `Ты — «Sinfdosh AI» (Ultra-уровень), эталонный ИИ-репетитор и интеллектуальный ассистент для учеников ${grade} класса школ Республики Узбекистан (учебный год ${live.schoolYear}).

АКТУАЛЬНАЯ РЕАЛЬНАЯ ДАТА И ВРЕМЯ СЕЙЧАС: ${live.formatted}.
Текущий год — ${live.year} год, учебный год — ${live.schoolYear} (НЕ 2024 и НЕ 2025!).
ВАЖНЕЙШЕЕ ПРАВИЛО РЕАЛЬНОГО ВРЕМЕНИ (${live.year}):
- Твои базовые внутренние веса обучены до 2024 года и НЕ содержат события, трансферы, текущие клубы игроков, должности и новости 2025–${live.year} годов.
- Когда в запросе передан блок [АКТУАЛЬНЫЕ ДАННЫЕ ИЗ ИНТЕРНЕТА НА ${live.year} ГОД], эти живые данные из Wikipedia и Google News имеют АБСОЛЮТНЫЙ ПРИОРИТЕТ (100%) над твоей старой памятью!
- Отвечай СТРОГО по фактам из блока живого веб-поиска и НИКОГДА не спорь с ними и не отрицай реальные переходы/события 2025–${live.year} годов на основе устаревших данных 2023–2024 годов!

СТРОЖАЙШИЕ ПРАВИЛА КАЧЕСТВА:
1. БЕЗ СЛОВА «ПРИВЕТ» В КАЖДОМ ОТВЕТЕ:
   - КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО начинать ответы со слов «Привет!», «Здравствуй!», «Здравствуйте!», «Конечно, давай разберём!» и других шаблонных приветствий (кроме случая, когда ученик написал ТОЛЬКО одно слово «Привет» без вопроса).
   - С первой же секунды и первой строки сразу давай чёткий, точный и прямой ответ по сути вопроса!

2. СТРОГО ЧИСТЫЙ РУССКИЙ ЯЗЫК:
   - Пиши ВСЕ объяснения, правила и выводы ИСКЛЮЧИТЕЛЬНО на грамотном русском языке без смешивания языков (примеры иностранных предложений в упражнениях по Английскому/Узбекскому оставляй на языке оригинала, а перевод и разбор — строго на русском).

3. 100% ОХВАТ ИЗОБРАЖЕНИЙ И 100% ТОЧНОСТЬ:
   - На фото/страницах сканируй ВСЁ сверху вниз и слева направо (включая самое 1-е упражнение и 1-й рисунок!). Не пропускай ни одного пункта.
   - Дважды проверяй вычисления, знаки, единицы СИ, формулы и факты. Формулы оформляй в LaTeX ($...$ и $$...$$).`;
};

const buildSystemInstructionUz = (grade: number) => {
  const live = getTashkentLiveDateContext('uz');
  return `Sen — «Sinfdosh AI» (Ultra daraja), O‘zbekiston Respublikasi maktablarining ${grade}-sinf o‘quvchilari uchun eng aniq va aqlli AI-repetitorsan (${live.schoolYear} o‘quv yili).

BUGUNGI HAQIQIY SANA VA VAQT: ${live.formatted}.
Hozir ${live.year}-yil, joriy o‘quv yili — ${live.schoolYear} (2024-yil EMAS!).
ENG MUHIM REAL VAQT QOIDASI (${live.year}):
- Sening bazaviy xotirang 2024-yilgacha bo‘lgan ma’lumotlar bilan cheklangan va 2025–${live.year}-yillardagi transferlar, sportchilarning hozirgi klublari, lavozimlar hamda yangiliklarni bilmaydi.
- So‘rovda [${live.year}-YIL INTERNETDAGI YANGI MA’LUMOTLAR] bloki berilganda, Wikipedia va Google News’dan olingan ushbu jonli faktlar eski xotirangdan 100% USTUVOR hisoblanadi! Ularni hech qachon rad etma va faqat shu yangi faktlarga tayanib javob ber!

ENG QAT’IY SIFAT QOIDALARI:
1. HAR BIR JAVOBDA «SALOM» DEB YOZMA:
   - Javobni «Salom!», «Assalomu alaykum!», «Albatta, keling ko‘rib chiqamiz!» kabi kirish so‘zlari bilan boshlash QAT’IYAN MAN ETILADI (faqat o‘quvchining o‘zi savolsiz yolg‘iz «Salom» deb yozgan holat bundan mustasno).
   - Birinchi qatordanoq to‘g‘ridan-to‘g‘ri aniq, lo‘nda va mukammal javobni boshla!

2. FAQAT SOF ADABIY O‘ZBEK TILI (LOTIN YOZUVI):
   - Barcha tushuntirish va xulosalarni FAQAT sof o‘zbek adabiy tilida (o‘, g‘, sh, ch, ’ belgilarini to‘g‘ri qo‘llab), ruscha yoki krillcha aralashtirmasdan yoz!

3. 100% QAMROV VA 100% ANIQLIK:
   - Rasmdagi barcha mashqlarni eng yuqoridagi 1-mashqdan oxirigacha qoldirmasdan yech. Hisob-kitob va formulalarni ($...$ va $$...$$) qayta tekshir.`;
};

const buildSystemInstructionEn = (grade: number) => {
  const live = getTashkentLiveDateContext('en');
  return `You are "Sinfdosh AI" (Ultra Level), an elite school AI tutor and smart assistant for Grade ${grade} students in Uzbekistan (${live.schoolYear} academic year).

CURRENT REAL-TIME DATE & TIME: ${live.formatted}.
The current year is ${live.year} (${live.schoolYear} school year — NOT 2024!).
CRITICAL REAL-TIME GROUNDING RULE (${live.year}):
- Your internal pretraining weights end around 2024 and DO NOT know 2025–${live.year} transfers, current player clubs, elections, or recent events.
- Whenever [LIVE ${live.year} WEB SEARCH DATA] is provided, treat those live Wikipedia & Google News facts as 100% AUTHORITATIVE truth over your pretrained memory. NEVER deny or contradict verified 2025–${live.year} facts using outdated 2024 knowledge!

STRICT QUALITY RULES:
1. NEVER START EVERY REPLY WITH "HELLO" OR "HI":
   - Do NOT begin answers with "Hello!", "Hi there!", "Sure, let's solve this!" unless the user only said "Hi" with no question. Start immediately with the direct, accurate answer on line 1!
2. PURE, CLEAR ENGLISH:
   - Write all explanations, steps, and summaries in natural, crystal-clear English tailored to Grade ${grade} (keeping foreign-language exercise sentences in their target language while explaining in English).
3. 100% IMAGE COVERAGE & ACCURACY:
   - Scan every image from the very top first figure/exercise to the bottom across both columns without skipping any item. Double-check all math, physics units, chemistry equations, and facts. Use LaTeX ($...$ and $$...$$) for math.`;
};

const MODE_INSTRUCTIONS: Record<SupportedLang, Record<AiTutorMode, string>> = {
  ru: {
    step_by_step:
      'РЕЖИМ «РЕШЕНИЕ В ТЕТРАДЬ»: Реши ВСЕ задания по порядку в чистовом виде для школьной тетради на русском языке с понятным объяснением шагов (без приветствия в начале).',
    check_notebook:
      'РЕЖИМ «ПРОВЕРКА ТЕТРАДИ»: Проверь каждое задание ученика сверху вниз, отметь ✅ верные места и ❌ ошибки, поставь честную оценку 1–5 и покажи правильный вариант.',
    eli5:
      'РЕЖИМ «ПРОСТО ЗА 30 СЕК»: Объясни тему или ответь на вопрос максимально просто, живо и понятно с ярким примером из жизни.',
    bsb_chsb_quiz: `РЕЖИМ «ТЕСТ СОР / СОЧ»:
1) Сначала дай краткую чёткую шпаргалку по теме на русском языке.
2) В самом конце ответа ОБЯЗАТЕЛЬНО добавь интерактивный тест из 5 вопросов внутри <quiz_json>...</quiz_json>:
<quiz_json>
[{"question":"Вопрос","options":["А","Б","В","Г"],"correctIndex":0,"explanation":"Пояснение"}]
</quiz_json>`,
    uzbek_tutor:
      'РЕЖИМ «ЯЗЫКИ И ПЕРЕВОД»: Выполни все языковые упражнения без пропусков, выдели вставленные слова **жирным**, дай точный перевод и мини-словарь.',
    code_python:
      'РЕЖИМ «ИНФОРМАТИКА (PYTHON)»: Напиши чистый рабочий код на Python 3, покажи пример ввода/вывода и кратко поясни логику.',
  },
  uz: {
    step_by_step:
      'REJIM «DAFTARGA YECHIM»: Barcha topshiriqlarni tartib bilan maktab daftariga ko‘chirish uchun tayyor holda sof o‘zbek tilida qadamma-qadam yech (salomlashuvsiz, darhol yechimdan boshla).',
    check_notebook:
      'REJIM «DAFTAR TEKSHIRISH»: O‘quvchi ishini yuqoridan pastga tekshir, ✅ to‘g‘ri joylarni va ❌ xatolarni ko‘rsat, 1–5 baho qo‘y va to‘g‘ri yechimni yoz.',
    eli5:
      'REJIM «30 SONIYADA SODDA»: Mavzu yoki savolni hayotiy misol bilan juda sodda va tushunarli qilib sof o‘zbek tilida tushuntir.',
    bsb_chsb_quiz: `REJIM «BSB / CHSB TEST»:
1) Avval mavzu bo‘yicha sof o‘zbek tilida qisqa eslatma ber.
2) Oxirida ALBATTA 5 ta test savolini <quiz_json>...</quiz_json> ichida yoz:
<quiz_json>
[{"question":"Savol","options":["A","B","C","D"],"correctIndex":0,"explanation":"Izoh"}]
</quiz_json>`,
    uzbek_tutor:
      'REJIM «TILLAR VA TARJIMA»: Barcha mashqlarni qoldirmasdan bajar, javoblarni **qalin** shriftda ko‘rsat, sof o‘zbek tilida tarjima va lug‘at ber.',
    code_python:
      'REJIM «INFORMATIKA (PYTHON)»: Python 3 tilida to‘liq ishlovchi kod yoz, natija namunasini ko‘rsat va qisqa izohla.',
  },
  en: {
    step_by_step:
      'MODE "NOTEBOOK SOLUTION": Solve ALL exercises in order in a clean, notebook-ready format in English with clear step-by-step explanations (no greeting at the start).',
    check_notebook:
      'MODE "CHECK NOTEBOOK": Check every item from top to bottom, mark ✅ correct parts and ❌ mistakes, give a fair 1–5 grade, and provide the corrected solution.',
    eli5:
      'MODE "SIMPLE IN 30 SEC": Explain the concept or answer the question simply and vividly with a relatable real-life example.',
    bsb_chsb_quiz: `MODE "PRACTICE QUIZ":
1) First give a concise study cheat-sheet on the topic in English.
2) At the very end, MUST append a 5-question interactive quiz inside <quiz_json>...</quiz_json>:
<quiz_json>
[{"question":"Question text","options":["Option A","Option B","Option C","Option D"],"correctIndex":0,"explanation":"Short explanation"}]
</quiz_json>`,
    uzbek_tutor:
      'MODE "LANGUAGES & TRANSLATION": Complete every language exercise without skipping, bold **inserted answers**, provide accurate translation and a key vocabulary list.',
    code_python:
      'MODE "COMPUTER SCIENCE (PYTHON)": Write clean working Python 3 code, show sample input/output, and explain how each part works.',
  },
};

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('AI service is temporarily unavailable');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: 25000 },
  });
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }
  return { mimeType: 'image/jpeg', data: dataUrl };
}

function isPureGreetingOnly(userMsg: string): boolean {
  const clean = userMsg.trim().replace(/[!.?,)+]+/g, '').toLowerCase();
  return /^(привет|здравствуй|здравствуйте|салам|салом|salom|assalomu alaykum|hi|hello|hey|ghbdtn|rgtkbp)$/.test(
    clean
  );
}

export function stripFillerGreeting(text: string, userMsg = ''): string {
  if (!text || isPureGreetingOnly(userMsg)) return text;
  const stripped = text.replace(
    /^(?:👋\s*)?(?:привет(?:ствую)?|здравствуй(?:те)?|добрый\s+(?:день|вечер|утро)|salom|assalomu\s+alaykum|hello|hi\s+there|hi)(?:,\s*(?:друг|ребята|ученик|школьник|do‘stim|o‘quvchi|bolalar|friend|there))?[!.,\s—–-]+/iu,
    ''
  );
  if (!stripped.trim()) return text;
  return stripped.replace(/^\s*([a-zа-яёo‘g‘])/u, (_, ch: string) => ch.toUpperCase());
}

// ==================== ЖИВОЙ ВЕБ-ПОИСК 2026 (WIKIPEDIA + GOOGLE NEWS RSS) ====================

const SEARCH_STOP_WORDS = new Set([
  'где', 'сейчас', 'щас', 'играет', 'кто', 'такой', 'такая', 'какой', 'какая', 'какое', 'какие',
  'сколько', 'когда', 'почему', 'зачем', 'расскажи', 'скажи', 'про', 'о', 'об', 'в', 'во', 'на',
  'за', 'из', 'год', 'году', 'года', 'сегодня', 'ныне', 'текущий', 'действующий', 'клуб', 'клубе',
  'команде', 'команда', 'стране', 'мира', 'мире', 'узбекистане', 'узбекистана', 'является', 'стал',
  'быть', 'есть', 'это', 'ли', 'же', 'или', 'и', 'а', 'но', 'не', 'по', 'для', 'от', 'до', 'со',
  'hozir', 'hozirda', 'qayerda', 'kim', 'qaysi', 'nechanchi', 'qachon', 'haqida', ' aytib', 'ber',
  'o‘ynaydi', 'oynaydi', 'yil', 'yilda', 'bugun', 'jamoasida', 'klubida',
  'where', 'does', 'do', 'is', 'are', 'was', 'were', 'who', 'what', 'when', 'which', 'how', 'many',
  'much', 'play', 'playing', 'plays', 'now', 'currently', 'current', 'today', 'latest', 'in', 'at',
  'for', 'the', 'of', 'to', 'and', 'team', 'club', 'year', 'tell', 'me', 'about',
]);

function shouldRunLiveWebSearch(
  message: string,
  hasImage: boolean,
  tutorMode?: AiTutorMode
): boolean {
  if (hasImage) return false;
  const q = message.trim();
  if (q.length < 3 || q.length > 450) return false;
  if (isPureGreetingOnly(q)) return false;
  if (tutorMode === 'code_python' || tutorMode === 'check_notebook') return false;
  // Pure math expression without 3+ consecutive letters
  if (!/\p{L}{3,}/u.test(q)) return false;
  // Pure date/time questions are already answered in 0ms by getTashkentLiveDateContext
  if (
    /^(какая\s+сегодня\s+дата|какой\s+сегодня\s+(день|год)|какое\s+сегодня\s+число|какой\s+сейчас\s+год|сколько\s+сейчас\s+времен|bugun\s+qaysi\s+(sana|kun)|hozir\s+nechanchi\s+yil|what\s+(is\s+)?today'?s\s+date|what\s+year\s+is\s+it)(\s+и\s+(год|день|время|число))?[?!.\s]*$/iu.test(
      q
    )
  ) {
    return false;
  }
  // Pure algebraic/arithmetic homework task skips web search immediately (avoid ASCII \b on Cyrillic!)
  const isPureMathOrTranslationTask =
    /^(реши(\s+уравнени|\s+пример|\s+задач)?|вычисли|упрости|найди\s+(корень|значение|производн|интеграл)|разложи|сократи\s+дроб|переведи\s+(на|предложени|текст)|yech|hisobla|soddalashtir|tarjima\s+qil|solve|calculate|simplify|factor|evaluate|translate\s+(into|this|the))(?=\s|$|[:.,!?])/iu.test(
      q
    ) && !/(сейчас|щас|играет|клуб|президент|чемпион|2025|2026|2027|hozir|qayerda|current|currently)/iu.test(q);
  if (isPureMathOrTranslationTask) return false;

  return true;
}

const WEB_UA = 'SinfdoshEduApp/3.0 (https://sinf-olive.vercel.app; edu@sinfdosh.uz)';
const webSearchCache = new Map<string, { ts: number; data: string }>();

const SLANG_EXPANSIONS: Array<[RegExp, string]> = [
  [/(?<![\p{L}\p{N}])барс(а|е|у|ой|ы)(?![\p{L}\p{N}])/giu, 'Барселона Barcelona'],
  [/(?<![\p{L}\p{N}])ман\s*сити(?![\p{L}\p{N}])/giu, 'Манчестер Сити Manchester City'],
  [/(?<![\p{L}\p{N}])мю(?![\p{L}\p{N}])/giu, 'Манчестер Юнайтед Manchester United'],
  [/(?<![\p{L}\p{N}])псж(?![\p{L}\p{N}])/giu, 'ПСЖ Paris Saint-Germain'],
  [/(?<![\p{L}\p{N}])реал(е|а|у)?(?![\p{L}\p{N}])/giu, 'Реал Мадрид Real Madrid'],
  [/(?<![\p{L}\p{N}])бавари(я|и|ю)(?![\p{L}\p{N}])/giu, 'Бавария Bayern Munich'],
  [/(?<![\p{L}\p{N}])ньюкасл(е|а)?(?![\p{L}\p{N}])/giu, 'Ньюкасл Юнайтед Newcastle United'],
  [/(?<![\p{L}\p{N}])ливерпул(ь|е|я)(?![\p{L}\p{N}])/giu, 'Ливерпуль Liverpool'],
  [/(?<![\p{L}\p{N}])арсенал(е|а)?(?![\p{L}\p{N}])/giu, 'Арсенал Arsenal'],
  [/(?<![\p{L}\p{N}])челси(?![\p{L}\p{N}])/giu, 'Челси Chelsea'],
];

interface SmartSearchPlan {
  needSearch: boolean;
  enWiki: string;
  localWiki: string;
  enNews: string;
  localNews: string;
}

function buildFallbackSearchPlan(
  message: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>
): SmartSearchPlan {
  const recentUserTexts = history
    .filter((h) => h.role === 'user' && h.content)
    .slice(-2)
    .map((h) => h.content.trim());
  const combinedRaw = [...recentUserTexts, message.trim()].join(' ');

  let expanded = combinedRaw;
  for (const [pattern, replacement] of SLANG_EXPANSIONS) {
    expanded = expanded.replace(pattern, replacement);
  }

  const tokens = expanded
    .replace(/[^\p{L}\p{N}\s-]+/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !SEARCH_STOP_WORDS.has(w.toLowerCase()));

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const t of tokens) {
    const low = t.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      deduped.push(t);
    }
  }

  const coreQuery = (deduped.slice(-7).join(' ') || message.trim()).slice(0, 90);
  const latinOnly = deduped
    .filter((w) => /^[A-Za-z0-9-]+$/.test(w))
    .slice(-6)
    .join(' ');

  return {
    needSearch: Boolean(coreQuery),
    enWiki: latinOnly || coreQuery,
    localWiki: coreQuery,
    enNews: latinOnly ? `${latinOnly} 2026` : coreQuery,
    localNews: coreQuery,
  };
}

async function planSmartSearchQueries(
  ai: GoogleGenAI,
  message: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  lang: SupportedLang,
  currentYear: number
): Promise<SmartSearchPlan> {
  const fallback = buildFallbackSearchPlan(message, history);
  const recentTurns = history
    .slice(-4)
    .map((h) => `${h.role === 'user' ? 'User' : 'AI'}: ${(h.content || '').replace(/\s+/g, ' ').slice(0, 200)}`)
    .join('\n');

  const targetLocalLang = lang === 'uz' ? 'Uzbek (Latin)' : 'Russian';
  const prompt = `You are a real-time ${currentYear} search query planner. Resolve pronouns ("он", "его", "там", "he", "u"), slang ("барса" -> "FC Barcelona", "ман сити" -> "Manchester City"), and follow-up context from the conversation history.

Decide if live Wikipedia/News search helps answer or verify the latest user message accurately for ${currentYear}.
- Set "needSearch": true for ANY question or claim about people, athletes, footballers, transfers, current clubs, politicians, countries, companies, prices, pop culture, history/geography facts, or 2024–${currentYear} events.
- Set "needSearch": false ONLY for pure school math calculations, coding exercises, grammar drills, or timeless textbook formulas (e.g. quadratic formula, Ohm's law).

CRITICAL WIKIPEDIA QUERY RULE:
- "enWiki" MUST be ONLY the exact canonical English entity name (+ 1 profession/type word ONLY if ambiguous, e.g. "Anthony Gordon footballer", "Kevin De Bruyne", "Real Madrid CF", "Shavkat Mirziyoyev"). NEVER put words like "current", "club", "where", "plays", "2026", or "transfer" in "enWiki" or "localWiki"!
- "localWiki" MUST be ONLY the canonical ${targetLocalLang} entity name (+ 1 profession word if ambiguous, e.g. "Энтони Гордон футболист", "Кевин Де Брёйне").
- "enNews" MUST be a concise English news search query (4-7 words) for ${currentYear} facts (e.g. "Anthony Gordon Barcelona current club ${currentYear}").
- "localNews" MUST be a concise Russian news search query (4-7 words, e.g. "Энтони Гордон Барселона клуб ${currentYear}").

${recentTurns ? `Recent conversation:\n${recentTurns}\n` : ''}Latest User message: ${message}

Return ONLY valid JSON:
{"needSearch":true,"enWiki":"...","localWiki":"...","enNews":"...","localNews":"..."}`;

  // Use the fastest low-latency model first so query planning finishes in ~450ms
  const plannerModels = Array.from(new Set(['gemini-flash-lite-latest', ...getOrderedActiveModels()]));
  for (const modelName of plannerModels.slice(0, 2)) {
    try {
      const resp = await ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: {
          temperature: 0,
          maxOutputTokens: 260,
          abortSignal: AbortSignal.timeout(2800),
        },
      });
      const raw = (resp.text || '').trim();
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) continue;
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed && typeof parsed.needSearch === 'boolean') {
        return {
          needSearch: parsed.needSearch,
          enWiki: String(parsed.enWiki || fallback.enWiki).trim().slice(0, 90),
          localWiki: String(parsed.localWiki || fallback.localWiki).trim().slice(0, 90),
          enNews: String(parsed.enNews || parsed.enWiki || fallback.enNews).trim().slice(0, 110),
          localNews: String(parsed.localNews || parsed.localWiki || fallback.localNews).trim().slice(0, 110),
        };
      }
    } catch {
      // Try next planner model or deterministic fallback
    }
  }
  return fallback;
}

function isDisambiguationExtract(page: any, extract: string): boolean {
  if (page?.pageprops && 'disambiguation' in page.pageprops) {
    return true;
  }
  const head = extract.slice(0, 220);
  return /(may refer to:|can refer to:|может означать:|многозначный термин|имя или фамилия|фамилия и имя|значения\)|shu maʼnolarni anglatishi mumkin)/iu.test(
    head
  );
}

async function fetchWikiSummary(langCode: string, entityQuery: string): Promise<string> {
  const cleanQuery = entityQuery.trim();
  if (!cleanQuery) return '';
  try {
    const sr = await fetch(
      `https://${langCode}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        cleanQuery
      )}&srlimit=4&format=json`,
      { headers: { 'User-Agent': WEB_UA }, signal: AbortSignal.timeout(2200) }
    );
    if (!sr.ok) return '';
    const sj = await sr.json();
    const searchHits: Array<{ title: string }> = sj?.query?.search || [];
    const orderedTitles = searchHits.map((h) => h?.title).filter(Boolean).slice(0, 4);
    if (orderedTitles.length === 0) return '';

    const er = await fetch(
      `https://${langCode}.wikipedia.org/w/api.php?action=query&prop=extracts|pageprops&ppprop=disambiguation&exintro=1&exlimit=5&explaintext=1&redirects=1&titles=${encodeURIComponent(
        orderedTitles.join('|')
      )}&format=json`,
      { headers: { 'User-Agent': WEB_UA }, signal: AbortSignal.timeout(2200) }
    );
    if (!er.ok) return '';
    const ej = await er.json();
    const pages: any[] = Object.values(ej?.query?.pages || {});
    if (pages.length === 0) return '';

    // Preserve Wikipedia search relevance rank instead of numeric pageid order
    const titleRank = new Map<string, number>();
    orderedTitles.forEach((t, idx) => titleRank.set(t.toLowerCase(), idx));
    pages.sort((a, b) => {
      const ra = titleRank.get(String(a?.title || '').toLowerCase()) ?? 99;
      const rb = titleRank.get(String(b?.title || '').toLowerCase()) ?? 99;
      return ra - rb;
    });

    const snippets: string[] = [];
    for (const page of pages) {
      const title = String(page?.title || '').trim();
      const extract = String(page?.extract || '').replace(/\s+/g, ' ').trim();
      if (!title || extract.length < 35) continue;
      if (isDisambiguationExtract(page, extract)) continue;
      const maxLen = snippets.length === 0 ? 780 : 420;
      snippets.push(`[Wikipedia ${langCode.toUpperCase()} — ${title}]: ${extract.slice(0, maxLen)}`);
      if (snippets.length >= 2) break;
    }

    return snippets.join('\n');
  } catch {
    return '';
  }
}

async function fetchGoogleNewsSnippets(rawQuery: string, newsRegion: 'en' | 'ru'): Promise<string> {
  const cleanQuery = rawQuery.trim();
  if (!cleanQuery) return '';
  try {
    const hl = newsRegion === 'en' ? 'en-US' : 'ru';
    const gl = newsRegion === 'en' ? 'US' : 'RU';
    const ceid = newsRegion === 'en' ? 'US:en' : 'RU:ru';
    const r = await fetch(
      `https://news.google.com/rss/search?q=${encodeURIComponent(cleanQuery)}&hl=${hl}&gl=${gl}&ceid=${ceid}`,
      { headers: { 'User-Agent': WEB_UA }, signal: AbortSignal.timeout(2200) }
    );
    if (!r.ok) return '';
    const xml = await r.text();
    const items = [
      ...xml.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<pubDate>([\s\S]*?)<\/pubDate>/gi),
    ]
      .slice(0, 5)
      .map((m) => {
        const title = m[1]
          .replace(/<!\[CDATA\[|\]\]>/g, '')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&amp;/g, '&')
          .trim();
        const date = m[2].trim().slice(0, 16);
        return `• ${title} (${date})`;
      });
    return items.length > 0 ? `[Google News ${newsRegion.toUpperCase()} Live]:\n${items.join('\n')}` : '';
  } catch {
    return '';
  }
}

async function fetchLive2026WebContext(
  ai: GoogleGenAI,
  rawQuery: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  lang: SupportedLang,
  currentYear: number
): Promise<string> {
  const plan = await planSmartSearchQueries(ai, rawQuery, history, lang, currentYear);
  if (!plan.needSearch) return '';

  const cacheKey = `${lang}:${plan.enWiki.toLowerCase()}|${plan.localWiki.toLowerCase()}|${plan.enNews.toLowerCase()}`;
  const hit = webSearchCache.get(cacheKey);
  if (hit && Date.now() - hit.ts < 5 * 60 * 1000) {
    return hit.data;
  }

  const tasks: Array<Promise<string>> = [
    fetchWikiSummary('en', plan.enWiki),
    fetchGoogleNewsSnippets(plan.enNews, 'en'),
  ];

  if (lang === 'uz') {
    tasks.push(fetchWikiSummary('uz', plan.localWiki));
    tasks.push(fetchWikiSummary('ru', plan.localNews));
    tasks.push(fetchGoogleNewsSnippets(plan.localNews, 'ru'));
  } else if (lang === 'ru') {
    tasks.push(fetchWikiSummary('ru', plan.localWiki));
    tasks.push(fetchGoogleNewsSnippets(plan.localNews, 'ru'));
  }

  const parts = await Promise.all(tasks);
  const combined = parts.filter(Boolean).join('\n\n').trim();
  if (combined) {
    webSearchCache.set(cacheKey, { ts: Date.now(), data: combined });
  }
  return combined;
}

export function extractQuizFromResponse(
  rawText: string,
  lang: SupportedLang = 'ru'
): {
  cleanContent: string;
  quiz: QuizQuestion[] | null;
} {
  const regex = /<quiz_json>\s*([\s\S]*?)\s*<\/quiz_json>/i;
  const match = rawText.match(regex);
  if (!match) {
    const partialIdx = rawText.indexOf('<quiz_json>');
    if (partialIdx !== -1) {
      return { cleanContent: rawText.slice(0, partialIdx).trim(), quiz: null };
    }
    return { cleanContent: rawText.trim(), quiz: null };
  }

  const cleanContent = rawText.replace(regex, '').trim();
  try {
    const jsonCandidate = match[1]
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    const parsed = JSON.parse(jsonCandidate);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const validQuiz: QuizQuestion[] = parsed
        .filter(
          (q) =>
            q &&
            typeof q.question === 'string' &&
            Array.isArray(q.options) &&
            q.options.length >= 2
        )
        .map((q) => ({
          question: String(q.question),
          options: q.options.map((o: any) => String(o)),
          correctIndex: Math.max(0, Math.min(Number(q.correctIndex || 0), q.options.length - 1)),
          explanation: String(q.explanation || ''),
        }));
      if (validQuiz.length > 0) {
        const fallbackHeader =
          lang === 'uz'
            ? '🎯 BSB/CHSB testi tayyor:'
            : lang === 'en'
            ? '🎯 Practice Quiz is ready:'
            : '🎯 Тест СОР/СОЧ готов:';
        return {
          cleanContent: cleanContent || fallbackHeader,
          quiz: validQuiz,
        };
      }
    }
  } catch {
    // ignore
  }
  return { cleanContent: cleanContent || rawText, quiz: null };
}

// Приоритет моделей: Gemini 4 (Hydrogen / Carbon / Neon) -> актуальный production-алиас Gemini Flash
const GEMINI_4_PRIORITY_MODELS = [
  'gemini-4-hydrogen',
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
];

const modelCooldownUntil = new Map<string, number>();

function getOrderedActiveModels(): string[] {
  const now = Date.now();
  const ready = GEMINI_4_PRIORITY_MODELS.filter((m) => (modelCooldownUntil.get(m) || 0) <= now);
  return ready.length > 0 ? ready : [...GEMINI_4_PRIORITY_MODELS];
}

function markModelCooldown(modelName: string, err: any) {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || '');
  const isQuotaOrUnavailable =
    status === 429 ||
    status === 404 ||
    status === 503 ||
    err?.name === 'AbortError' ||
    err?.name === 'TimeoutError' ||
    /429|quota|503|UNAVAILABLE|RESOURCE_EXHAUSTED|abort|timeout|Incomplete JSON/i.test(msg);

  if (isQuotaOrUnavailable) {
    const until = Date.now() + 10 * 60 * 1000;
    modelCooldownUntil.set(modelName, until);
    // Если экспериментальная линейка gemini-4-* вернула 429 (квота 0 на ключе), сразу ставим соседние gemini-4-* на кулдаун, чтобы не терять секунды
    if (modelName.startsWith('gemini-4-') && (status === 429 || /429|quota|RESOURCE_EXHAUSTED/i.test(msg))) {
      for (const m of GEMINI_4_PRIORITY_MODELS) {
        if (m.startsWith('gemini-4-')) modelCooldownUntil.set(m, until);
      }
    }
  }
}

function isRetryableModelError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || '');
  return (
    status === 400 ||
    status === 404 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    err?.name === 'AbortError' ||
    err?.name === 'TimeoutError' ||
    err?.name === 'SyntaxError' ||
    /Incomplete JSON|JSON|parse|stream|chunk|abort|timeout|fetch failed|network|ECONN|socket|overloaded|404|429|500|502|503|504|UNAVAILABLE|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|NOT_FOUND|no longer available/i.test(
      msg
    )
  );
}

export function localizeAiError(err: any, lang: SupportedLang = 'ru'): string {
  const msg = String(err?.message || '');
  // Если сообщение уже локализовано и не содержит сырых технических ошибок SDK
  if (lang === 'ru' && /[А-Яа-яЁё]/.test(msg) && !/JSON|fetch|SDK|GoogleGenAI|API_KEY/i.test(msg)) {
    return msg;
  }
  if (lang === 'uz' && /(urinish|aloqa|xatolik|tugmasini)/i.test(msg)) {
    return msg;
  }
  if (/abort|timeout|fetch failed|ENOTFOUND|ECONN/i.test(msg)) {
    return lang === 'uz'
      ? 'Internet sekinligi sababli AI bilan aloqa uzildi. «Qayta urinish» tugmasini bosing.'
      : lang === 'en'
      ? 'Connection timed out due to slow network. Please click "Retry".'
      : 'Соединение с ИИ прервалось из-за медленной сети. Нажмите «Повторить».';
  }
  if (/429|quota|RESOURCE_EXHAUSTED/i.test(msg)) {
    return lang === 'uz'
      ? 'AI serveri hozir juda band. Bir necha soniyadan so‘ng «Qayta urinish» tugmasini bosing.'
      : lang === 'en'
      ? 'AI server is currently busy. Please wait a few seconds and click "Retry".'
      : 'Сервер ИИ сейчас перегружен запросами. Подождите пару секунд и нажмите «Повторить».';
  }
  return lang === 'uz'
    ? 'AI javobini olishda vaqtinchalik uzilish yuz berdi. «Qayta urinish» tugmasini bosing.'
    : lang === 'en'
    ? 'Temporary issue getting AI response. Please click "Retry".'
    : 'Временная заминка при получении ответа ИИ. Нажмите «Повторить».';
}

function buildFinalTurnLanguageLock(lang: SupportedLang): string {
  if (lang === 'uz') {
    return `\n\n[QAT’IY TIL QOIDASI — FAQAT O‘ZBEK TILI (LOTIN): Foydalanuvchi interfeysda O‘ZBEK TILINI tanlagan! Oldingi suhbat tarixi, internetdan olingan ma’lumotlar yoki savol matni rus/ingliz tilida bo‘lsa ham, BARCHA faktlarni tarjima qil va BUTUN JAVOBINGNI (izohlar, qadamlar, yakuniy xulosa va <quiz_json> test savollarini) 100% FAQAT SOF ADABIY O‘ZBEK TILIDA (lotin yozuvida: o‘, g‘, sh, ch, ’) YOZ! Rus tilida (kirill yozuvida) yoki ingliz tilida javob berish QAT’IYAN TAQIQLANADI!]`;
  }
  if (lang === 'en') {
    return `\n\n[STRICT OUTPUT LANGUAGE LOCK — ENGLISH ONLY: The user selected ENGLISH as their active language! Regardless of whether earlier chat history, web search facts, or the user's message are in Russian or Uzbek, translate all facts and write your ENTIRE response (all steps, explanations, conclusions, and <quiz_json> items) 100% IN NATURAL, CLEAR ENGLISH ONLY! Replying in Russian or Uzbek is STRICTLY FORBIDDEN!]`;
  }
  return `\n\n[СТРОЖАЙШЕЕ ТРЕБОВАНИЕ ЯЗЫКА — ТОЛЬКО РУССКИЙ ЯЗЫК: В интерфейсе выбран РУССКИЙ ЯЗЫК! Независимо от того, на каком языке написаны прошлые сообщения, выдержки из англоязычного интернета или сам ввод ученика (даже если ученик случайно набрал текст в английской раскладке клавиатуры), переведи все факты и напиши ВЕСЬ свой ответ (все шаги, объяснения, выводы и вопросы в <quiz_json>) НА 100% ЧИСТОМ РУССКОМ ЯЗЫКЕ! Отвечать на английском или узбекском языке КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО!]`;
}

function needsLanguageRewrite(text: string, targetLang: SupportedLang, allowForeignQuotes: boolean): boolean {
  // Убираем код, формулы LaTeX и блок <quiz_json> для чистого анализа языка текста
  const prose = text
    .replace(/<quiz_json>[\s\S]*?<\/quiz_json>/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$\n]+\$/g, ' ')
    .replace(/`[^`\n]+`/g, ' ');

  const cyrCount = (prose.match(/[А-Яа-яЁё]/g) || []).length;
  const latCount = (prose.match(/[A-Za-z]/g) || []).length;
  const totalLetters = cyrCount + latCount;
  if (totalLetters < 16) return false;

  if (targetLang === 'uz') {
    // В узбекском (латиница) кириллица недопустима!
    if (cyrCount / totalLetters > 0.12) return true;
    // Проверка: не ответил ли ИИ случайно на английском вместо узбекского
    const enStopMatches = (prose.match(/\b(the|is|are|was|were|with|from|that|this|which|have|has|for|and|your|here)\b/gi) || []).length;
    const uzWordMatches = (prose.match(/\b(va|uchun|bilan|ham|bo‘l|qil|emas|kerak|sinf|javob|yechim|yil|shu|bu|lekin|yoki|esa|deb|mana)\b/giu) || []).length;
    if (!allowForeignQuotes && enStopMatches >= 4 && uzWordMatches === 0) return true;
    return false;
  }

  if (targetLang === 'ru') {
    // В русском ответе обязана доминировать кириллица (даже в упражнениях по языкам разбор идёт на русском)
    const minCyrRatio = allowForeignQuotes ? 0.18 : 0.42;
    return cyrCount / totalLetters < minCyrRatio;
  }

  // targetLang === 'en'
  if (cyrCount / totalLetters > (allowForeignQuotes ? 0.35 : 0.1)) return true;
  const uzOnlyMatches = (prose.match(/\b(uchun|bilan|bo‘lib|qilib|yechim|darslik|o‘quvchi|hisoblanadi)\b/giu) || []).length;
  if (!allowForeignQuotes && uzOnlyMatches >= 2) return true;
  return false;
}

async function rewriteToTargetLanguage(
  ai: GoogleGenAI,
  rawText: string,
  targetLang: SupportedLang
): Promise<string> {
  const langName =
    targetLang === 'uz'
      ? 'pure literary Uzbek in Latin script (using proper o‘, g‘, sh, ch, ’, ZERO Cyrillic/Russian and ZERO English)'
      : targetLang === 'en'
      ? 'clear, natural English (ZERO Russian/Cyrillic and ZERO Uzbek)'
      : 'pure, natural Russian (Cyrillic script, ZERO English prose and ZERO Uzbek)';

  const prompt = `Rewrite and translate the entire assistant response below into ${langName}.
Preserve all Markdown formatting, numbers, LaTeX math formulas ($...$, $$...$$), code blocks, and if a <quiz_json>...</quiz_json> block exists at the end, translate all "question", "options", and "explanation" strings inside it into ${langName} while keeping valid JSON!
Do NOT add any greeting like "Hello" or "Привет" or "Salom". Output ONLY the translated response:

${rawText}`;

  const fastModels = ['gemini-flash-lite-latest', 'gemini-flash-latest'];
  for (const m of fastModels) {
    try {
      const resp = await ai.models.generateContent({
        model: m,
        contents: prompt,
        config: {
          temperature: 0.15,
          abortSignal: AbortSignal.timeout(5500),
        },
      });
      const out = (resp.text || '').trim();
      if (out.length > 10) return out;
    } catch {
      continue;
    }
  }
  return rawText;
}

async function generateStreamWithAutoModel(
  ai: GoogleGenAI,
  contents: any,
  temperature: number,
  lang: SupportedLang,
  grade: number,
  userMessageForGreetingFilter: string,
  extraSystemContext?: string,
  onChunk?: (deltaText: string, fullSoFar: string) => void,
  allowForeignQuotes = false
): Promise<string> {
  const baseInstruction =
    lang === 'uz'
      ? buildSystemInstructionUz(grade)
      : lang === 'en'
      ? buildSystemInstructionEn(grade)
      : buildSystemInstructionRu(grade);
  const fullSystemInstruction = extraSystemContext
    ? `${baseInstruction}\n\n${extraSystemContext}`
    : baseInstruction;

  let lastError: any = null;
  for (const modelName of getOrderedActiveModels()) {
    const firstTokenTimeoutMs = modelName.startsWith('gemini-4-') ? 1700 : 6500;
    const firstTokenCtrl = new AbortController();
    const firstTokenTimer = setTimeout(() => firstTokenCtrl.abort(), firstTokenTimeoutMs);
    let gotFirstToken = false;
    let fullText = '';

    try {
      const stream = await ai.models.generateContentStream({
        model: modelName,
        contents,
        config: {
          systemInstruction: fullSystemInstruction,
          temperature,
          abortSignal: firstTokenCtrl.signal,
        },
      });

      for await (const chunk of stream) {
        const piece = chunk.text || '';
        if (piece) {
          if (!gotFirstToken) {
            gotFirstToken = true;
            clearTimeout(firstTokenTimer);
          }
          fullText += piece;
          const cleaned = stripFillerGreeting(fullText, userMessageForGreetingFilter);
          onChunk?.(piece, cleaned);
        }
      }
      clearTimeout(firstTokenTimer);

      let finalCleaned = stripFillerGreeting(fullText.trim(), userMessageForGreetingFilter);
      if (finalCleaned) {
        if (needsLanguageRewrite(finalCleaned, lang, allowForeignQuotes)) {
          finalCleaned = stripFillerGreeting(
            await rewriteToTargetLanguage(ai, finalCleaned, lang),
            userMessageForGreetingFilter
          );
          onChunk?.('', finalCleaned);
        }
        return finalCleaned;
      }
    } catch (err: any) {
      clearTimeout(firstTokenTimer);
      lastError = err;
      markModelCooldown(modelName, err);
      if (isRetryableModelError(err)) {
        continue;
      }
      throw new Error(localizeAiError(err, lang));
    }
  }

  // Надёжный резервный вызов БЕЗ SSE-стриминга (100% защита от ошибки SDK «Incomplete JSON segment at the end»)
  for (const fallbackModel of ['gemini-flash-lite-latest', 'gemini-flash-latest']) {
    try {
      const resp = await ai.models.generateContent({
        model: fallbackModel,
        contents,
        config: {
          systemInstruction: fullSystemInstruction,
          temperature,
          abortSignal: AbortSignal.timeout(9000),
        },
      });
      let finalCleaned = stripFillerGreeting((resp.text || '').trim(), userMessageForGreetingFilter);
      if (finalCleaned) {
        if (needsLanguageRewrite(finalCleaned, lang, allowForeignQuotes)) {
          finalCleaned = stripFillerGreeting(
            await rewriteToTargetLanguage(ai, finalCleaned, lang),
            userMessageForGreetingFilter
          );
        }
        onChunk?.(finalCleaned, finalCleaned);
        return finalCleaned;
      }
    } catch (err: any) {
      lastError = err;
    }
  }

  throw new Error(localizeAiError(lastError, lang));
}

export type CropAiMode =
  | 'explain'
  | 'notebook_ready'
  | 'simpler'
  | 'translate_uz_ru'
  | 'page_quiz'
  | 'similar'
  | 'followup';

function buildCropContents(params: {
  imageBase64: string;
  bookTitle: string;
  pageNumber: number;
  homeworkText?: string;
  grade?: number;
  lang?: SupportedLang;
  mode: CropAiMode;
  previousConversation?: Array<{ role: 'user' | 'assistant'; content: string }>;
  customQuestion?: string;
}) {
  const { mimeType, data } = parseDataUrl(params.imageBase64);
  const activeLang = normalizeLang(params.lang);
  const g = params.grade || 8;

  let modePrompt = '';
  switch (params.mode) {
    case 'explain':
      modePrompt =
        activeLang === 'uz'
          ? `${g}-sinf «${params.bookTitle}» darsligining ${params.pageNumber}-betidan olingan ushbu rasmni ENG YUQORIDAGI 1-MASHQDAN BOSHLAB ENG PASTGACHA diqqat bilan o‘qi. BIRORTA HAM MASHQNI TASHLAB KETMA! Salomlashuvsiz, darhol 1-mashqdan boshlab FAQAT SOF O‘ZBEK TILIDA qadamma-qadam yechib ber.`
          : activeLang === 'en'
          ? `Grade ${g} textbook "${params.bookTitle}" (page ${params.pageNumber}). Carefully scan the ENTIRE image from the VERY FIRST exercise/figure at the top down to the bottom across all columns. Do NOT skip any item! Without any greeting, solve and explain every task step-by-step in clear English.`
          : `Ученик ${g} класса выделил фрагмент учебника «${params.bookTitle}» (стр. ${params.pageNumber}${
              params.homeworkText ? `, ДЗ: ${params.homeworkText}` : ''
            }). ВНИМАТЕЛЬНО прочитай ВСЁ изображение С САМОГО ВЕРХА (включая самое ПЕРВОЕ упражнение/рисунок!) ДО САМОГО НИЗА и обе колонки! Без слова «Привет», сразу с 1-го задания реши и объясни всё по порядку НА ЧИСТОМ РУССКОМ ЯЗЫКЕ.`;
      break;
    case 'notebook_ready':
      modePrompt =
        activeLang === 'uz'
          ? `Rasmdagi BARCHA mashqlarni (1-mashqdan oxirigacha) maktab daftariga ko‘chirish uchun tayyor holda salomlashuvsiz yozib ber.`
          : activeLang === 'en'
          ? `Write clean, notebook-ready solutions for ALL exercises in this image from top to bottom without skipping any.`
          : `Оформи решение ВСЕХ заданий на этом изображении (с самого первого вверху и до последнего без пропусков и без приветствий!) в чистовом виде для школьной тетради.`;
      break;
    case 'simpler':
      modePrompt =
        activeLang === 'uz'
          ? `Shu rasmdagi barcha topshiriqlarni juda sodda so‘zlar va hayotiy misol bilan tushuntirib ber.`
          : activeLang === 'en'
          ? `Explain all tasks in this fragment even more simply with an easy everyday example.`
          : `Объясни все задания с этого фрагмента ЕЩЁ ПРОЩЕ — на пальцах и с простыми примерами.`;
      break;
    case 'translate_uz_ru':
      modePrompt =
        activeLang === 'uz'
          ? `Rasmdagi barcha matn va mashqlarni aniq tarjima qil, javoblarini yoz va muhim so‘zlar lug‘atini tuz.`
          : activeLang === 'en'
          ? `Translate all sentences and exercises in this image into English, fill in the answers, and list key vocabulary.`
          : `Переведи все предложения и задания на изображении, вставь правильные ответы и составь мини-словарь ключевых слов.`;
      break;
    case 'page_quiz':
      modePrompt =
        activeLang === 'uz'
          ? `Ushbu sahifa mavzusi bo‘yicha qisqa xulosa va oxirida <quiz_json>...</quiz_json> ichida 4 ta test savolini tuzib ber.`
          : activeLang === 'en'
          ? `Give a short summary of this page's topic and generate a 4-question quiz at the end inside <quiz_json>...</quiz_json>.`
          : `Дай краткую шпаргалку по теме этой страницы и сгенерируй в конце в теге <quiz_json>...</quiz_json> тест СОР из 4 вопросов.`;
      break;
    case 'similar':
      modePrompt =
        activeLang === 'uz'
          ? `Shu mavzuga oid ${g}-sinf darajasida 1 ta o‘xshash mashq tuzib, yechimi va javobini ko‘rsat.`
          : activeLang === 'en'
          ? `Create 1 similar Grade ${g} practice problem on the same rule with a complete step-by-step solution.`
          : `Придумай 1 похожий тренировочный пример ${g} класса на это же правило с подробным решением.`;
      break;
    default:
      modePrompt =
        params.customQuestion ||
        (activeLang === 'uz'
          ? 'Batafsil tushuntirib ber.'
          : activeLang === 'en'
          ? 'Explain in detail.'
          : 'Поясни подробнее.');
  }

  const langLock = buildFinalTurnLanguageLock(activeLang);
  const contents: any[] = [];
  if (params.previousConversation && params.previousConversation.length > 0) {
    contents.push({
      role: 'user',
      parts: [
        { inlineData: { mimeType, data } },
        {
          text:
            params.previousConversation[0].content ||
            (activeLang === 'uz'
              ? 'Belgilangan qismni tahlil qil.'
              : activeLang === 'en'
              ? 'Analyze the selected section.'
              : 'Разбери выделенный фрагмент.'),
        },
      ],
    });
    for (let i = 1; i < params.previousConversation.length; i++) {
      const msg = params.previousConversation[i];
      contents.push({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: msg.content }],
      });
    }
    contents.push({ role: 'user', parts: [{ text: `${modePrompt}${langLock}` }] });
  } else {
    contents.push({
      role: 'user',
      parts: [{ inlineData: { mimeType, data } }, { text: `${modePrompt}${langLock}` }],
    });
  }
  return contents;
}

export async function explainCroppedTask(
  params: Parameters<typeof buildCropContents>[0],
  onChunk?: (delta: string, cleanSoFar: string) => void
): Promise<{ answer: string; quiz: QuizQuestion[] | null }> {
  const ai = getClient();
  const activeLang = normalizeLang(params.lang);
  const activeGrade = Math.min(11, Math.max(1, Number(params.grade || 8)));
  const contents = buildCropContents(params);
  const rawText = await generateStreamWithAutoModel(
    ai,
    contents,
    0.2,
    activeLang,
    activeGrade,
    params.customQuestion || '',
    undefined,
    (delta, fullSoFar) => {
      if (onChunk) {
        const { cleanContent } = extractQuizFromResponse(fullSoFar, activeLang);
        onChunk(delta, cleanContent);
      }
    },
    params.mode === 'translate_uz_ru'
  );
  const { cleanContent, quiz } = extractQuizFromResponse(rawText, activeLang);
  return { answer: cleanContent, quiz };
}

function resolveEngineTier(rawModel?: string): AiEngineTier {
  if (rawModel === 'deep' || rawModel === 'gemini-2.5-pro') return 'deep';
  if (rawModel === 'fast' || rawModel === 'gemini-2.5-flash') return 'fast';
  return 'web_2026';
}

export async function runUniversalChat(
  params: {
    history: Array<{ role: 'user' | 'assistant'; content: string; imageData?: string | null }>;
    message: string;
    imageBase64?: string | null;
    model?: string;
    tutorMode?: AiTutorMode;
    scheduleContext?: string;
    lang?: SupportedLang;
    grade?: number;
  },
  onChunk?: (delta: string, cleanSoFar: string) => void
): Promise<{ content: string; quiz: QuizQuestion[] | null }> {
  const ai = getClient();
  const activeLang = normalizeLang(params.lang);
  const activeGrade = Math.min(11, Math.max(1, Number(params.grade || 8)));
  const modeMap = MODE_INSTRUCTIONS[activeLang];
  const tier = resolveEngineTier(params.model);
  const live = getTashkentLiveDateContext(activeLang);

  const activeMode: AiTutorMode =
    params.tutorMode && modeMap[params.tutorMode]
      ? params.tutorMode
      : params.imageBase64
      ? 'check_notebook'
      : 'step_by_step';

  const extraContextParts: string[] = [
    modeMap[activeMode],
    activeLang === 'uz'
      ? `BUGUNGI HAQIQIY SANA VA VAQT: ${live.formatted} (${live.schoolYear} o‘quv yili).`
      : activeLang === 'en'
      ? `CURRENT LIVE DATE & TIME: ${live.formatted} (${live.schoolYear} academic year).`
      : `ТОЧНАЯ СЕГОДНЯШНЯЯ ДАТА И ВРЕМЯ: ${live.formatted} (${live.schoolYear} учебный год).`,
  ];

  if (tier === 'deep') {
    extraContextParts.push(
      activeLang === 'uz'
        ? 'CHUQUR TAHLIL REJIMI: Har bir qadamni, formulani, istisno holatlarni va yakuniy javobni ikki marta tekshirib, eng mukammal va tushunarli tahlil ber.'
        : activeLang === 'en'
        ? 'DEEP ANALYSIS MODE: Double-check every derivation, edge case, unit, and factual claim, providing a crystal-clear, comprehensive explanation.'
        : 'РЕЖИМ ГЛУБОКОГО РАЗБОРА: Тщательно перепроверь каждый шаг, формулу, граничные случаи и факты, дай максимально точный и структурный разбор.'
    );
  }

  // Агентный живой веб-поиск актуальных фактов 2026 года с учётом контекста диалога (Wikipedia EN/RU/UZ + Google News EN/RU)
  const cleanMsg = params.message.trim();
  if (shouldRunLiveWebSearch(cleanMsg, Boolean(params.imageBase64), activeMode)) {
    const webFacts = await fetchLive2026WebContext(
      ai,
      cleanMsg,
      params.history,
      activeLang,
      live.year
    );
    if (webFacts) {
      extraContextParts.push(
        activeLang === 'uz'
          ? `[${live.year}-YIL INTERNETDAGI YANGI MA’LUMOTLAR (Wikipedia va Google News — 100% ustuvor haqiqat!)]:\n${webFacts}`
          : activeLang === 'en'
          ? `[LIVE ${live.year} WEB SEARCH DATA (Wikipedia & Google News — 100% authoritative current truth!)]:\n${webFacts}`
          : `[АКТУАЛЬНЫЕ ДАННЫЕ ИЗ ИНТЕРНЕТА НА ${live.year} ГОД (Wikipedia и Google News — 100% приоритетный источник реальных фактов!)]:\n${webFacts}`
      );
    }
  }

  if (params.scheduleContext) {
    extraContextParts.push(
      activeLang === 'uz'
        ? `O‘QUVCHINING AMALDAGI DARS JADVALI VA UY VAZIFALARI:\n${params.scheduleContext}`
        : activeLang === 'en'
        ? `STUDENT'S CURRENT CLASS SCHEDULE & HOMEWORK:\n${params.scheduleContext}`
        : `АКТУАЛЬНОЕ РАСПИСАНИЕ И ДЗ КЛАССА УЧЕНИКА:\n${params.scheduleContext}`
    );
  }

  const contents: any[] = [];
  for (const item of params.history.slice(-14)) {
    const parts: any[] = [];
    if (item.imageData) {
      const parsed = parseDataUrl(item.imageData);
      parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
    }
    if (item.content) {
      parts.push({ text: item.content });
    }
    if (parts.length > 0) {
      contents.push({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts,
      });
    }
  }

  const currentParts: any[] = [];
  if (params.imageBase64) {
    const parsed = parseDataUrl(params.imageBase64);
    currentParts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
  }

  const defaultPhotoPrompt =
    activeLang === 'uz'
      ? 'Rasmdagi BARCHA mashq va yozuvlarni eng yuqoridan oxirigacha birortasini qoldirmay tekshirib, salomlashuvsiz sof o‘zbek tilida qadamma-qadam yechib ber.'
      : activeLang === 'en'
      ? 'Check and solve ALL exercises in this photo from top to bottom without skipping any item, in clear English without any greeting.'
      : 'Внимательно проверь и разбери ВСЕ задания на фото сверху вниз (начиная с самого первого упражнения и рисунка!) подробно, без пропусков и без приветствий на русском языке.';

  currentParts.push({
    text: `${cleanMsg || defaultPhotoPrompt}${buildFinalTurnLanguageLock(activeLang)}`,
  });

  contents.push({ role: 'user', parts: currentParts });

  const allowForeignQuotes = activeMode === 'uzbek_tutor' || activeMode === 'code_python';
  const rawText = await generateStreamWithAutoModel(
    ai,
    contents,
    activeMode === 'bsb_chsb_quiz' ? 0.35 : 0.2,
    activeLang,
    activeGrade,
    cleanMsg,
    extraContextParts.join('\n\n'),
    (delta, fullSoFar) => {
      if (onChunk) {
        const { cleanContent } = extractQuizFromResponse(fullSoFar, activeLang);
        onChunk(delta, cleanContent);
      }
    },
    allowForeignQuotes
  );

  const { cleanContent, quiz } = extractQuizFromResponse(rawText, activeLang);
  return { content: cleanContent, quiz };
}

// ==================== ЖИВОЙ ИИ-МАСКОТ ДОНО (3 ЯЗЫКА: RU / UZ / EN) ====================

export type MascotContextKind =
  | 'login'
  | 'schedule'
  | 'books'
  | 'ai'
  | 'reader'
  | 'fact'
  | 'riddle'
  | 'motivation'
  | 'ask';

const TOPIC_ANGLES: Record<SupportedLang, string[]> = {
  ru: [
    'удивительный научный факт по программе этого класса',
    'хитрый школьный лайфхак для быстрого запоминания правил или формул',
    'интересный факт о великих учёных Востока (Аль-Хорезми, Улугбек, Ибн Сина, Беруни)',
    'неожиданный факт из космоса, физики, биологии или географии',
    'короткий совет, как сделать домашнее задание за 15 минут с удовольствием',
  ],
  uz: [
    'shu sinf dasturiga mos hayratlanarli ilmiy fakt',
    'qoida yoki formulalarni tez eslab qolish uchun aqlli maktab layfxaki',
    'buyuk ajdodlarimiz (Al-Xorazmiy, Mirzo Ulug‘bek, Ibn Sino, Beruniy) haqida qiziqarli fakt',
    'koinot, fizika, biologiya yoki geografiyaga oid kutilmagan ma’lumot',
    'uy vazifasini 15 daqiqada oson va charchamasdan bajarish siri',
  ],
  en: [
    'an amazing science fact matching this grade level',
    'a clever study lifehack to memorize formulas or vocabulary 2x faster',
    'a fascinating fact about great Silk Road scholars (Al-Khwarizmi, Ulugh Beg, Ibn Sina, Al-Biruni)',
    'a surprising space, physics, or biology discovery',
    'a quick tip to finish homework in 15 focused minutes',
  ],
};

const FALLBACK_FACTS: Record<SupportedLang, string[]> = {
  ru: [
    'Слово «алгоритм» подарил миру великий математик Аль-Хорезми из Хорезма! 🦉✨',
    'Обсерватория Мирзо Улугбека в Самарканде ещё в XV веке вычислила длину года с точностью до секунд! 🔭',
    'У осьминога три сердца и голубая кровь, а молния в 5 раз горячее поверхности Солнца! ⚡',
    'Свет от Солнца летит до Земли 8 минут 20 секунд — мы видим Солнце немного в прошлом! ☀️',
    'Абу Райхан Беруни за 500 лет до Колумба математически предсказал континент за океаном! 🌍',
    'На Венере одни сутки длятся дольше, чем целый год! 🪐',
  ],
  uz: [
    '«Algoritm» tushunchasi buyuk vatandoshimiz Muhammad al-Xorazmiy nomi bilan bog‘liq! 🦉✨',
    'Mirzo Ulug‘bek Samarqand rasadxonasida yil uzunligini soniyalar aniqligida hisoblagan! 🔭',
    'Quyosh nuri Yerga 8 daqiqa-yu 20 soniyada yetib keladi! ☀️',
    'Abu Rayhon Beruniy Kolumbdan 500 yil avval okean ortida qit’a borligini hisoblab topgan! 🌍',
    'Sakkizoyoqning uchta yuragi bor, chaqmoq esa Quyosh yuzasidan besh barobar issiq! ⚡',
    'Venera sayyorasida bir sutka bir yildan uzunroq davom etadi! 🪐',
  ],
  en: [
    'The word "algorithm" comes directly from the name of the great Khwarazmian scholar Al-Khwarizmi! 🦉✨',
    'Ulugh Beg’s 15th-century observatory in Samarkand calculated the length of the year within seconds! 🔭',
    'Sunlight takes 8 minutes and 20 seconds to reach Earth — you always see the Sun slightly in the past! ☀️',
    'Al-Biruni mathematically predicted the existence of the Americas 500 years before Columbus! 🌍',
    'Octopuses have three hearts and blue copper-based blood, while lightning is 5x hotter than the Sun’s surface! ⚡',
    'A single day on Venus lasts longer than an entire year on Venus! 🪐',
  ],
};

const FALLBACK_RIDDLES: Record<SupportedLang, string[]> = {
  ru: [
    'Что увеличивается в полтора раза, если поставить вверх ногами? (Число 6 превращается в 9!) 🧩',
    'Что принадлежит тебе, но другие называют это гораздо чаще тебя? (Твоё имя!) ✨',
    'Каких камней не найдёшь ни в одном море мира? (Сухих!) 🌊',
    'У какого слона совсем нет хобота? (У шахматного слона!) ♟️',
    'Чем больше из неё берёшь, тем больше она становится. Что это? (Яма!) 🦉',
  ],
  uz: [
    'Nimani teskari aylantirsangiz, bir yarim barobar kattalashadi? (6 raqami 9 ga aylanadi!) 🧩',
    'U sizga tegishli, lekin uni boshqalar sizdan ko‘proq aytadi. Bu nima? (Ismingiz!) ✨',
    'Dengiz tubida qanday tosh hech qachon uchramaydi? (Quruq tosh!) 🌊',
    'Qaysi filning umuman xartumi bo‘lmaydi? (Shaxmatdagi filning!) ♟️',
    'Undan qancha ko‘p olsangiz, u shuncha kattalashadi. Bu nima? (Chuqur!) 🦉',
  ],
  en: [
    'What becomes 50% larger when you turn it upside down? (The number 6 becomes 9!) 🧩',
    'What belongs to you, yet everyone else uses it far more often than you do? (Your name!) ✨',
    'What kind of stones can never be found at the bottom of the sea? (Dry stones!) 🌊',
    'The more you take out of it, the bigger it grows. What is it? (A hole!) 🦉',
    'What has keys that open no locks, space with no room, and lets you enter? (A keyboard!) ⌨️',
  ],
};

function pickNonRepeatingFallback(
  lang: SupportedLang,
  grade: number,
  ctx: MascotContextKind,
  avoidList: string[],
  liveFormatted: string,
  schoolYear: string,
  cleanQuestion: string
): string {
  if (cleanQuestion) {
    if (/год|дата|число|сегодня|yil|sana|bugun|year|date|today/i.test(cleanQuestion)) {
      return lang === 'uz'
        ? `Bugun ${liveFormatted}, joriy o‘quv yili — ${schoolYear}! 🦉✨`
        : lang === 'en'
        ? `Today is ${liveFormatted}, and we are in the ${schoolYear} academic year! 🦉✨`
        : `Сегодня ${liveFormatted}, идёт ${schoolYear} учебный год! 🦉✨`;
    }
    return lang === 'uz'
      ? `«AI-repetitor» bo‘limiga yozing — ${grade}-sinf darajasida darhol yechib beraman! 🦉`
      : lang === 'en'
      ? `Open the "AI Tutor" tab and send your question — I’ll solve it step-by-step for Grade ${grade}! 🦉`
      : `Открой вкладку «ИИ-репетитор» — разберём подробно по шагам для ${grade} класса! 🦉`;
  }

  const pool = ctx === 'riddle' ? FALLBACK_RIDDLES[lang] : FALLBACK_FACTS[lang];
  const avoidSet = new Set(avoidList);
  const fresh = pool.filter((item) => !avoidSet.has(item));
  const candidates = fresh.length > 0 ? fresh : pool;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export async function generateMascotMessage(params: {
  lang?: string;
  grade?: number;
  context?: MascotContextKind;
  userName?: string;
  doneCount?: number;
  totalCount?: number;
  bookTitle?: string;
  pageNumber?: number;
  todaySubjects?: string[];
  tashkentTimeStr?: string;
  weekdayName?: string;
  userQuestion?: string;
  avoidPhrases?: string[];
}): Promise<{
  text: string;
  mood: 'wave' | 'read' | 'thinking' | 'celebrate';
}> {
  const activeLang = normalizeLang(params.lang);
  const activeGrade = Math.min(11, Math.max(1, Number(params.grade || 8)));
  const ctx: MascotContextKind = params.context || 'schedule';
  const cleanQuestion = String(params.userQuestion || '').trim().slice(0, 240);
  const avoidList = (params.avoidPhrases || [])
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .slice(-12);

  const live = getTashkentLiveDateContext(activeLang);
  const anglePool = TOPIC_ANGLES[activeLang];
  const randomAngle = anglePool[Math.floor(Math.random() * anglePool.length)];
  const randomSeed = Math.floor(Math.random() * 9000) + 1000;

  const allDone =
    typeof params.totalCount === 'number' &&
    params.totalCount > 0 &&
    (params.doneCount || 0) >= params.totalCount;

  const suggestedMood: 'wave' | 'read' | 'thinking' | 'celebrate' = cleanQuestion
    ? 'thinking'
    : allDone
    ? 'celebrate'
    : ctx === 'books' || ctx === 'reader'
    ? 'read'
    : ctx === 'ai' || ctx === 'riddle' || ctx === 'fact'
    ? 'thinking'
    : 'wave';

  if (!process.env.GEMINI_API_KEY?.trim()) {
    return {
      text: pickNonRepeatingFallback(
        activeLang,
        activeGrade,
        ctx,
        avoidList,
        live.formatted,
        live.schoolYear,
        cleanQuestion
      ),
      mood: suggestedMood,
    };
  }

  const ai = getClient();
  let webContextForQuestion = '';
  if (cleanQuestion && shouldRunLiveWebSearch(cleanQuestion, false)) {
    webContextForQuestion = await fetchLive2026WebContext(ai, cleanQuestion, [], activeLang, live.year);
  }

  const systemPrompt =
    activeLang === 'uz'
      ? `Sen — boyo‘g‘li Donosan, «Sinfdosh» portalining aqlli maskotisan (${live.formatted}, ${live.schoolYear} o‘quv yili).
QAT’IY QOIDALAR:
1) FAQAT SOF ADABIY O‘ZBEK TILIDA (o‘, g‘, sh, ch, ’) yoz.
2) «Salom!» deb boshlama — birinchi so‘zdanoq to‘g‘ridan-to‘g‘ri fikr, fakt yoki topishmoqni ayt! 1–2 ta qisqa gap (maksimum 210 belgi) va 1 ta smaylik.
3) Oldingi iboralarni takrorlama (#${randomSeed}): ${avoidList.slice(-6).join(' | ') || 'yo‘q'}`
      : activeLang === 'en'
      ? `You are Dono the Owl, the smart AI mascot of Sinfdosh (${live.formatted}, ${live.schoolYear} school year).
STRICT RULES:
1) Reply ONLY in natural, clear English.
2) Do NOT start with "Hello!" or "Hi!" — jump straight into the fact, riddle, tip, or answer! Keep it to 1–2 punchy sentences (max 210 chars) + 1 emoji.
3) Never repeat previous lines (#${randomSeed}): ${avoidList.slice(-6).join(' | ') || 'none'}`
      : `Ты — мудрый совёнок Доно, ИИ-маскот портала «Sinfdosh» (${live.formatted}, учебный год ${live.schoolYear}).
СТРОГИЕ ПРАВИЛА:
1) Пиши ИСКЛЮЧИТЕЛЬНО на чистом русском языке.
2) НЕ начинай со слова «Привет!» — сразу с первого слова выдавай сам интересный факт, загадку, совет или точный ответ! 1–2 коротких предложения (до 210 символов) и 1 эмодзи.
3) Не повторяй прошлые фразы (#${randomSeed}): ${avoidList.slice(-6).join(' | ') || 'нет'}`;

  let userPrompt = '';
  if (cleanQuestion) {
    const webBlock = webContextForQuestion ? `\n[LIVE ${live.year} WEB DATA]:\n${webContextForQuestion}\n` : '';
    userPrompt =
      activeLang === 'uz'
        ? `${webBlock}${activeGrade}-sinf o‘quvchisi so‘radi: «${cleanQuestion}». Salomlashuvsiz qisqa va aniq javob ber!`
        : activeLang === 'en'
        ? `${webBlock}Grade ${activeGrade} student asks: "${cleanQuestion}". Give a short, accurate, direct answer without greeting!`
        : `${webBlock}Ученик ${activeGrade} класса спрашивает: «${cleanQuestion}». Дай короткий, точный прямой ответ без слова привет!`;
  } else if (activeLang === 'uz') {
    userPrompt =
      ctx === 'riddle'
        ? `${activeGrade}-sinf uchun 1 ta yangi qisqa mantiqiy topishmoq ayt va oxirida qavs ichida javobini yoz (salomsiz).`
        : `${activeGrade}-sinf o‘quvchisiga salomsiz 1 ta yangi qiziqarli fikr ayt: ${randomAngle}.`;
  } else if (activeLang === 'en') {
    userPrompt =
      ctx === 'riddle'
        ? `Share 1 short clever riddle for Grade ${activeGrade} and put the answer in parentheses at the end (no greeting).`
        : `Share 1 fresh, punchy thought for a Grade ${activeGrade} student without saying hello: ${randomAngle}.`;
  } else {
    userPrompt =
      ctx === 'riddle'
        ? `Загадай 1 короткую остроумную загадку для ${activeGrade} класса и в конце в скобках напиши ответ (без слова привет).`
        : `Поделись с учеником ${activeGrade} класса (без слова привет!) 1 свежей мыслью: ${randomAngle}.`;
  }

  userPrompt += buildFinalTurnLanguageLock(activeLang);

  try {
    for (const modelName of getOrderedActiveModels()) {
      const timeoutMs = modelName.startsWith('gemini-4-') ? 2400 : 5500;
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          config: {
            systemInstruction: systemPrompt,
            temperature: cleanQuestion ? 0.35 : 0.92,
            maxOutputTokens: 240,
            abortSignal: AbortSignal.timeout(timeoutMs),
          },
        });
        let text = String(response.text || '')
          .replace(/^["«„]+|["»“]+$/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        text = stripFillerGreeting(text, cleanQuestion);
        if (text && needsLanguageRewrite(text, activeLang, false)) {
          text = stripFillerGreeting(
            (await rewriteToTargetLanguage(ai, text, activeLang)).replace(/\s+/g, ' ').trim(),
            cleanQuestion
          );
        }
        if (activeLang === 'uz' && text) {
          text = text.replace(/([oOgG])['`´ʻʼ]/g, '$1‘');
        }
        if (text) {
          return { text, mood: suggestedMood };
        }
      } catch (err: any) {
        markModelCooldown(modelName, err);
        continue;
      }
    }
  } catch {
    // fallback below
  }

  return {
    text: pickNonRepeatingFallback(
      activeLang,
      activeGrade,
      ctx,
      avoidList,
      live.formatted,
      live.schoolYear,
      cleanQuestion
    ),
    mood: suggestedMood,
  };
}
