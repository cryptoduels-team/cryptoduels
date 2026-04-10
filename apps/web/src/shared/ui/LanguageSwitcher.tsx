'use client';

import { useState } from 'react';
import { cn } from '@/shared/lib/cn';

const LANGUAGES = [
  { code: 'es', label: 'ES' },
  { code: 'en', label: 'EN' },
] as const;

type LangCode = (typeof LANGUAGES)[number]['code'];

export function LanguageSwitcher() {
  const [lang, setLang] = useState<LangCode>('es');

  // Note: actual i18n integration (next-intl, etc.) comes later.
  // For now this is a visual component that stores the user preference.

  return (
    <div
      className="flex h-6 items-center gap-0 rounded-full bg-background-surface border border-border px-1"
      role="radiogroup"
      aria-label="Idioma"
    >
      {LANGUAGES.map((language) => (
        // biome-ignore lint/a11y/useSemanticElements: custom styled radio button, input[type=radio] would break visual design
        <button
          key={language.code}
          type="button"
          onClick={() => setLang(language.code)}
          className={cn(
            "relative rounded-full px-2 py-0.5 font-display text-[10px] font-semibold transition-colors before:absolute before:inset-[-8px] before:content-['']",
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
            lang === language.code
              ? 'bg-accent text-white'
              : 'text-text-muted hover:text-foreground',
          )}
          role="radio"
          aria-checked={lang === language.code}
          aria-label={language.code === 'es' ? 'Español' : 'English'}
        >
          {language.label}
        </button>
      ))}
    </div>
  );
}
