/**
 * Content-Security-Policy builder (moved from lib/ to security/csp per AGENTS
 * grouping rule). Generates a per-request nonce + CSP header string. Trusted
 * Types report-only string is returned in the same call so proxy.ts can stamp
 * both headers.
 *
 * @security Nonce: 128 bits CSPRNG (Web Crypto API) — OWASP minimum.
 * Never reuse a nonce across requests.
 * Uses crypto.subtle (Web Crypto API) instead of node:crypto so the proxy
 * works on both Edge runtime (Vercel Routing Middleware) and Node.js.
 */
import { buildConnectSrcExtra } from './csp';

export interface CspConfig {
  nonce: string;
  cspHeader: string;
  trustedTypesReportOnly: string;
}

/**
 * CSP nonce-source grammar admits base64-value characters
 * (ALPHA / DIGIT / "+" / "/" / "-" / "_" and at most two "=").
 */
const NONCE_PATTERN = /^[A-Za-z0-9+/=_-]{16,}$/;

/**
 * Validates that a CSP nonce is header- and grammar-safe before it is
 * embedded into request/response headers and `<script nonce>` attributes.
 *
 * The nonce is generated locally from a 128-bit CSPRNG and is never derived
 * from request input; this guard is defense-in-depth against a future
 * refactor that starts trusting an inbound value (header injection / CSP
 * nonce cache poisoning, CVE-2026-44581 class).
 */
export function sanitizeNonce(nonce: string): string {
  if (!NONCE_PATTERN.test(nonce)) {
    throw new Error('[csp] SECURITY: refusing to emit a non-CSP-safe nonce');
  }
  return nonce;
}

/**
 * Build Content-Security-Policy header with per-request nonce.
 * 16 bytes = 128 bits CSPRNG via Web Crypto API (OWASP minimum).
 * Async because crypto.subtle is promise-based — works on Edge + Node.js.
 */
export async function buildCsp(
  isProd: boolean,
  isIntegration: boolean,
  wsUrl: string,
): Promise<CspConfig> {
  const nonceBytes = new Uint8Array(16);
  crypto.getRandomValues(nonceBytes);
  const nonce = sanitizeNonce(btoa(String.fromCharCode(...nonceBytes)));

  const connectSrcExtra = buildConnectSrcExtra(isProd, isIntegration, wsUrl);

  const cspDirectives = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'inline-speculation-rules'${isProd ? '' : " 'unsafe-eval'"}`,
    `worker-src 'self'`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' blob: data: https://app.roninchain.com`,
    `font-src 'self' https://fonts.gstatic.com`,
    `connect-src 'self' ${connectSrcExtra}`,
    `frame-ancestors 'none'`,
    `manifest-src 'self' https://vercel.com`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    isProd ? `upgrade-insecure-requests` : '',
    isProd ? `report-uri /monitoring` : '',
  ]
    .filter(Boolean)
    .join('; ');

  // @security Trusted Types directive — WITHOUT require-trusted-types-for 'script'.
  // require-trusted-types-for 'script' forces EVERY `script.src` assignment to go
  // through a TrustedScriptURL policy. Next.js 16 Turbopack assigns `script.src`
  // at runtime to load lazy chunks; the initTrustedTypes() policy is created in a
  // useEffect AFTER Turbopack starts loading, so the enforcement blocks chunk
  // loading and the root layout fails hydration (global-error.tsx on every route,
  // observed 2026-08-21). Keeping `trusted-types default react react-dom`
  // still protects innerHTML-style DOM sinks (React) from XSS.
  // initTrustedTypes also registers createScriptURL as defense-in-depth in case
  // anyone re-enables the stricter directive later.
  const trustedTypesReportOnly = `trusted-types default react react-dom`;

  return { nonce, cspHeader: cspDirectives, trustedTypesReportOnly };
}
