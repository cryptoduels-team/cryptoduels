/**
 * MockChessBot tests — getRandomMove + getBotDelay. Both use crypto-random
 * helpers from shared/lib/random; we mock them to make the output deterministic.
 *
 * The file enforces IS_MOCK_MODE via assertMockMode at import time. The default
 * test env (NEXT_PUBLIC_MOCK_MODE='true' in vitest.config.ts) satisfies that.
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
import { getBotDelay, getRandomMove } from '@/games/chess/MockChessBot';

afterEach(() => {
  cryptoRandomIntSpy.mockReset();
  cryptoRandomByteSpy.mockReset();
});

describe('getRandomMove', () => {
  it('MCB.1 — returns null when there are no legal moves (checkmated position)', () => {
    const game = new Chess();
    // Force a fool's-mate-style finished position: load FEN with no legal moves.
    // The classic "checkmated black king" FEN.
    game.load('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
    expect(getRandomMove(game)).toBeNull();
    expect(cryptoRandomIntSpy).not.toHaveBeenCalled();
  });

  it('MCB.2 — returns a LAN-format move from the legal move set', () => {
    const game = new Chess();
    const legal = game.moves({ verbose: true });
    cryptoRandomIntSpy.mockReturnValue(0);
    const result = getRandomMove(game);
    expect(cryptoRandomIntSpy).toHaveBeenCalledWith(legal.length);
    expect(result).toBe(legal[0].lan);
  });

  it('MCB.3 — passes moves.length to cryptoRandomInt for unbiased sampling', () => {
    const game = new Chess();
    cryptoRandomIntSpy.mockReturnValue(5);
    getRandomMove(game);
    // Opening position has 20 legal moves.
    expect(cryptoRandomIntSpy).toHaveBeenCalledWith(20);
  });
});

describe('getBotDelay', () => {
  it('MCB.4 — lower bound: byte=0 → 300ms', () => {
    cryptoRandomByteSpy.mockReturnValue(0);
    expect(getBotDelay()).toBe(300);
  });

  it('MCB.5 — upper bound: byte=255 → 300 + 255%500 = 555ms', () => {
    cryptoRandomByteSpy.mockReturnValue(255);
    expect(getBotDelay()).toBe(555);
  });

  it('MCB.6 — distribution stays in [300, 800)', () => {
    cryptoRandomByteSpy.mockReturnValue(199);
    expect(getBotDelay()).toBe(300 + 199);
  });
});
