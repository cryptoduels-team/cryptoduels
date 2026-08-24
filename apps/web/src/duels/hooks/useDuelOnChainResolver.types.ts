import type { TierConfig } from '@cryptoduels/shared/src/constants/tiers';
import type { CoinSide } from '@cryptoduels/shared/src/types/duel';
import type { DuelPhase, DuelResult } from '@/duels/types';
import type { GamePlugin, GameResult } from '@/games/types';
import type { DuelResolvedPayload, MatchPhase } from '@/ws/WebSocketProvider';

/**
 * Player context for on-chain result resolution.
 * Passed via ref to the resolver function inside the hook.
 */
export interface ResolveCallbackData {
  /**
   * Player wallet address. May be `null` while wagmi hydrates on cold reload.
   * Both effects below early-return when null so the resolver never fires
   * with a placeholder address (would silently lock in `isWin = false`).
   */
  playerAddr: `0x${string}` | null;
  /**
   * Opponent wallet address. May be `null` until the WS server emits the
   * `match:found` payload. Resolving with a zero placeholder produces
   * incoherent `DuelResult` (winnerDisplay/loserDisplay swap).
   */
  opponentAddr: `0x${string}` | null;
  choice: CoinSide | null;
  plugin: GamePlugin | undefined;
  tierCfg: TierConfig | undefined;
  tierAmount: string;
}

export interface OnResolvedPayload {
  result: DuelResult;
  gameResult: GameResult | null;
}

export interface UseDuelOnChainResolverParams {
  duelId: string | null;
  phase: DuelPhase;
  wsMatchPhase: MatchPhase;
  wsDuelResult: DuelResolvedPayload | null;
  publicClient: import('viem').PublicClient | undefined;
  /**
   * Player wallet address. Pass `null` until the connected wallet is known
   * (wagmi `useAccount()` hydration). The hook gates both effects on a
   * non-null value to avoid resolving against a placeholder address.
   */
  playerAddress: `0x${string}` | null;
  /**
   * Opponent wallet address. Pass `null` until the WS server emits the
   * `match:found` payload. The hook gates both effects on a non-null value
   * to avoid building incoherent results against a zero placeholder.
   */
  opponentAddress: `0x${string}` | null;
  playerChoice: CoinSide | null;
  gamePlugin: GamePlugin | undefined;
  tierConfig: TierConfig | undefined;
  tierAmount: string;
  onResolved: (payload: OnResolvedPayload) => void;
  /**
   * Called when the duel is CANCELLED — either observed on-chain (poll sees
   * status 3) or signalled fast over WS (`duel:force_cancelled`). The Duel
   * Reaper emergency-cancels a stuck duel and refunds the escrow. Without this,
   * the polling loop spins forever and the UI freezes on "Resolviendo…"
   * (engram tech-debt/saigon-e2e/stuck-duel-recovery, Gap 1/3).
   */
  onCancelled?: () => void;
  /**
   * Called when the polling fallback exceeds the maximum wait time without
   * seeing a terminal on-chain state. Exits the "Resolviendo…" loop.
   */
  onTimeout?: () => void;
  /**
   * `duelId` from the global WS `duel:force_cancelled` signal, or null. When it
   * matches the active duel, fires `onCancelled` immediately — the fast path
   * ahead of the on-chain poll. Routed through the hook (not a component
   * effect) to keep the dispatch in the same callback pattern as `onResolved`.
   */
  wsForceCancelledDuelId?: string | null;
}
