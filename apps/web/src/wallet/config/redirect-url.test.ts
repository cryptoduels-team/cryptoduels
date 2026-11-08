import { describe, expect, it, vi } from 'vitest';
import { SITE_URL } from '@/shared/lib/site-metadata';
import { resolveRedirectUrl } from './redirect-url';

/**
 * Tests for the keyless-wallet redirect URI. The module reads `process.env` at
 * call time and is deliberately free of the viem/wagmi import graph, so these
 * run without the 20s cold-import budget the `wagmi.test.ts` config tests need.
 */

describe('resolveRedirectUrl', () => {
  it('prefers the runtime origin when there is one', () => {
    vi.stubEnv('NEXT_PUBLIC_REDIRECT_URL', 'https://staging.example');
    expect(resolveRedirectUrl('https://preview-123.vercel.app')).toBe(
      'https://preview-123.vercel.app',
    );
    vi.unstubAllEnvs();
  });

  it('uses NEXT_PUBLIC_REDIRECT_URL when the origin is unknown', () => {
    vi.stubEnv('NEXT_PUBLIC_REDIRECT_URL', 'https://staging.example');
    expect(resolveRedirectUrl(undefined)).toBe('https://staging.example');
    vi.unstubAllEnvs();
  });

  it('falls back to SITE_URL when nothing else is configured', () => {
    vi.stubEnv('NEXT_PUBLIC_REDIRECT_URL', '');
    // Empty string is not a usable URI; the canonical site is.
    expect(resolveRedirectUrl(undefined)).toBe(SITE_URL);
    vi.unstubAllEnvs();
  });

  it('never returns an empty string', () => {
    vi.stubEnv('NEXT_PUBLIC_REDIRECT_URL', '');
    expect(resolveRedirectUrl('')).toBe(SITE_URL);
    vi.unstubAllEnvs();
  });
});
