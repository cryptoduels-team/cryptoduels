import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockHasMatingMaterial = vi.fn();

vi.mock('./mating-material', () => ({
  hasMatingMaterial: (...args: unknown[]) => mockHasMatingMaterial(...args),
}));

import { useChessTimer } from './useChessTimer';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createMockGame() {
  return {
    fen: vi.fn(() => 'some-fen'),
    board: vi.fn(() => []),
    moves: vi.fn(() => []),
    move: vi.fn(),
    // biome-ignore lint/suspicious/noExplicitAny: mock chess.js game instance
  } as any;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useChessTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mockHasMatingMaterial.mockReturnValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts at 60000ms for both players', () => {
    const game = createMockGame();
    const onTimeout = vi.fn();

    const { result } = renderHook(() =>
      useChessTimer({ game, activeColor: null, gameOver: false, onTimeout }),
    );

    expect(result.current.whiteTimeMs).toBe(60_000);
    expect(result.current.blackTimeMs).toBe(60_000);
  });

  it("decrements active color's time on tick", () => {
    const game = createMockGame();
    const onTimeout = vi.fn();

    // Mock Date.now to control delta calculation
    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);

    const { result } = renderHook(() =>
      useChessTimer({ game, activeColor: 'white', gameOver: false, onTimeout }),
    );

    // Advance by 100ms
    now = 1100;
    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(result.current.whiteTimeMs).toBeLessThan(60_000);
    // Black should remain unchanged
    expect(result.current.blackTimeMs).toBe(60_000);
  });

  it("calls onTimeout('black') when white times out with mating material", () => {
    const game = createMockGame();
    const onTimeout = vi.fn();
    mockHasMatingMaterial.mockReturnValue(true);

    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);

    renderHook(() => useChessTimer({ game, activeColor: 'white', gameOver: false, onTimeout }));

    // Jump past the full 60 seconds
    now = 1000 + 61_000;
    act(() => {
      vi.advanceTimersByTime(61_000);
    });

    expect(onTimeout).toHaveBeenCalledWith('black');
  });

  it('calls onTimeout(null) when white times out without mating material (draw)', () => {
    const game = createMockGame();
    const onTimeout = vi.fn();
    mockHasMatingMaterial.mockReturnValue(false);

    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);

    renderHook(() => useChessTimer({ game, activeColor: 'white', gameOver: false, onTimeout }));

    now = 1000 + 61_000;
    act(() => {
      vi.advanceTimersByTime(61_000);
    });

    expect(onTimeout).toHaveBeenCalledWith(null);
  });

  it('syncTime overrides both clocks', () => {
    const game = createMockGame();
    const onTimeout = vi.fn();

    const { result } = renderHook(() =>
      useChessTimer({ game, activeColor: null, gameOver: false, onTimeout }),
    );

    act(() => {
      result.current.syncTime(30_000, 45_000);
    });

    expect(result.current.whiteTimeMs).toBe(30_000);
    expect(result.current.blackTimeMs).toBe(45_000);
  });
});
