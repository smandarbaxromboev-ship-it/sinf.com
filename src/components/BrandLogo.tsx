import React from 'react';
import { UI_TEXT, Lang } from '../i18n';

export const BRAND_NAME = 'Sinfdosh';

export const BrandLogo: React.FC<{
  size?: number;
  withText?: boolean;
  light?: boolean;
  lang?: Lang;
  grade?: number;
}> = ({ size = 40, withText = false, light = false, lang = 'ru', grade }) => (
  <div className="flex items-center gap-2.5">
    <img
      src="/logo.svg"
      alt={BRAND_NAME}
      width={size}
      height={size}
      className="rounded-2xl shadow-sm"
    />
    {withText && (
      <div className="leading-tight">
        <div
          className={`font-extrabold text-lg ${
            light ? 'text-white' : 'text-slate-900 dark:text-white'
          }`}
        >
          {BRAND_NAME}
        </div>
        <div
          className={`text-[11px] ${
            light ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {grade ? UI_TEXT[lang].gradeFull(grade) : UI_TEXT[lang].gradeSubtitle}
        </div>
      </div>
    )}
  </div>
);
