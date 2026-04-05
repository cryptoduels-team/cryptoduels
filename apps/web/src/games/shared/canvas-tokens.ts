/**
 * Read CSS custom properties for Canvas 2D rendering.
 *
 * Canvas API requires string hex/rgb values — it cannot read CSS variables
 * directly. This utility reads them once from the DOM via getComputedStyle,
 * producing zero per-frame overhead.
 *
 * Call once at canvas initialization, NOT per frame.
 */

export interface CanvasTokens {
  background: string;
  backgroundSubtle: string;
  surfaceElevated: string;
  foreground: string;
  accent: string;
  danger: string;
  textDimmed: string;
  textSecondary: string;
  borderSubtle: string;
  chessSquareLight: string;
  chessSquareDark: string;
}

export function getCanvasTokens(): CanvasTokens {
  const s = getComputedStyle(document.documentElement);
  const v = (name: string) => s.getPropertyValue(name).trim() || '#000';
  return {
    background: v('--background'),
    backgroundSubtle: v('--background-subtle'),
    surfaceElevated: v('--surface-elevated'),
    foreground: v('--foreground'),
    accent: v('--accent'),
    danger: v('--danger'),
    textDimmed: v('--text-dimmed'),
    textSecondary: v('--text-secondary'),
    borderSubtle: v('--border-subtle'),
    chessSquareLight: v('--chess-square-light'),
    chessSquareDark: v('--chess-square-dark'),
  };
}
