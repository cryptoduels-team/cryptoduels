/**
 * apps/web/src/lib/csp-config.ts — Content-Security-Policy builder.
 *
 * Generates a per-request nonce + CSP header string. Trusted Types report-only
 * string is returned in the same call so proxy.ts can stamp both headers.
 *
 * @security Nonce: 128 bits CSPRNG (crypto.randomBytes(16)) — OWASP minimum.
 * Never reuse a nonce across requests.
 */
import crypto from 'node:crypto';
import { buildConnectSrcExtra } from './csp';

export interface CspConfig {
  nonce: string;
  cspHeader: string;
  trustedTypesReportOnly: string;
}

/**
 * Build Content-Security-Policy header with per-request nonce.
 * 16 bytes = 128 bits CSPRNG (OWASP minimum).
 */
export function buildCsp(
  isProd: boolean,
  isIntegration: boolean,
  wsUrl: string,
): CspConfig {
  const nonce = crypto.randomBytes(16).toString('base64');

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
  ].filter(Boolean).join('; ');

  const trustedTypesReportOnly =
    `trusted-types default react react-dom dompurify; require-trusted-types-for 'script'`;

  return { nonce, cspHeader: cspDirectives, trustedTypesReportOnly };
}
