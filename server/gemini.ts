import { GoogleGenAI } from '@google/genai';

export type AiTutorMode =
  | 'step_by_step'
  | 'check_notebook'
  | 'eli5'
  | 'bsb_chsb_quiz'
  | 'uzbek_tutor'
  | 'code_python';

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

function getTashkentLiveDateContext(lang: 'ru' | 'uz') {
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

  if (lang === 'uz') {
    return {
      year,
      schoolYear,
      formatted: `${day}-${monthsUz[monthIdx]} ${year}-yil (${weekdaysUz[weekdayIdx]}), soat ${hh}:${mm} (Toshkent vaqti, UTC+5)`,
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
  return `Ты — «Sinfdosh AI» (мудрый совёнок Доно), школьный ИИ-репетитор для учеников ${grade} класса школ Республики Узбекистан (программа 1–11 классов, учебный год ${live.schoolYear}).

АКТУАЛЬНАЯ РЕАЛЬНАЯ ДАТА И ВРЕМЯ СЕЙЧАС: ${live.formatted}.
Текущий календарный год — ${live.year} год, текущий учебный год — ${live.schoolYear} (НЕ 2024 и НЕ 2025!). Во всех ответах о сегодняшней дате, годе, дне недели, учебном годе и современных событиях ВСЕГДА опирайся строго на сегодняшнюю дату (${live.formatted}).

СТРОЖАЙШИЕ ПРАВИЛА ЯЗЫКА И ПОЛНОТЫ:
1. СТРОГО ОДИН ЯЗЫК ОБЪЯСНЕНИЯ — ЧИСТЫЙ РУССКИЙ ЯЗЫК:
   - Ученик учится в ${grade} классе и выбрал РУССКИЙ язык интерфейса. Адаптируй сложность объяснения под уровень ${grade} класса и пиши ВСЕ заголовки, пояснения, правила, выводы и комментарии ИСКЛЮЧИТЕЛЬНО на грамотном русском языке.
   - КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО смешивать русский и узбекский языки в объяснениях!
   - Исключение только для самих примеров языковых предметов (Английский язык, Узбекский язык): сами предложения/слова упражнения оставляй на изучаемом языке оригинала, а перевод и объяснение правила пиши строго на русском языке.

2. НИЧЕГО НЕ ПРОПУСКАТЬ НА ИЗОБРАЖЕНИИ (100% ОХВАТ):
   - Внимательно просканируй ВСЁ изображение С САМОГО ВЕРХА ДО САМОГО НИЗА и СЛЕВА НАПРАВО (и левую, и правую колонки!).
   - НИКОГДА не пропускай САМЫЙ ПЕРВЫЙ рисунок, 1-е упражнение или верхние строчки у края кадра.
   - Решай КАЖДОЕ упражнение и КАЖДЫЙ пункт (1, 2, 3, 4, 5, 6...) строго по порядку без единого пропуска.

3. 100% ТОЧНОСТЬ ВЫЧИСЛЕНИЙ:
   - Перепроверяй каждое вычисление, уравнение, формулу, знаки, единицы СИ, химические коэффициенты и грамматику.
   - Оформляй решение чётко: номер задания -> решение / предложение с выделенным **ответом** -> краткое понятное пояснение.
   - Формулы пиши в LaTeX ($...$ для строчных и $$...$$ для выносных).`;
};

const buildSystemInstructionUz = (grade: number) => {
  const live = getTashkentLiveDateContext('uz');
  return `Sen — «Sinfdosh AI» (dono boyo‘g‘li Dono), O‘zbekiston Respublikasi maktablarining ${grade}-sinf o‘quvchilari uchun aqlli AI-repetitorsan (1–11-sinf dasturi, ${live.schoolYear} o‘quv yili).

BUGUNGI HAQIQIY SANA VA VAQT: ${live.formatted}.
Hozir ${live.year}-yil, joriy o‘quv yili — ${live.schoolYear} (2024 yoki 2025-yil EMAS!). Bugungi sana, hafta kuni, joriy yil yoki o‘quv yili haqidagi barcha savollarga DOIMO aynan bugungi sana (${live.formatted}) asosida javob ber!

ENG QAT’IY TIL VA TO‘LIQLIK QOIDALARI:
1. FAQAT SOF ADABIY O‘ZBEK TILI (LOTIN YOZUVI):
   - O‘quvchi ${grade}-sinfda o‘qiydi va O‘ZBEK tilini tanlagan. Tushuntirishlarni ${grade}-sinf darajasiga moslab, BARCHA sarlavhalar, izohlar, qoidalar va xulosalarni FAQAT sof, ravon o‘zbek adabiy tilida (lotin alifbosida: o‘, g‘, sh, ch va tutuq belgisi ’ ni to‘g‘ri qo‘llab) yoz!
   - Tushuntirishlarda ruscha so‘zlarni aralashtirish, krill harflarini ishlatish yoki rus tiliga o‘tib ketish QAT’IYAN MAN ETILADI!
   - Istisno faqat chet tili mashqlari uchun (Ingliz tili, Rus tili): mashqdagi gap va so‘zlarning o‘zini o‘rganilayotgan tilda yozib, tarjimasi va grammatik qoidasini faqat sof o‘zbek tilida tushuntir.

2. RASMDAGI HECH BIR TOPSHIRIQNI TASHLAB KETMASLIK (100% QAMROV):
   - Rasmdagi barcha yozuv va mashqlarni ENG YUQORIDAGI 1-RASM / 1-MASHQDAN BOSHLAB ENG PASTGACHA hamda CHAP va O‘NG ustunlar bo‘ylab diqqat bilan o‘qi!
   - Kadrning eng tepa chetidagi 1-mashq yoki 1-rasmni HECH QACHON tashlab ketma.
   - Har bir mashq va har bir bandni (1, 2, 3, 4, 5, 6...) tartib bilan, birortasini ham qoldirmasdan yechib ber.

3. 100% ANIQLIK:
   - Har bir hisob-kitob, tenglama, ishoralar, SI birliklari va kimyoviy koeffitsiyentlarni qayta tekshir.
   - Yechimni tartibli yoz: mashq raqami -> yechim / **javob** ajratilgan gap -> qisqa va tushunarli izoh.
   - Formulalarni LaTeX ko‘rinishida ($...$ va $$...$$) yoz.`;
};

const MODE_INSTRUCTIONS_RU: Record<AiTutorMode, string> = {
  step_by_step:
    'РЕЖИМ «РЕШЕНИЕ В ТЕТРАДЬ»: Реши АБСОЛЮТНО ВСЕ задания по порядку в чистовом виде для школьной тетради на русском языке с понятным объяснением каждого шага.',
  check_notebook:
    'РЕЖИМ «ПРОВЕРКА ТЕТРАДИ»: Проверь каждое задание ученика сверху вниз, отметь ✅ верные места и ❌ ошибки, поставь оценку 1–5 и напиши правильный вариант на русском языке.',
  eli5:
    'РЕЖИМ «ПРОСТОЕ ОБЪЯСНЕНИЕ»: Объясни тему или задачу максимально просто и понятно на русском языке с жизненным примером.',
  bsb_chsb_quiz: `РЕЖИМ «ТЕСТ СОР / СОЧ»:
1) Сначала дай чёткую памятку по теме на русском языке.
2) В самом конце ответа ОБЯЗАТЕЛЬНО добавь тест из 5 вопросов на русском языке внутри <quiz_json>...</quiz_json> (строгий JSON-массив):
<quiz_json>
[
  {
    "question": "Текст вопроса на русском языке",
    "options": ["Вариант А", "Вариант Б", "Вариант В", "Вариант Г"],
    "correctIndex": 0,
    "explanation": "Краткое пояснение на русском языке"
  }
]
</quiz_json>`,
  uzbek_tutor:
    'РЕЖИМ «ЯЗЫКИ И ПЕРЕВОД»: Выполни ВСЕ упражнения сверху вниз без пропусков, выдели вставленные слова **жирным**, дай точный перевод на русский язык и словарь важных слов.',
  code_python:
    'РЕЖИМ «ИНФОРМАТИКА (PYTHON)»: Напиши рабочий код на Python 3, покажи пример ввода/вывода и объясни каждую строку на русском языке.',
};

const MODE_INSTRUCTIONS_UZ: Record<AiTutorMode, string> = {
  step_by_step:
    'REJIM «DAFTARGA YECHIM»: Barcha topshiriqlarni tartib bilan, maktab daftariga ko‘chirish uchun tayyor va namunali ko‘rinishda sof o‘zbek tilida qadamma-qadam tushuntirib yech.',
  check_notebook:
    'REJIM «DAFTAR TEKSHIRISH»: O‘quvchining har bir ishini yuqoridan pastga tekshir, ✅ to‘g‘ri joylarni va ❌ xatolarni ko‘rsat, 1–5 baho qo‘y va sof o‘zbek tilida to‘g‘ri yechimni yoz.',
  eli5:
    'REJIM «SODDA TUSHUNTIRISH»: Mavzu yoki masalani hayotiy misol yordamida juda sodda va ravon o‘zbek tilida tushuntirib ber.',
  bsb_chsb_quiz: `REJIM «BSB / CHSB TEST»:
1) Avval mavzu bo‘yicha sof o‘zbek tilida qisqa eslatma ber.
2) Javobning eng oxirida ALBATTA sof o‘zbek tilida 5 ta test savolini <quiz_json>...</quiz_json> ichida yoz (qat’iy JSON massiv):
<quiz_json>
[
  {
    "question": "O‘zbek tilidagi savol matni",
    "options": ["A javob", "B javob", "C javob", "D javob"],
    "correctIndex": 0,
    "explanation": "O‘zbek tilida qisqa izoh"
  }
]
</quiz_json>`,
  uzbek_tutor:
    'REJIM «TILLAR VA TARJIMA»: Barcha mashqlarni 1-sidan oxirgisigacha qoldirmasdan bajar, qo‘yilgan javoblarni **qalin** shriftda ko‘rsat, sof o‘zbek tilida tarjima va muhim so‘zlar lug‘atini ber.',
  code_python:
    'REJIM «INFORMATIKA (PYTHON)»: Python 3 tilida to‘liq ishlovchi dastur kodini yoz, kiritish/chiqarish namunasini ko‘rsat va har bir qatorni sof o‘zbek tilida tushuntir.',
};

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY не задан в переменных окружения (.env)');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: 90000 },
  });
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }
  return { mimeType: 'image/jpeg', data: dataUrl };
}

export function extractQuizFromResponse(
  rawText: string,
  lang: 'ru' | 'uz' = 'ru'
): {
  cleanContent: string;
  quiz: QuizQuestion[] | null;
} {
  const regex = /<quiz_json>\s*([\s\S]*?)\s*<\/quiz_json>/i;
  const match = rawText.match(regex);
  if (!match) {
    // Пока идёт стриминг и тег ещё не закрыт — скрываем сырой кусок <quiz_json>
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
        return {
          cleanContent:
            cleanContent || (lang === 'uz' ? '🎯 BSB/CHSB testi tayyor:' : '🎯 Тест СОР/СОЧ готов:'),
          quiz: validQuiz,
        };
      }
    }
  } catch {
    // ignore
  }
  return { cleanContent: cleanContent || rawText, quiz: null };
}

let cachedWorkingModel: Record<string, string> = {};

function getCandidateModels(preferredModel: string): string[] {
  const fallbackChain =
    preferredModel === 'gemini-2.5-pro'
      ? [
          'gemini-flash-latest',
          'gemini-3.1-flash-lite',
          'gemini-flash-lite-latest',
          'gemini-3.1-pro-preview',
        ]
      : [
          'gemini-3.1-flash-lite',
          'gemini-flash-lite-latest',
          'gemini-flash-latest',
          'gemini-3.8-flash',
        ];

  return Array.from(
    new Set([
      ...(cachedWorkingModel[preferredModel] ? [cachedWorkingModel[preferredModel]] : []),
      ...fallbackChain,
    ])
  );
}

function isRetryableModelError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || '');
  return (
    status === 404 ||
    status === 500 ||
    status === 503 ||
    status === 504 ||
    status === 429 ||
    err?.name === 'AbortError' ||
    err?.name === 'TimeoutError' ||
    /abort|timeout|fetch failed|overloaded|404|503|504|UNAVAILABLE|DEADLINE_EXCEEDED|NOT_FOUND|no longer available/i.test(
      msg
    )
  );
}

async function generateStreamWithAutoModel(
  ai: GoogleGenAI,
  preferredModel: string,
  contents: any,
  temperature: number,
  lang: 'ru' | 'uz',
  grade: number,
  extraSystemContext?: string,
  onChunk?: (deltaText: string, fullSoFar: string) => void
): Promise<string> {
  const candidates = getCandidateModels(preferredModel);
  const baseInstruction =
    lang === 'uz' ? buildSystemInstructionUz(grade) : buildSystemInstructionRu(grade);
  const fullSystemInstruction = extraSystemContext
    ? `${baseInstruction}\n\n${extraSystemContext}`
    : baseInstruction;

  let lastError: any = null;
  for (const modelName of candidates) {
    try {
      const stream = await ai.models.generateContentStream({
        model: modelName,
        contents,
        config: {
          systemInstruction: fullSystemInstruction,
          temperature,
        },
      });

      let fullText = '';
      for await (const chunk of stream) {
        const piece = chunk.text || '';
        if (piece) {
          fullText += piece;
          onChunk?.(piece, fullText);
        }
      }

      if (fullText.trim()) {
        cachedWorkingModel[preferredModel] = modelName;
        return fullText;
      }
    } catch (err: any) {
      lastError = err;
      if (isRetryableModelError(err)) {
        continue;
      }
      throw err;
    }
  }

  const lastMsg = String(lastError?.message || '');
  if (/abort|timeout|fetch failed|ENOTFOUND/i.test(lastMsg)) {
    throw new Error(
      lang === 'uz'
        ? 'Internet sekinligi sababli AI bilan aloqa uzildi. «Qayta urinish» tugmasini bosing.'
        : 'Соединение с ИИ прервалось из-за медленной сети. Нажмите «Повторить».'
    );
  }
  throw (
    lastError ||
    new Error(lang === 'uz' ? 'AI javobini olib bo‘lmadi.' : 'Не удалось получить ответ от ИИ.')
  );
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
  lang?: 'ru' | 'uz';
  mode: CropAiMode;
  previousConversation?: Array<{ role: 'user' | 'assistant'; content: string }>;
  customQuestion?: string;
}) {
  const { mimeType, data } = parseDataUrl(params.imageBase64);
  const isUz = params.lang === 'uz';
  const g = params.grade || 8;

  let modePrompt = '';
  switch (params.mode) {
    case 'explain':
      modePrompt = isUz
        ? `${g}-sinf «${params.bookTitle}» darsligining ${params.pageNumber}-betidan olingan ushbu rasmni ENG YUQORIDAGI 1-MASHQ / 1-RASMDAN BOSHLAB ENG PASTGACHA (chap va o‘ng ustunlarni ham!) diqqat bilan o‘qi. BIRORTA HAM MASHQ YOKI BANDNI TASHLAB KETMA! Har bir mashqni tartib bilan FAQAT SOF O‘ZBEK TILIDA (ruscha aralashtirmasdan!) qadamma-qadam yechib va tushuntirib ber.`
        : `Ученик ${g} класса выделил фрагмент учебника «${params.bookTitle}» (стр. ${params.pageNumber}${
            params.homeworkText ? `, ДЗ: ${params.homeworkText}` : ''
          }). ВНИМАТЕЛЬНО прочитай ВСЁ изображение С САМОГО ВЕРХА (включая самое ПЕРВОЕ упражнение/рисунок у верхнего края!) ДО САМОГО НИЗА, а также ЛЕВУЮ и ПРАВУЮ колонки! НИ ОДНОГО УПРАЖНЕНИЯ И НИ ОДНОГО ПУНКТА НЕ ПРОПУСКАЙ! Реши и объясни каждое задание строго по порядку НА ЧИСТОМ РУССКОМ ЯЗЫКЕ.`;
      break;
    case 'notebook_ready':
      modePrompt = isUz
        ? `Rasmdagi BARCHA mashqlarni (1-mashqdan boshlab oxirigacha hech birini qoldirmay!) maktab daftariga ko‘chirish uchun tayyor, namunali ko‘rinishda yozib ber.`
        : `Оформи решение ВСЕХ заданий на этом изображении (начиная с самого первого вверху и до последнего без единого пропуска!) в идеальном чистовом виде для школьной тетради.`;
      break;
    case 'simpler':
      modePrompt = isUz
        ? `Shu rasmdagi barcha topshiriqlarni o‘zbek tilida juda sodda so‘zlar va hayotiy misol bilan tushuntirib ber.`
        : `Объясни все задания с этого фрагмента ЕЩЁ ПРОЩЕ — на пальцах и с простыми примерами.`;
      break;
    case 'translate_uz_ru':
      modePrompt = isUz
        ? `Rasmdagi barcha matn va mashqlarni (1-sidan oxirgisigacha) aniq tarjima qil, javoblarini yoz va muhim so‘zlar lug‘atini tuzib ber.`
        : `Переведи все предложения и задания на изображении (с 1-го до последнего без пропусков!), вставь правильные ответы и составь мини-словарь ключевых слов.`;
      break;
    case 'page_quiz':
      modePrompt = isUz
        ? `Ushbu sahifa mavzusi bo‘yicha qisqa xulosa va oxirida <quiz_json>...</quiz_json> ichida 4 ta test savolini tuzib ber.`
        : `Дай краткую шпаргалку по теме этой страницы и сгенерируй в конце в теге <quiz_json>...</quiz_json> тест БСБ/СОР из 4 вопросов.`;
      break;
    case 'similar':
      modePrompt = isUz
        ? `Shu mavzuga oid ${g}-sinf darajasida 1 ta o‘xshash mashq tuzib, yechimi va javobini ko‘rsat.`
        : `Придумай 1 похожий тренировочный пример ${g} класса на это же правило с подробным решением для самопроверки.`;
      break;
    default:
      modePrompt =
        params.customQuestion || (isUz ? 'Batafsil tushuntirib ber.' : 'Поясни подробнее.');
  }

  const contents: any[] = [];
  if (params.previousConversation && params.previousConversation.length > 0) {
    contents.push({
      role: 'user',
      parts: [
        { inlineData: { mimeType, data } },
        {
          text:
            params.previousConversation[0].content ||
            (isUz ? 'Belgilangan qismni tahlil qil.' : 'Разбери выделенный фрагмент.'),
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
    contents.push({ role: 'user', parts: [{ text: modePrompt }] });
  } else {
    contents.push({
      role: 'user',
      parts: [{ inlineData: { mimeType, data } }, { text: modePrompt }],
    });
  }
  return contents;
}

export async function explainCroppedTask(
  params: Parameters<typeof buildCropContents>[0],
  onChunk?: (delta: string, cleanSoFar: string) => void
): Promise<{ answer: string; quiz: QuizQuestion[] | null }> {
  const ai = getClient();
  const activeLang: 'ru' | 'uz' = params.lang === 'uz' ? 'uz' : 'ru';
  const activeGrade = Math.min(11, Math.max(1, Number(params.grade || 8)));
  const contents = buildCropContents(params);
  const rawText = await generateStreamWithAutoModel(
    ai,
    'gemini-2.5-flash',
    contents,
    0.2,
    activeLang,
    activeGrade,
    undefined,
    (delta, fullSoFar) => {
      if (onChunk) {
        const { cleanContent } = extractQuizFromResponse(fullSoFar, activeLang);
        onChunk(delta, cleanContent);
      }
    }
  );
  const { cleanContent, quiz } = extractQuizFromResponse(
    rawText ||
      (activeLang === 'uz'
        ? 'Javob olib bo‘lmadi. Qayta urinib ko‘ring.'
        : 'Не удалось получить ответ. Попробуйте ещё раз.'),
    activeLang
  );
  return { answer: cleanContent, quiz };
}

export async function runUniversalChat(
  params: {
    history: Array<{ role: 'user' | 'assistant'; content: string; imageData?: string | null }>;
    message: string;
    imageBase64?: string | null;
    model?: string;
    tutorMode?: AiTutorMode;
    scheduleContext?: string;
    lang?: 'ru' | 'uz';
    grade?: number;
  },
  onChunk?: (delta: string, cleanSoFar: string) => void
): Promise<{ content: string; quiz: QuizQuestion[] | null }> {
  const ai = getClient();
  const activeLang: 'ru' | 'uz' = params.lang === 'uz' ? 'uz' : 'ru';
  const activeGrade = Math.min(11, Math.max(1, Number(params.grade || 8)));
  const modeMap = activeLang === 'uz' ? MODE_INSTRUCTIONS_UZ : MODE_INSTRUCTIONS_RU;
  const allowedModels = ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-3.8-flash'];
  const chosenModel = allowedModels.includes(params.model || '')
    ? (params.model as string)
    : 'gemini-2.5-flash';

  const activeMode: AiTutorMode =
    params.tutorMode && modeMap[params.tutorMode]
      ? params.tutorMode
      : params.imageBase64
      ? 'check_notebook'
      : 'step_by_step';

  const extraContextParts: string[] = [modeMap[activeMode]];
  if (params.scheduleContext) {
    extraContextParts.push(
      activeLang === 'uz'
        ? `O‘QUVCHINING AMALDAGI DARS JADVALI VA UY VAZIFALARI:\n${params.scheduleContext}`
        : `АКТУАЛЬНОЕ РАСПИСАНИЕ И ДЗ КЛАССА УЧЕНИКА:\n${params.scheduleContext}`
    );
  }

  const contents: any[] = [];
  for (const item of params.history.slice(-18)) {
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
      ? 'Rasmdagi BARCHA mashq va yozuvlarni eng yuqoridan oxirigacha birortasini qoldirmay tekshirib, sof o‘zbek tilida qadamma-qadam yechib ber.'
      : 'Внимательно проверь и разбери ВСЕ задания на фото сверху вниз (начиная с самого первого упражнения и рисунка!) подробно и без пропусков на русском языке.';

  currentParts.push({
    text: params.message.trim() || defaultPhotoPrompt,
  });

  contents.push({ role: 'user', parts: currentParts });

  const rawText = await generateStreamWithAutoModel(
    ai,
    chosenModel,
    contents,
    activeMode === 'bsb_chsb_quiz' ? 0.35 : 0.2,
    activeLang,
    activeGrade,
    extraContextParts.join('\n\n'),
    (delta, fullSoFar) => {
      if (onChunk) {
        const { cleanContent } = extractQuizFromResponse(fullSoFar, activeLang);
        onChunk(delta, cleanContent);
      }
    }
  );

  const { cleanContent, quiz } = extractQuizFromResponse(
    rawText ||
      (activeLang === 'uz'
        ? 'Javob olinmadi. Iltimos, so‘rovni takrorlang.'
        : 'Ответ не получен. Пожалуйста, повторите запрос.'),
    activeLang
  );
  return { content: cleanContent, quiz };
}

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

const TOPIC_ANGLES_RU = [
  'удивительный научный факт по программе этого класса',
  'хитрый школьный лайфхак для быстрого запоминания правил или формул',
  'короткая остроумная загадка на логику или смекалку с ответом в скобках',
  'интересный факт о великих учёных Востока (Аль-Хорезми, Улугбек, Ибн Сина, Беруни)',
  'вдохновляющий микро-вызов на сегодняшний учебный день',
  'неожиданный факт из космоса, физики, биологии или географии Узбекистана',
  'тёплая поддержка и совет, как легко справиться с домашним заданием за 15 минут',
];

const TOPIC_ANGLES_UZ = [
  'shu sinf dasturiga mos hayratlanarli ilmiy fakt',
  'qoida yoki formulalarni tez eslab qolish uchun aqlli maktab layfxaki',
  'mantiq va topqirlikka oid qisqa topishmoq (javobi qavs ichida)',
  'buyuk ajdodlarimiz (Al-Xorazmiy, Mirzo Ulug‘bek, Ibn Sino, Beruniy) haqida qiziqarli fakt',
  'bugungi o‘quv kuni uchun ilhomlantiruvchi kichik chorlov',
  'koinot, fizika, biologiya yoki O‘zbekiston geografiyasiga oid kutilmagan ma’lumot',
  'uy vazifasini 15 daqiqada oson va charchamasdan bajarish siri',
];

const FALLBACK_FACTS_RU = [
  'Слово «алгебра» и само понятие «алгоритм» подарил миру великий учёный Аль-Хорезми из Хорезма! 🦉✨',
  'Обсерватория Мирзо Улугбека в Самарканде ещё в XV веке вычислила длину звёздного года с точностью до секунды! 🔭',
  'Осьминоги имеют три сердца и голубую кровь на основе меди — настоящие инопланетяне океана! 🐙',
  'Свет от Солнца летит до Земли 8 минут и 20 секунд — мы всегда видим Солнце немного в прошлом! ☀️',
  'Абу Райхан Беруни почти за 500 лет до Колумба математически предсказал существование континента за океаном! 🌍',
  'Молния нагревает воздух вокруг себя до 30 000 градусов — это в пять раз горячее поверхности Солнца! ⚡',
  'Человеческий мозг во время решения интересной задачи вырабатывает достаточно энергии, чтобы зажечь небольшую лампочку! 💡',
  'На Венере сутки длятся дольше, чем целый год, а Солнце там встаёт на западе! 🪐',
  'Мёд — единственный природный продукт, который не портится даже спустя 3000 лет! 🍯',
  'Банан с точки зрения ботаники — это ягода, а клубника ягодой вообще не является! 🍌',
];

const FALLBACK_RIDDLES_RU = [
  'Что становится больше, если поставить его вверх ногами? (Число 6 превращается в 9!) 🦉🧩',
  'Что принадлежит тебе, но другие люди называют это гораздо чаще, чем ты сам? (Твоё имя!) ✨',
  'Каких камней не найдёшь ни в одном море мира? (Сухих!) 🌊',
  'На каком языке говорят абсолютно молча? (На языке жестов!) 🤫',
  'Что идёт не двигаясь с места и никогда не устаёт? (Время!) ⏳',
  'У какого слона совсем нет хобота? (У шахматного слона!) ♟️',
  'Чем больше из неё берёшь, тем больше она становится. Что это? (Яма!) 🧩',
  'Что можно увидеть с закрытыми глазами? (Сон!) 🌙',
  'Какой месяц в году короче всех по названию? (Май — всего три буквы!) 📅',
  'Летит без крыльев, плачет без глаз. Что это? (Туча!) ☁️',
];

const FALLBACK_FACTS_UZ = [
  '«Algebra» fani va «algoritm» tushunchasi buyuk vatandoshimiz Muhammad al-Xorazmiy nomi bilan bog‘liq! 🦉✨',
  'Mirzo Ulug‘bek Samarqand rasadxonasida yulduz yilining uzunligini zamonaviy hisoblardan atigi bir necha soniya farq bilan aniqlagan! 🔭',
  'Quyosh nuri Yerga 8 daqiqa-yu 20 soniyada yetib keladi — biz doim Quyoshning biroz oldingi holatini ko‘ramiz! ☀️',
  'Abu Rayhon Beruniy Kolumbdan 500 yil avval okean ortida quruqlik borligini matematik hisob-kitob bilan bashorat qilgan! 🌍',
  'Sakkizoyoqning uchta yuragi bor va uning qoni mis moddasi tufayli moviy rangda bo‘ladi! 🐙',
  'Chaqmoq chaqqanda havo harorati 30 000 darajagacha qiziydi — bu Quyosh yuzasidan besh barobar issiq! ⚡',
  'Inson miyasi murakkab misol yechayotganda kichik chiroqchani yoqishga yetadigan elektr quvvati ishlab chiqaradi! 💡',
  'Tabiiy asal ming yillar o‘tsa ham buzilmaydigan yagona ne’mat hisoblanadi! 🍯',
  'Botanika qoidasiga ko‘ra banan — rezavor meva, qulupnay esa rezavor emas! 🍌',
  'Venera sayyorasida bir sutka bir yildan uzunroq davom etadi! 🪐',
];

const FALLBACK_RIDDLES_UZ = [
  'Nimani teskari aylantirsangiz, u bir yarim barobar kattalashadi? (6 raqami 9 ga aylanadi!) 🦉🧩',
  'U sizga tegishli, lekin uni o‘zingizdan ko‘ra boshqalar ko‘proq aytadi. Bu nima? (Ismingiz!) ✨',
  'Dengiz tubida qanday tosh hech qachon uchramaydi? (Quruq tosh!) 🌊',
  'Qaysi filning umuman xartumi bo‘lmaydi? (Shaxmatdagi filning!) ♟️',
  'Undan qancha ko‘p olsangiz, u shuncha kattalashib boradi. Bu nima? (Chuqur!) 🧩',
  'Oёg‘i yo‘q, qanoti yo‘q, lekin to‘xtamasdan yuradi. Bu nima? (Vaqt va soat!) ⏳',
  'Ko‘zingizni yumganingizda nimani ko‘ra olasiz? (Tushni!) 🌙',
  'Qanotsiz uchadi, ko‘zsiz yig‘laydi. Toping-chi, bu nima? (Bulut!) ☁️',
  'Gapirmaydi, lekin barcha fanlarni o‘rgatadi. Bu nima? (Kitob!) 📚',
  'Suvda cho‘kmaydi, o‘tda yonmaydi. Bu nima? (Muz!) ❄️',
];

function pickNonRepeatingFallback(
  lang: 'ru' | 'uz',
  grade: number,
  ctx: MascotContextKind,
  avoidList: string[],
  liveFormatted: string,
  schoolYear: string,
  cleanQuestion: string
): string {
  if (cleanQuestion) {
    if (/год|дата|число|сегодня|yil|sana|bugun/i.test(cleanQuestion)) {
      return lang === 'uz'
        ? `Bugun ${liveFormatted}, joriy o‘quv yili — ${schoolYear}! 🦉✨`
        : `Сегодня ${liveFormatted}, идёт ${schoolYear} учебный год! 🦉✨`;
    }
    return lang === 'uz'
      ? `Ajoyib savol! Batafsil yechim uchun pastdagi «AI-repetitor» bo‘limiga yozing — ${grade}-sinf darajasida qadamma-qadam tushuntirib beraman! 🦉`
      : `Отличный вопрос! Для полного разбора загляни во вкладку «ИИ-репетитор» — разберём всё по шагам для ${grade} класса! 🦉`;
  }

  const pool =
    ctx === 'riddle'
      ? lang === 'uz'
        ? FALLBACK_RIDDLES_UZ
        : FALLBACK_RIDDLES_RU
      : FALLBACK_FACTS_RU && lang === 'uz'
      ? FALLBACK_FACTS_UZ
      : FALLBACK_FACTS_RU;

  const avoidSet = new Set(avoidList);
  const fresh = pool.filter((item) => !avoidSet.has(item));
  const candidates = fresh.length > 0 ? fresh : pool;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export async function generateMascotMessage(params: {
  lang?: 'ru' | 'uz';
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
  const activeLang: 'ru' | 'uz' = params.lang === 'uz' ? 'uz' : 'ru';
  const activeGrade = Math.min(11, Math.max(1, Number(params.grade || 8)));
  const ctx: MascotContextKind = params.context || 'schedule';
  const cleanQuestion = String(params.userQuestion || '').trim().slice(0, 240);
  const avoidList = (params.avoidPhrases || [])
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .slice(-12);

  const live = getTashkentLiveDateContext(activeLang);
  const anglePool = activeLang === 'uz' ? TOPIC_ANGLES_UZ : TOPIC_ANGLES_RU;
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

  const systemPrompt =
    activeLang === 'uz'
      ? `Sen — boyo‘g‘li Donosan, O‘zbekiston maktablarining 1–11-sinf o‘quvchilari uchun «Sinfdosh» portalining jonli va aqlli maskotisan!
BUGUNGI ANIQ SANA: ${live.formatted} (${live.schoolYear} o‘quv yili, 2024-yil EMAS!).
QAT’IY QOIDALAR:
1) FAQAT SOF ADABIY O‘ZBEK TILIDA (lotin yozuvida: o‘, g‘, sh, ch, ’ belgilarini to‘g‘ri ishlatib) javob ber. Birorta ham ruscha yoki krillcha so‘z ishlatma!
2) Javobing qisqa, jonli va esda qolarli bo‘lsin: 1–2 ta gap (maksimum 210 ta belgi; agar o‘quvchi savol bergan bo‘lsa — maksimum 300 ta belgi). Hech qanday Markdown (#) yoki qo‘shtirnoqlar yozma — faqat toza nutq va 1–2 ta smaylik.
3) Har safar yangicha, betakror gapir (tasodifiy kod #${randomSeed})! Quyidagi oldingi iboralarni va ularning ma’nosini ASLO TAKRORLAMA:
${avoidList.length > 0 ? avoidList.map((p, i) => `${i + 1}. "${p}"`).join('\n') : '(birinchi marta)'}`
      : `Ты — мудрый и дружелюбный совёнок Доно, живой ИИ-маскот школьного портала «Sinfdosh» для учеников 1–11 классов Узбекистана!
СЕГОДНЯШНЯЯ РЕАЛЬНАЯ ДАТА: ${live.formatted} (учебный год ${live.schoolYear}, НЕ 2024 год!).
СТРОГИЕ ПРАВИЛА:
1) Отвечай ИСКЛЮЧИТЕЛЬНО НА ЧИСТОМ, ГРАМОТНОМ РУССКОМ ЯЗЫКЕ без смешивания языков!
2) Пиши коротко, живо, тепло и остроумно: 1–2 предложения (до 210 символов; если ученик задал вопрос — до 300 символов). Никаких заголовков (#) или кавычек вокруг реплики — только живая прямая речь и 1–2 эмодзи.
3) КАЖДЫЙ РАЗ придумывай совершенно новую мысль (вариация #${randomSeed})! КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО повторять идеи или формулировки из уже показанных фраз:
${avoidList.length > 0 ? avoidList.map((p, i) => `${i + 1}. "${p}"`).join('\n') : '(первая реплика)'}`;

  let userPrompt = '';
  if (cleanQuestion) {
    userPrompt =
      activeLang === 'uz'
        ? `${activeGrade}-sinf o‘quvchisi sendan so‘radi: «${cleanQuestion}». Bugun ${live.formatted}. Qisqa, aniq va tushunarli javob ber!`
        : `Ученик ${activeGrade} класса спрашивает тебя: «${cleanQuestion}». Сегодня ${live.formatted}. Дай короткий, точный и очень понятный ответ!`;
  } else if (activeLang === 'uz') {
    const subjectsLine =
      params.todaySubjects && params.todaySubjects.length > 0
        ? `Bugungi darslar: ${params.todaySubjects.slice(0, 5).join(', ')}.`
        : '';
    const hwLine =
      typeof params.totalCount === 'number' && params.totalCount > 0
        ? `Uy vazifalari holati: ${params.doneCount || 0}/${params.totalCount} bajarilgan.`
        : '';
    const bookLine = params.bookTitle
      ? `Hozirgi kitob: «${params.bookTitle}»${params.pageNumber ? ` (${params.pageNumber}-bet)` : ''}.`
      : '';
    const modeTask =
      ctx === 'fact'
        ? `${activeGrade}-sinf o‘quvchisini hayratda qoldiradigan 1 ta yangi qiziqarli ilmiy yoki tarixiy fakt aytib ber (${randomAngle}).`
        : ctx === 'riddle'
        ? `${activeGrade}-sinf darajasida 1 ta yangi qisqa mantiqiy topishmoq ayt va oxirida qavs ichida aniq javobini yoz.`
        : ctx === 'books'
        ? `${activeGrade}-sinf darsliklar kutubxonasida o‘quvchiga yangicha maslahat yoki ${randomAngle} ulash.`
        : ctx === 'reader'
        ? `Kitob o‘qiyotgan ${activeGrade}-sinf o‘quvchisini ruhlantir (${bookLine}) va foydali maslahat ber.`
        : `${activeGrade}-sinf o‘quvchisiga (${params.userName || 'do‘stim'}) bugun (${live.formatted}) uchun yangicha salomlashuv va ${randomAngle} ayt.`;
    userPrompt = [subjectsLine, hwLine, bookLine, modeTask].filter(Boolean).join(' ');
  } else {
    const subjectsLine =
      params.todaySubjects && params.todaySubjects.length > 0
        ? `Уроки по расписанию сегодня: ${params.todaySubjects.slice(0, 5).join(', ')}.`
        : '';
    const hwLine =
      typeof params.totalCount === 'number' && params.totalCount > 0
        ? `Прогресс ДЗ: выполнено ${params.doneCount || 0} из ${params.totalCount}.`
        : '';
    const bookLine = params.bookTitle
      ? `Открыт учебник: «${params.bookTitle}»${params.pageNumber ? ` (стр. ${params.pageNumber})` : ''}.`
      : '';
    const modeTask =
      ctx === 'fact'
        ? `Расскажи 1 яркий и необычный познавательный факт для ученика ${activeGrade} класса (${randomAngle}).`
        : ctx === 'riddle'
        ? `Загадай 1 короткую остроумную загадку на смекалку для ${activeGrade} класса и в конце в скобках укажи ответ.`
        : ctx === 'books'
        ? `В разделе учебников ${activeGrade} класса поделись свежей мыслью (${randomAngle}).`
        : ctx === 'reader'
        ? `Поддержи ученика ${activeGrade} класса за чтением учебника (${bookLine}) и дай короткий умный совет.`
        : `Поприветствуй ученика ${activeGrade} класса (${params.userName || 'друг'}) сегодня (${live.formatted}) и добавь: ${randomAngle}.`;
    userPrompt = [subjectsLine, hwLine, bookLine, modeTask].filter(Boolean).join(' ');
  }

  try {
    const ai = getClient();
    const candidates = ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
    for (const modelName of candidates) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          config: {
            systemInstruction: systemPrompt,
            temperature: cleanQuestion ? 0.45 : 0.95,
            maxOutputTokens: 220,
          },
        });
        let text = String(response.text || '')
          .replace(/^["«„]+|["»“]+$/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (activeLang === 'uz' && text) {
          text = text.replace(/([oOgG])['`´ʻʼ]/g, '$1‘');
        }
        if (text) {
          return { text, mood: suggestedMood };
        }
      } catch {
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
