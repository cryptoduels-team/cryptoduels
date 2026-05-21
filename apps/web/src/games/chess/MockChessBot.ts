import { assertMockMode } from '@/shared/lib/env';

assertMockMode('MockChessBot');

/**
 * Mock-mode chess bot. Wraps ChessBot.ts with an assertMockMode() guard.
 *
 * @security Prevents pure bot logic from being accidentally invoked in
 *   real-money duel flows without mock mode being explicitly enabled.
 *   The dynamic import in useChessBot.ts already guards behind IS_MOCK_MODE,
 *   but this module-scope assertion is defense-in-depth.
 *
 * @see ChessBot.ts — the underlying pure logic (no guard, safe everywhere)
 */
export { getBotDelay, getRandomMove } from '@/games/chess/ChessBot';
