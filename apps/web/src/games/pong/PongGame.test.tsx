/**
 * PongGame tests — composition root. We mock all sub-hooks + sub-components
 * so we can drive `endGame` from the test (via the captured config of
 * usePongGameLoop) and verify the result mapping + forfeit flow.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { gameLoopCfgRef, isMockModeRef } = vi.hoisted(() => ({
  gameLoopCfgRef: {
    current: null as null | {
      endGame: (winner: 'p1' | 'p2') => void;
      playerSide: 'first' | 'second';
    },
  },
  isMockModeRef: { value: true },
}));

vi.mock('@/shared/lib/env', () => ({
  get IS_MOCK_MODE() {
    return isMockModeRef.value;
  },
  assertMockMode: () => {},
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

// eslint-disable-next-line import/order
import { PongGame } from '@/games/pong/PongGame';

const baseProps = {
  duelId: 'duel-1',
  playerAddress: '0xplayer000000000000000000000000000000000a',
  opponentAddress: '0xopponentaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab',
  onGameOver: vi.fn(),
};

beforeEach(() => {
  gameLoopCfgRef.current = null;
  isMockModeRef.value = true;
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('PongGame — composition contract', () => {
  it('PG.1 — renders semantic section + canvas stub + forfeit button (gameOver=false)', () => {
    render(<PongGame {...baseProps} playerSide="first" />);
    expect(screen.getByRole('region', { name: 'Juego de Pong' })).toBeInTheDocument();
    expect(screen.getByTestId('pong-canvas-stub')).toBeInTheDocument();
    expect(screen.getByTestId('forfeit-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('result-badge-stub')).not.toBeInTheDocument();
  });

  it('PG.2 — usePongGameLoop receives playerSide + endGame closure', () => {
    render(<PongGame {...baseProps} playerSide="second" />);
    expect(gameLoopCfgRef.current).toBeTruthy();
    expect(gameLoopCfgRef.current?.playerSide).toBe('second');
    expect(typeof gameLoopCfgRef.current?.endGame).toBe('function');
  });
});

describe('PongGame — endGame mapping', () => {
  it('PG.3 — endGame("p1") with playerSide="first": winner=playerAddress (victory)', () => {
    const onGameOver = vi.fn();
    render(<PongGame {...baseProps} onGameOver={onGameOver} playerSide="first" />);
    act(() => {
      gameLoopCfgRef.current?.endGame('p1');
    });
    expect(onGameOver).toHaveBeenCalledTimes(1);
    expect(onGameOver.mock.calls[0][0].winnerId).toBe(baseProps.playerAddress);
  });

  it('PG.4 — endGame("p2") with playerSide="first": winner=opponentAddress (defeat)', () => {
    const onGameOver = vi.fn();
    render(<PongGame {...baseProps} onGameOver={onGameOver} playerSide="first" />);
    act(() => {
      gameLoopCfgRef.current?.endGame('p2');
    });
    expect(onGameOver.mock.calls[0][0].winnerId).toBe(baseProps.opponentAddress);
  });

  it('PG.5 — endGame idempotent: second invocation does not double-fire onGameOver', () => {
    const onGameOver = vi.fn();
    render(<PongGame {...baseProps} onGameOver={onGameOver} playerSide="first" />);
    act(() => {
      gameLoopCfgRef.current?.endGame('p1');
      gameLoopCfgRef.current?.endGame('p2');
    });
    expect(onGameOver).toHaveBeenCalledTimes(1);
  });

  it('PG.6 — after gameOver: badge replaces forfeit button', () => {
    render(<PongGame {...baseProps} playerSide="first" />);
    act(() => {
      gameLoopCfgRef.current?.endGame('p1');
    });
    expect(screen.getByTestId('result-badge-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('forfeit-stub')).not.toBeInTheDocument();
  });
});

describe('PongGame — forfeit flow', () => {
  it('PG.7 — first click: confirmForfeit=true, no endGame', () => {
    render(<PongGame {...baseProps} playerSide="first" />);
    const btn = screen.getByTestId('forfeit-stub');
    expect(btn).toHaveAttribute('data-confirm', 'false');
    act(() => {
      fireEvent.click(btn);
    });
    expect(screen.getByTestId('forfeit-stub')).toHaveAttribute('data-confirm', 'true');
  });

  it('PG.8 — second click: forfeit commits → endGame fires opponent victory', () => {
    const onGameOver = vi.fn();
    render(<PongGame {...baseProps} onGameOver={onGameOver} playerSide="first" />);
    act(() => {
      fireEvent.click(screen.getByTestId('forfeit-stub'));
    });
    act(() => {
      fireEvent.click(screen.getByTestId('forfeit-stub'));
    });
    expect(onGameOver).toHaveBeenCalledTimes(1);
    expect(onGameOver.mock.calls[0][0].winnerId).toBe(baseProps.opponentAddress);
  });

  it('PG.9 — forfeit confirm timeout (3s) reverts confirmForfeit to false', () => {
    render(<PongGame {...baseProps} playerSide="first" />);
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
  it('PG.10 — 1Hz poll renders aria-live region with score copy', () => {
    render(<PongGame {...baseProps} playerSide="first" />);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const live = document.querySelector('[role="status"][aria-live="polite"]');
    expect(live?.textContent ?? '').toMatch(/Marcador 0 a 0/);
  });
});
