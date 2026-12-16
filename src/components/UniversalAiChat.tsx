import React, { useEffect, useRef, useState } from 'react';
import { AiTutorMode, ChatMessage, ChatSession } from '../types';
import { UI_TEXT, sanitizeClientAiError } from '../i18n';
import { MarkdownRenderer } from './MarkdownRenderer';
import { QuizWidget } from './QuizWidget';
import { Mascot } from './Mascot';
import {
  Sparkles,
  Plus,
  Trash2,
  Camera,
  Send,
  Loader2,
  X,
  MessageSquare,
  Mic,
  MicOff,
  Copy,
  Check,
  Volume2,
  Square,
  Rocket,
  RotateCcw,
} from 'lucide-react';

interface Props {
  lang?: 'ru' | 'uz' | 'en';
  grade?: number;
  isCompactDrawer?: boolean;
  onCloseDrawer?: () => void;
  initialPromptRequest?: { id: number; prompt: string; mode?: AiTutorMode } | null;
  onConsumeInitialPrompt?: () => void;
}

export const UniversalAiChat: React.FC<Props> = ({
  lang = 'ru',
  grade = 8,
  isCompactDrawer = false,
  onCloseDrawer,
  initialPromptRequest,
  onConsumeInitialPrompt,
}) => {
  const t = UI_TEXT[lang];
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [tutorMode, setTutorMode] = useState<AiTutorMode>('step_by_step');
  const [model, setModel] = useState<'fast' | 'deep' | 'web_2026'>('web_2026');
  const [loading, setLoading] = useState(false);
  const [aiStage, setAiStage] = useState<'scan' | 'solve'>('scan');
  const [aiSeconds, setAiSeconds] = useState(0);
  const [uiNotice, setUiNotice] = useState<string | null>(null);
  const [showHistoryMobile, setShowHistoryMobile] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<any>(null);
  const skipNextFetchRef = useRef<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);
  const lastSendRef = useRef<{ text: string; image: string | null; mode: AiTutorMode } | null>(null);

  const loadSessions = async () => {
    try {
      const res = await fetch('/api/ai/sessions');
      if (!res.ok) return;
      const data = await res.json();
      setSessions(data.sessions || []);
      if (!activeSessionId && !initialPromptRequest && data.sessions?.length > 0) {
        setActiveSessionId(data.sessions[0].id);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadSessions();
    return () => {
      abortRef.current?.abort();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    setUiNotice(null);
  }, [lang]);

  useEffect(() => {
    if (!loading) return;
    setAiSeconds(0);
    const id = window.setInterval(() => setAiSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [loading]);

  useEffect(() => {
    if (!activeSessionId) {
      setMessages([]);
      return;
    }
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }
    fetch(`/api/ai/sessions/${activeSessionId}/messages`)
      .then((r) => r.json())
      .then((data) => {
        if (data.messages) setMessages(data.messages);
      })
      .catch(() => {});
  }, [activeSessionId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const stopGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setMessages((prev) => prev.filter((m) => !(m.id.startsWith('stream-') && !m.content.trim())));
  };

  const sendMessage = async (
    textOverride?: string,
    modeOverride?: AiTutorMode,
    forceNewSession = false,
    imageOverride?: string | null
  ) => {
    const text = (textOverride ?? input).trim();
    const imageToSend = imageOverride !== undefined ? imageOverride : attachedImage;
    if ((!text && !imageToSend) || loading) return;

    const effectiveMode = modeOverride || (imageToSend ? 'check_notebook' : tutorMode);
    const targetSessionId = forceNewSession ? null : activeSessionId;

    lastSendRef.current = { text, image: imageToSend, mode: effectiveMode };
    setUiNotice(null);
    if (textOverride === undefined) setInput('');
    if (imageOverride === undefined) setAttachedImage(null);

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setAiStage('scan');
    setLoading(true);
    if (forceNewSession) {
      setActiveSessionId(null);
      setMessages([]);
    }

    const fallbackPhotoText =
      lang === 'uz'
        ? '📷 Daftar rasmi'
        : lang === 'en'
        ? '📷 Notebook photo'
        : '📷 Фото тетради';
    const tempUserId = `user-${Date.now()}`;
    const streamMsgId = `stream-${Date.now() + 1}`;

    const optimisticUserMsg: ChatMessage = {
      id: tempUserId,
      sessionId: targetSessionId || 'temp',
      role: 'user',
      content: text || fallbackPhotoText,
      imageData: imageToSend,
      createdAt: new Date().toISOString(),
    };
    const streamingAiMsg: ChatMessage = {
      id: streamMsgId,
      sessionId: targetSessionId || 'temp',
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
    };

    const priorClientHistory = forceNewSession
      ? []
      : messages
          .filter((m) => m.content && !m.id.startsWith('stream-'))
          .slice(-10)
          .map((m) => ({ role: m.role, content: m.content.slice(0, 1200) }));

    setMessages((prev) =>
      forceNewSession ? [optimisticUserMsg, streamingAiMsg] : [...prev, optimisticUserMsg, streamingAiMsg]
    );

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          stream: true,
          sessionId: targetSessionId,
          message: text,
          imageBase64: imageToSend,
          model,
          tutorMode: effectiveMode,
          lang,
          grade,
          clientHistory: priorClientHistory,
        }),
      });

      if (!res.ok) {
        let errText = '';
        try {
          const data = await res.json();
          if (data?.error) errText = data.error;
        } catch {
          // ignore
        }
        throw new Error(sanitizeClientAiError(errText, lang));
      }

      if (!res.body) {
        const data = await res.json();
        if (!targetSessionId && data.session?.id) {
          skipNextFetchRef.current = true;
          setActiveSessionId(data.session.id);
        }
        setSessions((prev) => [data.session, ...prev.filter((s) => s.id !== data.session.id)]);
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== tempUserId && m.id !== streamMsgId),
          data.userMessage,
          data.assistantMessage,
        ]);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let activeUserMsgId = tempUserId;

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

          if (evt.type === 'meta') {
            if (!targetSessionId && evt.session?.id) {
              skipNextFetchRef.current = true;
              setActiveSessionId(evt.session.id);
            }
            if (evt.session) {
              setSessions((prev) => [evt.session, ...prev.filter((s) => s.id !== evt.session.id)]);
            }
            if (evt.userMessage) {
              const prevId = activeUserMsgId;
              activeUserMsgId = evt.userMessage.id;
              setMessages((prev) => prev.map((m) => (m.id === prevId ? evt.userMessage : m)));
            }
          } else if (evt.type === 'chunk') {
            setAiStage('solve');
            setMessages((prev) =>
              prev.map((m) => (m.id === streamMsgId ? { ...m, content: evt.content || '' } : m))
            );
          } else if (evt.type === 'done') {
            if (evt.session) {
              setSessions((prev) => [evt.session, ...prev.filter((s) => s.id !== evt.session.id)]);
            }
            setMessages((prev) =>
              prev.map((m) => (m.id === streamMsgId ? evt.assistantMessage : m))
            );
          } else if (evt.type === 'error') {
            throw new Error(sanitizeClientAiError(evt.error, lang));
          }
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === streamMsgId
            ? {
                ...m,
                content: `⚠️ ${sanitizeClientAiError(err?.message, lang)}`,
              }
            : m
        )
      );
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  const handleRetryLast = (errorMsgId: string) => {
    if (!lastSendRef.current || loading) return;
    const { text, image, mode } = lastSendRef.current;
    setMessages((prev) => {
      const idx = prev.findIndex((m) => m.id === errorMsgId);
      if (idx <= 0) return prev.filter((m) => m.id !== errorMsgId);
      // Удаляем пару (оптимистичный вопрос + ошибку), чтобы не дублировать сообщение
      const prevMsg = prev[idx - 1];
      if (prevMsg?.role === 'user') {
        fetch(`/api/ai/messages/${prevMsg.id}`, { method: 'DELETE' }).catch(() => {});
        return prev.filter((_, i) => i !== idx && i !== idx - 1);
      }
      return prev.filter((m) => m.id !== errorMsgId);
    });
    sendMessage(text, mode, false, image);
  };

  // Автозапуск разбора ДЗ при нажатии «Решить ДЗ с ULTRA ИИ» из расписания
  useEffect(() => {
    if (initialPromptRequest && !loading) {
      const chosenMode = initialPromptRequest.mode || 'step_by_step';
      setTutorMode(chosenMode);
      onConsumeInitialPrompt?.();
      sendMessage(initialPromptRequest.prompt, chosenMode, true);
    }
  }, [initialPromptRequest]);

  const handleNewChat = () => {
    setActiveSessionId(null);
    setMessages([]);
    setShowHistoryMobile(false);
  };

  const handleDeleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await fetch(`/api/ai/sessions/${id}`, { method: 'DELETE' });
    setSessions((prev) => prev.filter((s) => s.id !== id));
    if (activeSessionId === id) {
      setActiveSessionId(null);
      setMessages([]);
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (speakingId === messageId && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
    }
    setMessages((prev) => prev.filter((msg) => msg.id !== messageId));
    try {
      await fetch(`/api/ai/messages/${messageId}`, { method: 'DELETE' });
    } catch {
      // ignore
    }
  };

  const handleClearCurrentChat = async () => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
    }
    setMessages([]);
    if (activeSessionId) {
      try {
        await fetch(`/api/ai/sessions/${activeSessionId}/messages`, { method: 'DELETE' });
      } catch {
        // ignore
      }
    }
  };

  // Сжатие фото до 1600px JPEG, чтобы отправка в ИИ занимала доли секунды и никогда не обрывалась
  const readImageFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const rawUrl = reader.result;
      const img = new Image();
      img.onload = () => {
        const maxSide = 1600;
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * scale));
        c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
          setAttachedImage(c.toDataURL('image/jpeg', 0.85));
        } else {
          setAttachedImage(rawUrl);
        }
        setTutorMode('check_notebook');
      };
      img.onerror = () => {
        setAttachedImage(rawUrl);
        setTutorMode('check_notebook');
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  };

  const handlePhotoAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) readImageFile(file);
    e.target.value = '';
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) readImageFile(file);
      }
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      readImageFile(file);
    }
  };

  const toggleVoiceInput = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setUiNotice(
        lang === 'uz'
          ? 'Ovozli kiritish faqat Chrome yoki Edge brauzerida ishlaydi.'
          : lang === 'en'
          ? 'Voice input is supported in Google Chrome and Microsoft Edge.'
          : 'Голосовой ввод поддерживается в браузерах Google Chrome и Microsoft Edge.'
      );
      return;
    }

    if (isRecording && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsRecording(false);
      return;
    }

    try {
      setUiNotice(null);
      const rec = new SpeechRec();
      rec.lang = lang === 'uz' ? 'uz-UZ' : lang === 'en' ? 'en-US' : 'ru-RU';
      rec.interimResults = false;
      rec.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onend = () => setIsRecording(false);
      rec.onerror = (ev: any) => {
        setIsRecording(false);
        if (ev?.error === 'not-allowed') {
          setUiNotice(
            lang === 'uz'
              ? 'Mikrofonga ruxsat berilmadi. Brauzerda mikrofon ruxsatini yoqing.'
              : lang === 'en'
              ? 'Microphone access denied. Please allow microphone access in your browser.'
              : 'Доступ к микрофону закрыт. Разрешите доступ к микрофону в адресной строке браузера.'
          );
        }
      };
      recognitionRef.current = rec;
      setIsRecording(true);
      rec.start();
    } catch {
      setIsRecording(false);
    }
  };

  const handleCopyText = async (id: string, content: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
      } else {
        const ta = document.createElement('textarea');
        ta.value = content;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // ignore
    }
  };

  const handleToggleSpeak = (id: string, content: string) => {
    if (!('speechSynthesis' in window)) {
      setUiNotice(
        lang === 'uz'
          ? 'Ushbu brauzerda ovozli o‘qish mavjud emas.'
          : lang === 'en'
          ? 'Text-to-speech is not supported in this browser.'
          : 'Озвучка не поддерживается этим браузером.'
      );
      return;
    }
    if (speakingId === id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanSpeech = content
      .replace(/\$\$[\s\S]*?\$\$/g, ' ')
      .replace(/\$[^$]+\$/g, ' ')
      .replace(/[#*_`>|~-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const utter = new SpeechSynthesisUtterance(cleanSpeech.slice(0, 1800));
    const voices = window.speechSynthesis.getVoices();
    const targetPrefix = lang === 'uz' ? 'uz' : lang === 'en' ? 'en' : 'ru';
    const preferredVoice = voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix));
    if (preferredVoice) {
      utter.voice = preferredVoice;
      utter.lang = preferredVoice.lang;
    } else {
      utter.lang = lang === 'uz' ? 'uz-UZ' : lang === 'en' ? 'en-US' : 'ru-RU';
    }
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(id);
    window.speechSynthesis.speak(utter);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={handleDrop}
      className={`bg-white dark:bg-slate-900 flex overflow-hidden relative ${
        isCompactDrawer
          ? 'h-dvh w-full flex-col safe-top safe-bottom'
          : 'rounded-2xl sm:rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm h-[calc(100dvh-168px-env(safe-area-inset-bottom,0px))] sm:h-[calc(100dvh-142px)] md:h-[calc(100dvh-154px)] lg:h-[calc(100dvh-116px)] min-h-[380px]'
      } ${isDraggingFile ? 'ring-4 ring-indigo-500' : ''}`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handlePhotoAttach}
      />

      {!isCompactDrawer && (
        <div className="hidden md:flex w-60 lg:w-72 border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex-col shrink-0">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-2">
            <button
              type="button"
              onClick={handleNewChat}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-xs font-extrabold shadow-xs transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {t.newChatBtn}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {sessions.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-8 px-2">{t.emptyHistoryHint}</p>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => setActiveSessionId(s.id)}
                  className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-medium cursor-pointer transition ${
                    activeSessionId === s.id
                      ? 'bg-indigo-100 dark:bg-indigo-950/80 text-indigo-950 dark:text-indigo-200 font-bold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <MessageSquare className="w-3.5 h-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                    <span className="truncate">{s.title}</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteSession(s.id, e)}
                    className="md:opacity-0 md:group-hover:opacity-100 p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Верхний бар ULTRA AI */}
        <div className="px-2.5 sm:px-4 py-2 sm:py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5 sm:space-y-2">
          <div className="flex items-center justify-between gap-1.5 sm:gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <Mascot
                mood={loading ? 'thinking' : 'read'}
                size={38}
                lang={lang}
                showBubble={false}
                interactive={false}
              />
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                  {t.universalAiTitle} • {t.gradeShort(grade)}
                </h3>
                <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {t.universalAiSubtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearCurrentChat}
                  title={t.clearChatBtn}
                  className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 text-xs font-bold transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.clearChatBtn}</span>
                </button>
              )}

              <select
                value={model}
                onChange={(e) => setModel(e.target.value as any)}
                className="max-w-[114px] sm:max-w-none min-h-[34px] px-2 sm:px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <option value="web_2026">{t.modelMax}</option>
                <option value="fast">{t.modelFast}</option>
                <option value="deep">{t.modelPro}</option>
              </select>

              {(isCompactDrawer || sessions.length > 0) && (
                <button
                  type="button"
                  onClick={() => setShowHistoryMobile((v) => !v)}
                  title={t.historyBtn}
                  className="md:hidden min-h-[34px] px-2 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline">{t.historyBtn}</span>
                </button>
              )}

              {isCompactDrawer && (
                <button
                  type="button"
                  onClick={handleNewChat}
                  className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                >
                  <Plus className="w-4 h-4" />
                </button>
              )}

              {onCloseDrawer && (
                <button
                  type="button"
                  onClick={onCloseDrawer}
                  className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* 6 функциональных режимов ИИ-репетитора */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {t.tutorModes.map((m) => {
              const active = tutorMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    const nextMode = m.id as AiTutorMode;
                    setTutorMode(nextMode);
                    if (!loading && (input.trim() || attachedImage)) {
                      sendMessage(undefined, nextMode);
                    } else if (!loading && messages.length > 0 && lastSendRef.current) {
                      const prev = lastSendRef.current;
                      sendMessage(prev.text, nextMode, false, prev.image);
                    }
                  }}
                  title={m.desc}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition active:scale-95 cursor-pointer shrink-0 ${
                    active
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {t.tutorModes.find((m) => m.id === tutorMode)?.desc}
          </div>
        </div>

        {showHistoryMobile && (
          <div className="p-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 max-h-56 overflow-y-auto space-y-1">
            <button
              type="button"
              onClick={handleNewChat}
              className="w-full text-left px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold mb-1"
            >
              + {t.newChatBtn}
            </button>
            {sessions.map((s) => (
              <div
                key={s.id}
                onClick={() => {
                  setActiveSessionId(s.id);
                  setShowHistoryMobile(false);
                }}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                <span className="truncate">{s.title}</span>
                <button
                  type="button"
                  onClick={(e) => handleDeleteSession(s.id, e)}
                  className="p-1 rounded text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-950 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Лента сообщений */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3.5 sm:space-y-4 bg-slate-50/40 dark:bg-slate-950/30">
          {messages.length === 0 ? (
            <div className="max-w-2xl mx-auto py-4 sm:py-5 text-center space-y-4 sm:space-y-5">
              <div className="flex justify-center">
                <Mascot
                  mood="wave"
                  size={120}
                  lang={lang}
                  grade={grade}
                  context="ai"
                  bubbleText={t.mascotAiBubble}
                />
              </div>
              <div>
                <h4 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                  {t.askAnythingTitle} ({t.gradeFull(grade)})
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-lg mx-auto">
                  {t.askAnythingDesc}
                </p>
              </div>

              {/* Главная супер-кнопка: помощь по реальному расписанию ученика */}
              <div>
                <button
                  type="button"
                  onClick={() => sendMessage(t.helpTomorrowHwBtn, 'step_by_step')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-xs font-extrabold shadow-md transition cursor-pointer"
                >
                  <Rocket className="w-4 h-4 text-amber-300" />
                  {t.helpTomorrowHwBtn}
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-2 text-left">
                {t.quickPromptsForGrade(grade).map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      const autoMode: AiTutorMode =
                        idx === 1
                          ? 'uzbek_tutor'
                          : idx === 2
                          ? 'bsb_chsb_quiz'
                          : idx === 3
                          ? 'eli5'
                          : idx === 4
                          ? 'code_python'
                          : 'step_by_step';
                      setTutorMode(autoMode);
                      sendMessage(q, autoMode);
                    }}
                    className="p-3 rounded-2xl bg-white dark:bg-slate-800/90 hover:bg-indigo-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-indigo-300 text-xs font-medium text-slate-700 dark:text-slate-200 transition shadow-2xs cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => {
              const isStreamingEmpty = m.id.startsWith('stream-') && !m.content.trim();
              if (isStreamingEmpty) return null;
              const isStreaming = m.id.startsWith('stream-') && loading;
              const isErrorMsg = m.role === 'assistant' && m.content.startsWith('⚠️');
              return (
                <div
                  key={m.id}
                  className={`group flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[92%] sm:max-w-[85%] rounded-2xl p-3.5 shadow-2xs ${
                      m.role === 'user'
                        ? 'bg-indigo-600 text-white'
                        : isErrorMsg
                        ? 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200'
                        : 'bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {m.imageData && (
                      <img
                        src={m.imageData}
                        alt="Photo"
                        className="max-h-56 rounded-xl mb-2.5 border border-white/20 object-contain bg-white"
                      />
                    )}
                    {m.role === 'assistant' ? (
                      <>
                        <MarkdownRenderer content={m.content} />
                        {isStreaming && (
                          <span className="inline-block w-2 h-4 ml-1 align-middle bg-indigo-500 animate-pulse rounded-xs" />
                        )}
                        {m.quiz && m.quiz.length > 0 && (
                          <QuizWidget questions={m.quiz} lang={lang} />
                        )}
                        {!isStreaming && (
                          <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              {isErrorMsg && lastSendRef.current && (
                                <button
                                  type="button"
                                  onClick={() => handleRetryLast(m.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>{t.retryBtn}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleCopyText(m.id, m.content)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                              >
                                {copiedId === m.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                                    <span className="text-emerald-600 dark:text-emerald-400">
                                      {t.copiedBtnLabel}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>{t.copyBtnLabel}</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => handleToggleSpeak(m.id, m.content)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                              >
                                {speakingId === m.id ? (
                                  <>
                                    <Square className="w-3 h-3 text-rose-500" />
                                    <span className="text-rose-500">{t.stopSpeakBtnLabel}</span>
                                  </>
                                ) : (
                                  <>
                                    <Volume2 className="w-3.5 h-3.5" />
                                    <span>{t.speakBtnLabel}</span>
                                  </>
                                )}
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleDeleteMessage(m.id)}
                              title={t.deleteMsgTitle}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-rose-500 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{t.deleteMsgBtnLabel}</span>
                            </button>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="text-sm whitespace-pre-wrap">{m.content}</div>
                        <div className="pt-1 border-t border-white/15 flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyText(m.id, m.content)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold text-indigo-100 hover:bg-white/15 transition cursor-pointer"
                          >
                            {copiedId === m.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-300" />
                                <span>{t.copiedBtnLabel}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>{t.copyBtnLabel}</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteMessage(m.id)}
                            title={t.deleteMsgTitle}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold text-rose-200 hover:bg-rose-500/30 hover:text-white transition cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{t.deleteMsgBtnLabel}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {loading && (
            <div className="flex justify-start">
              <div className="bg-indigo-50/90 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 rounded-2xl px-4 py-3 flex flex-wrap items-center gap-3 text-xs font-bold text-indigo-950 dark:text-indigo-100 shadow-2xs">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>
                  {aiStage === 'scan'
                    ? lang === 'uz'
                      ? '1/2 • Topshiriqlar va yangi ma’lumotlar tekshirilmoqda...'
                      : lang === 'en'
                      ? 'Step 1/2 • Analyzing your question & live 2026 facts...'
                      : 'Шаг 1/2 • Анализ вопроса и проверка актуальных фактов...'
                    : lang === 'uz'
                    ? '2/2 • Jonli qadamma-qadam javob yozilmoqda...'
                    : lang === 'en'
                    ? 'Step 2/2 • Writing live step-by-step response...'
                    : 'Шаг 2/2 • Живое пошаговое решение в реальном времени...'}
                </span>
                <span className="tabular-nums text-[11px] text-indigo-600 dark:text-indigo-300">
                  {aiSeconds} {t.secShort}
                </span>
                <button
                  type="button"
                  onClick={stopGeneration}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                >
                  <Square className="w-3 h-3" />
                  <span>{t.stopSpeakBtnLabel}</span>
                </button>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Поле ввода с фото, вставкой скриншотов и голосовым вводом */}
        <div className="p-2.5 sm:p-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 space-y-2">
          {uiNotice && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-medium">
              <span>{uiNotice}</span>
              <button
                type="button"
                onClick={() => setUiNotice(null)}
                className="p-0.5 rounded hover:bg-amber-200/60 dark:hover:bg-amber-900 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {attachedImage && (
            <div className="inline-flex items-center gap-2 p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800">
              <img
                src={attachedImage}
                alt="Preview"
                className="h-14 w-14 object-cover rounded-lg border border-indigo-200 bg-white"
              />
              <span className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">
                {t.photoAttached}
              </span>
              <button
                type="button"
                onClick={() => setAttachedImage(null)}
                className="p-1 rounded-full hover:bg-indigo-100 dark:hover:bg-indigo-900 text-indigo-700 dark:text-indigo-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex items-end gap-1.5 sm:gap-2"
          >
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title={t.attachPhotoTitle}
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] flex items-center justify-center rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 hover:bg-indigo-50 dark:hover:bg-slate-800 active:scale-95 text-slate-700 dark:text-slate-300 transition shrink-0 cursor-pointer"
            >
              <Camera className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            <button
              type="button"
              onClick={toggleVoiceInput}
              title={t.voiceBtnTitle}
              className={`min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] flex items-center justify-center rounded-xl sm:rounded-2xl border transition active:scale-95 shrink-0 cursor-pointer ${
                isRecording
                  ? 'bg-rose-600 border-rose-600 text-white animate-pulse'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-indigo-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {isRecording ? <MicOff className="w-4 h-4 sm:w-5 sm:h-5" /> : <Mic className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>

            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={t.chatInputPlaceholder}
              className="flex-1 min-w-0 max-h-28 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />

            <button
              type="submit"
              disabled={loading || (!input.trim() && !attachedImage)}
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] flex items-center justify-center rounded-xl sm:rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 disabled:opacity-40 text-white shadow-sm transition shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
