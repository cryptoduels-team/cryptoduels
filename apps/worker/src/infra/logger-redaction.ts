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

// A Set, not a WeakSet: a traversal must be able to empty it wholesale, and
// WeakSet has no clear(). It is empty between calls, so nothing is retained —
// the only reason it lives at module scope is to avoid allocating one per log.
const _seenCycleGuard = new Set<object>();

/**
 * Walk a plain value, cloning objects/arrays and redacting sensitive keys.
 * BigInt values are stringified with an `n` suffix ("123n") so JSON
 * serialization never throws at the call site — review finding R4-001 caught
 * the pino migration dropping the old bigIntReplacer and turning bigint log
 * details (startedAtNs, numeric ids) into process-crashing throws.
 * Functions and symbols are kept as-is.
 * Depth cap: 8 (inclusive of the root call).
 *
 * Cycle guard: a module-level WeakSet, but scoped to ONE traversal. It is
 * cleared when the top-level call returns, so redactDeep is idempotent —
 * logging the same object twice must produce the same fields twice. Before the
 * clear, the second traversal of an object it had already seen returned
 * "[Circular]" instead of the payload, which silently corrupted every repeat
 * log of a shared reference (and any observer reading those bytes).
 */
export function redactDeep(value: unknown, _depth: number = 0): unknown {
  if (_depth !== 0) return redactValue(value, _depth);

  // The guard is module-level, so a traversal must leave it exactly as it found
  // it — including when a malformed payload (a throwing getter, a broken proxy
  // trap) aborts the walk half-way, and including every NESTED object the walk
  // registered. Deleting only the root is not enough: the second traversal would
  // find the children still in the set and report them as "[Circular]".
  //
  // Clearing the whole set is safe because redactDeep has no await: a single
  // synchronous traversal owns the guard for its entire duration.
  try {
    return redactValue(value, _depth);
  } finally {
    _seenCycleGuard.clear();
  }
}

function redactValue(value: unknown, _depth: number): unknown {
  const MAX_DEPTH = 8;
  if (_depth >= MAX_DEPTH) return value;

  if (value === null || value === undefined) return value;
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value !== 'object') return value;

  const ref = value as object;
  if (_seenCycleGuard.has(ref)) return '[Circular]';
  _seenCycleGuard.add(ref);

  if (value instanceof Date) return new Date(value.getTime());

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, _depth + 1));
  }

  const clone: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (isSensitiveKey(key)) {
      clone[key] = '[REDACTED]';
    } else {
      clone[key] = redactDeep((value as Record<string, unknown>)[key], _depth + 1);
    }
  }
  return clone;
}
