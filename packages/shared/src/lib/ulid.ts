/**
 * Zero-dependency ULID (Universally Unique Lexicographically Sortable Identifier)
 * generator following the spec at https://ulid.tech
 *
 * Format: 26 characters, Crockford base32
 * - 10 chars: 48-bit milliseconds since Unix epoch (time-sortable)
 * - 16 chars: 80-bit cryptographically random / monotonic values
 *
 * Monotonic within the same millisecond: when two ULIDs are generated within
 * the same ms, the random portion is incremented by 1 (rollover to zero after
 * 2^80). This preserves lexicographic sort order.
 *
 * @see api-patterns/skill.md §ulid-correlation
 */

// Crockford base32 — excludes I, L, O, U (visual ambiguity with 1, 0)
const ENCODE = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const DECODE = new Map<string, number>([...ENCODE].map((c, i) => [c, i]));

const TIMESTAMP_CHARS = 10;
const RANDOM_CHARS = 16;
const TOTAL_CHARS = TIMESTAMP_CHARS + RANDOM_CHARS;

// ── Encode helpers ──────────────────────────────────────────────────────

function encodeBase32(value: bigint): string {
  const chars: string[] = [];
  const base = BigInt(ENCODE.length);
  let v = value;

  while (v > 0n) {
    chars.unshift(ENCODE[Number(v % base)]);
    v = v / base;
  }

  return chars.length > 0 ? chars.join('') : '0';
}

function decodeBase32(input: string): bigint {
  let value = 0n;
  const base = BigInt(ENCODE.length);

  for (let i = 0; i < input.length; i++) {
    const digit = DECODE.get(input[i].toUpperCase());
    if (digit === undefined) {
      throw new Error(`Invalid ULID character: "${input[i]}"`);
    }
    value = value * base + BigInt(digit);
  }

  return value;
}

// ── Monotonic counter ───────────────────────────────────────────────────

/**
 * Last generation timestamp (ms). Used to detect same-ms collisions.
 * When two ULIDs are generated within the same ms, the random portion is
 * incremented by 1 to preserve monotonic ordering.
 */
let lastTimestamp = 0n;
let lastRandomValue = 0n;

// 2^80 — max value for the 16-char random portion
const RANDOM_MAX = 2n ** 80n;

/**
 * Generate a new ULID.
 *
 * @param nowMs — current timestamp in ms (defaults to Date.now()). Useful for
 * testing and time-travel scenarios.
 * @returns 26-character ULID string.
 */
export function generateUlid(nowMs?: number): string {
  const timestampMs = nowMs ?? Date.now();
  const timestampBig = BigInt(timestampMs);

  if (timestampBig > lastTimestamp) {
    lastTimestamp = timestampBig;
    // New ms window — reseed random from crypto
    lastRandomValue = cryptoRandom();
  } else {
    // Same ms — increment to preserve monotonic ordering
    lastRandomValue += 1n;
    if (lastRandomValue >= RANDOM_MAX) {
      // Rollover: wrap to zero (extremely unlikely: 2^80 iterations)
      lastRandomValue = 0n;
    }
  }

  const timePart = encodeBase32(timestampBig).padStart(TIMESTAMP_CHARS, '0');
  const randomPart = encodeBase32(lastRandomValue).padStart(RANDOM_CHARS, '0');

  return timePart + randomPart;
}

/**
 * Parse a ULID string and return the embedded timestamp in ms.
 *
 * @param ulid — 26-character ULID string (case-insensitive).
 * @returns Unix timestamp in milliseconds.
 * @throws Error if the string is not a valid ULID.
 */
export function parseTimestamp(ulid: string): number {
  const trimmed = ulid.trim();

  if (trimmed.length !== TOTAL_CHARS) {
    throw new Error(`Invalid ULID length: expected ${TOTAL_CHARS}, got ${trimmed.length}`);
  }

  // Validate charset
  for (const c of trimmed) {
    if (!DECODE.has(c.toUpperCase())) {
      throw new Error(`Invalid ULID character: "${c}"`);
    }
  }

  const timePart = trimmed.slice(0, TIMESTAMP_CHARS);
  return Number(decodeBase32(timePart));
}

/**
 * Parse a ULID and return its components.
 *
 * @param ulid — 26-character ULID string (case-insensitive).
 * @returns { timestampMs: number, randomHex: string }
 * @throws Error if the string is not a valid ULID.
 */
export function parseUlid(ulid: string): {
  timestampMs: number;
  randomHex: string;
} {
  const trimmed = ulid.trim();

  if (trimmed.length !== TOTAL_CHARS) {
    throw new Error(`Invalid ULID length: expected ${TOTAL_CHARS}, got ${trimmed.length}`);
  }

  for (const c of trimmed) {
    if (!DECODE.has(c.toUpperCase())) {
      throw new Error(`Invalid ULID character: "${c}"`);
    }
  }

  const timePart = trimmed.slice(0, TIMESTAMP_CHARS);
  const randomPart = trimmed.slice(TIMESTAMP_CHARS);

  return {
    timestampMs: Number(decodeBase32(timePart)),
    randomHex: randomPart,
  };
}

/**
 * Check if a string looks like a valid ULID (quick check, no parse).
 *
 * @param value — string to check.
 * @returns true if the string is 26 chars and only contains Crockford base32.
 */
export function isUlid(value: string): boolean {
  if (value.length !== TOTAL_CHARS) return false;
  for (const c of value) {
    if (!DECODE.has(c.toUpperCase())) return false;
  }
  return true;
}

/**
 * Monotonic ULID generator type — branded for type safety.
 *
 * @example
 * import { Ulid, generateUlid } from '@cryptoduels/shared/lib/ulid';
 *
 * function handleDuel(correlationId: Ulid) { ... }
 * handleDuel(generateUlid());
 */
export type Ulid = string & { readonly __brand: 'Ulid' };

/**
 * Generate a branded Ulid (type-safe correlation ID).
 *
 * @param nowMs — optional timestamp override (for testing).
 * @returns Branded Ulid string.
 */
export function generateUlidBranded(nowMs?: number): Ulid {
  return generateUlid(nowMs) as Ulid;
}

// ── Internal: crypto-random bytes ───────────────────────────────────────

function cryptoRandom(): bigint {
  // 16 chars of Crockford base32 = ceil(16 * log2(32) / 8) = 10 bytes = 80 bits
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let value = 0n;
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8n) | BigInt(bytes[i]);
  }
  // Mask to 80 bits (just in case)
  return value & ((1n << 80n) - 1n);
}
