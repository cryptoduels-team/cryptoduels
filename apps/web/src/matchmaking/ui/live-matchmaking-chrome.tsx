import { AnimatePresence, m } from 'motion/react';
import { CancelledState } from '@/duels/ui/CancelledState';
import { BotOfferCard } from '@/matchmaking/ui/BotOfferCard';
import { ConfirmingState } from '@/matchmaking/ui/ConfirmingState';
import { FoundState } from '@/matchmaking/ui/FoundState';
import { MatchingState } from '@/matchmaking/ui/MatchingState';
import { SearchingState } from '@/matchmaking/ui/SearchingState';
import { CommitRequiredCard } from '@/queue/ui/CommitRequiredCard';
import type { useRemainingSeconds } from '@/queue/ui/QueueCountdown';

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

/** Wallet-not-connected guard on /matchmaking. Extracted under the 400-LoC
 * cap (R2 F3-G7); presentation only. */
export function WalletRequiredScreen({ onBack }: { onBack: () => void }) {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-background">
      <p className="font-body text-[15px] text-text-secondary">Conecta tu billetera para jugar</p>
      <AccentBackToLobbyButton onClick={onBack} />
    </div>
  );
}

/** Server-reported match error: the mapped description plus the way back.
 * Extracted under the 400-LoC cap (R2 F3-G7); presentation only. */
export function MatchErrorScreen({
  description,
  onBack,
}: {
  description: string;
  onBack: () => void;
}) {
  return (
    <>
      <p className="font-body text-[15px] text-text-secondary text-center max-w-[320px]">
        {description}
      </p>
      <AccentBackToLobbyButton onClick={onBack} />
    </>
  );
}

/** The phase router inside the AnimatePresence: maps the UI phase + ws flags
 * to the state panel. Extracted under the 400-LoC cap (R2 F3-G7); presentation
 * only — data and handlers arrive as explicit props.
 * This component never reads contexts; the caller owns that wiring. */
export function StateContent({
  isError,
  isFound,
  isConfirming,
  isMatching,
  isCancelled,
  isCommitting,
  isOffering,
  countdown,
  assignedGameName,
  assignedGameId,
  onCancel,
  onPlayAgain,
  onBackToLobby,
  errorDescription,
  commitRequired,
  reason,
  elapsedMs,
}: {
  isError: boolean;
  isFound: boolean;
  isConfirming: boolean;
  isMatching: boolean;
  isCancelled: boolean;
  isCommitting: boolean;
  isOffering: boolean;
  countdown: ReturnType<typeof useRemainingSeconds>;
  assignedGameName: string | null | undefined;
  assignedGameId: number | null;
  onCancel: () => void;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
  errorDescription: string;
  commitRequired: import('@/ws/state/game-state').CommitRequired | null;
  reason: import('@/ws/state/game-state').ForceCancelledDuel['reason'] | 'emergency';
  elapsedMs: number;
}) {
  return (
    <AnimatePresence mode="wait">
      {isError ? (
        <m.div key="error" {...FADE_PROPS} className="flex flex-col items-center gap-4">
          <MatchErrorScreen description={errorDescription} onBack={onBackToLobby} />
        </m.div>
      ) : isFound ? (
        <m.div key="found" {...FADE_PROPS}>
          <FoundState
            countdown={countdown}
            gameName={assignedGameName ?? undefined}
            gameId={assignedGameId ?? undefined}
          />
        </m.div>
      ) : isConfirming ? (
        <m.div key="confirming" {...FADE_PROPS}>
          <ConfirmingState onCancel={onCancel} />
        </m.div>
      ) : isMatching ? (
        <m.div key="matching" {...FADE_PROPS}>
          <MatchingState onCancel={onCancel} />
        </m.div>
      ) : isCancelled ? (
        <m.div key="cancelled" {...FADE_PROPS}>
          <CancelledState reason={reason} onPlayAgain={onPlayAgain} onBackToLobby={onBackToLobby} />
        </m.div>
      ) : isCommitting && commitRequired !== null ? (
        <m.div key="commit" {...FADE_PROPS} className="flex justify-center">
          <CommitRequiredCard commitRequired={commitRequired} />
        </m.div>
      ) : isOffering ? (
        <m.div key="bot-offer" {...FADE_PROPS} className="flex justify-center">
          <BotOfferCard />
        </m.div>
      ) : (
        <m.div key="searching" {...FADE_PROPS}>
          <SearchingState elapsedMs={elapsedMs} onCancel={onCancel} />
        </m.div>
      )}
    </AnimatePresence>
  );
}
