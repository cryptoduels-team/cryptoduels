import { m } from 'motion/react';

/** Max wait in 'matching' phase before the anti-hang timeout fires.
 * Real path: submit tx → receipt → log → decode → handler → ack-able delivery;
 * 30 s covers it. Cancel CTA remains — an anti-hang net, not a forced wait.
 * (Fix 3 — matchmaking feedback hardening: raised from 15 s.) */
export const PENDING_TIMEOUT_MS = 30_000;

/** Shared fade transition for the state panels in LiveMatchmaking; each panel
 * keeps its own literal `key`. */
export const FADE_PROPS = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
} as const;

export function LiveMatchmakingFallback() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background">
      <p className="font-display text-[16px] text-text-secondary">Conectando…</p>
    </div>
  );
}

export function AccentBackToLobbyButton({ onClick }: { onClick: () => void }) {
  return (
    <m.button
      type="button"
      onClick={onClick}
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.97 }}
      className="rounded-full bg-accent px-6 py-2.5 font-display text-[14px] font-semibold text-accent-foreground transition-colors hover:bg-accent-hover"
    >
      Volver al lobby
    </m.button>
  );
}

/** The entry read failed on /matchmaking: explicit error + retry. Extracted
 * from LiveMatchmakingInner under the 400-LoC cap (F3-G7); presentation only. */
export function EntryErrorScreen({
  error,
  onBack,
  onRetry,
}: {
  error: string;
  onBack: () => void;
  onRetry: () => void;
}) {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-background">
      <p role="alert" className="font-body text-[15px] text-text-secondary">
        {error}
      </p>
      <AccentBackToLobbyButton onClick={onBack} />
      <m.button
        type="button"
        onClick={onRetry}
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.97 }}
        className="rounded-full border border-border px-6 py-2.5 font-display text-[14px] font-semibold text-text-secondary hover:text-text-primary"
      >
        Reintentar
      </m.button>
    </div>
  );
}
