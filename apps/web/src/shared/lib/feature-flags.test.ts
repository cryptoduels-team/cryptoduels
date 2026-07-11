/**
 * Feature flags tests — env-based incremental migration flags.
 * Covers: unknown flag returns false, enabled flag returns true,
 * flag lookup is case-sensitive (matches env var exactly).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isFeatureEnabled } from '@/shared/lib/feature-flags';

describe('Feature flags — isFeatureEnabled', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('FF.1 — returns false for unknown flag', () => {
    vi.stubEnv('NEXT_PUBLIC_FEATURE_FLAGS', '');
    expect(isFeatureEnabled('unknown-flag')).toBe(false);
  });

  it('FF.2 — returns true for enabled flag', () => {
    vi.stubEnv('NEXT_PUBLIC_FEATURE_FLAGS', 'cookie-consent,accessibility-statement');
    expect(isFeatureEnabled('cookie-consent')).toBe(true);
  });

  it('FF.3 — handles whitespace in flag list', () => {
    vi.stubEnv('NEXT_PUBLIC_FEATURE_FLAGS', 'cookie-consent , accessibility-statement');
    expect(isFeatureEnabled('accessibility-statement')).toBe(true);
  });
});
