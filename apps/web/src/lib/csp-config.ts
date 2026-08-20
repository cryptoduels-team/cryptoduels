/**
 * apps/web/src/lib/csp-config.ts — Content-Security-Policy builder.
 *
 * Generates a per-request nonce + CSP header string. Trusted Types report-only
 * string is returned in the same call so proxy.ts can stamp both headers.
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
  const nonce = btoa(String.fromCharCode(...nonceBytes));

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
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    isProd ? `upgrade-insecure-requests` : '',
    isProd ? `report-uri /monitoring` : '',
  ]
    .filter(Boolean)
    .join('; ');

  const trustedTypesReportOnly = `trusted-types default react react-dom dompurify; require-trusted-types-for 'script'`;

  return { nonce, cspHeader: cspDirectives, trustedTypesReportOnly };
}
