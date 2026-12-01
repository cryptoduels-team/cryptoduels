/**
 * Speculation Rules prerendering — document.prerendering (Chrome 108+,
 * the Prerendering Revamp; MDN Document.prerendering). lib.dom in the
 * repo's TS version predates the API, so the client-side degradations that
 * must stay silent inside a hidden prefetch (history-query 2026-12-01)
 * augment Document here. prerenderingchange is the activation event.
 */

declare global {
  interface Document {
    /** True while the document is rendering hidden as a speculative prerender. */
    readonly prerendering: boolean;
    /** Fired when a prerendered document is activated for a real navigation. */
    addEventListener(
      type: 'prerenderingchange',
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ): void;
  }
}

export {};
