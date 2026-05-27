import { assertMockMode } from '@/shared/lib/env';

assertMockMode('MockPongBot');

/**
 * Mock-mode pong bot. Wraps PongBot.ts with an assertMockMode() guard.
 *
 * @security Prevents pure bot logic from being accidentally invoked in
 *   real-money duel flows without mock mode being explicitly enabled.
 *   The dynamic import in PongGame.tsx already guards behind IS_MOCK_MODE,
 *   but this module-scope assertion is defense-in-depth.
 *
 * @see PongBot.ts — the underlying pure logic (no guard, safe everywhere)
 */
export { getBotTargetY } from '@/games/pong/PongBot';
