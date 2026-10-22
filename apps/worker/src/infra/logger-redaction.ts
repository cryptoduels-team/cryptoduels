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
 * Depth of the traversal currently in progress. 0 means the guard is free.
 *
 * The guard is module-level because allocating a Set per log call is waste, and
 * it is emptied per traversal so redaction stays idempotent. That only holds if
 * one traversal owns it — but `redactValue` reads properties, and a getter is
 * arbitrary code: one that logs re-enters `redactDeep` at depth 0 mid-walk. With
 * a plain boolean, the inner call's cleanup would clear the guard the outer walk
 * still relies on and a cyclic payload would then recurse until the stack blew
 * up. Counting the depth makes the outermost call the only owner.
 */
let _traversalDepth = 0;

/**
 * Walk a plain value, cloning objects/arrays and redacting sensitive keys.
 * BigInt values are stringified with an `n` suffix ("123n") so JSON
 * serialization never throws at the call site — review finding R4-001 caught
 * the pino migration dropping the old bigIntReplacer and turning bigint log
 * details (startedAtNs, numeric ids) into process-crashing throws.
 * Functions and symbols are kept as-is.
 * Depth cap: 8 (inclusive of the root call).
 *
 * Cycle guard: a module-level Set, scoped to ONE traversal. The outermost call
 * empties it on the way out, so redactDeep is idempotent — logging the same
 * object twice must produce the same fields twice. Before the clear, the second
 * traversal of an object it had already seen returned "[Circular]" instead of the
 * payload, which silently corrupted every repeat log of a shared reference (and
 * any observer reading those bytes).
 */
export function redactDeep(value: unknown, _depth: number = 0): unknown {
  if (_depth !== 0) return redactValue(value, _depth);

  // A re-entrant depth-0 call (a getter that logs) must reuse the guard the
  // outer traversal is still using, not clear it.
  const ownsGuard = _traversalDepth === 0;
  _traversalDepth += 1;
  try {
    return redactValue(value, _depth);
  } finally {
    _traversalDepth -= 1;
    // Only the call that started the traversal releases the guard, and only
    // after the walk finished or aborted — so a malformed payload leaves nothing
    // behind for the next log of that object to trip over.
    if (ownsGuard) _seenCycleGuard.clear();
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
