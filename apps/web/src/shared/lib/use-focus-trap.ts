/** use-focus-trap.ts — focus trap hook for keyboard accessibility (WCAG 2.2).
 *
 *  Traps Tab/Shift+Tab within a container element, cycling focus between
 *  first and last focusable elements. Restores focus to the previously
 *  focused element on unmount.
 *
 *  @example
 *    const ref = useFocusTrap();
 *    return <div ref={ref}>...modal content...</div>;
 */

import { useCallback, useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]:not([disabled])',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'textarea:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(', ');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  );
}

export function useFocusTrap(): (node: HTMLElement | null) => void {
  const containerRef = useRef<HTMLElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    const container = containerRef.current;
    if (!container) return;

    const focusable = getFocusableElements(container);
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (event.shiftKey) {
      if (active === first || !container.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else {
      if (active === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }, []);

  const setRef = useCallback((node: HTMLElement | null) => {
    if (node === null) {
      if (containerRef.current) {
        document.removeEventListener('keydown', handleKeyDown);
        const prev = previousFocusRef.current;
        if (prev && document.contains(prev)) {
          prev.focus();
        }
        containerRef.current = null;
      }
      return;
    }

    containerRef.current = node;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const focusable = getFocusableElements(node);
    if (focusable.length > 0) {
      focusable[0].focus();
    }

    document.addEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  useEffect(() => {
    return () => {
      if (containerRef.current) {
        document.removeEventListener('keydown', handleKeyDown);
        const prev = previousFocusRef.current;
        if (prev && document.contains(prev)) {
          prev.focus();
        }
      }
    };
  }, [handleKeyDown]);

  return setRef;
}
