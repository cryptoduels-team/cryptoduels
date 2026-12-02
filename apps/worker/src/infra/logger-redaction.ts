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
  const lower = key.toLowerCase();
  if (EXACT_KEYS.has(key)) return true;
  for (const pat of SUFFIX_PATTERNS) {
    if (lower.includes(pat)) return true;
  }
  return false;
}

/** Number of leading chars of a credential segment kept for ops legibility. */
const CRED_PREVIEW = 0;

/**
 * Mask secrets that live inside URL VALUES (KG follow-up #1, PR #1810):
 * userinfo (`https://user:pass@host`) and credential-in-path/query segments
 * (`/v2/<KEY>`, `?apiKey=<KEY>` — the documented shapes of the production
 * RPC/WS providers, railway-sealed-variables.md:32). The key-name layer
 * cannot see these: they hide in ordinary string values under ordinary keys
 * like `primary` or `fallbacks`. Returns the string unchanged when it is not
 * a parseable URL — host, protocol, port and clean paths stay legible so ops
 * can still identify the endpoint. One dedup pass; never throws.
 */
export function sanitizeUrlValue(raw: string): string {
  if (!raw.startsWith('https://') && !raw.startsWith('http://') && !raw.startsWith('wss://')) {
    return raw;
  }
  try {
    const url = new URL(raw);
    // user:pass@ → drop the userinfo slot entirely (URL.host excludes it).
    url.username = '';
    url.password = '';
    // Path credentials: a segment that is NOT a known route word and looks
    // like a bearer token is masked. Known route words (rpc, ws, v1, v2…)
    // stay legible so the endpoint TYPE is visible to ops.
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
    ]);
    const segments = url.pathname.split('/');
    const masked = segments.map((seg, i) => {
      if (i === 0 || seg.length === 0 || ROUTE_WORDS.has(seg.toLowerCase())) return seg;
      return `${seg.slice(0, CRED_PREVIEW)}[MASKED]`;
    });
    url.pathname = masked.join('/');
    // Query-param credentials: only mask values of keys that look sensitive,
    // so non-auth query params stay debuggable.
    for (const [k, v] of [...url.searchParams.entries()]) {
      if (isSensitiveKey(k) || v.length >= 24) {
        url.searchParams.set(k, `${v.slice(0, CRED_PREVIEW)}[MASKED]`);
      }
    }
    return url.toString();
  } catch {
    return raw;
  }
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
    // URL values are sanitized by VALUE (KG follow-up #1): userinfo and
    // key-in-path/query URLs hide under ordinary keys the key-name layer
    // trusts (primary, fallbacks, …).
    return sanitizeUrlValue(value);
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
