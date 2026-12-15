import React, { useState } from 'react';
import { QuizQuestion } from '../types';
import { UI_TEXT } from '../i18n';
import { CheckCircle2, XCircle, Trophy } from 'lucide-react';

interface Props {
  questions: QuizQuestion[];
  lang: 'ru' | 'uz' | 'en';
}

export const QuizWidget: React.FC<Props> = ({ questions, lang }) => {
  const t = UI_TEXT[lang];
  const [selected, setSelected] = useState<Record<number, number>>({});

  const answeredCount = Object.keys(selected).length;
  const correctCount = questions.reduce((acc, q, idx) => {
    return selected[idx] === q.correctIndex ? acc + 1 : acc;
  }, 0);

  return (
    <div className="mt-3 rounded-2xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/50 dark:bg-indigo-950/35 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-extrabold text-indigo-950 dark:text-indigo-200 flex items-center gap-1.5">
          <Trophy className="w-4 h-4 text-amber-500" />
          <span>{t.quizHeader}</span>
        </div>
        {answeredCount > 0 && (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-indigo-600 text-white">
            {t.quizScoreLabel(correctCount, questions.length)}
          </span>
        )}
      </div>

      <div className="space-y-3">
        {questions.map((q, qIdx) => {
          const picked = selected[qIdx];
          const isAnswered = picked !== undefined;

          return (
            <div
              key={qIdx}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-3 space-y-2"
            >
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                {qIdx + 1}. {q.question}
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {q.options.map((opt, oIdx) => {
                  const isCorrect = oIdx === q.correctIndex;
                  const isPicked = picked === oIdx;

                  let btnClass =
                    'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-indigo-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200';
                  if (isAnswered) {
                    if (isCorrect) {
                      btnClass =
                        'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 font-bold';
                    } else if (isPicked) {
                      btnClass =
                        'border-rose-500 bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 font-bold';
                    } else {
                      btnClass =
                        'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 text-slate-400 dark:text-slate-500 opacity-75';
                    }
                  }

                  const letter = ['A', 'B', 'C', 'D', 'E'][oIdx] || String(oIdx + 1);

                  return (
                    <button
                      key={oIdx}
                      type="button"
                      disabled={isAnswered}
                      onClick={() => setSelected((prev) => ({ ...prev, [qIdx]: oIdx }))}
                      className={`w-full text-left px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 transition cursor-pointer ${btnClass}`}
                    >
                      <span>
                        <b className="mr-1.5">{letter})</b> {opt}
                      </span>
                      {isAnswered && isCorrect && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                      {isAnswered && isPicked && !isCorrect && (
                        <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {isAnswered && q.explanation && (
                <div className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-800/70 rounded-lg px-2.5 py-1.5">
                  💡 {q.explanation}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
