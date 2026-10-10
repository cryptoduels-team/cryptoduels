// Duel types — import directly from shared package:
//   import type { Duel } from '@cryptoduels/shared/types/duel'
//
// This file holds frontend-specific duel types (UI state, animation state)
// that don't belong in the shared package.

export type DuelPhase = 'resolving' | 'animating' | 'result' | 'cancelled';

/** Why a duel was force-cancelled — mirrors the worker `duel:force_cancelled` payload. */
export type DuelCancelReason = 'timeout' | 'emergency';
export type DuelOutcome = 'win' | 'lose' | 'draw';

export interface DuelResult {
  outcome: DuelOutcome;
  playerResult: string; // e.g. "HEADS", "6", "87"
  opponentResult: string; // e.g. "TAILS", "3", "42"
  prizeAmount: string; // e.g. "9.60" (win) or "5.00" (loss = entry)
  entryAmount: string; // e.g. "5.00"
  feeAmount: string; // e.g. "0.40"
  txHash: string | null; // on-chain tx hash; null until duel:resolved arrives
  /** Source of resolution: 'vrf' (normal VRF callback) or 'fallback' (operator-resolved). */
  resolutionSource?: 'vrf' | 'fallback';
}
