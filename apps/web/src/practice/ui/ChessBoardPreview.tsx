/**
 * Chess board preview — decorative, static view for the practice mode.
 *
 * Frame 12: left panel shows a chess board as a preview, not a playable game.
 * - Purely visual (aria-hidden), no game logic, no state.
 * - Two highlighted squares suggest a piece position without inventing a game.
 *
 * This component is NOT connected to ChessBoard (which is interactive).
 * It is a simple grid of 64 squares with CSS gradients and two accent fills.
 */

/** Squares: 8×8 grid. Light = #2A2D30, Dark = #1D1F21. */
const LIGHT_SQUARE = 'var(--surface-elevated)';
const DARK_SQUARE = 'var(--background-surface)';

/** Highlight color: subtle orange-red on two squares. */
const HIGHLIGHT = 'var(--brand)';

interface ChessBoardPreviewProps {
  /** Game type badge, e.g. "AJEDREZ". Defaults to "AJEDREZ". */
  gameLabel?: string;
}

export function ChessBoardPreview({ gameLabel = 'AJEDREZ' }: ChessBoardPreviewProps) {
  /**
   * Determine square color by row and column.
   * Square (0, 0) = a8 = light square.
   */
  function squareColor(row: number, col: number): string {
    return (row + col) % 2 === 0 ? LIGHT_SQUARE : DARK_SQUARE;
  }

  /** Squares that get a highlight — simulate a simple piece position. */
  const highlightSquares = [
    { row: 3, col: 3 },
    { row: 4, col: 4 },
  ];

  function isHighlight(row: number, col: number): boolean {
    return highlightSquares.some((s) => s.row === row && s.col === col);
  }

  return (
    <div className="relative flex aspect-square w-full max-w-[240px] self-center rounded-lg border border-line/40 bg-black p-[3%]">
      {/* Board grid */}
      <div className="grid h-full w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-sm">
        {Array.from({ length: 64 }, (_, index) => {
          const row = Math.floor(index / 8);
          const col = index % 8;
          const isHighlightSq = isHighlight(row, col);
          const squareId = `${String.fromCharCode(97 + col)}${8 - row}`;
          return (
            <div
              key={squareId}
              className="flex items-center justify-center"
              style={{
                backgroundColor: isHighlightSq ? HIGHLIGHT : squareColor(row, col),
                opacity: isHighlightSq ? 0.25 : undefined,
              }}
            />
          );
        })}
      </div>

      {/* Game label — top-right corner of the board */}
      <span className="absolute right-3 top-3 font-display text-[8.5px] font-semibold uppercase tracking-[0.12em] text-brand/70">
        {gameLabel}
      </span>
    </div>
  );
}
