/**
 * Brand colors as hex literals — used by runtimes where CSS custom properties
 * from `app/tokens/base.css` are NOT available:
 *
 * 1. `next/og` ImageResponse (Edge runtime, Satori) — no className/Tailwind/var()
 * 2. `app/global-error.tsx` (root error boundary) — replaces <html>/<body>;
 *    bundle CSS may not be present when the boundary fires
 * 3. `next/metadata` `viewport.themeColor` — accepts only literal hex strings
 *
 * There are TWO kinds of constants here, with different contracts:
 *
 * ### A. Strict mirrors of `app/tokens/base.css`
 *
 * - `BRAND_DARK`     mirrors `--background`     (`#0a0a0a`)
 * - `BRAND_ACCENT`   mirrors `--accent`         (`#10b981`)
 * - `BRAND_WHITE`    mirrors `--accent-foreground` (`#ffffff`)
 *
 * When the source token changes, update the mirror here. Both files must
 * stay in lockstep; the rest of the app reads the CSS custom property, and
 * the runtimes listed above read the literal here.
 *
 * ### B. Error-boundary fallback palette (intentionally independent)
 *
 * - `BRAND_FG_PRIMARY` (`#e5e5e5`)
 * - `BRAND_FG_MUTED`   (`#a1a1aa`)
 * - `BRAND_FG_DIMMED`  (`#71717a`)
 * - `BRAND_ACCENT_ALT` (`#6d28d9`)
 *
 * These do NOT mirror any token. They form a self-contained palette for
 * `global-error.tsx`, whose whole reason for being is to render correctly
 * when the design-token pipeline itself may have crashed. Keeping these
 * decoupled from `tokens/base.css` is intentional — if the boundary used
 * `--text-primary` and the bundle that defines it failed, the fallback
 * would silently disappear. Adjust freely without touching base.css.
 */

/** Mirror of `--background` (root background, dark surface). */
export const BRAND_DARK = '#0a0a0a';

/** Mirror of `--accent` (emerald — wins, success, positive). */
export const BRAND_ACCENT = '#10b981';

/** Mirror of `--accent-foreground` (white text on accent surfaces). */
export const BRAND_WHITE = '#ffffff';

/** Error-boundary primary text — independent palette (see file docstring). */
export const BRAND_FG_PRIMARY = '#e5e5e5';

/** Error-boundary muted text — independent palette. */
export const BRAND_FG_MUTED = '#a1a1aa';

/** Error-boundary dimmed text (e.g. error digest) — independent palette. */
export const BRAND_FG_DIMMED = '#71717a';

/** Error-boundary retry-button accent — independent palette. */
export const BRAND_ACCENT_ALT = '#6d28d9';
