/**
 * Brand colors as hex literals — single source of truth for runtimes where
 * CSS custom properties from `app/tokens/base.css` are NOT available:
 *
 * 1. `next/og` ImageResponse (Edge runtime, Satori) — no className/Tailwind/var()
 * 2. `app/global-error.tsx` (root error boundary) — replaces <html>/<body>;
 *    bundle CSS may not be present when the boundary fires
 * 3. `next/metadata` `viewport.themeColor` — accepts only literal hex strings
 *
 * MUST mirror the corresponding CSS custom properties in `app/tokens/base.css`.
 * When changing a brand color, update both files together (search the hex
 * across `app/tokens/base.css` to find every mirror).
 */

/** Mirror of `--background` (root background, dark surface). */
export const BRAND_DARK = '#0a0a0a';

/** Mirror of `--accent` (emerald — wins, success, positive). */
export const BRAND_ACCENT = '#10b981';

/** Light foreground for text on dark backgrounds (error-boundary primary). */
export const BRAND_FG_PRIMARY = '#e5e5e5';

/** Muted foreground for secondary text (error-boundary secondary). */
export const BRAND_FG_MUTED = '#a1a1aa';

/** Dimmed foreground for metadata text (error-boundary digest). */
export const BRAND_FG_DIMMED = '#71717a';

/** Accent variant used by the error-boundary retry button. */
export const BRAND_ACCENT_ALT = '#6d28d9';

/** White used for high-contrast text on accent backgrounds. */
export const BRAND_WHITE = '#ffffff';
