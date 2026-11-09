/**
 * apps/web/src/lib/trusted-types.ts — Trusted Types policy initializer.
 *
 * Trusted Types went Baseline cross-browser Feb 2026.
 * It blocks DOM-API-driven XSS (innerHTML, script.src, etc.)
 * that bypasses nonce-based CSP.
 *
 * @security createHTML returns '' (fail-closed). The app has zero production
 * innerHTML/outerHTML/insertAdjacentHTML/DOMParser/srcdoc sinks — it renders
 * via React virtual-DOM only. Returning '' means any future DOM-sink consumer
 * gets a safe no-op instead of unsanitised user input.
 *
 * createScriptURL is REQUIRED: Next.js 16 Turbopack assigns `script.src`
 * at runtime to load lazy chunks. Without it, the production CSP
 * `require-trusted-types-for 'script'` blocks every chunk load with
 * "TypeError: Failed to set the 'src' property on 'HTMLScriptElement'"
 * and the root layout fails hydration (global-error.tsx on every route).
 * Returning the URL unchanged is safe: Turbopack only assigns internal
 * same-origin /_next/static/... URLs, already governed by script-src 'self'.
 */
export function initTrustedTypes(): void {
  if (typeof window === 'undefined') {
    return;
  }

  const tt = window.trustedTypes;

  if (tt?.createPolicy) {
    // Idempotency guard: the CSP `trusted-types` directive allows this policy
    // name WITHOUT 'allow-duplicates', so a second createPolicy('default', ...)
    // is blocked and logs a console error. React StrictMode double-mounts
    // effects in dev, and the browser runtime may install its own default
    // policy — an existing one means we are done.
    if (tt.defaultPolicy) {
      return;
    }
    try {
      tt.createPolicy('default', {
        // Fail-closed: the app has zero production innerHTML/outerHTML/
        // insertAdjacentHTML/DOMParser/srcdoc sinks — it renders via React
        // virtual-DOM only. Returning '' means any future DOM-sink consumer
        // gets a safe no-op instead of unsanitised user input.
        createHTML: (): string => '',
        createScriptURL: (url: string) => url,
      });
    } catch (err) {
      // Creation can still fail if an existing CSP blocks this policy name.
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
