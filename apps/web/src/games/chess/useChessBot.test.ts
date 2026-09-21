import type { MoveLogEntry } from '@cryptoduels/shared/src/types/anticheat';
import { act, renderHook } from '@testing-library/react';
import type { Chess } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

let mockIsMockMode = true;

vi.mock('@/shared/lib/env', async (importOriginal) => ({
  // Spread the real module so every export it gains stays available to the
  // component under test. Enumerating only the exports this test overrides is
  // what let a new export (assertMockMode) break unrelated suites silently.
  ...(await importOriginal<typeof import('@/shared/lib/env')>()),
  get IS_MOCK_MODE() {
    return mockIsMockMode;
  },
}));

const mockGetRandomMove = vi.fn();
const mockGetBotDelay = vi.fn(() => 500);

vi.mock('@/games/chess/MockChessBot', () => ({
  getRandomMove: (...args: unknown[]) => mockGetRandomMove(...args),
  getBotDelay: () => mockGetBotDelay(),
}));

import { useChessBot } from './useChessBot';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createMockGame(fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'): Chess {
  let currentFen = fen;
  return {
    fen: vi.fn(() => currentFen),
    moves: vi.fn(() => ['e4', 'd4', 'Nf3']),
    move: vi.fn((m: { from: string; to: string; promotion?: string }) => {
      currentFen = 'updated-fen';
      return { from: m.from, to: m.to };
    }),
    board: vi.fn(() => []),
  } as unknown as Chess;
}

function createDefaultOptions(overrides: Record<string, unknown> = {}) {
  const game = createMockGame();
  return {
    game,
    gameOver: false,
    isPlayerTurn: false,
    moveLogRef: { current: [] as MoveLogEntry[] },
    onMoveApplied: vi.fn(),
    checkGameState: vi.fn(() => false),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useChessBot', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mockIsMockMode = true;
    mockGetRandomMove.mockReturnValue('e7e5');
    mockGetBotDelay.mockReturnValue(500);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('no-op when IS_MOCK_MODE=false', async () => {
    mockIsMockMode = false;
    const opts = createDefaultOptions({ isPlayerTurn: false });

    renderHook(() => useChessBot(opts));

    // Advance timers well past any bot delay
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });

    expect(opts.game.move).not.toHaveBeenCalled();
    expect(opts.onMoveApplied).not.toHaveBeenCalled();
  });

  it("makes bot move after delay when it's bot's turn", async () => {
    const game = createMockGame();
    let fenValue = 'fen-1';
    (game.fen as unknown as ReturnType<typeof vi.fn>).mockImplementation(() => fenValue);

    const opts = createDefaultOptions({ isPlayerTurn: false, game });

    const { rerender } = renderHook((props) => useChessBot(props), { initialProps: opts });

    // Flush the dynamic import promise so botFnsRef gets populated
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Change fen to trigger the move-making effect to re-run
    fenValue = 'fen-2';
    rerender(opts);

    await act(async () => {
      vi.advanceTimersByTime(500);
    });

    expect(game.move).toHaveBeenCalledWith({ from: 'e7', to: 'e5', promotion: undefined });
    expect(opts.onMoveApplied).toHaveBeenCalledWith('e7', 'e5');
    expect(opts.checkGameState).toHaveBeenCalled();
  });

  it('no move when gameOver=true', async () => {
    const opts = createDefaultOptions({ gameOver: true, isPlayerTurn: false });

    renderHook(() => useChessBot(opts));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      vi.advanceTimersByTime(2000);
    });

    expect(opts.game.move).not.toHaveBeenCalled();
  });

  it('no move when isPlayerTurn=true', async () => {
    const opts = createDefaultOptions({ isPlayerTurn: true });

    renderHook(() => useChessBot(opts));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      vi.advanceTimersByTime(2000);
    });

    expect(opts.game.move).not.toHaveBeenCalled();
  });
});
