import { afterEach, describe, expect, it, vi } from 'vitest';
import { SITE_URL } from '@/shared/lib/site-metadata';
import { resolveRedirectUrl } from './redirect-url';

/**
 * Tests for the keyless-wallet redirect URI.
 *
 * The module reads the env var on every call, which is what lets these tests
 * stub it per case — but the wallet config resolves the value once at import, and
 * Next.js inlines `NEXT_PUBLIC_*` into the client bundle at build time, so the
 * redirect URI cannot be changed at runtime without a rebuild.
 *
 * Deliberately free of the viem/wagmi import graph, so these run without the 20s
 * cold-import budget the `wagmi.test.ts` config tests need.
 */

describe('resolveRedirectUrl', () => {
  // Not inline per test: an assertion that throws would otherwise leak the
  // stub into the next file sharing this fork worker (engram #1755).
  afterEach(() => vi.unstubAllEnvs());

  it('prefers the runtime origin when there is one', () => {
    vi.stubEnv('NEXT_PUBLIC_REDIRECT_URL', 'https://staging.example');
    expect(resolveRedirectUrl('https://preview-123.vercel.app')).toBe(
      'https://preview-123.vercel.app',
    );
  });

  it('uses NEXT_PUBLIC_REDIRECT_URL when the origin is unknown', () => {
    vi.stubEnv('NEXT_PUBLIC_REDIRECT_URL', 'https://staging.example');
    expect(resolveRedirectUrl(undefined)).toBe('https://staging.example');
  });

  it('falls back to SITE_URL when nothing else is configured', () => {
    vi.stubEnv('NEXT_PUBLIC_REDIRECT_URL', '');
    // Empty string is not a usable URI; the canonical site is.
    expect(resolveRedirectUrl(undefined)).toBe(SITE_URL);
  });

  it('never returns an empty string', () => {
    vi.stubEnv('NEXT_PUBLIC_REDIRECT_URL', '');
    expect(resolveRedirectUrl('')).toBe(SITE_URL);
  });

  it('ignores whitespace-only values instead of returning an unusable URI', () => {
    vi.stubEnv('NEXT_PUBLIC_REDIRECT_URL', '   ');
    expect(resolveRedirectUrl('  ')).toBe(SITE_URL);
  });

  it('trims surrounding whitespace from a usable value', () => {
    vi.stubEnv('NEXT_PUBLIC_REDIRECT_URL', ' https://staging.example ');
    expect(resolveRedirectUrl(undefined)).toBe('https://staging.example');
  });

  it('trims the origin arm too, not only the env arm', () => {
    vi.stubEnv('NEXT_PUBLIC_REDIRECT_URL', '');
    expect(resolveRedirectUrl(' https://staging.example ')).toBe('https://staging.example');
  });
});
