/**
 * Shared test constants used across worker test files.
 *
 * Single source of truth for addresses, tiers, game types, and config values.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import { GameType as GT } from '@cryptoduels/shared/types/duel';

// ── Player addresses ─────────────────────────────────────────────────

export const PLAYER_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
export const PLAYER_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`;
export const PLAYER_C = '0xcccccccccccccccccccccccccccccccccccccccc' as `0x${string}`;

/** Alias used by some test files */
export const PLAYER_1 = '0x1111111111111111111111111111111111111111' as `0x${string}`;
/** Alias used by some test files */
export const PLAYER_2 = '0x2222222222222222222222222222222222222222' as `0x${string}`;

// ── Bot / Vault addresses ────────────────────────────────────────────

export const BOT = '0xb070000000000000000000000000000000000dead' as `0x${string}`;
export const VAULT = '0x000000000000000000000000000000000000dead' as `0x${string}`;

// ── Timing ───────────────────────────────────────────────────────────

export const BOT_DELAY = 5_000;

// ── Tiers ────────────────────────────────────────────────────────────

export const TIER_1 = 1;
export const TIER_2 = 2;

// ── Game types ───────────────────────────────────────────────────────

export const CHESS: GameType = GT.CHESS;
export const PONG: GameType = GT.PONG;
// Instant games — no longer valid for queue:join preselection.
export const COIN_FLIP: GameType = GT.COIN_FLIP;
export const DICE: GameType = GT.DICE;
export const HIGHER_LOWER: GameType = GT.HIGHER_LOWER;

// ── Network ──────────────────────────────────────────────────────────

export const CHAIN_ID = 202601;
export const RPC_URL = 'https://saigon-testnet.roninchain.com/rpc';

// ── Default balances ─────────────────────────────────────────────────

export const DEFAULT_BALANCE = 100_000_000n;
