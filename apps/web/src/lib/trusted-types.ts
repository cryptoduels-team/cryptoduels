/**
 * apps/web/src/lib/trusted-types.ts — Trusted Types policy initializer.
 *
 * Trusted Types went Baseline cross-browser Feb 2026.
 * It blocks DOM-API-driven XSS (innerHTML, script.src, etc.)
 * that bypasses nonce-based CSP.
 *
 * @security Start with a no-op createHTML policy for known-safe sinks.
 * React and DOMPurify are already compatible by default.
 *
 * @security If a third-party script (Sentry Replay, GSAP SplitText)
 * needs innerHTML, register a custom policy for it here.
 */
export function initTrustedTypes(): void {
  if (typeof window === 'undefined') {
    return;
  }

  const tt = (window as unknown as Record<string, unknown>).trustedTypes as {
    createPolicy?: (
      name: string,
      rules: { createHTML?: (input: string) => string },
    ) => void;
  };

  if (tt?.createPolicy) {
    tt.createPolicy('default', {
      createHTML: (input: string) => input,
    });
  }
}
