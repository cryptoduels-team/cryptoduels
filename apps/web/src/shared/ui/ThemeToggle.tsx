'use client';

import { MoonIcon, SunIcon } from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import { useState } from 'react';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { motionDurationS, motionEase } from '@/shared/lib/motion-tokens';

function applyTheme(next: 'dark' | 'light') {
  const html = document.documentElement;
  html.classList.remove('dark', 'light');
  html.classList.add(next);
  localStorage.setItem('theme', next);
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  // External system sync: read localStorage + system preference on mount,
  // then apply to DOM. Cannot be derived state (requires browser APIs).
  useMountEffect(() => {
    const stored = localStorage.getItem('theme');
    let initial: 'dark' | 'light' = 'dark';
    if (stored === 'light' || stored === 'dark') {
      initial = stored;
    } else if (window.matchMedia('(prefers-color-scheme: light)').matches) {
      initial = 'light';
    }
    setTheme(initial);
    applyTheme(initial);
  });

  function toggle() {
    // DOM mutation happens in the event handler — no effect needed
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
  }

  return (
    <m.button
      type="button"
      onClick={toggle}
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.92 }}
      transition={{ duration: motionDurationS.interaction, ease: motionEase.interaction }}
      className="relative flex size-7 items-center justify-center rounded-full bg-background-surface border border-border transition-colors hover:border-border-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background before:absolute before:inset-[-8px] before:content-['']"
      aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
    >
      {theme === 'dark' ? (
        <SunIcon size={14} weight="light" className="text-warning" />
      ) : (
        <MoonIcon size={14} weight="light" className="text-text-muted" />
      )}
    </m.button>
  );
}
