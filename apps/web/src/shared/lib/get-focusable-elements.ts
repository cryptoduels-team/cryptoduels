/** DOM helper for finding focusable elements (WCAG 2.2 keyboard navigation). */

export const FOCUSABLE_SELECTOR = [
  'a[href]:not([disabled]):not([inert]):not([aria-disabled="true"])',
  'button:not([disabled]):not([inert]):not([aria-disabled="true"])',
  'input:not([disabled]):not([type="hidden"]):not([inert]):not([aria-disabled="true"])',
  'textarea:not([disabled]):not([inert]):not([aria-disabled="true"])',
  'select:not([disabled]):not([inert]):not([aria-disabled="true"])',
  '[tabindex]:not([tabindex="-1"]):not([inert]):not([aria-disabled="true"])',
  '[contenteditable="true"]',
  'audio[controls]:not([inert]):not([aria-disabled="true"])',
  'video[controls]:not([inert]):not([aria-disabled="true"])',
].join(', ');

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  );
}
