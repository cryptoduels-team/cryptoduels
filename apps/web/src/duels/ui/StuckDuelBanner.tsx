'use client';

import { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { WarningCircle, X } from '@phosphor-icons/react';

const AUTO_DISMISS_MS = 10_000;

interface StuckDuelBannerProps {
  /** The force-cancelled duel ID (displayed truncated) */
  duelId: string;
  /** Reason the Duel Reaper cancelled the duel */
  reason: 'timeout' | 'emergency';
  /** Callback to dismiss the banner */
  onDismiss: () => void;
}

/**
 * Banner shown when the Duel Reaper force-cancels a stuck duel.
 * Informs the player that funds have been returned.
 * Auto-dismisses after 10 seconds.
 *
 * Integration point: render inside a layout that wraps both /lobby and /duel routes
 * (e.g., `app/(app)/layout.tsx` or `app/(matchmaking)/layout.tsx`), reading
 * `forceCancelledDuel` + `clearForceCancelled` from `useWsContext()`.
 */
export function StuckDuelBanner({ duelId, reason, onDismiss }: StuckDuelBannerProps) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [onDismiss]);

  const message =
    reason === 'timeout'
      ? 'Tu duelo anterior tuvo un problema técnico. Fondos devueltos a tu balance.'
      : 'Tu duelo fue cancelado por una intervención de emergencia. Fondos devueltos a tu balance.';

  return (
    <motion.div
      role="alert"
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.25, ease: [0.25, 0.1, 0.25, 1] }}
      className="flex w-full items-start gap-3 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3"
    >
      <WarningCircle
        weight="light"
        className="mt-0.5 size-5 shrink-0 text-danger"
        aria-hidden="true"
      />

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-sm font-medium text-danger">{message}</p>
        <p className="truncate font-mono text-xs text-text-muted">
          Duelo #{duelId}
        </p>
      </div>

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Cerrar aviso"
        className="shrink-0 rounded-md p-1 text-danger transition-colors hover:bg-danger/10"
      >
        <X weight="light" className="size-4" />
      </button>
    </motion.div>
  );
}

/**
 * Wrapper with AnimatePresence for conditional rendering.
 * Usage:
 * ```tsx
 * <StuckDuelBannerContainer
 *   forceCancelledDuel={forceCancelledDuel}
 *   onDismiss={clearForceCancelled}
 * />
 * ```
 */
export function StuckDuelBannerContainer({
  forceCancelledDuel,
  onDismiss,
}: {
  forceCancelledDuel: { duelId: string; reason: 'timeout' | 'emergency' } | null;
  onDismiss: () => void;
}) {
  return (
    <AnimatePresence>
      {forceCancelledDuel && (
        <StuckDuelBanner
          key={forceCancelledDuel.duelId}
          duelId={forceCancelledDuel.duelId}
          reason={forceCancelledDuel.reason}
          onDismiss={onDismiss}
        />
      )}
    </AnimatePresence>
  );
}
