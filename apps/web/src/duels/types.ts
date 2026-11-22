// Duel types — import directly from shared package:
//   import type { Duel } from '@cryptoduels/shared/types/duel'
//
// This file holds frontend-specific duel types (UI state, animation state)
// that don't belong in the shared package.

export type DuelPhase = 'resolving' | 'verifying' | 'animating' | 'result' | 'cancelled';

/** Why a duel was force-cancelled — mirrors the worker `duel:force_cancelled` payload.
 *  `expired` (ADR-0021): the on-chain expiration deadline passed and anyone
 *  triggered the permissionless refund — semantically distinct from an
 *  operator emergency-cancel.
 *  `dispute` (odd/tasks/permissionless-settlement.md, T4): the players
 *  disagreed on the skill-duel result — the duel is voided and both stakes
 *  return in full, no fee (ChainEsport dispute machine: disagreement ⇒ void).
 *
 *  NOTE: A rolling deploy may still deliver `'timeout'` from a not-yet-updated
 *  worker. The web's game-reducer tolerates unknown tokens (falls back to
 *  `'emergency'`) so the UI never crashes — but this type no longer produces
 *  `'timeout'` on purpose.
 *  */
export type DuelCancelReason = 'emergency' | 'expired' | 'dispute';
export type DuelOutcome = 'win' | 'lose' | 'draw';

export interface DuelResult {
  outcome: DuelOutcome;
  playerResult: string; // e.g. "HEADS", "6", "87"
  opponentResult: string; // e.g. "TAILS", "3", "42"
  prizeAmount: string; // e.g. "9.60" (win) or "5.00" (loss = entry)
  entryAmount: string; // e.g. "5.00"
  feeAmount: string; // e.g. "0.40"
  txHash: string | null; // on-chain tx hash; null until duel:resolved arrives
  /** Explorer link for `txHash` on the chain the duel ran on; absent when there is nothing honest to link. */
  txUrl?: string;
  /** Source of resolution: 'vrf' (normal VRF callback) or 'fallback' (operator-resolved). */
  resolutionSource?: 'vrf' | 'fallback';
}
