'use client';

import { m } from 'motion/react';
import { useRef, useState } from 'react';
import type { PieceDropHandlerArgs, PieceHandlerArgs } from 'react-chessboard';
import { Chessboard } from 'react-chessboard';
import { type CanvasTokens, getCanvasTokens } from '@/games/shared/canvas-tokens';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { motionDurationS, motionEase } from '@/shared/lib/motion-tokens';

/* ---------------------------------------------------------------------------
 * CryptoDuels dark theme for react-chessboard v5.
 *
 * react-chessboard requires inline style values — it does not resolve CSS
 * custom properties. Square colors are read from design tokens at mount time
 * via getCanvasTokens(). Accent overlays still use rgba() with hardcoded RGB
 * channels because extracting channels from a computed color string requires
 * parsing that is not worth the complexity.
 * --------------------------------------------------------------------------- */
/** First-paint fallback square colors (dark theme) used before getCanvasTokens()
 *  resolves the CSS custom properties post-mount. react-chessboard needs literal
 *  inline values and cannot read CSS vars. rgb() form per the file's color convention. */
const FALLBACK_LIGHT_SQUARE = 'rgb(39, 39, 42)'; // = --background-elevated dark default
const FALLBACK_DARK_SQUARE = 'rgb(24, 24, 27)'; // = --background-surface dark default

/** Selected/move-from square highlight — maps to var(--accent) at 25% opacity */
const SELECTED_SQUARE_STYLE = { backgroundColor: 'rgba(167, 139, 250, 0.25)' };
/** Legal move target highlight — maps to var(--accent) at 12% opacity */
const LEGAL_MOVE_STYLE = { backgroundColor: 'rgba(167, 139, 250, 0.12)' };

/** Dot style for legal move targets on empty squares */
const LEGAL_DOT_STYLE = {
  background: 'radial-gradient(circle, rgba(167, 139, 250, 0.4) 24%, transparent 24%)',
};
/** Ring style for capture targets (square occupied by enemy piece) */
const LEGAL_CAPTURE_STYLE = {
  background:
    'radial-gradient(circle, transparent 54%, rgba(167, 139, 250, 0.4) 54%, rgba(167, 139, 250, 0.4) 68%, transparent 68%)',
};

interface LegalMove {
  to: string;
  isCapture: boolean;
}

interface ChessBoardProps {
  /** Current board position in FEN notation */
  position: string;
  /** Called when a piece is dropped. Return true if the move is legal. */
  onPieceDrop: (sourceSquare: string, targetSquare: string) => boolean;
  /** Which color is at the bottom of the board */
  boardOrientation: 'white' | 'black';
  /** When true, pieces cannot be dragged */
  disabled?: boolean;
  /** Optional: highlight the last move (from → to) */
  lastMove?: { from: string; to: string } | null;
  /** Returns legal moves for a given square — used for move indicators */
  getLegalMoves?: (square: string) => LegalMove[];
}

/**
 * Wrapper around react-chessboard v5 with CryptoDuels dark theme.
 *
 * Responsibilities:
 * - Applies dark square colors matching the platform palette
 * - Restricts dragging to the player's own pieces
 * - Highlights the last move for visual continuity
 * - Responsive board sizing via CSS (the library auto-sizes to container)
 */
export function ChessBoard({
  position,
  onPieceDrop,
  boardOrientation,
  disabled = false,
  lastMove = null,
  getLegalMoves,
  // react-doctor-disable-next-line react-doctor/prefer-useReducer -- 5 independent visual-state slices (containerWidth, selectedSquare, legalMoves, hoveredSquare, isDragging); each has a distinct lifecycle; useReducer would entangle unrelated state with no correctness benefit
}: ChessBoardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(400);
  // FP: read in getSquareStyles() then passed to <Chessboard squareStyles>. useRef would freeze the highlight.
  // react-doctor-disable-next-line react-doctor/rerender-state-only-in-handlers
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  // FP: read in getSquareStyles() — drives legal-move dot/ring overlays in JSX. useRef breaks indicators.
  // react-doctor-disable-next-line react-doctor/rerender-state-only-in-handlers
  const [legalTargets, setLegalTargets] = useState<LegalMove[]>([]);

  // Reset move indicators when position changes externally (opponent moved).
  // Pattern: "store information from previous renders" — React canonical, no
  // commit happens unless the comparison fails. Replaces a useEffect+setState
  // dance which caused two renders per opponent move.
  // https://react.dev/reference/react/useState#storing-information-from-previous-renders
  // FP: canonical previous-render pattern requires useState (ref/derived both break the comparison cycle).
  // react-doctor-disable-next-line react-doctor/rerender-state-only-in-handlers,react-doctor/no-derived-useState
  const [prevPosition, setPrevPosition] = useState(position);
  if (position !== prevPosition) {
    setPrevPosition(position);
    setSelectedSquare(null);
    setLegalTargets([]);
  }

  // Read design tokens once on mount — react-chessboard needs inline hex/rgb values.
  // useState so the value is state (not a render-time ref read): null on first paint
  // (fallback used), then setTokens triggers one re-render with the real values.
  const [tokens, setTokens] = useState<CanvasTokens | null>(null);
  useMountEffect(() => {
    setTokens(getCanvasTokens());
  });

  // Clamp board width to [280, 440] — react-chessboard needs a numeric maxWidth
  // and the container's responsive max may exceed 440 on wide viewports.
  useMountEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver((entries: ResizeObserverEntry[]) => {
      for (const entry of entries) {
        setContainerWidth(Math.min(440, Math.max(280, entry.contentRect.width)));
      }
    });

    observer.observe(container);
    return () => observer.disconnect();
  });

  /**
   * Only allow dragging pieces that belong to the player's color.
   * v5 PieceHandlerArgs: { isSparePiece, piece: { pieceType }, square }
   * pieceType format: "wP", "bK", etc.
   */
  function canDragPiece({ piece }: PieceHandlerArgs): boolean {
    if (disabled) return false;
    const pieceColor = piece.pieceType[0] === 'w' ? 'white' : 'black';
    return pieceColor === boardOrientation;
  }

  function clearSelection() {
    if (selectedSquare !== null) setSelectedSquare(null);
    if (legalTargets.length > 0) setLegalTargets([]);
  }

  /**
   * Show legal move indicators when a piece is clicked or dragged.
   * v5 API: onPieceClick (click), onPieceDrag (during drag), onSquareClick (deselect).
   *
   * Early returns clear any previous selection to avoid "ghost" highlights
   * lingering on squares no longer relevant to the current piece — e.g.
   * clicking an enemy piece after having a friendly piece selected. The
   * react-chessboard v5 event chain (`onPieceClick` → `onSquareClick`) used
   * to rescue these cases implicitly; explicit cleanup hardens against
   * future event-ordering changes in the library.
   */
  function handlePieceClick({ piece, square }: PieceHandlerArgs) {
    if (!getLegalMoves || disabled || !square) {
      clearSelection();
      return;
    }
    const pieceColor = piece.pieceType[0] === 'w' ? 'white' : 'black';
    if (pieceColor !== boardOrientation) {
      clearSelection();
      return;
    }

    // Toggle: clicking same piece deselects, different piece selects
    if (selectedSquare === square) {
      setSelectedSquare(null);
      setLegalTargets([]);
    } else {
      setSelectedSquare(square);
      setLegalTargets(getLegalMoves(square));
    }
  }

  function handleSquareClick({ square }: { piece: unknown; square: string }) {
    // If a piece is selected and user clicks a legal target, try to move
    if (selectedSquare && legalTargets.some((m) => m.to === square)) {
      const success = onPieceDrop(selectedSquare, square);
      if (success) {
        setSelectedSquare(null);
        setLegalTargets([]);
      }
      return;
    }
    // Otherwise deselect
    setSelectedSquare(null);
    setLegalTargets([]);
  }

  /**
   * Also show indicators during drag (v5 fires onPieceDrag continuously).
   */
  function handlePieceDrag({ piece, square }: PieceHandlerArgs) {
    if (!getLegalMoves || disabled || !square) return;
    const pieceColor = piece.pieceType[0] === 'w' ? 'white' : 'black';
    if (pieceColor !== boardOrientation) return;
    if (selectedSquare !== square) {
      setSelectedSquare(square);
      setLegalTargets(getLegalMoves(square));
    }
  }

  /**
   * Build custom square styles: last-move highlight + legal move indicators.
   */
  function getSquareStyles(): Record<string, React.CSSProperties> {
    const styles: Record<string, React.CSSProperties> = {};

    // Last move highlight
    if (lastMove) {
      styles[lastMove.from] = SELECTED_SQUARE_STYLE;
      styles[lastMove.to] = LEGAL_MOVE_STYLE;
    }

    // Selected piece highlight
    if (selectedSquare) {
      styles[selectedSquare] = SELECTED_SQUARE_STYLE;
    }

    // Legal move indicators (dots for empty, rings for captures)
    for (const move of legalTargets) {
      styles[move.to] = move.isCapture ? LEGAL_CAPTURE_STYLE : LEGAL_DOT_STYLE;
    }

    return styles;
  }

  /**
   * v5 onPieceDrop receives an object: { piece, sourceSquare, targetSquare }
   */
  function handlePieceDrop({ sourceSquare, targetSquare }: PieceDropHandlerArgs): boolean {
    if (!targetSquare) return false;
    // Clear indicators after drop
    setSelectedSquare(null);
    setLegalTargets([]);
    return onPieceDrop(sourceSquare, targetSquare);
  }

  return (
    <m.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: motionDurationS.enter, ease: motionEase.out }}
      ref={containerRef}
      className="w-full max-w-[440px]"
      style={{ aspectRatio: '1 / 1', maxWidth: `${containerWidth}px` }}
      aria-label="Tablero de ajedrez"
      role="application"
    >
      <Chessboard
        options={{
          id: 'cryptoduels-chess',
          position,
          boardOrientation,
          animationDurationInMs: 150,
          allowDragging: !disabled,
          canDragPiece,
          onPieceClick: handlePieceClick,
          onPieceDrag: handlePieceDrag,
          onSquareClick: handleSquareClick,
          onPieceDrop: handlePieceDrop,
          lightSquareStyle: {
            backgroundColor: tokens?.backgroundElevated ?? FALLBACK_LIGHT_SQUARE,
          },
          darkSquareStyle: { backgroundColor: tokens?.backgroundSurface ?? FALLBACK_DARK_SQUARE },
          squareStyles: getSquareStyles(),
          boardStyle: {
            borderRadius: '8px',
            boxShadow: '0 4px 24px rgba(0, 0, 0, 0.4)',
          },
        }}
      />
    </m.div>
  );
}
