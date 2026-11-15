// Stubs the vi.doMock factories below hand to the module under test. Declared
// once, at module scope: a component created inside a factory is a new React
// type on every call, which remounts the subtree and makes the test observe a
// remount instead of the render it claims to assert.
const StubCanvas = () => <canvas />;
const StubResultBadge = () => <p />;
const StubForfeitButton = () => <button type="button" />;
const StubProdComponent = () => <div data-testid="prod-component" />;
const StubDisconnectBanner = () => <div data-testid="disconnect-banner-smoke" />;
const StubForfeitButtonWithHandler = ({
  onForfeit,
}: {
  confirmForfeit: boolean;
  onForfeit: () => void;
}) => <button type="button" onClick={onForfeit} />;

/**
 * PongGame tests — composition root. We mock all sub-hooks + sub-components
 * so we can drive `endGame` from the test (via the captured config of
 * usePongGameLoop) and verify the result mapping + forfeit flow.
 */

import type { PongState } from '@cryptoduels/shared/games/pong/physics';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasTokens } from '@/games/shared/canvas-tokens';

const { gameLoopCfgRef } = vi.hoisted(() => ({
  gameLoopCfgRef: {
    current: null as null | {
      endGame: (winner: 'p1' | 'p2') => void;
      playerSide: 'first' | 'second';
      drawFrame: (
        ctx: CanvasRenderingContext2D,
        width: number,
        height: number,
        state: PongState,
        tokens: CanvasTokens,
      ) => void;
    },
  },
}));

vi.mock('@/games/pong/usePongInput', () => ({
  usePongInput: vi.fn(),
}));

vi.mock('@/games/pong/usePongGameLoop', () => ({
  usePongGameLoop: (cfg: typeof gameLoopCfgRef.current) => {
    gameLoopCfgRef.current = cfg;
  },
}));

vi.mock('@/games/pong/PongCanvas', () => ({
  PongCanvas: () => <canvas data-testid="pong-canvas-stub" />,
}));

vi.mock('@/games/pong/PongForfeitButton', () => ({
  PongForfeitButton: ({
    confirmForfeit,
    onForfeit,
  }: {
    confirmForfeit: boolean;
    onForfeit: () => void;
  }) => (
    <button
      type="button"
      data-testid="forfeit-stub"
      data-confirm={confirmForfeit ? 'true' : 'false'}
      onClick={onForfeit}
    >
      forfeit
    </button>
  ),
}));

vi.mock('@/games/pong/PongResultBadge', () => ({
  PongResultBadge: ({
    pendingResult,
    playerAddress,
  }: {
    pendingResult: { winnerId: string } | null;
    playerAddress: string;
  }) => (
    <div
      data-testid="result-badge-stub"
      data-winner-id={pendingResult?.winnerId ?? ''}
      data-player={playerAddress}
    />
  ),
}));

import type { PongGame as PongGameType } from '@/games/pong/PongGame';
import { importWithMockMode, resetMockMode } from '@/test/mock-mode';

let PongGame: typeof PongGameType;

/** The component bound to the real IS_MOCK_MODE branch for the given env. */
async function loadPongGame(mockMode: boolean) {
  ({ PongGame } = await importWithMockMode<{ PongGame: typeof PongGameType }>(
    '@/games/pong/PongGame',
    mockMode,
  ));
}

const baseProps = {
  duelId: 'duel-1',
  playerAddress: '0xplayer000000000000000000000000000000000a' as `0x${string}`,
  opponentAddress: '0xopponentaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab' as `0x${string}`,
  onGameOver: vi.fn(),
};

beforeEach(async () => {
  gameLoopCfgRef.current = null;
  vi.useFakeTimers();
  await loadPongGame(true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

// Pre-resolve the React.lazy chunk so every test sees _status=Resolved
// and a single `await act(async () => render(...))` is sufficient to commit.
// Without this, the first test in the file pays ~50ms for the real dynamic
// import and leaves the lazy payload in a pending state, making PG.1–PG.4
// render only the Suspense fallback (null).
beforeAll(async () => {
  await import('@/games/pong/PongGameMock');
});

describe('PongGame — composition contract', () => {
  it('PG.1 — renders semantic section + canvas stub + forfeit button (gameOver=false)', async () => {
    await act(async () => {
      render(<PongGame {...baseProps} playerSide="first" />);
    });
    expect(screen.getByRole('region', { name: 'Juego de Pong' })).toBeInTheDocument();
    expect(screen.getByTestId('pong-canvas-stub')).toBeInTheDocument();
    expect(screen.getByTestId('forfeit-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('result-badge-stub')).not.toBeInTheDocument();
  });

  it('PG.2 — usePongGameLoop receives playerSide + endGame closure', async () => {
    await act(async () => {
      render(<PongGame {...baseProps} playerSide="second" />);
    });
    expect(gameLoopCfgRef.current).toBeTruthy();
    expect(gameLoopCfgRef.current?.playerSide).toBe('second');
    expect(typeof gameLoopCfgRef.current?.endGame).toBe('function');
  });
});

describe('PongGame — endGame mapping', () => {
  it('PG.3 — endGame("p1") with playerSide="first": winner=playerAddress (victory)', async () => {
    const onGameOver = vi.fn();
    await act(async () => {
      render(<PongGame {...baseProps} onGameOver={onGameOver} playerSide="first" />);
    });
    act(() => {
      gameLoopCfgRef.current?.endGame('p1');
    });
    expect(onGameOver).toHaveBeenCalledTimes(1);
    expect(onGameOver.mock.calls[0][0].winnerId).toBe(baseProps.playerAddress);
  });

  it('PG.4 — endGame("p2") with playerSide="first": winner=opponentAddress (defeat)', async () => {
    const onGameOver = vi.fn();
    await act(async () => {
      render(<PongGame {...baseProps} onGameOver={onGameOver} playerSide="first" />);
    });
    act(() => {
      gameLoopCfgRef.current?.endGame('p2');
    });
    expect(onGameOver.mock.calls[0][0].winnerId).toBe(baseProps.opponentAddress);
  });

  it('PG.5 — endGame idempotent: second invocation does not double-fire onGameOver', async () => {
    const onGameOver = vi.fn();
    await act(async () => {
      render(<PongGame {...baseProps} onGameOver={onGameOver} playerSide="first" />);
    });
    act(() => {
      gameLoopCfgRef.current?.endGame('p1');
      gameLoopCfgRef.current?.endGame('p2');
    });
    expect(onGameOver).toHaveBeenCalledTimes(1);
  });

  it('PG.6 — after gameOver: badge replaces forfeit button', async () => {
    await act(async () => {
      render(<PongGame {...baseProps} playerSide="first" />);
    });
    act(() => {
      gameLoopCfgRef.current?.endGame('p1');
    });
    expect(screen.getByTestId('result-badge-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('forfeit-stub')).not.toBeInTheDocument();
  });
});

describe('PongGame — forfeit flow', () => {
  it('PG.7 — first click: confirmForfeit=true, no endGame', async () => {
    await act(async () => {
      render(<PongGame {...baseProps} playerSide="first" />);
    });
    const btn = screen.getByTestId('forfeit-stub');
    expect(btn).toHaveAttribute('data-confirm', 'false');
    act(() => {
      fireEvent.click(btn);
    });
    expect(screen.getByTestId('forfeit-stub')).toHaveAttribute('data-confirm', 'true');
  });

  it('PG.8 — second click: forfeit commits → endGame fires opponent victory', async () => {
    const onGameOver = vi.fn();
    await act(async () => {
      render(<PongGame {...baseProps} onGameOver={onGameOver} playerSide="first" />);
    });
    act(() => {
      fireEvent.click(screen.getByTestId('forfeit-stub'));
    });
    act(() => {
      fireEvent.click(screen.getByTestId('forfeit-stub'));
    });
    expect(onGameOver).toHaveBeenCalledTimes(1);
    expect(onGameOver.mock.calls[0][0].winnerId).toBe(baseProps.opponentAddress);
  });

  it('PG.9 — forfeit confirm timeout (3s) reverts confirmForfeit to false', async () => {
    await act(async () => {
      render(<PongGame {...baseProps} playerSide="first" />);
    });
    act(() => {
      fireEvent.click(screen.getByTestId('forfeit-stub'));
    });
    expect(screen.getByTestId('forfeit-stub')).toHaveAttribute('data-confirm', 'true');
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByTestId('forfeit-stub')).toHaveAttribute('data-confirm', 'false');
  });
});

describe('PongGame — a11y snapshot poll', () => {
  it('PG.10 — 1Hz poll renders aria-live region with score copy', async () => {
    await act(async () => {
      render(<PongGame {...baseProps} playerSide="first" />);
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const live = document.querySelector('[role="status"][aria-live="polite"]');
    expect(live?.textContent ?? '').toMatch(/Marcador 0 a 0/);
  });
});

/* ----------------------------- drawFrame branches ------------------------ */

function makeFakeCtx() {
  return {
    fillRect: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    save: vi.fn(),
    restore: vi.fn(),
    setLineDash: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    font: '',
    textAlign: 'left' as CanvasTextAlign,
    fillText: vi.fn(),
  } as unknown as CanvasRenderingContext2D & {
    fillText: ReturnType<typeof vi.fn>;
    fillRect: ReturnType<typeof vi.fn>;
  };
}

const fakeTokens: CanvasTokens = {
  background: '#000',
  backgroundSubtle: '#111',
  surfaceElevated: '#222',
  foreground: '#fff',
  accent: '#a78bfa',
  danger: '#ef4444',
  textDimmed: '#666',
  textSecondary: '#999',
  borderSubtle: '#333',
  backgroundElevated: '#27272a',
  backgroundSurface: '#18181b',
};

function makeFakeState(overrides: Record<string, unknown> = {}) {
  return {
    ball: { x: 400, y: 250, vx: 0, vy: 0, speed: 300 },
    p1Y: 250,
    p2Y: 250,
    score: { p1: 0, p2: 0 },
    serving: false,
    timeRemainingMs: 60_000,
    ...overrides,
  };
}

describe('PongGame — drawFrame (canvas branches)', () => {
  it('PG.11 — basic frame: background + center line + paddles + ball + score', async () => {
    await act(async () => {
      render(<PongGame {...baseProps} playerSide="first" />);
    });
    const drawFrame = gameLoopCfgRef.current?.drawFrame;
    expect(drawFrame).toBeTypeOf('function');
    const ctx = makeFakeCtx();
    drawFrame?.(ctx, 800, 500, makeFakeState(), fakeTokens);
    // Background fillRect (full canvas) + 2 paddles (3 fillRect total)
    expect(ctx.fillRect).toHaveBeenCalledTimes(3);
    // Two score numbers + one timer text
    const allTextCalls = (ctx.fillText as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]);
    expect(allTextCalls).toContain('0'); // both score sides
    expect(allTextCalls.some((t) => /^\d+s$/.test(String(t)))).toBe(true);
  });

  it('PG.12 — timer ≤ 10s: timer text drawn (danger color path entered)', async () => {
    await act(async () => {
      render(<PongGame {...baseProps} playerSide="first" />);
    });
    const drawFrame = gameLoopCfgRef.current?.drawFrame;
    const ctx = makeFakeCtx();
    drawFrame?.(ctx, 800, 500, makeFakeState({ timeRemainingMs: 8_000 }), fakeTokens);
    const calls = (ctx.fillText as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]);
    expect(calls).toContain('8s');
  });

  it('PG.13 — secs=0 + tied score: sudden-death text rendered', async () => {
    await act(async () => {
      render(<PongGame {...baseProps} playerSide="first" />);
    });
    const drawFrame = gameLoopCfgRef.current?.drawFrame;
    const ctx = makeFakeCtx();
    drawFrame?.(
      ctx,
      800,
      500,
      makeFakeState({ timeRemainingMs: 0, score: { p1: 2, p2: 2 } }),
      fakeTokens,
    );
    const calls = (ctx.fillText as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]);
    expect(calls).toContain('MUERTE SÚBITA');
  });

  it('PG.14 — serving=true: "Sirviendo..." overlay rendered', async () => {
    await act(async () => {
      render(<PongGame {...baseProps} playerSide="first" />);
    });
    const drawFrame = gameLoopCfgRef.current?.drawFrame;
    const ctx = makeFakeCtx();
    drawFrame?.(ctx, 800, 500, makeFakeState({ serving: true }), fakeTokens);
    const calls = (ctx.fillText as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]);
    expect(calls).toContain('Sirviendo...');
  });
});

/* =================== T22b Selector tests (new) ============================ */

describe('PongGame — T22b selector tests', () => {
  it('PG.16 — IS_MOCK_MODE=true renders PongGameMock, not PongGameProduction', async () => {
    await act(async () => {
      render(<PongGame {...baseProps} playerSide="first" />);
    });
    // In mock mode the game loop is captured (PongGameMock path)
    expect(gameLoopCfgRef.current).toBeTruthy();
  });

  it('PG.17 — IS_MOCK_MODE=false renders PongGameProduction path (no game loop captured)', async () => {
    vi.resetModules();
    // The env itself, not a module mock: the selector must read the real
    // IS_MOCK_MODE constant, so the test changes the env and reloads.
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'false');
    vi.doMock('@/games/pong/PongGameProduction', () => ({
      PongGameProduction: StubProdComponent,
    }));
    // Must re-mock PongGameMock too (resetModules clears all)
    vi.doMock('@/games/pong/usePongGameLoop', () => ({ usePongGameLoop: vi.fn() }));
    vi.doMock('@/games/pong/usePongInput', () => ({ usePongInput: vi.fn() }));
    vi.doMock('@/games/pong/PongCanvas', () => ({ PongCanvas: StubCanvas }));
    vi.doMock('@/games/pong/PongForfeitButton', () => ({
      PongForfeitButton: StubForfeitButton,
    }));
    vi.doMock('@/games/pong/PongResultBadge', () => ({ PongResultBadge: StubResultBadge }));
    const { PongGame: PongGameSelector } = await import('./PongGame');
    const { unmount } = render(<PongGameSelector {...baseProps} playerSide="first" />);
    expect(screen.getByTestId('prod-component')).toBeInTheDocument();
    unmount();
    vi.resetModules();
    resetMockMode();
  });
});

describe('PongGameProduction — T22b smoke', () => {
  it('PG.18 — PongGameProduction renders PongDisconnectBanner in its tree', async () => {
    // Use a fresh module context so we get the REAL PongGameProduction (not PG.17 mock).
    vi.resetModules();
    // Clear the PongGameProduction mock factory from PG.17.
    vi.doUnmock('@/games/pong/PongGameProduction');
    // Mock all deps of PongGameProduction
    vi.doMock('@/games/pong/PongDisconnectBanner', () => ({
      PongDisconnectBanner: StubDisconnectBanner,
    }));
    vi.doMock('@/games/pong/usePongProductionState', () => ({
      usePongProductionState: () => ({
        mouseYRef: { current: 250 },
        onPaddleTarget: vi.fn(),
        onResign: vi.fn(),
      }),
    }));
    vi.doMock('@/games/pong/usePongInput', () => ({ usePongInput: vi.fn() }));
    vi.doMock('@/games/pong/PongCanvas', () => ({ PongCanvas: StubCanvas }));
    vi.doMock('@/games/pong/PongForfeitButton', () => ({
      PongForfeitButton: StubForfeitButtonWithHandler,
    }));
    vi.doMock('@/games/pong/PongResultBadge', () => ({ PongResultBadge: StubResultBadge }));
    const { PongGameProduction } = await import('./PongGameProduction');
    const { unmount } = render(<PongGameProduction {...baseProps} playerSide="first" />);
    expect(screen.getByTestId('disconnect-banner-smoke')).toBeInTheDocument();
    unmount();
    vi.resetModules();
  });
});

describe('PongGameMock — mock bot dynamic import failure', () => {
  it('PG.15 — MockPongBot import rejection logs pong:mock_bot_load_failed', async () => {
    vi.resetModules();
    vi.doMock('@/shared/lib/env', () => ({ IS_MOCK_MODE: true, assertMockMode: () => {} }));
    vi.doMock('@/games/pong/MockPongBot', () => {
      throw new Error('chunk_load_failed');
    });
    vi.doMock('@/games/pong/usePongGameLoop', () => ({ usePongGameLoop: vi.fn() }));
    vi.doMock('@/games/pong/usePongInput', () => ({ usePongInput: vi.fn() }));
    vi.doMock('@/games/pong/PongCanvas', () => ({ PongCanvas: StubCanvas }));
    vi.doMock('@/games/pong/PongForfeitButton', () => ({
      PongForfeitButton: StubForfeitButton,
    }));
    vi.doMock('@/games/pong/PongResultBadge', () => ({ PongResultBadge: StubResultBadge }));
    // Re-import PongGameMock with the failing bot module. Real timers — we need
    // the microtask queue for the dynamic import's catch to run.
    vi.useRealTimers();
    const { PongGameMock: PongGameMockWithFailingBot } = await import('@/games/pong/PongGameMock');
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => {
      render(<PongGameMockWithFailingBot {...baseProps} playerSide="first" />);
    });
    // The dynamic import rejection propagates to its .catch over an
    // indeterminate number of microtasks. Poll for the structured failure log
    // instead of guessing a fixed number of `await Promise.resolve()` flushes
    // (engram #1764 — the fixed-flush version flaked order-dependently).
    const log = await vi.waitFor(() => {
      const found = errSpy.mock.calls
        .map((c) => {
          try {
            return JSON.parse(c[0] as string);
          } catch {
            return null;
          }
        })
        .find((p) => p?.action === 'pong:mock_bot_load_failed');
      expect(found).toBeTruthy();
      return found;
    });
    // Vitest wraps factory throws in its own error message; we only assert that
    // SOME error string was captured — the catch path itself is what we exercise.
    expect(typeof log?.error).toBe('string');
    expect(log?.error.length ?? 0).toBeGreaterThan(0);
    errSpy.mockRestore();
    vi.doUnmock('@/games/pong/MockPongBot');
    vi.useFakeTimers(); // restore for any subsequent tests
  });
});
