/**
 * ChessBot tests — getRandomMove + getBotDelay. Pure module, no IS_MOCK_MODE guard.
 *
 * Mirrors MockChessBot.test.ts coverage (MCB.1–MCB.6) to prove regression parity.
 * ChessBot.ts has no assertMockMode() so it is safe to import in any context.
 */

import { Chess } from 'chess.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { cryptoRandomIntSpy, cryptoRandomByteSpy } = vi.hoisted(() => ({
  cryptoRandomIntSpy: vi.fn(),
  cryptoRandomByteSpy: vi.fn(),
}));

vi.mock('@/shared/lib/random', () => ({
  cryptoRandomInt: cryptoRandomIntSpy,
  cryptoRandomByte: cryptoRandomByteSpy,
}));

// eslint-disable-next-line import/order
import { getBotDelay, getRandomMove } from '@/games/chess/ChessBot';

afterEach(() => {
  cryptoRandomIntSpy.mockReset();
  cryptoRandomByteSpy.mockReset();
});

describe('getRandomMove', () => {
  it('CB.1 — returns null when there are no legal moves (checkmated position)', () => {
    const game = new Chess();
    // Classic checkmated white king FEN (no legal moves for white).
    game.load('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
    expect(getRandomMove(game)).toBeNull();
    expect(cryptoRandomIntSpy).not.toHaveBeenCalled();
  });

  it('CB.2 — returns a LAN-format move from the legal move set', () => {
    const game = new Chess();
    const legal = game.moves({ verbose: true });
    cryptoRandomIntSpy.mockReturnValue(0);
    const result = getRandomMove(game);
    expect(cryptoRandomIntSpy).toHaveBeenCalledWith(legal.length);
    expect(result).toBe(legal[0]!.lan);
  });

  it('CB.3 — passes moves.length to cryptoRandomInt for unbiased sampling', () => {
    const game = new Chess();
    cryptoRandomIntSpy.mockReturnValue(5);
    getRandomMove(game);
    // Opening position has 20 legal moves.
    expect(cryptoRandomIntSpy).toHaveBeenCalledWith(20);
  });
});

describe('getBotDelay', () => {
  it('CB.4 — lower bound: byte=0 → 300ms', () => {
    cryptoRandomByteSpy.mockReturnValue(0);
    expect(getBotDelay()).toBe(300);
  });

  it('CB.5 — upper bound: byte=255 → 300 + 255%500 = 555ms', () => {
    cryptoRandomByteSpy.mockReturnValue(255);
    expect(getBotDelay()).toBe(555);
  });

  it('CB.6 — distribution stays in [300, 800)', () => {
    cryptoRandomByteSpy.mockReturnValue(199);
    expect(getBotDelay()).toBe(300 + 199);
  });
});
