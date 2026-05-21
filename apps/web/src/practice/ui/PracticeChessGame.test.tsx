/**
 * PracticeChessGame tests — lightweight wrapper around chess.js + ChessBot.
 *
 * Mocks all heavy sub-components to keep tests fast and focused on:
 * - Mounts without crashing (no WebSocket, no wallet)
 * - Calls onGameOver when the player resigns
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock('@/games/chess/ChessBoard', () => ({
  ChessBoard: ({ onPieceDrop }: { onPieceDrop: (from: string, to: string) => boolean }) => (
    <div data-testid="chess-board">
      <button type="button" onClick={() => onPieceDrop('e2', 'e4')}>
        drop-piece
      </button>
    </div>
  ),
}));

vi.mock('@/games/chess/ClockRow', () => ({
  ClockRow: ({ label }: { label: string }) => (
    <div data-testid={`clock-${label.toLowerCase().replace(/\s+/g, '-')}`}>{label}</div>
  ),
}));

vi.mock('@/games/chess/ChessControls', () => ({
  ChessControls: ({
    onResign,
    confirmResign,
  }: {
    onResign: () => void;
    confirmResign: boolean;
  }) => (
    <div data-testid="chess-controls">
      <button type="button" onClick={onResign}>
        {confirmResign ? 'confirm-resign' : 'resign'}
      </button>
    </div>
  ),
}));

vi.mock('@/games/chess/ChessGameOverBadge', () => ({
  ChessGameOverBadge: ({ reason }: { reason: string }) => (
    <div data-testid="chess-game-over-badge">{reason}</div>
  ),
}));

vi.mock('@/games/chess/useChessTimer', () => ({
  useChessTimer: () => ({ whiteTimeMs: 60_000, blackTimeMs: 60_000, syncTime: vi.fn() }),
}));

// eslint-disable-next-line import/order
import { PracticeChessGame } from '@/practice/ui/PracticeChessGame';

// ── Tests ──────────────────────────────────────────────────────────────────────

describe('PracticeChessGame', () => {
  it('PCG.1 — renders without crashing (no WebSocket, no wallet)', () => {
    const onGameOver = vi.fn();
    render(<PracticeChessGame onGameOver={onGameOver} />);
    expect(screen.getByTestId('chess-board')).toBeInTheDocument();
    expect(screen.getByTestId('chess-controls')).toBeInTheDocument();
  });

  it('PCG.2 — calls onGameOver with loss when player resigns', async () => {
    const onGameOver = vi.fn();
    render(<PracticeChessGame onGameOver={onGameOver} />);

    // handleResign() calls endGame(opponentColor) directly — single click is enough
    fireEvent.click(screen.getByRole('button', { name: /resign/i }));

    await waitFor(() => {
      expect(onGameOver).toHaveBeenCalledOnce();
    });
    expect(onGameOver).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'loss' }),
    );
  });

  it('PCG.3 — rival label is "Máquina", not "Oponente"', () => {
    const onGameOver = vi.fn();
    render(<PracticeChessGame onGameOver={onGameOver} />);
    expect(screen.getByText('Máquina')).toBeInTheDocument();
    expect(screen.queryByText(/oponente/i)).not.toBeInTheDocument();
  });
});
