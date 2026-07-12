/**
 * ChessBoard tests — wrapper around react-chessboard with selection state +
 * legal-move indicators + previous-render position diff.
 *
 * Strategy: mock react-chessboard to expose the options object via a
 * data-options attribute (JSON-serialized) AND a ref bridge so tests can
 * invoke option callbacks (canDragPiece, onPieceClick, onSquareClick,
 * onPieceDrop). This lets us drive the internal state machine without a
 * real DOM-level chessboard.
 */

import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { tokensSpy, capturedOptions } = vi.hoisted(() => ({
  tokensSpy: vi.fn(),
  capturedOptions: {
    current: null as Record<string, unknown> | null,
  },
}));

vi.mock('@/games/shared/canvas-tokens', () => ({
  getCanvasTokens: tokensSpy,
}));

vi.mock('react-chessboard', () => ({
  Chessboard: ({ options }: { options: Record<string, unknown> }) => {
    capturedOptions.current = options;
    return <div data-testid="chessboard-stub" data-position={options.position as string} />;
  },
}));

// eslint-disable-next-line import/order
import { ChessBoard } from '@/games/chess/ChessBoard';

const baseProps = {
  position: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  onPieceDrop: vi.fn(() => true),
  boardOrientation: 'white' as const,
};

beforeEach(() => {
  capturedOptions.current = null;
  tokensSpy.mockReturnValue({
    backgroundElevated: '#27272a',
    backgroundSurface: '#18181b',
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ChessBoard — render contract', () => {
  it('CB.1 — renders role="application" with aria-label "Tablero de ajedrez"', () => {
    render(<ChessBoard {...baseProps} />);
    expect(
      screen.getByRole('application', { name: 'Tablero de ajedrez' }),
    ).toBeInTheDocument();
  });

  it('CB.2 — passes position + boardOrientation through to Chessboard options', () => {
    render(<ChessBoard {...baseProps} />);
    expect(capturedOptions.current).toBeTruthy();
    expect(capturedOptions.current?.position).toBe(baseProps.position);
    expect(capturedOptions.current?.boardOrientation).toBe('white');
  });

  it('CB.3 — disabled prop wires allowDragging=false', () => {
    render(<ChessBoard {...baseProps} disabled />);
    expect(capturedOptions.current?.allowDragging).toBe(false);
  });
});

describe('ChessBoard — canDragPiece', () => {
  it('CB.4 — returns true for own color piece', () => {
    render(<ChessBoard {...baseProps} boardOrientation="white" />);
    const canDrag = capturedOptions.current?.canDragPiece as (a: {
      piece: { pieceType: string };
    }) => boolean;
    expect(canDrag({ piece: { pieceType: 'wP' } })).toBe(true);
  });

  it('CB.5 — returns false for opponent color piece', () => {
    render(<ChessBoard {...baseProps} boardOrientation="white" />);
    const canDrag = capturedOptions.current?.canDragPiece as (a: {
      piece: { pieceType: string };
    }) => boolean;
    expect(canDrag({ piece: { pieceType: 'bP' } })).toBe(false);
  });

  it('CB.6 — disabled=true returns false even for own color', () => {
    render(<ChessBoard {...baseProps} disabled />);
    const canDrag = capturedOptions.current?.canDragPiece as (a: {
      piece: { pieceType: string };
    }) => boolean;
    expect(canDrag({ piece: { pieceType: 'wP' } })).toBe(false);
  });
});

describe('ChessBoard — handlePieceDrop', () => {
  it('CB.7 — null targetSquare returns false without invoking outer handler', () => {
    const outer = vi.fn();
    render(<ChessBoard {...baseProps} onPieceDrop={outer} />);
    const drop = capturedOptions.current?.onPieceDrop as (a: {
      sourceSquare: string;
      targetSquare: string | null;
    }) => boolean;
    const result = drop({ sourceSquare: 'e2', targetSquare: null });
    expect(result).toBe(false);
    expect(outer).not.toHaveBeenCalled();
  });

  it('CB.8 — valid drop delegates to outer onPieceDrop and forwards its return', () => {
    const outer = vi.fn(() => true);
    render(<ChessBoard {...baseProps} onPieceDrop={outer} />);
    const drop = capturedOptions.current?.onPieceDrop as (a: {
      sourceSquare: string;
      targetSquare: string;
    }) => boolean;
    act(() => {
      const r = drop({ sourceSquare: 'e2', targetSquare: 'e4' });
      expect(r).toBe(true);
    });
    expect(outer).toHaveBeenCalledWith('e2', 'e4');
  });
});

describe('ChessBoard — selection state', () => {
  it('CB.9 — handlePieceClick on own piece sets selectedSquare + populates legal targets', () => {
    const getLegalMoves = vi.fn(() => [{ to: 'e4', isCapture: false }]);
    const { rerender } = render(
      <ChessBoard {...baseProps} getLegalMoves={getLegalMoves} />,
    );
    const onPieceClick = capturedOptions.current?.onPieceClick as (a: {
      piece: { pieceType: string };
      square: string;
    }) => void;
    act(() => {
      onPieceClick({ piece: { pieceType: 'wP' }, square: 'e2' });
    });
    // Force the wrapper to re-render so capturedOptions reflects the new squareStyles.
    rerender(<ChessBoard {...baseProps} getLegalMoves={getLegalMoves} />);
    const styles = capturedOptions.current?.squareStyles as Record<string, unknown>;
    expect(styles.e2).toBeTruthy();
    expect(styles.e4).toBeTruthy();
    expect(getLegalMoves).toHaveBeenCalledWith('e2');
  });

  it('CB.10 — handlePieceClick on opponent piece clears selection (no getLegalMoves call)', () => {
    const getLegalMoves = vi.fn(() => [{ to: 'd4', isCapture: false }]);
    render(
      <ChessBoard {...baseProps} boardOrientation="white" getLegalMoves={getLegalMoves} />,
    );
    const onPieceClick = capturedOptions.current?.onPieceClick as (a: {
      piece: { pieceType: string };
      square: string;
    }) => void;
    act(() => {
      onPieceClick({ piece: { pieceType: 'bP' }, square: 'e7' });
    });
    expect(getLegalMoves).not.toHaveBeenCalled();
  });

  it('CB.11 — handleSquareClick on a legal target triggers move via outer onPieceDrop', () => {
    const outer = vi.fn(() => true);
    const getLegalMoves = vi.fn(() => [{ to: 'e4', isCapture: false }]);
    render(
      <ChessBoard
        {...baseProps}
        onPieceDrop={outer}
        getLegalMoves={getLegalMoves}
      />,
    );
    // Step 1: click piece to select.
    const onPieceClick = capturedOptions.current?.onPieceClick as (a: {
      piece: { pieceType: string };
      square: string;
    }) => void;
    act(() => {
      onPieceClick({ piece: { pieceType: 'wP' }, square: 'e2' });
    });
    // Step 2: click target square.
    const onSquareClick = capturedOptions.current?.onSquareClick as (a: {
      piece: unknown;
      square: string;
    }) => void;
    act(() => {
      onSquareClick({ piece: null, square: 'e4' });
    });
    expect(outer).toHaveBeenCalledWith('e2', 'e4');
  });
});

describe('ChessBoard — last move highlight', () => {
  it('CB.12 — lastMove paints both from + to squares in squareStyles', () => {
    render(
      <ChessBoard {...baseProps} lastMove={{ from: 'e2', to: 'e4' }} />,
    );
    const styles = capturedOptions.current?.squareStyles as Record<string, unknown>;
    expect(styles.e2).toBeTruthy();
    expect(styles.e4).toBeTruthy();
  });
});

// CB.13-20 branch tests (handlePieceClick early returns, handlePieceDrag,
// handleSquareClick, prevPosition diff) live in ChessBoard.branches.test.tsx.
// Split was preventive: combined file was 410 LoC > AGENTS.md 400 LoC limit.
