/**
 * One answer to "does this user want less motion?", shared by scroll behaviour and
 * by the game animations.
 *
 * The OS preference is the default. A page can override it in either direction
 * with `data-reduce-motion` on `<html>`: `"true"` forces the reduced path on (the
 * explicit opt-out that already existed), `"false"` opts back in for a user whose
 * system setting is on but who wants the animations here anyway.
 *
 * The preference is *live*: `usePrefersReducedMotion` subscribes to the media
 * query with `useSyncExternalStore`, so a user who turns motion off while a five
 * second duel animation is running gets the reduced path immediately instead of
 * waiting for the next mount. A captured boolean would have been simpler and
 * wrong for exactly the person the feature exists for.
 */
import { useSyncExternalStore } from 'react';

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

/**
 * One MediaQueryList for the page. `getSnapshot` runs on every render, and asking
 * `matchMedia` for a fresh object each time allocates on a path that thousands of
 * concurrent duels walk constantly.
 */
let cachedQuery: MediaQueryList | null = null;
let cachedMatchMedia: typeof window.matchMedia | null = null;

function reduceQuery(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  // Keyed on the implementation, not just "have I run before": a replaced
  // matchMedia (a test, an embedded widget) must not inherit the old list.
  if (cachedQuery && cachedMatchMedia === window.matchMedia) return cachedQuery;
  cachedMatchMedia = window.matchMedia;
  cachedQuery = window.matchMedia(REDUCE_QUERY);
  return cachedQuery;
}

/** Explicit override wins over the OS preference, in both directions. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;

  const override = document.documentElement.dataset.reduceMotion;
  if (override === 'true') return true;
  if (override === 'false') return false;

  return reduceQuery()?.matches ?? false;
}

function subscribe(onStoreChange: () => void): () => void {
  const query = reduceQuery();
  if (!query) return () => {};

  query.addEventListener('change', onStoreChange);

  // The attribute is not a media query, so it needs its own observer; without it,
  // the override would only take effect on the next mount and the hook would be
  // lying about being live.
  const observer = new MutationObserver(onStoreChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-reduce-motion'],
  });

  return () => {
    query.removeEventListener('change', onStoreChange);
    observer.disconnect();
  };
}

/** Server and first client render agree: no motion preference is knowable there. */
const serverSnapshot = () => false;

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, prefersReducedMotion, serverSnapshot);
}
