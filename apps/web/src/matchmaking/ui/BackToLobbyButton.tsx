'use client';

import { ArrowCircleLeftIcon } from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import { cn } from '@/shared/lib/cn';
import { spring } from '@/shared/lib/motion';

interface BackToLobbyButtonProps {
  onClick: () => void;
}

/**
 * BackToLobbyButton — shared danger-styled "Volver al lobby" button used in
 * MatchingState and ConfirmingState. Extracted to avoid markup duplication
 * (jscpd gate).
 *
 * Reproduces the EXACT markup / classes / aria-label from the original
 * inline button in MatchingState.tsx.
 */
export function BackToLobbyButton({ onClick }: BackToLobbyButtonProps) {
  return (
    <m.button
      type="button"
      onClick={onClick}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.97 }}
      transition={spring.press}
      className={cn(
        'mt-2 flex h-[46px] items-center gap-2 rounded-full px-8',
        'bg-transparent font-display text-[15px] font-semibold text-danger',
        'border border-[var(--danger-border-muted)]',
        'hover:bg-danger/5 transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger focus-visible:ring-offset-2 focus-visible:ring-offset-background',
      )}
      aria-label="Cancelar y volver al lobby"
    >
      <ArrowCircleLeftIcon size={16} weight="light" aria-hidden="true" />
      Volver al lobby
    </m.button>
  );
}
