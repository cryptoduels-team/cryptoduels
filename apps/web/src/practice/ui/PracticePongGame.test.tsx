/**
 * PracticePongGame tests — wrapper around PongCanvas + PongBot.
 *
 * Mocks all heavy sub-components (canvas, game loop, input) to keep tests
 * fast and focused on:
 * - Mounts without crashing (no WebSocket, no wallet)
 * - Calls onGameOver when player forfeits (two-step confirm)
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock('@/games/pong/PongCanvas', () => ({
  PongCanvas: () => <canvas data-testid="pong-canvas" />,
}));

vi.mock('@/games/pong/PongForfeitButton', () => ({
  PongForfeitButton: ({
    confirmForfeit,
    onForfeit,
  }: {
    confirmForfeit: boolean;
    onForfeit: () => void;
  }) => (
    <button type="button" data-testid="forfeit-button" onClick={onForfeit}>
      {confirmForfeit ? 'Confirmar rendición' : 'Rendirse'}
    </button>
  ),
}));

vi.mock('@/games/pong/PongResultBadge', () => ({
  PongResultBadge: () => <div data-testid="pong-result-badge" />,
}));

// No-op game loop — prevents rAF/canvas errors in jsdom
vi.mock('@/games/pong/usePongGameLoop', () => ({
  usePongGameLoop: vi.fn(),
}));

// No-op input — prevents event listener setup in jsdom
vi.mock('@/games/pong/usePongInput', () => ({
  usePongInput: vi.fn(),
}));

// eslint-disable-next-line import/order
import { PracticePongGame } from '@/practice/ui/PracticePongGame';

// ── Tests ──────────────────────────────────────────────────────────────────────

describe('PracticePongGame', () => {
  it('PPG.1 — renders without crashing (no WebSocket, no wallet)', () => {
    const onGameOver = vi.fn();
    render(<PracticePongGame onGameOver={onGameOver} />);
    expect(screen.getByTestId('pong-canvas')).toBeInTheDocument();
    expect(screen.getByTestId('forfeit-button')).toBeInTheDocument();
  });

  it('PPG.2 — calls onGameOver with loss after two-step forfeit confirmation', async () => {
    const onGameOver = vi.fn();
    render(<PracticePongGame onGameOver={onGameOver} />);

    // First click → arms confirm state (button text changes to "Confirmar rendición")
    fireEvent.click(screen.getByTestId('forfeit-button'));
    await waitFor(() => {
      expect(screen.getByText('Confirmar rendición')).toBeInTheDocument();
    });

    // Second click → commits forfeit → bot wins → outcome: loss
    fireEvent.click(screen.getByTestId('forfeit-button'));
    await waitFor(() => {
      expect(onGameOver).toHaveBeenCalledOnce();
    });
    expect(onGameOver).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'loss' }),
    );
  });

  it('PPG.3 — shows result badge after game over (forfeit path)', async () => {
    const onGameOver = vi.fn();
    render(<PracticePongGame onGameOver={onGameOver} />);

    fireEvent.click(screen.getByTestId('forfeit-button'));
    await waitFor(() => expect(screen.getByText('Confirmar rendición')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('forfeit-button'));

    await waitFor(() => {
      expect(screen.getByTestId('pong-result-badge')).toBeInTheDocument();
    });
  });
});
