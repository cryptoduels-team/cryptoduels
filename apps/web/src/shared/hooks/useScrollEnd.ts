import { useEffect, useRef } from 'react';

/**
 * Fires callback when scrolling ends on the target element (or window).
 * Uses native `scrollend` event (Baseline 2023, all modern browsers).
 *
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Document/scrollend_event
 */
export function useScrollEnd(
  callback: () => void,
  target?: React.RefObject<HTMLElement | null>,
): void {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    const el = target?.current ?? window;
    const handler = () => callbackRef.current();
    el.addEventListener('scrollend', handler, { passive: true });
    return () => el.removeEventListener('scrollend', handler);
  }, [target]);
}
