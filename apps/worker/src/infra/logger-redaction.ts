/**
 * Log redaction boundary layer (extracted from logger.ts to keep it under the
 * 400-line source cap; no behavior change).
 *
 * Two-layer redaction (ADR-0012): pino's native `redact` handles well-known
 * exact key paths at the serialization layer; `redactDeep` here is the second
 * pass, using substring matching on compound key names (playerSignature,
 * outerMessageSignature, …) that pino's path-based redaction cannot express.
 * Both layers use the same `[REDACTED]` censor, so overlap is idempotent.
 */

// ── Sensitive-key suffix patterns (compound key matching) ──
// OWASP WebSocket Security Cheat Sheet: tokens / signatures / private keys
// MUST be redacted from all logs.
// Reference: https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html
const SUFFIX_PATTERNS = [
  'signature',
  'signatures',
  'sig',
  'authorization',
  'privatekey',
  'private_key',
  'token',
  'secret',
  'apikey',
  'api_key',
  'password',
  'proof',
] as const;

const EXACT_KEYS = new Set(['siweNonce', 'message', 'rawMessage']);

/** Returns true when `key` is considered sensitive. */
export function isSensitiveKey(key: string): boolean {
  // JD r1 M1: hyphenated/underscored compound keys (api-key, X-Api-Key,
  // refresh_token) must match the same suffix set as their flat forms.
  const lower = key.toLowerCase().replaceAll('-', '').replaceAll('_', '');
  if (EXACT_KEYS.has(key)) return true;
  for (const pat of SUFFIX_PATTERNS) {
    if (lower.includes(pat)) return true;
  }
  return false;
}

/**
 * Mask secrets inside URL-LIKE substrings (KG follow-up #1, hardened per JD
 * r1 of the KG-followups cycle): a URL can be EMBEDDED in an error message
 * (viem HttpRequestError strings carry the failing URL inside the message),
 * and the scheme set must cover the credential-bearing constructor strings
 * this repo runs (https/http/wss/ws + redis/rediss/postgres). Scheme match is
 * case-insensitive (RFC 3986). Non-URL strings pass through untouched; host
 * stays legible; never throws. Mask segments that LOOK like credentials
 * (hex/base64-ish ≥ 20 chars or mixed-case ≥ 20) instead of every non-route
 * segment, so logged tx/docs links stay triage-readable (JD-M1).
 */
const URL_CRED_RE = /(?:https?|wss?|rediss?|postgres):\/\/[^\s<>"']+/gi;
// Credential-shaped segment: ≥19 [A-Za-z0-9_-] chars that is NOT pure evidence
// (0x-prefixed hex of address/tx length is logged evidence — kept readable).
const CRED_SHAPE_RE = /^[A-Za-z0-9_-]{19,}$/;
const EVIDENCE_SHAPE_RE = /^0x[0-9a-fA-F]{40,64}$/;
const ROUTE_WORDS = new Set([
  'rpc',
  'ws',
  'jsonrpc',
  'v1',
  'v2',
  'v3',
  'testnet',
  'mainnet',
  'saigon',
  'ronin',
  'tx',
  'txs',
  'block',
  'address',
  'token',
  'api',
]);

function sanitizeOneUrl(urlText: string): string {
  try {
    const url = new URL(urlText);
    url.username = '';
    url.password = '';
    url.hash = url.hash ? '[MASKED]' : '';
    const segments = url.pathname.split('/');
    const masked = segments.map((seg, i) => {
      if (i === 0 || seg.length === 0 || ROUTE_WORDS.has(seg.toLowerCase())) return seg;
      // 0x-hex 40/64 = addresses/tx hashes: logged evidence, stay readable.
      if (EVIDENCE_SHAPE_RE.test(seg)) return seg;
      if (!CRED_SHAPE_RE.test(seg)) return seg;
      return '[MASKED]';
    });
    url.pathname = masked.join('/');
    // Sensitive-keyed params are masked always; long credential-shaped values
    // under unknown keys are masked too (defense in depth — the key name is
    // the caller's choice, the value shape is the credential's).
    for (const [k, v] of [...url.searchParams.entries()]) {
      const normalized = k.toLowerCase().replaceAll('-', '').replaceAll('_', '');
      if (SUFFIX_PATTERNS.some((pat) => normalized.includes(pat)) || CRED_SHAPE_RE.test(v)) {
        url.searchParams.set(k, '[MASKED]');
      }
    }
    return url.toString();
  } catch {
    return '[MASKED]';
  }
}

export function sanitizeUrlValue(raw: string): string {
  URL_CRED_RE.lastIndex = 0;
  if (!URL_CRED_RE.test(raw)) return raw;
  URL_CRED_RE.lastIndex = 0;
  return raw.replace(URL_CRED_RE, (match) => {
    // Error strings wrap URLs in punctuation: "(https://host/v2/KEY)" — the
    // regex swallows the trailing ")"/","/";" into the last path segment,
    // which breaks the shape test and leaves the credential intact (JD r2).
    const stripped = match.replace(/[).,;:!?]+$/, '');
    const tail = match.slice(stripped.length);
    return sanitizeOneUrl(stripped) + tail;
  });
}

/**
 * Walk a plain value, cloning objects/arrays and redacting sensitive keys.
 * BigInt values are stringified with an `n` suffix ("123n") so JSON
 * serialization never throws at the call site — review finding R4-001 caught
 * the pino migration dropping the old bigIntReplacer and turning bigint log
 * details (startedAtNs, numeric ids) into process-crashing throws.
 * Functions and symbols are kept as-is.
 * Depth cap: 8 (inclusive of the root call).
 *
 * Cycle detection walks the ANCESTOR PATH, not a module-level visited set. That
 * matters for three reasons:
 *
 *  - a real cycle (a node that is its own ancestor) is still reported as
 *    "[Circular]", which is the only case that can recurse forever;
 *  - a shared reference — the same object under two sibling keys — is rendered
 *    twice instead of being mislabelled circular, because it is not a cycle;
 *  - there is no cross-call state at all, so redaction is trivially idempotent
 *    (logging the same object twice yields the same fields twice) and a getter
 *    that logs cannot corrupt an outer traversal by re-entering it.
 *
 * The previous module-level guard failed all three: it was never cleared, so a
 * repeat log reported "[Circular]" for everything already seen.
 */
export function redactDeep(value: unknown): unknown {
  return redactValue(value, 0, []);
}

function redactValue(value: unknown, depth: number, ancestors: readonly object[]): unknown {
  const MAX_DEPTH = 8;
  if (depth >= MAX_DEPTH) return value;

  if (value === null || value === undefined) return value;
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'string') {
    return sanitizeUrlValue(value); // KG follow-up #1: mask URL values, not just keys
  }
  if (typeof value !== 'object') return value;

  const ref = value as object;
  if (ancestors.includes(ref)) return '[Circular]';

  if (value instanceof Date) return new Date(value.getTime());

  const path = [...ancestors, ref];

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1, path));
  }

  const clone: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (isSensitiveKey(key)) {
      clone[key] = '[REDACTED]';
    } else {
      clone[key] = redactValue((value as Record<string, unknown>)[key], depth + 1, path);
    }
  }
  return clone;
}
