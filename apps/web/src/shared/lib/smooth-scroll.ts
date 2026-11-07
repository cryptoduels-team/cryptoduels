/**
 * Scroll position changes are orientation, not decoration: a user who asks the OS
 * for less motion still gets where they asked to go, they just stop travelling
 * through a 600 ms animation they did not ask for.
 *
 * The previous implementation hand-rolled the journey with
 * `requestAnimationFrame` + a cubic ease. That is the anti-pattern the motion
 * guidance names: the browser already animates scrolling off the main thread
 * (private `behavior: 'smooth'`), and a rAF loop competes with it for frames.
 * Deleting it also deletes the only reason this module had a duration.
 */

/** Explicit override wins over the OS preference, in both directions. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia !== 'function') return false;

  const override = document.documentElement.dataset.reduceMotion;
  if (override === 'true') return true;
  if (override === 'false') return false;

  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}

export function smoothScrollToTop(): void {
  if (typeof window === 'undefined') return;
  if (window.scrollY === 0) return;
  window.scrollTo({ top: 0, behavior: scrollBehavior() });
}

export function smoothScrollToElement(id: string): void {
  if (typeof window === 'undefined') return;
  const target = document.getElementById(id);
  if (!target) return;

  const top = target.getBoundingClientRect().top + window.scrollY;
  window.scrollTo({ top, behavior: scrollBehavior() });
}
