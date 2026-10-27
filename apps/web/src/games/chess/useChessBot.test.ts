import type { MoveLogEntry } from '@cryptoduels/shared/types/anticheat';
import { act, renderHook } from '@testing-library/react';
import type { Chess } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { importWithMockMode, resetMockMode } from '@/test/mock-mode';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockGetRandomMove = vi.fn();
const mockGetBotDelay = vi.fn(() => 500);

vi.mock('@/games/chess/MockChessBot', () => ({
  getRandomMove: (...args: unknown[]) => mockGetRandomMove(...args),
  getBotDelay: () => mockGetBotDelay(),
}));

import type { useChessBot } from './useChessBot';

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
  let useMockModeHook: typeof useChessBot;
  let useLiveHook: typeof useChessBot;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mockGetRandomMove.mockReturnValue('e7e5');
    mockGetBotDelay.mockReturnValue(500);
    ({ useChessBot: useMockModeHook } = await importWithMockMode<{
      useChessBot: typeof useChessBot;
    }>('@/games/chess/useChessBot', true));
    ({ useChessBot: useLiveHook } = await importWithMockMode<{
      useChessBot: typeof useChessBot;
    }>('@/games/chess/useChessBot', false));
  });

  afterEach(() => {
    vi.useRealTimers();
    resetMockMode();
  });

  it('no-op when IS_MOCK_MODE=false', async () => {
    const opts = createDefaultOptions({ isPlayerTurn: false });

    renderHook(() => useLiveHook(opts));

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

    const { rerender } = renderHook((props) => useMockModeHook(props), { initialProps: opts });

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

    renderHook(() => useMockModeHook(opts));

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

    renderHook(() => useMockModeHook(opts));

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
