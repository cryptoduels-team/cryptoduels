/**
 * Vault port — operations on the on-chain vault, without exposing viem.
 *
 * All eight operations are declared here as an interface; the viem
 * implementation lives in `adapters/viem-vault-adapter.ts`.  Adapters own
 * viem and the nonce queue; ports must never import adapters.
 *
 * Result types (`EmergencyCancelResult`, `AnnounceFallbackResult`,
 * `ExecuteFallbackResult`) are defined here and re-exported from their
 * former home modules so existing importers keep working.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';

// ── Result shapes (copied verbatim from the old modules) ────────────────

export type EmergencyCancelResult =
  | { status: 'sent'; txHash: string }
  | { status: 'already_handled' }
  | { status: 'too_early' };

export type AnnounceFallbackResult =
  | { status: 'sent'; txHash: string }
  | { status: 'already_announced'; revealAt?: bigint }
  | { status: 'too_early' }
  | { status: 'already_handled' }
  | { status: 'not_for_skill_games' };

export type ExecuteFallbackResult =
  | { status: 'sent'; txHash: string }
  | { status: 'already_handled' }
  | { status: 'not_ready' }
  | { status: 'reveal_expired' };

// ── Command and receipt types ──────────────────────────────────────────

export interface CreateDuelCommand {
  player1: `0x${string}`;
  player2: `0x${string}`;
  gameType: GameType;
  tierId: number;
  value: bigint;
  txKey: string;
}

export interface TxReceipt {
  status: 'success' | 'reverted';
  blockNumber: bigint;
  logs: readonly unknown[];
}

// ── Port interface ─────────────────────────────────────────────────────

export interface VaultPort {
  createDuel(cmd: CreateDuelCommand): Promise<`0x${string}`>;
  resolveSkillDuel(
    duelId: bigint,
    winner: 1 | 2,
    replayHash: `0x${string}`,
  ): Promise<`0x${string}`>;
  cancelDuel(duelId: bigint): Promise<`0x${string}`>;
  emergencyCancel(duelId: bigint): Promise<EmergencyCancelResult>;
  announceFallback(duelId: bigint): Promise<AnnounceFallbackResult>;
  executeFallback(duelId: bigint): Promise<ExecuteFallbackResult>;
  requestDrawSeed(duelId: bigint, vrfFee: bigint): Promise<`0x${string}`>;
  resolveDrawSeed(duelId: bigint, replayHash: `0x${string}`): Promise<`0x${string}`>;
}
