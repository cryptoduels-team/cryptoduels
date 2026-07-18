/** Focus trap hook for keyboard accessibility (WCAG 2.2). */

import { useCallback, useEffect, useRef } from "react";
import { getFocusableElements } from "@/shared/lib/get-focusable-elements";

interface UseFocusTrapOptions {
  /** CSS selector for the element to focus on mount. Defaults to first focusable. */
  initialFocus?: string;
}

export function useFocusTrap(
  options: UseFocusTrapOptions = {},
): (node: HTMLElement | null) => void {
  const containerRef = useRef<HTMLElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const optionsRef = useRef(options);
  // eslint-disable-next-line react-hooks/refs
  optionsRef.current = options;

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (event.key !== "Tab") return;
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

  const setRef = useCallback(
    (node: HTMLElement | null) => {
      if (node === null) {
        if (containerRef.current) {
          document.removeEventListener("keydown", handleKeyDown);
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
        const { initialFocus } = optionsRef.current;
        if (initialFocus) {
          const target = node.querySelector<HTMLElement>(initialFocus);
          if (target) {
            target.focus();
            return;
          }
        }
        focusable[0].focus();
      }

      document.addEventListener("keydown", handleKeyDown);
    },
    [handleKeyDown],
  );

  useEffect(() => {
    return () => {
      if (containerRef.current) {
        document.removeEventListener("keydown", handleKeyDown);
        const prev = previousFocusRef.current;
        if (prev && document.contains(prev)) {
          prev.focus();
        }
      }
    };
  }, [handleKeyDown]);

  return setRef;
}
