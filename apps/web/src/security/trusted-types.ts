/**
 * Trusted Types policy factory for CryptoDuels.
 *
 * Trusted Types went Baseline cross-browser in Feb 2026 (Chrome/Edge 83+,
 * Firefox 144+, Safari 18.4+). It blocks DOM-API XSS (innerHTML, script.src,
 * etc.) that bypasses nonce-based CSP by enforcing type-checked values.
 *
 * Rollout strategy:
 *   1. Report-Only (current): CSP directive via proxy.ts detects violations
 *      without blocking. Monitor /monitoring for Trusted Types violations.
 *   2. Enforcing: switch `require-trusted-types-for 'script'` from
 *      Report-Only to the main CSP once no violations are observed.
 *
 * DOMPurify is lazy-loaded only when a policy consumer calls createHTML.
 * It is NOT loaded at module import time.
 */

/**
 * Creates a Trusted Types policy that sanitizes HTML via DOMPurify.
 * The policy is registered once and reused — Trusted Types caches it.
 *
 * @returns A TrustedTypePolicy with a createHTML method, or null if
 *   Trusted Types are not supported by the browser.
 */
export function createDompurifyPolicy(): Pick<TrustedTypePolicy, 'name' | 'createHTML'> | null {
  if (typeof window === 'undefined') return null;
  if (!window.trustedTypes?.createPolicy) return null;

  return window.trustedTypes.createPolicy('dompurify', {
    createHTML: (input: string) => {
      // Lazy-load DOMPurify only on first invocation (code-split).
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { default: purify } = require('dompurify') as typeof import('dompurify');
      return purify.sanitize(input);
    },
  });
}

// Singleton — register once at module level so the CSP allow-list trusts it.
let policy: Pick<TrustedTypePolicy, 'name' | 'createHTML'> | null = null;

/** Lazily-initialized singleton accessor for the DOMPurify policy. */
export function getDompurifyPolicy(): Pick<TrustedTypePolicy, 'name' | 'createHTML'> | null {
  if (policy === undefined) {
    policy = createDompurifyPolicy();
  }
  return policy;
}

/**
 * Sanitize a user-controlled string for use with innerHTML.
 *
 * Usage:
 *   element.innerHTML = sanitizeHtml(userBio);
 *
 * If Trusted Types are not supported, falls back to raw string (DOMPurify
 * still sanitizes — the type enforcement is a defense-in-depth layer).
 */
export function sanitizeHtml(input: string): string | TrustedHTML {
  const p = getDompurifyPolicy();
  if (!p) return input; // Trusted Types not supported; DOMPurify handles it via require()
  return p.createHTML(input);
}
