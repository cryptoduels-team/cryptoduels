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

/** Explicit override wins over the OS preference, in both directions. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia !== 'function') return false;

  const override = document.documentElement.dataset.reduceMotion;
  if (override === 'true') return true;
  if (override === 'false') return false;

  return window.matchMedia(REDUCE_QUERY).matches;
}

function subscribe(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }

  const query = window.matchMedia(REDUCE_QUERY);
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
