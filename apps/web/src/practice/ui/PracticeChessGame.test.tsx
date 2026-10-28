/**
 * PracticeChessGame tests — lightweight wrapper around chess.js + ChessBot.
 *
 * Mocks all heavy sub-components to keep tests fast and focused on:
 * - Mounts without crashing (no WebSocket, no wallet)
 * - Renders no voluntary resign control
 */

import { render, screen } from '@testing-library/react';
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
  ChessControls: () => <div data-testid="chess-controls" />,
}));

vi.mock('@/games/chess/ChessGameOverBadge', () => ({
  ChessGameOverBadge: ({ reason }: { reason: string }) => (
    <div data-testid="chess-game-over-badge">{reason}</div>
  ),
}));

vi.mock('@/games/chess/useChessTimer', () => ({
  useChessTimer: () => ({ whiteTimeMs: 60_000, blackTimeMs: 60_000, syncTime: vi.fn() }),
}));

import { PracticeChessGame } from '@/practice/ui/PracticeChessGame';

// ── Tests ──────────────────────────────────────────────────────────────────────

describe('PracticeChessGame', () => {
  it('PCG.1 — renders without crashing (no WebSocket, no wallet)', () => {
    const onGameOver = vi.fn();
    render(<PracticeChessGame onGameOver={onGameOver} />);
    expect(screen.getByTestId('chess-board')).toBeInTheDocument();
    expect(screen.getByTestId('chess-controls')).toBeInTheDocument();
  });

  it('PCG.2 — no voluntary resign control is rendered', () => {
    const onGameOver = vi.fn();
    render(<PracticeChessGame onGameOver={onGameOver} />);

    expect(screen.queryByRole('button', { name: /resign|rendirse/i })).toBeNull();
    expect(onGameOver).not.toHaveBeenCalled();
  });

  it('PCG.3 — rival label is "Máquina", not "Oponente"', () => {
    const onGameOver = vi.fn();
    render(<PracticeChessGame onGameOver={onGameOver} />);
    expect(screen.getByText('Máquina')).toBeInTheDocument();
    expect(screen.queryByText(/oponente/i)).not.toBeInTheDocument();
  });
});
