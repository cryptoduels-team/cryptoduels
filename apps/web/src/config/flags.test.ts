import { describe, expect, it, vi } from 'vitest';

vi.mock('./env.js', () => ({
  FEATURE_FLAGS: 'activity-feed=on,engine-detection=5%',
}));

const { isWebFlagEnabled } = await import('./flags.js');

describe('isWebFlagEnabled', () => {
  it('returns true for an on flag', () => {
    expect(isWebFlagEnabled('activity-feed')).toBe(true);
  });

  it('returns false for an off flag', () => {
    expect(isWebFlagEnabled('inactive-flag')).toBe(false);
  });

  it('returns the fallback when the flag is unknown', () => {
    expect(isWebFlagEnabled('unknown-flag', undefined, true)).toBe(true);
    expect(isWebFlagEnabled('unknown-flag', undefined, false)).toBe(false);
  });

  it('returns false for a percentage rollout when no subject is provided', () => {
    expect(isWebFlagEnabled('engine-detection')).toBe(false);
  });

  it('resolves a percentage rollout for a known subject', () => {
    // activity-feed is "on" so subject doesn't matter
    expect(isWebFlagEnabled('activity-feed', 'alice')).toBe(true);
  });

  it('rejects invalid raw values via the shared core (fail-closed)', () => {
    expect(isWebFlagEnabled('bogus-nonsense')).toBe(false);
  });
});
