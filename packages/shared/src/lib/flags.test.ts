import { describe, expect, it } from 'vitest';
import { bucketOf, isFlagEnabled, parseFlagMode } from './flags.js';

describe('parseFlagMode', () => {
  it('parses static on/off (case-insensitive, trimmed)', () => {
    expect(parseFlagMode('on')).toEqual({ kind: 'static', enabled: true });
    expect(parseFlagMode('TRUE')).toEqual({ kind: 'static', enabled: true });
    expect(parseFlagMode(' off ')).toEqual({ kind: 'static', enabled: false });
    expect(parseFlagMode('false')).toEqual({ kind: 'static', enabled: false });
  });

  it('parses a percentage rollout only with the % suffix', () => {
    expect(parseFlagMode('5%')).toEqual({ kind: 'rollout', percent: 5 });
    expect(parseFlagMode('0%')).toEqual({ kind: 'rollout', percent: 0 });
    expect(parseFlagMode('100%')).toEqual({ kind: 'rollout', percent: 100 });
  });

  it('rejects an ambiguous bare number (never guess on money paths)', () => {
    expect(parseFlagMode('1')).toBeNull();
    expect(parseFlagMode('50')).toBeNull();
  });

  it('rejects unset, empty and out-of-range values', () => {
    expect(parseFlagMode(undefined)).toBeNull();
    expect(parseFlagMode('')).toBeNull();
    expect(parseFlagMode('   ')).toBeNull();
    expect(parseFlagMode('101%')).toBeNull();
    expect(parseFlagMode('-1%')).toBeNull();
    expect(parseFlagMode('yes')).toBeNull();
  });
});

describe('bucketOf', () => {
  it('is deterministic for the same (flag, subject)', () => {
    expect(bucketOf('FLAG_A', '0xabc')).toBe(bucketOf('FLAG_A', '0xabc'));
  });

  it('stays within [0, 10000)', () => {
    for (const subject of ['a', 'b', 'c', '0xdeadbeef', '🧑‍🍼']) {
      const bucket = bucketOf('FLAG_A', subject);
      expect(bucket).toBeGreaterThanOrEqual(0);
      expect(bucket).toBeLessThan(10_000);
    }
  });

  it('separates subjects', () => {
    expect(bucketOf('FLAG_A', 'alice')).not.toBe(bucketOf('FLAG_A', 'bob'));
  });

  it('separates flags for the same subject', () => {
    expect(bucketOf('FLAG_A', 'alice')).not.toBe(bucketOf('FLAG_B', 'alice'));
  });
});

describe('isFlagEnabled', () => {
  it('static on/off ignores the subject', () => {
    expect(isFlagEnabled({ raw: 'on', flagKey: 'F' })).toBe(true);
    expect(isFlagEnabled({ raw: 'off', flagKey: 'F', subjectId: 'a' })).toBe(false);
  });

  it('0% is off for everyone, 100% is on for everyone', () => {
    expect(isFlagEnabled({ raw: '0%', flagKey: 'F', subjectId: 'a' })).toBe(false);
    expect(isFlagEnabled({ raw: '100%', flagKey: 'F', subjectId: 'a' })).toBe(true);
  });

  it('a rollout without a subject fails closed', () => {
    expect(isFlagEnabled({ raw: '50%', flagKey: 'F' })).toBe(false);
    expect(isFlagEnabled({ raw: '50%', flagKey: 'F', subjectId: '' })).toBe(false);
  });

  it('is stable across calls for the same subject', () => {
    const first = isFlagEnabled({ raw: '50%', flagKey: 'F', subjectId: 'player-1' });
    const second = isFlagEnabled({ raw: '50%', flagKey: 'F', subjectId: 'player-1' });
    expect(second).toBe(first);
  });

  it('unset or invalid raw returns the fallback (false by default)', () => {
    expect(isFlagEnabled({ raw: undefined, flagKey: 'F' })).toBe(false);
    expect(isFlagEnabled({ raw: 'nonsense', flagKey: 'F' })).toBe(false);
    expect(isFlagEnabled({ raw: 'nonsense', flagKey: 'F', fallback: true })).toBe(true);
  });

  it('rollout is nested: enabled at N% implies enabled at any larger share', () => {
    for (let i = 0; i < 200; i += 1) {
      const subject = `subject-${i}`;
      for (const [low, high] of [
        [5, 20],
        [20, 60],
        [60, 100],
      ] as const) {
        if (isFlagEnabled({ raw: `${low}%`, flagKey: 'F', subjectId: subject })) {
          expect(isFlagEnabled({ raw: `${high}%`, flagKey: 'F', subjectId: subject })).toBe(true);
        }
      }
    }
  });
});
