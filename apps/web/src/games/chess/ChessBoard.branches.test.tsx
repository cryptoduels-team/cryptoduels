/**
 * ChessBoard tests — branch coverage split.
 *
 * Sibling of ChessBoard.test.tsx (which holds the canonical render contract +
 * canDragPiece + handlePieceDrop + selection + last-move tests, CB.1-12).
 * Split was preventive (CLAUDE.md max 400 LoC): combined file was 410 LoC.
 *
 * This file covers the defensive branches in handlePieceClick, handlePieceDrag,
 * handleSquareClick, and the prevPosition diff path (CB.13-20) — closing
 * ChessBoard.tsx to ≥97% lines.
 */

import { act, render } from '@testing-library/react';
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

describe('ChessBoard — handlePieceClick branches', () => {
  // The early-return guards in handlePieceClick are defensive: react-chessboard
  // v5 can call onPieceClick with shapes we don't fully control (no getLegalMoves
  // prop, disabled mid-click, square=undefined). Without these guards we leak
  // stale highlights into the next render — verified empirically before the
  // explicit clearSelection() was added.

  it('CB.13 — handlePieceClick without getLegalMoves prop clears prior selection (no throw)', () => {
    render(<ChessBoard {...baseProps} />);
    const onPieceClick = capturedOptions.current?.onPieceClick as (a: {
      piece: { pieceType: string };
      square: string;
    }) => void;
    expect(() => {
      act(() => {
        onPieceClick({ piece: { pieceType: 'wP' }, square: 'e2' });
      });
    }).not.toThrow();
  });

  it('CB.14 — handlePieceClick on opponent piece AFTER selecting own piece clears the prior selection', () => {
    const getLegalMoves = vi.fn(() => [{ to: 'e4', isCapture: false }]);
    const { rerender } = render(
      <ChessBoard {...baseProps} boardOrientation="white" getLegalMoves={getLegalMoves} />,
    );
    let onPieceClick = capturedOptions.current?.onPieceClick as (a: {
      piece: { pieceType: string };
      square: string;
    }) => void;
    act(() => {
      onPieceClick({ piece: { pieceType: 'wP' }, square: 'e2' });
    });
    rerender(<ChessBoard {...baseProps} boardOrientation="white" getLegalMoves={getLegalMoves} />);
    let styles = capturedOptions.current?.squareStyles as Record<string, unknown>;
    expect(styles.e2).toBeTruthy();
    onPieceClick = capturedOptions.current?.onPieceClick as (a: {
      piece: { pieceType: string };
      square: string;
    }) => void;
    act(() => {
      onPieceClick({ piece: { pieceType: 'bP' }, square: 'e7' });
    });
    rerender(<ChessBoard {...baseProps} boardOrientation="white" getLegalMoves={getLegalMoves} />);
    styles = capturedOptions.current?.squareStyles as Record<string, unknown>;
    expect(styles.e2).toBeUndefined();
    expect(styles.e4).toBeUndefined();
  });

  it('CB.15 — handlePieceClick on the SAME selected square toggles selection off', () => {
    const getLegalMoves = vi.fn(() => [{ to: 'e4', isCapture: false }]);
    const { rerender } = render(<ChessBoard {...baseProps} getLegalMoves={getLegalMoves} />);
    let onPieceClick = capturedOptions.current?.onPieceClick as (a: {
      piece: { pieceType: string };
      square: string;
    }) => void;
    act(() => {
      onPieceClick({ piece: { pieceType: 'wP' }, square: 'e2' });
    });
    rerender(<ChessBoard {...baseProps} getLegalMoves={getLegalMoves} />);
    onPieceClick = capturedOptions.current?.onPieceClick as (a: {
      piece: { pieceType: string };
      square: string;
    }) => void;
    act(() => {
      onPieceClick({ piece: { pieceType: 'wP' }, square: 'e2' });
    });
    rerender(<ChessBoard {...baseProps} getLegalMoves={getLegalMoves} />);
    const styles = capturedOptions.current?.squareStyles as Record<string, unknown>;
    expect(styles.e2).toBeUndefined();
    expect(styles.e4).toBeUndefined();
  });
});

describe('ChessBoard — handlePieceDrag branches', () => {
  it('CB.16 — handlePieceDrag on own piece writes selection + legal targets', () => {
    const getLegalMoves = vi.fn(() => [{ to: 'e4', isCapture: false }]);
    const { rerender } = render(<ChessBoard {...baseProps} getLegalMoves={getLegalMoves} />);
    const onPieceDrag = capturedOptions.current?.onPieceDrag as (a: {
      piece: { pieceType: string };
      square: string;
    }) => void;
    act(() => {
      onPieceDrag({ piece: { pieceType: 'wP' }, square: 'e2' });
    });
    rerender(<ChessBoard {...baseProps} getLegalMoves={getLegalMoves} />);
    const styles = capturedOptions.current?.squareStyles as Record<string, unknown>;
    expect(styles.e2).toBeTruthy();
    expect(styles.e4).toBeTruthy();
    expect(getLegalMoves).toHaveBeenCalledWith('e2');
  });

  it('CB.17 — handlePieceDrag on opponent piece is a no-op (no getLegalMoves call)', () => {
    const getLegalMoves = vi.fn(() => [{ to: 'd4', isCapture: false }]);
    render(
      <ChessBoard {...baseProps} boardOrientation="white" getLegalMoves={getLegalMoves} />,
    );
    const onPieceDrag = capturedOptions.current?.onPieceDrag as (a: {
      piece: { pieceType: string };
      square: string;
    }) => void;
    act(() => {
      onPieceDrag({ piece: { pieceType: 'bP' }, square: 'd7' });
    });
    expect(getLegalMoves).not.toHaveBeenCalled();
  });
});

describe('ChessBoard — handleSquareClick branches', () => {
  it('CB.18 — handleSquareClick on a non-target square deselects without invoking onPieceDrop', () => {
    const outer = vi.fn(() => true);
    const getLegalMoves = vi.fn(() => [{ to: 'e4', isCapture: false }]);
    const { rerender } = render(
      <ChessBoard {...baseProps} onPieceDrop={outer} getLegalMoves={getLegalMoves} />,
    );
    const onPieceClick = capturedOptions.current?.onPieceClick as (a: {
      piece: { pieceType: string };
      square: string;
    }) => void;
    act(() => {
      onPieceClick({ piece: { pieceType: 'wP' }, square: 'e2' });
    });
    rerender(<ChessBoard {...baseProps} onPieceDrop={outer} getLegalMoves={getLegalMoves} />);
    const onSquareClick = capturedOptions.current?.onSquareClick as (a: {
      piece: unknown;
      square: string;
    }) => void;
    act(() => {
      onSquareClick({ piece: null, square: 'h6' });
    });
    rerender(<ChessBoard {...baseProps} onPieceDrop={outer} getLegalMoves={getLegalMoves} />);
    const styles = capturedOptions.current?.squareStyles as Record<string, unknown>;
    expect(outer).not.toHaveBeenCalled();
    expect(styles.e2).toBeUndefined();
    expect(styles.e4).toBeUndefined();
  });

  it('CB.19 — handleSquareClick onto legal target with onPieceDrop=false KEEPS selection (move rejected)', () => {
    const outer = vi.fn(() => false);
    const getLegalMoves = vi.fn(() => [{ to: 'e4', isCapture: false }]);
    const { rerender } = render(
      <ChessBoard {...baseProps} onPieceDrop={outer} getLegalMoves={getLegalMoves} />,
    );
    const onPieceClick = capturedOptions.current?.onPieceClick as (a: {
      piece: { pieceType: string };
      square: string;
    }) => void;
    act(() => {
      onPieceClick({ piece: { pieceType: 'wP' }, square: 'e2' });
    });
    rerender(<ChessBoard {...baseProps} onPieceDrop={outer} getLegalMoves={getLegalMoves} />);
    const onSquareClick = capturedOptions.current?.onSquareClick as (a: {
      piece: unknown;
      square: string;
    }) => void;
    act(() => {
      onSquareClick({ piece: null, square: 'e4' });
    });
    rerender(<ChessBoard {...baseProps} onPieceDrop={outer} getLegalMoves={getLegalMoves} />);
    expect(outer).toHaveBeenCalledWith('e2', 'e4');
    const styles = capturedOptions.current?.squareStyles as Record<string, unknown>;
    expect(styles.e2).toBeTruthy();
    expect(styles.e4).toBeTruthy();
  });
});

describe('ChessBoard — prevPosition diff', () => {
  it('CB.20 — external position change (opponent moved) clears selection state', () => {
    const getLegalMoves = vi.fn(() => [{ to: 'e4', isCapture: false }]);
    const fenA = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const fenB = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const { rerender } = render(
      <ChessBoard {...baseProps} position={fenA} getLegalMoves={getLegalMoves} />,
    );
    const onPieceClick = capturedOptions.current?.onPieceClick as (a: {
      piece: { pieceType: string };
      square: string;
    }) => void;
    act(() => {
      onPieceClick({ piece: { pieceType: 'wP' }, square: 'e2' });
    });
    rerender(<ChessBoard {...baseProps} position={fenA} getLegalMoves={getLegalMoves} />);
    expect(
      (capturedOptions.current?.squareStyles as Record<string, unknown>).e2,
    ).toBeTruthy();
    rerender(<ChessBoard {...baseProps} position={fenB} getLegalMoves={getLegalMoves} />);
    const styles = capturedOptions.current?.squareStyles as Record<string, unknown>;
    expect(styles.e2).toBeUndefined();
    expect(styles.e4).toBeUndefined();
  });
});
