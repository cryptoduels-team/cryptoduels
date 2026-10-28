/**
 * PracticePongGame tests — wrapper around PongCanvas + PongBot.
 *
 * Mocks all heavy sub-components (canvas, game loop, input) to keep tests
 * fast and focused on:
 * - Mounts without crashing (no WebSocket, no wallet)
 * - Calls onGameOver when the match ends
 */

import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock('@/games/pong/PongCanvas', () => ({
  PongCanvas: () => <canvas data-testid="pong-canvas" />,
}));

vi.mock('@/games/pong/PongResultBadge', () => ({
  PongResultBadge: () => <div data-testid="pong-result-badge" />,
}));

// Capture the loop config so a test can end the match the way the loop does.
const loopConfig: { current: { endGame?: (winner: 'p1' | 'p2') => void } } = {
  current: {},
};
vi.mock('@/games/pong/usePongGameLoop', () => ({
  usePongGameLoop: (cfg: { endGame?: (winner: 'p1' | 'p2') => void }) => {
    loopConfig.current = cfg;
  },
}));

// No-op input — prevents event listener setup in jsdom
vi.mock('@/games/pong/usePongInput', () => ({
  usePongInput: vi.fn(),
}));

import { PracticePongGame } from '@/practice/ui/PracticePongGame';

// ── Tests ──────────────────────────────────────────────────────────────────────

describe('PracticePongGame', () => {
  it('PPG.1 — renders without crashing (no WebSocket, no wallet)', () => {
    const onGameOver = vi.fn();
    render(<PracticePongGame onGameOver={onGameOver} />);
    expect(screen.getByTestId('pong-canvas')).toBeInTheDocument();
  });

  it('PPG.2 — calls onGameOver with loss when the bot wins', () => {
    const onGameOver = vi.fn();
    render(<PracticePongGame onGameOver={onGameOver} />);

    act(() => {
      loopConfig.current.endGame?.('p2');
    });

    expect(onGameOver).toHaveBeenCalledOnce();
    expect(onGameOver).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'loss' }));
  });

  it('PPG.3 — shows the result badge once the match is over', () => {
    const onGameOver = vi.fn();
    render(<PracticePongGame onGameOver={onGameOver} />);

    act(() => {
      loopConfig.current.endGame?.('p2');
    });

    expect(screen.getByTestId('pong-result-badge')).toBeInTheDocument();
  });
});
