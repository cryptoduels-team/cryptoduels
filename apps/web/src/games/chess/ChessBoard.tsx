'use client';

import { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Chessboard } from 'react-chessboard';
import type { PieceHandlerArgs, PieceDropHandlerArgs } from 'react-chessboard';

/* ---------------------------------------------------------------------------
 * CryptoDuels dark theme for react-chessboard v5.
 *
 * react-chessboard requires hex values — it does not resolve CSS custom
 * properties. These hex values correspond to our design tokens:
 *
 *   --surface-elevated  →  #1e1e24  (light squares)
 *   --background-subtle →  #131316  (dark squares)
 *   --accent            →  #a78bfa  (selected square highlight)
 * --------------------------------------------------------------------------- */

/** Light square — maps to var(--surface-elevated) */
const LIGHT_SQUARE_HEX = '#1e1e24';
/** Dark square — maps to var(--background-subtle) */
const DARK_SQUARE_HEX = '#131316';
/** Selected/move-from square highlight — maps to var(--accent) at 25% opacity */
const SELECTED_SQUARE_STYLE = { backgroundColor: 'rgba(167, 139, 250, 0.25)' };
/** Legal move target highlight — maps to var(--accent) at 12% opacity */
const LEGAL_MOVE_STYLE = { backgroundColor: 'rgba(167, 139, 250, 0.12)' };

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
}: ChessBoardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(400);

  // Track container width for any external consumers; the board itself
  // fills its container via CSS, but we keep this for potential future use.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const width = entry.contentRect.width;
        setContainerWidth(Math.min(440, Math.max(280, width)));
      }
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, []);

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

  /**
   * Build custom square styles for last-move highlight.
   */
  function getSquareStyles(): Record<string, React.CSSProperties> {
    const styles: Record<string, React.CSSProperties> = {};

    if (lastMove) {
      styles[lastMove.from] = SELECTED_SQUARE_STYLE;
      styles[lastMove.to] = LEGAL_MOVE_STYLE;
    }

    return styles;
  }

  /**
   * v5 onPieceDrop receives an object: { piece, sourceSquare, targetSquare }
   */
  function handlePieceDrop({ sourceSquare, targetSquare }: PieceDropHandlerArgs): boolean {
    if (!targetSquare) return false;
    return onPieceDrop(sourceSquare, targetSquare);
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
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
          onPieceDrop: handlePieceDrop,
          lightSquareStyle: { backgroundColor: LIGHT_SQUARE_HEX },
          darkSquareStyle: { backgroundColor: DARK_SQUARE_HEX },
          squareStyles: getSquareStyles(),
          boardStyle: {
            borderRadius: '8px',
            boxShadow: '0 4px 24px rgba(0, 0, 0, 0.4)',
          },
        }}
      />
    </motion.div>
  );
}
