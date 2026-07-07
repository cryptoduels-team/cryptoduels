/** DOM helper for finding focusable elements (WCAG 2.2 keyboard navigation). */

const BASE_SELECTOR = [
  'a[href]:not([disabled]):not([inert]):not([aria-disabled="true"]):not([tabindex="-1"])',
  'button:not([disabled]):not([inert]):not([aria-disabled="true"]):not([tabindex="-1"])',
  'input:not([disabled]):not([type="hidden"]):not([inert]):not([aria-disabled="true"]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([inert]):not([aria-disabled="true"]):not([tabindex="-1"])',
  'select:not([disabled]):not([inert]):not([aria-disabled="true"]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"]):not([inert]):not([aria-disabled="true"])',
  '[contenteditable="true"]:not([tabindex="-1"])',
  'audio[controls]:not([inert]):not([aria-disabled="true"]):not([tabindex="-1"])',
  'video[controls]:not([inert]):not([aria-disabled="true"]):not([tabindex="-1"])',
].join(', ');

export const FOCUSABLE_SELECTOR = BASE_SELECTOR;

export interface FocusableOptions {
  /** Only include elements visible in the viewport (default: true). */
  visibleOnly?: boolean;
  /** Sort by tabindex ascending (default: false). */
  sortByTabindex?: boolean;
}

/** Check if a single element is focusable. */
export function isFocusable(element: Element): boolean {
  if (!element.matches(FOCUSABLE_SELECTOR)) return false;
  if (element.hasAttribute('inert')) return false;
  const style = (element as HTMLElement).style;
  if (style.display === 'none') return false;
  if (style.visibility === 'hidden') return false;
  return true;
}

function queryWithShadowRoots(container: HTMLElement): HTMLElement[] {
  const results: HTMLElement[] = [];
  const query = (node: Element) => {
    results.push(
      ...Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)),
    );
    // Query open shadow roots
    const allElements = node.querySelectorAll('*');
    for (const el of allElements) {
      const sr = el.shadowRoot;
      if (sr) {
        results.push(
          ...Array.from(sr.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)),
        );
      }
    }
  };
  query(container);
  return results;
}

export function getFocusableElements(
  container: HTMLElement,
  options?: FocusableOptions,
): HTMLElement[] {
  const { visibleOnly = true, sortByTabindex = false } = options ?? {};
  const raw = queryWithShadowRoots(container);
  const filtered = visibleOnly
    ? raw.filter((el) => isFocusable(el))
    : raw;

  if (sortByTabindex) {
    return filtered.sort((a, b) => {
      const aTab = parseInt(a.getAttribute('tabindex') ?? '0', 10);
      const bTab = parseInt(b.getAttribute('tabindex') ?? '0', 10);
      return aTab - bTab;
    });
  }

  return filtered;
}
