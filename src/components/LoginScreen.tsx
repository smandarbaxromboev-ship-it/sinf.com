import React, { useState } from 'react';
import {
  Moon,
  Sun,
  Loader2,
  BookOpen,
  Sparkles,
  CalendarDays,
  GraduationCap,
  ShieldCheck,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { Mascot } from './Mascot';
import { UI_TEXT, Lang } from '../i18n';
import { UserRole } from '../types';

declare global {
  interface Window {
    google?: any;
  }
}

interface Props {
  googleClientId?: string;
  authError: string | null;
  lang?: Lang;
  onChangeLang?: (lang: Lang) => void;
  initialGrade?: number;
  onChangeGrade?: (grade: number) => void;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  onGoogleSuccess: () => Promise<void>;
}

const GRADES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

const GoogleIcon = () => (
  <svg className="w-5 h-5" viewBox="0 0 24 24">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

export const LoginScreen: React.FC<Props> = ({
  googleClientId = '',
  authError,
  lang = 'ru',
  onChangeLang,
  initialGrade = 8,
  onChangeGrade,
  darkMode = false,
  onToggleDarkMode,
  onGoogleSuccess,
}) => {
  const t = UI_TEXT[lang];
  const [selectedRole, setSelectedRole] = useState<UserRole>('student');
  const [selectedGrade, setSelectedGrade] = useState<number>(initialGrade);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickGrade = (g: number) => {
    setSelectedGrade(g);
    onChangeGrade?.(g);
  };

  const handleGoogle = () => {
    setError(null);
    const redirectFallback = () => {
      window.location.href = `/api/auth/google?role=${selectedRole}&lang=${lang}&grade=${selectedGrade}`;
    };

    const gis = window.google?.accounts?.oauth2;
    if (!gis || !googleClientId) {
      redirectFallback();
      return;
    }

    setBusy(true);
    try {
      const client = gis.initTokenClient({
        client_id: googleClientId,
        scope: 'openid email profile',
        callback: async (resp: { access_token?: string; error?: string }) => {
          if (!resp.access_token) {
            setBusy(false);
            if (resp.error && resp.error !== 'access_denied') redirectFallback();
            return;
          }
          try {
            const res = await fetch('/api/auth/google/access-token', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                accessToken: resp.access_token,
                role: selectedRole,
                lang,
                grade: selectedGrade,
              }),
            });
            const rawText = await res.text();
            let data: any = null;
            try {
              data = JSON.parse(rawText);
            } catch {
              throw new Error(
                lang === 'uz'
                  ? `Server javob bermadi. Saytni http://localhost:3000 manzilida oching va server ishlayotganini tekshiring.`
                  : `Сервер не ответил корректно. Откройте сайт по адресу http://localhost:3000 и убедитесь, что сервер запущен.`
              );
            }
            if (!res.ok) throw new Error(data.error || t.loginGoogleDefaultErr);
            await onGoogleSuccess();
          } catch (e: any) {
            setError(e?.message || t.loginGoogleDefaultErr);
          } finally {
            setBusy(false);
          }
        },
        error_callback: () => {
          setBusy(false);
          redirectFallback();
        },
      });
      client.requestAccessToken({ prompt: 'select_account' });
    } catch {
      setBusy(false);
      redirectFallback();
    }
  };

  const shownError = error || authError;

  return (
    <div className="min-h-dvh bg-gradient-to-br from-indigo-950 via-slate-900 to-violet-950 flex flex-col justify-between p-3 sm:p-6 safe-top safe-bottom">
      <div className="w-full max-w-4xl mx-auto flex items-center justify-end gap-2 pb-2">
        {onChangeLang && (
          <div className="flex items-center bg-white/10 backdrop-blur-md p-0.5 rounded-full text-xs font-bold text-white border border-white/15">
            <button
              type="button"
              onClick={() => onChangeLang('ru')}
              className={`px-3.5 py-1.5 rounded-full transition cursor-pointer ${
                lang === 'ru' ? 'bg-white text-slate-950 shadow-xs' : 'text-white/80 hover:text-white'
              }`}
            >
              Рус
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('uz')}
              className={`px-3.5 py-1.5 rounded-full transition cursor-pointer ${
                lang === 'uz' ? 'bg-white text-slate-950 shadow-xs' : 'text-white/80 hover:text-white'
              }`}
            >
              O‘zb
            </button>
          </div>
        )}

        {onToggleDarkMode && (
          <button
            type="button"
            onClick={onToggleDarkMode}
            title={t.darkModeTitle}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/15 active:scale-95 cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" /> : <Moon className="w-4 h-4 sm:w-5 sm:h-5" />}
          </button>
        )}
      </div>

      <div className="my-auto max-w-4xl w-full mx-auto grid md:grid-cols-12 bg-white dark:bg-slate-900 rounded-3xl shadow-2xl overflow-hidden border border-white/10">
        <div className="md:col-span-5 bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-800 p-5 sm:p-7 text-white flex flex-col justify-between gap-4 sm:gap-6">
          <div className="flex items-center justify-between">
            <BrandLogo size={42} withText light lang={lang} grade={selectedGrade} />
          </div>

          <Mascot
            mood="wave"
            size={60}
            lang={lang}
            grade={selectedGrade}
            context="login"
            lightBubble
            bubbleText={t.mascotLoginBubble}
          />

          <div className="space-y-2.5 sm:space-y-3.5">
            <h1 className="text-base sm:text-xl font-extrabold leading-snug">{t.loginHeroTitle}</h1>
            <ul className="hidden sm:block space-y-2.5 text-xs sm:text-sm text-indigo-100">
              <li className="flex items-center gap-2.5">
                <CalendarDays className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>{t.loginFeatSchedule}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <BookOpen className="w-4 h-4 text-sky-300 shrink-0" />
                <span>{t.loginFeatBooks}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                <span>{t.loginFeatAi}</span>
              </li>
            </ul>
          </div>
          <div className="hidden sm:block text-xs text-indigo-200">{t.loginRegionFooter}</div>
        </div>

        <div className="md:col-span-7 p-5 sm:p-7 flex flex-col justify-center bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
          <h2 className="text-xl sm:text-2xl font-extrabold">{t.loginHeading}</h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 mb-3.5">
            {t.loginSubtitle}
          </p>

          {/* Выбор класса 1–11 */}
          <div className="mb-4">
            <div className="text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-2">
              {t.selectGradeLabel}{' '}
              <span className="text-indigo-600 dark:text-indigo-400">
                {t.gradeFull(selectedGrade)}
              </span>
            </div>
            <div className="grid grid-cols-6 sm:grid-cols-11 gap-1.5">
              {GRADES.map((g) => {
                const active = selectedGrade === g;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => pickGrade(g)}
                    className={`min-h-[38px] rounded-xl text-xs font-extrabold transition active:scale-95 cursor-pointer ${
                      active
                        ? 'bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-400/50'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 mb-4">
            <button
              type="button"
              onClick={() => setSelectedRole('student')}
              className={`p-3 rounded-2xl border text-left transition active:scale-[0.98] cursor-pointer ${
                selectedRole === 'student'
                  ? 'border-indigo-600 bg-indigo-50/80 dark:bg-indigo-950/60 ring-2 ring-indigo-500/30'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                <GraduationCap className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="truncate">{t.roleStudent}</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                {t.loginStudentDesc}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedRole('starosta')}
              className={`p-3 rounded-2xl border text-left transition active:scale-[0.98] cursor-pointer ${
                selectedRole === 'starosta'
                  ? 'border-amber-500 bg-amber-50/80 dark:bg-amber-950/50 ring-2 ring-amber-500/30'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="truncate">{t.roleStarosta}</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                {t.loginStarostaDesc}
              </div>
            </button>
          </div>

          {shownError && (
            <div className="mb-3.5 p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-xs">
              <b>{t.loginErrorPrefix}</b> {shownError}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogle}
            disabled={busy}
            className="w-full min-h-[48px] flex items-center justify-center gap-3 px-4 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white shadow-md transition font-bold text-sm disabled:opacity-60 cursor-pointer"
          >
            {busy ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <span className="p-1 rounded-full bg-white shrink-0">
                <GoogleIcon />
              </span>
            )}
            <span className="truncate">
              {selectedRole === 'starosta' ? t.loginGoogleStarostaBtn : t.loginGoogleStudentBtn} •{' '}
              {t.gradeShort(selectedGrade)}
            </span>
          </button>
        </div>
      </div>

      <div className="sm:hidden text-center text-[11px] text-indigo-200/80 pt-2">
        {t.loginRegionFooter}
      </div>
    </div>
  );
};
