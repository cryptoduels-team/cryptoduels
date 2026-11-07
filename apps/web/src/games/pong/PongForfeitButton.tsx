'use client';

import { FlagIcon } from '@phosphor-icons/react';

interface PongForfeitButtonProps {
  confirmForfeit: boolean;
  onForfeit: () => void;
}

/**
 * Two-step forfeit button: first click arms the confirmation, second click
 * commits the forfeit. UI-only — confirmation timeout lives in PongGame.
 *
 * Uses a native `<button>` with CSS transitions instead of `<m.button>`:
 * Framer Motion's gesture system (pointerdown/pointerup) does not fire
 * reliably in headless Chromium, which breaks the first click in Playwright.
 * CSS transitions give the same visual result (hover scale, tap scale)
 * without depending on pointer-event order.
 */
export function PongForfeitButton({ confirmForfeit, onForfeit }: PongForfeitButtonProps) {
  return (
    <button
      type="button"
      onClick={onForfeit}
      className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-4 py-2 text-sm font-semibold text-danger transition-transform duration-[var(--motion-interaction)] hover:scale-[1.02] active:scale-[0.98]"
      aria-live="polite"
    >
      <FlagIcon size={16} weight="light" />
      {confirmForfeit ? '¿Seguro?' : 'Rendirse'}
    </button>
  );
}
