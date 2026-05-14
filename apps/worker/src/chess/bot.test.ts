/**
 * ChessBot unit tests — server-side random move scheduling.
 *
 * Tests cover: move scheduling, timer cancellation, draw acceptance,
 * callback invocation, and shutdown cleanup.
 */

import { Chess } from 'chess.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A } from '../__tests__/factories/constants.js';
import { ChessBot } from './bot.js';
import type { ChessGameManager } from './game-manager.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

const BOT_ADDRESS = '0xb0b0000000000000000000000000000000000000' as `0x${string}`;
const DUEL_ID = 1n;

/** Build a minimal mock ChessGameManager with controllable game state. */
function mockManager() {
  const chess = new Chess();
  const game = {
    duelId: DUEL_ID,
    chess,
    whiteAddress: PLAYER_A,
    blackAddress: BOT_ADDRESS,
    whiteTimeMs: 300_000,
    blackTimeMs: 300_000,
    lastMoveTimestamp: Date.now(),
    replayLog: [],
    drawOfferedBy: null,
    startedAt: Date.now(),
    isBot: true,
    status: 'active' as const,
  };

  return {
    getGame: vi.fn().mockReturnValue(game),
    applyMove: vi.fn().mockReturnValue(game),
    handleDrawAccept: vi.fn(),
    game,
    chess,
  };
}

describe('ChessBot', () => {
  let manager: ReturnType<typeof mockManager>;
  let bot: ChessBot;
  let onBotMoved: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    manager = mockManager();
    onBotMoved = vi.fn();
    bot = new ChessBot(
      manager as unknown as ChessGameManager,
      { chessBotDelayMinMs: 500, chessBotDelayMaxMs: 2000 },
      onBotMoved as unknown as import('./bot.js').BotMoveCallback,
    );
  });

  it('scheduleMove programs move after delay', async () => {
    bot.scheduleMove(DUEL_ID, BOT_ADDRESS);

    // Move should not have happened yet
    expect(manager.applyMove).not.toHaveBeenCalled();

    // Advance past max delay
    await vi.advanceTimersByTimeAsync(2_100);

    expect(manager.applyMove).toHaveBeenCalledTimes(1);
    expect(manager.applyMove).toHaveBeenCalledWith(
      DUEL_ID,
      BOT_ADDRESS,
      expect.any(String), // UCI move
    );
  });

  it('scheduleMove cancels previous pending timer', async () => {
    bot.scheduleMove(DUEL_ID, BOT_ADDRESS);
    bot.scheduleMove(DUEL_ID, BOT_ADDRESS); // should cancel first

    await vi.advanceTimersByTimeAsync(2_100);

    // Only one move executed, not two
    expect(manager.applyMove).toHaveBeenCalledTimes(1);
  });

  it('executeMove is no-op if game already ended', async () => {
    manager.getGame.mockReturnValue(undefined);

    bot.scheduleMove(DUEL_ID, BOT_ADDRESS);
    await vi.advanceTimersByTimeAsync(2_100);

    expect(manager.applyMove).not.toHaveBeenCalled();
  });

  it('scheduleDrawAccept calls handleDrawAccept after 1s', async () => {
    bot.scheduleDrawAccept(DUEL_ID, BOT_ADDRESS);

    await vi.advanceTimersByTimeAsync(1_100);

    expect(manager.handleDrawAccept).toHaveBeenCalledWith(DUEL_ID, BOT_ADDRESS);
  });

  it('cancelPending clears timer for specific duelId', async () => {
    bot.scheduleMove(DUEL_ID, BOT_ADDRESS);
    bot.cancelPending(DUEL_ID);

    await vi.advanceTimersByTimeAsync(2_100);

    expect(manager.applyMove).not.toHaveBeenCalled();
  });

  it('shutdown cancels ALL pending timers', async () => {
    const duel2 = 2n;
    bot.scheduleMove(DUEL_ID, BOT_ADDRESS);
    bot.scheduleMove(duel2, BOT_ADDRESS);
    bot.shutdown();

    await vi.advanceTimersByTimeAsync(2_100);

    expect(manager.applyMove).not.toHaveBeenCalled();
  });

  it('onBotMoved callback invoked after successful move', async () => {
    bot.scheduleMove(DUEL_ID, BOT_ADDRESS);
    await vi.advanceTimersByTimeAsync(2_100);

    expect(onBotMoved).toHaveBeenCalledWith(DUEL_ID, expect.any(String));
  });

  it('executeMove catches errors from applyMove gracefully', async () => {
    manager.applyMove.mockImplementation(() => {
      throw new Error('chess:game_not_active');
    });

    bot.scheduleMove(DUEL_ID, BOT_ADDRESS);
    await vi.advanceTimersByTimeAsync(2_100);

    // Should not throw — error is caught internally
    expect(onBotMoved).not.toHaveBeenCalled();
  });

  // ── Branch coverage (BC) ────────────────────────────────────────────

  it('BC-19 executeMove no-ops when chess.moves returns empty (stalemate / terminal position)', async () => {
    // Stalemate: black Kf8 has e7/f7/g7 all attacked by Kf6 + pawn f7, not in check on f8.
    manager.chess.load('5k2/5P2/5K2/8/8/8/8/8 b - - 0 1');

    bot.scheduleMove(DUEL_ID, BOT_ADDRESS);
    await vi.advanceTimersByTimeAsync(2_100);

    expect(manager.applyMove).not.toHaveBeenCalled();
    expect(onBotMoved).not.toHaveBeenCalled();
  });

  it('BC-20 scheduleDrawAccept swallows handleDrawAccept errors and stays alive', async () => {
    manager.handleDrawAccept.mockImplementation(() => {
      throw new Error('chess:no_draw_offer_to_accept');
    });

    expect(() => bot.scheduleDrawAccept(DUEL_ID, BOT_ADDRESS)).not.toThrow();
    await vi.advanceTimersByTimeAsync(1_100);

    expect(manager.handleDrawAccept).toHaveBeenCalledTimes(1);
  });

  it('BC-21 executeMove builds UCI with promotion piece when pawn promotes', async () => {
    // White Ka1 fully blocked (a2 attacked by Nb4, b1 attacked by Na3, b2 attacked by Nd3).
    // King not in check. Black king on c8 (not on e8) → pawn e7→e8 promotion legal.
    // Only legal white moves are e7e8{q,r,b,n}.
    manager.chess.load('2k5/4P3/8/8/1n6/n2n4/8/K7 w - - 0 1');

    bot.scheduleMove(DUEL_ID, BOT_ADDRESS);
    await vi.advanceTimersByTimeAsync(2_100);

    expect(manager.applyMove).toHaveBeenCalledTimes(1);
    // biome-ignore lint/style/noNonNullAssertion: asserted called above
    const uci = manager.applyMove.mock.calls[0]![2] as string;
    expect(uci).toMatch(/^e7e8[qrbn]$/);
  });
});
