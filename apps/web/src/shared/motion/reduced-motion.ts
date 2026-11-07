/**
 * One answer to "does this user want less motion?", shared by scroll behaviour and
 * by the game animations.
 *
 * The OS preference is the default. A page can override it in either direction
 * with `data-reduce-motion` on `<html>`: `"true"` forces the reduced path on (the
 * explicit opt-out that already existed), `"false"` opts back in for a user whose
 * system setting is on but who wants the animations here anyway.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia !== 'function') return false;

  const override = document.documentElement.dataset.reduceMotion;
  if (override === 'true') return true;
  if (override === 'false') return false;

  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
