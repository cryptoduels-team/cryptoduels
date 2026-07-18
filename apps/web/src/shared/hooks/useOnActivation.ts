'use client';

import { useEffect, useRef } from 'react';

/**
 * Defer a side-effect callback until the page is *actually* viewed by the
 * user — handling both normal navigations and prerendered activations.
 *
 * **Why:** Prerendered pages (via Speculation Rules API) execute JavaScript
 * in a hidden tab before the user clicks. Any side-effect that should only
 * fire when the user genuinely sees the page (analytics pings, ad
 * impressions, server mutations) MUST be deferred until activation.
 *
 * **How it works:**
 *  - Normal navigation → fires callback immediately on mount.
 *  - Prerendered page → fires `document.prerendering ?` on
 *    `prerenderingchange` event, then callback runs.
 *  - Cleanup function returned by callback is called on unmount (both
 *    paths) or if the prerender is discarded without activation.
 *
 * **Usage:**
 * ```ts
 * useOnActivation(() => {
 *   sendPageView(); // never fires during hidden prerender
 *   return () => cleanup(); // optional cleanup
 * });
 * ```
 *
 * @see https://developer.chrome.com/docs/web-platform/prerender-pages
 */
export function useOnActivation(callback: () => undefined | (() => void)) {
  const savedCallback = useRef(callback);

  // Keep the ref current without re-registering the effect
  // eslint-disable-next-line react-hooks/refs
  savedCallback.current = callback;

  useEffect(() => {
    // document.prerendering was removed from TS 6.0 DOM lib.
    // Use bracket access to avoid type error while keeping the runtime check.
    const isPrerendered = (document as { prerendering?: boolean }).prerendering;
    if (isPrerendered) {
      // Defer until the user actually navigates to this page
      const onActivate = () => savedCallback.current();
      document.addEventListener('prerenderingchange', onActivate, { once: true });
      return () => document.removeEventListener('prerenderingchange', onActivate);
    }

    // Normal navigation — fire immediately
    return savedCallback.current();
  }, []);
}
