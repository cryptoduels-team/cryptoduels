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

  const tt = window.trustedTypes;

  if (tt?.createPolicy) {
    try {
      tt.createPolicy('default', {
        createHTML: (input: string) => input,
      });
    } catch (err) {
      // Policy may already exist (multiple mounts) or be blocked by existing CSP.
      // Log but do not throw — app must not crash on Trusted Types failure.
      console.error(
        JSON.stringify({
          event: 'trusted_types_policy_failed',
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }
}
