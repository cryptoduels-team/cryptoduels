/**
 * apps/web/src/lib/security-headers.ts — Security headers for all HTML responses.
 *
 * These are STATIC (identical across every request). CSP and Trusted Types are
 * NOT here — they require a per-request nonce and live in csp-config.ts.
 *
 * @security COEP=credentialless DOES NOT enable cross-origin isolation.
 * require-corp would be needed for isolation — credentialless is a softer
 * variant. require-corp + COOP same-origin unlocks SharedArrayBuffer, which
 * enables client-side Stockfish WASM threads (cheating vector on /chess/*).
 */

export interface SecurityHeaders {
  'Strict-Transport-Security': string;
  'X-Content-Type-Options': string;
  'Referrer-Policy': string;
  'X-Frame-Options': string;
  'Permissions-Policy': string;
  'Cross-Origin-Opener-Policy': string;
  'Cross-Origin-Resource-Policy': string;
  'Cross-Origin-Embedder-Policy': string;
  'X-XSS-Protection': string;
}

/** HSTS — 2 years, includeSubDomains + preload */
const HSTS = 'max-age=63072000; includeSubDomains; preload';

const ALLOWED_PERMISSIONS = 'camera=(), microphone=(), payment=(), geolocation=(), usb=()';

/**
 * COEP credentialless: blocks cross-origin resources that don't grant permission
 * (via CORP or CORS), but does NOT enable cross-origin isolation / SharedArrayBuffer.
 * require-corp would be needed for isolation — credentialless is a softer variant.
 *
 * @security Do NOT upgrade to require-corp unless /chess/* routes are excluded.
 * require-corp + COOP same-origin unlocks SharedArrayBuffer, which enables
 * client-side Stockfish WASM threads (cheating vector).
 */
const COEP = 'credentialless';

export const STATIC_HEADERS: Readonly<SecurityHeaders> = Object.freeze({
  'Strict-Transport-Security': HSTS,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': ALLOWED_PERMISSIONS,
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': COEP,
  'X-XSS-Protection': '0',
});
