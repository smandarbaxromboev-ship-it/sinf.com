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

const buildSystemInstructionRu = (grade: number) => `Ты — «Sinfdosh AI» (мудрый совёнок Доно), школьный ИИ-репетитор для учеников ${grade} класса школ Республики Узбекистан (программа 1–11 классов).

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

const buildSystemInstructionUz = (grade: number) => `Sen — «Sinfdosh AI» (dono boyo‘g‘li Dono), O‘zbekiston Respublikasi maktablarining ${grade}-sinf o‘quvchilari uchun aqlli AI-repetitorsan (1–11-sinf dasturi).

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
          'gemini-3.1-pro-preview',
          'gemini-3.1-flash-lite',
          'gemini-3.8-flash',
          'gemini-2.5-pro',
        ]
      : [
          'gemini-3.1-flash-lite',
          'gemini-3.8-flash',
          preferredModel,
          'gemini-flash-lite-latest',
          'gemini-flash-latest',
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
  const ai = getClient();
  const activeLang: 'ru' | 'uz' = params.lang === 'uz' ? 'uz' : 'ru';
  const activeGrade = Math.min(11, Math.max(1, Number(params.grade || 8)));
  const ctx: MascotContextKind = params.context || 'schedule';
  const cleanQuestion = String(params.userQuestion || '').trim().slice(0, 240);
  const avoidList = (params.avoidPhrases || [])
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .slice(-10);

  const anglePool = activeLang === 'uz' ? TOPIC_ANGLES_UZ : TOPIC_ANGLES_RU;
  const randomAngle = anglePool[Math.floor(Math.random() * anglePool.length)];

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

  const systemPrompt =
    activeLang === 'uz'
      ? `Sen — boyo‘g‘li Donosan, O‘zbekiston maktablarining 1–11-sinf o‘quvchilari uchun «Sinfdosh» portalining jonli, quvnoq va juda aqlli maskotisan!
QAT’IY QOIDALAR:
1) FAQAT SOF ADABIY O‘ZBEK TILIDA (lotin yozuvida: o‘, g‘, sh, ch, ’ belgilarini to‘g‘ri ishlatib) javob ber. Birorta ham ruscha yoki krillcha so‘z ishlatma!
2) Javobing qisqa, jonli va esda qolarli bo‘lsin: 1–2 ta gap (maksimum 210 ta belgi; agar o‘quvchi savol bergan bo‘lsa — maksimum 300 ta belgi). Hech qanday Markdown sarlavhalar (#), ro‘yxatlar yoki qo‘shtirnoqlar yozma — faqat toza nutq va 1–2 ta mos smaylik.
3) Har kuni va har safar yangicha, betakror gapir! Quyidagi oldingi iboralarni va ularning ma’nosini ASLO TAKRORLAMA:
${avoidList.length > 0 ? avoidList.map((p, i) => `${i + 1}. "${p}"`).join('\n') : '(birinchi marta)'}`
      : `Ты — мудрый и дружелюбный совёнок Доно, живой ИИ-маскот школьного портала «Sinfdosh» для учеников 1–11 классов Узбекистана!
СТРОГИЕ ПРАВИЛА:
1) Отвечай ИСКЛЮЧИТЕЛЬНО НА ЧИСТОМ, ГРАМОТНОМ РУССКОМ ЯЗЫКЕ без смешивания языков!
2) Пиши коротко, живо, тепло и остроумно: 1–2 предложения (до 210 символов; если ученик задал вопрос — до 300 символов). Никаких заголовков (#), списков или кавычек вокруг реплики — только живая прямая речь для облачка маскота и 1–2 уместных эмодзи.
3) КАЖДЫЙ РАЗ придумывай абсолютно новую мысль! КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО повторять идеи или формулировки из уже показанных фраз:
${avoidList.length > 0 ? avoidList.map((p, i) => `${i + 1}. "${p}"`).join('\n') : '(первая реплика)'}`;

  let userPrompt = '';
  if (cleanQuestion) {
    userPrompt =
      activeLang === 'uz'
        ? `${activeGrade}-sinf o‘quvchisi sendan so‘radi: «${cleanQuestion}». Qisqa, aniq va tushunarli javob ber!`
        : `Ученик ${activeGrade} класса спрашивает тебя: «${cleanQuestion}». Дай короткий, точный и очень понятный ответ!`;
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
        ? `${activeGrade}-sinf o‘quvchisini hayratda qoldiradigan 1 ta qiziqarli ilmiy yoki tarixiy fakt aytib ber (${randomAngle}).`
        : ctx === 'riddle'
        ? `${activeGrade}-sinf darajasida 1 ta qisqa mantiqiy topishmoq yoki boshqotirma ayt va oxirida qavs ichida javobini ham yoz.`
        : ctx === 'books'
        ? `${activeGrade}-sinf darsliklar kutubxonasida o‘quvchiga yangicha maslahat yoki ${randomAngle} ulash.`
        : ctx === 'reader'
        ? `Kitob o‘qiyotgan ${activeGrade}-sinf o‘quvchisini ruhlantir (${bookLine}) va foydali maslahat ber.`
        : `${activeGrade}-sinf o‘quvchisiga (${params.userName || 'do‘stim'}) bugungi kun (${params.weekdayName || ''}, Toshkent vaqti ${params.tashkentTimeStr || ''}) uchun yangicha salomlashuv va ${randomAngle} ayt.`;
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
        ? `Загадай 1 короткую остроумную загадку или задачку на смекалку для ${activeGrade} класса и в конце в скобках укажи ответ.`
        : ctx === 'books'
        ? `В разделе учебников ${activeGrade} класса поделись свежей мыслью (${randomAngle}).`
        : ctx === 'reader'
        ? `Поддержи ученика ${activeGrade} класса за чтением учебника (${bookLine}) и дай короткий умный совет.`
        : `Поприветствуй ученика ${activeGrade} класса (${params.userName || 'друг'}) в ${params.weekdayName || 'сегодняшний день'} (время в Ташкенте ${params.tashkentTimeStr || ''}) и добавь: ${randomAngle}.`;
    userPrompt = [subjectsLine, hwLine, bookLine, modeTask].filter(Boolean).join(' ');
  }

  const candidates = getCandidateModels('gemini-2.5-flash');
  let lastErr: any = null;

  for (const modelName of candidates) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        config: {
          systemInstruction: systemPrompt,
          temperature: cleanQuestion ? 0.45 : 0.92,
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
        cachedWorkingModel['gemini-2.5-flash'] = modelName;
        return { text, mood: suggestedMood };
      }
    } catch (err: any) {
      lastErr = err;
      if (isRetryableModelError(err)) continue;
      break;
    }
  }

  throw (
    lastErr ||
    new Error(
      activeLang === 'uz'
        ? 'Dono hozir o‘ylayapti, yana bir bor bosing!'
        : 'Доно задумался, нажмите ещё раз!'
    )
  );
}
