import type { Chess } from 'chess.js';
import { assertMockMode } from '@/shared/lib/env';
import { cryptoRandomByte, cryptoRandomInt } from '@/shared/lib/random';

assertMockMode('MockChessBot');

/**
 * Simple bot that selects a random legal move.
 *
 * Uses `crypto.getRandomValues` instead of `Math.random` for
 * unbiased randomness (consistent with the project's security stance).
 *
 * @returns UCI-format move string (e.g. "e2e4") or null if no legal moves.
 */
export function getRandomMove(game: Chess): string | null {
  const moves = game.moves({ verbose: true });
  if (moves.length === 0) return null;

  const index = cryptoRandomInt(moves.length);
  const move = moves[index];
  if (!move) return null;

  // LAN format: "e2e4", "e7e8q" (with promotion)
  return move.lan;
}

/**
 * Estimate a human-like delay for the bot's move (ms).
 * Fast for bullet — 300–800ms with crypto-random jitter.
 */
export function getBotDelay(): number {
  return 300 + (cryptoRandomByte() % 500);
}
