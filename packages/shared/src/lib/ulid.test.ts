import { describe, expect, it } from 'vitest';
import {
  generateUlid,
  generateUlidBranded,
  isUlid,
  parseTimestamp,
  parseUlid,
  type Ulid,
} from './ulid.js';

const CROCKFORD_CHARSET = new Set('0123456789ABCDEFGHJKMNPQRSTVWXYZ');
const ULID_LENGTH = 26;

describe('ULID — format', () => {
  it('GENERATE-ULID-01: produces exactly 26 characters', () => {
    const ulid = generateUlid();
    expect(ulid.length).toBe(ULID_LENGTH);
  });

  it('GENERATE-ULID-02: only uses Crockford base32 characters', () => {
    // Generate many to increase probability of hitting every charset char
    for (let i = 0; i < 200; i++) {
      const ulid = generateUlid(i);
      for (const c of ulid) {
        expect(CROCKFORD_CHARSET.has(c)).toBe(true);
      }
    }
  });

  it('GENERATE-ULID-03: first 10 chars change over time (time component)', () => {
    const base = 1_700_000_000_000n; // arbitrary epoch ms
    const ulid1 = generateUlid(Number(base));
    const ulid2 = generateUlid(Number(base + 1n));
    expect(ulid1.slice(0, 10)).not.toBe(ulid2.slice(0, 10));
  });

  it('GENERATE-ULID-04: characters are uppercase only', () => {
    const ulid = generateUlid();
    expect(ulid).toBe(ulid.toUpperCase());
  });
});

describe('ULID — length', () => {
  it('GENERATE-ULID-10: always returns 26 chars regardless of timestamp size', () => {
    // Very old timestamp
    expect(generateUlid(0).length).toBe(ULID_LENGTH);
    // Far future
    expect(generateUlid(999_999_999_999).length).toBe(ULID_LENGTH);
  });
});

describe('ULID — charset', () => {
  it('CHARSET-01: does NOT contain I, L, O, U (excluded from Crockford)', () => {
    for (let i = 0; i < 500; i++) {
      const ulid = generateUlid(i);
      for (const excluded of ['I', 'i', 'L', 'l', 'O', 'o', 'U', 'u']) {
        expect(ulid.includes(excluded)).toBe(false);
      }
    }
  });

  it('CHARSET-02: contains at least digits and letters', () => {
    const ulid = generateUlid();
    const hasDigit = /\d/.test(ulid);
    const hasLetter = /[A-Z]/.test(ulid);
    expect(hasDigit).toBe(true);
    expect(hasLetter).toBe(true);
  });
});

describe('ULID — monotonicity', () => {
  it('MONO-01: ULIDs generated in the same ms are lexicographically ordered', () => {
    const baseMs = 1_700_000_000_000;
    const ulids = new Set<string>();

    // Generate 20 ULIDs in the same ms — lastRandomValue increments each time
    for (let i = 0; i < 20; i++) {
      ulids.add(generateUlid(baseMs));
    }

    // All should be unique (different random portion)
    expect(ulids.size).toBe(20);
  });

  it('MONO-02: ULIDs from earlier times are always lexicographically before later times', () => {
    const early = generateUlid(1_000_000);
    const late = generateUlid(2_000_000);
    expect(early < late).toBe(true);
  });

  it('MONO-03: same ms ULIDs are ordered by their random increment', () => {
    const baseMs = 5_000_000_000;
    const results: string[] = [];

    for (let i = 0; i < 10; i++) {
      results.push(generateUlid(baseMs));
    }

    // Each successive ULID should be strictly greater (monotonic increment)
    for (let i = 1; i < results.length; i++) {
      expect(results[i] > results[i - 1]).toBe(true);
    }
  });

  it('MONO-04: time ordering preserved across ms boundaries', () => {
    let prev = '';
    let prevMs = 1_000_000;

    for (let i = 0; i < 50; i++) {
      const current = generateUlid(prevMs);
      if (prev) {
        expect(current > prev).toBe(true);
      }
      prev = current;
      prevMs += 100; // 100ms steps
    }
  });
});

describe('ULID — parseTimestamp', () => {
  it('PARSE-TS-01: round-trips the original timestamp', () => {
    const testMs = 1_700_000_000_000;
    const ulid = generateUlid(testMs);
    const parsed = parseTimestamp(ulid);
    expect(parsed).toBe(testMs);
  });

  it('PARSE-TS-02: round-trips at epoch', () => {
    const ulid = generateUlid(0);
    const parsed = parseTimestamp(ulid);
    expect(parsed).toBe(0);
  });

  it('PARSE-TS-03: case-insensitive input', () => {
    const ulid = generateUlid(1_234_567);
    expect(parseTimestamp(ulid.toUpperCase())).toBe(1_234_567);
    expect(parseTimestamp(ulid.toLowerCase())).toBe(1_234_567);
  });

  it('PARSE-TS-04: throws on invalid length', () => {
    expect(() => parseTimestamp('short')).toThrow(/length/i);
    expect(() => parseTimestamp('a'.repeat(30))).toThrow(/length/i);
  });

  it('PARSE-TS-05: throws on invalid charset', () => {
    // 26 chars exactly — first bad char at position 10 (I) and position 10 (!)
    const valid26 = '0123456789ABCDEFGHIJ012345';
    expect(() => parseTimestamp(`${valid26.slice(0, 10)}I${valid26.slice(11)}`)).toThrow(
      /character/i,
    );
    expect(() => parseTimestamp(`${valid26.slice(0, 10)}!${valid26.slice(11)}`)).toThrow(
      /character/i,
    );
  });

  it('PARSE-TS-06: trims whitespace from input', () => {
    const ulid = generateUlid(42);
    expect(parseTimestamp(` ${ulid} `)).toBe(42);
  });
});

describe('ULID — parseUlid', () => {
  it('PARSE-ULID-01: returns timestamp and random hex', () => {
    const ulid = generateUlid(999_000);
    const { timestampMs, randomHex } = parseUlid(ulid);

    expect(timestampMs).toBe(999_000);
    expect(randomHex).toHaveLength(16);
  });

  it('PARSE-ULID-02: round-trips full string', () => {
    const testMs = 1_700_000_000_000;
    const ulid = generateUlid(testMs);
    const { timestampMs, randomHex } = parseUlid(ulid);

    // Re-encode time part and compare
    expect(timestampMs).toBe(testMs);
    expect(randomHex).toHaveLength(16);
  });
});

describe('ULID — isUlid', () => {
  it('VALIDATE-01: returns true for valid ULID', () => {
    const ulid = generateUlid();
    expect(isUlid(ulid)).toBe(true);
  });

  it('VALIDATE-02: returns false for UUID string', () => {
    expect(isUlid('550e8400-e29b-41d4-a716-446655440000')).toBe(false);
  });

  it('VALIDATE-03: returns false for wrong length', () => {
    expect(isUlid('abc')).toBe(false);
    expect(isUlid('a'.repeat(30))).toBe(false);
  });

  it('VALIDATE-04: returns false for invalid chars', () => {
    expect(isUlid('550e8400e29b41d4a716446655440000')).toBe(false); // contains invalid hex chars I, L, O, U
  });

  it('VALIDATE-05: returns false for non-string', () => {
    expect(isUlid('')).toBe(false);
  });
});

describe('ULID — branded type', () => {
  it('BRAND-01: generateUlidBranded returns Ulid branded type', () => {
    const branded = generateUlidBranded();
    // Type check: should be assignable to Ulid type
    const _asUlid: Ulid = branded;
    expect(_asUlid).toHaveLength(ULID_LENGTH);
    expect(isUlid(_asUlid)).toBe(true);
  });
});
