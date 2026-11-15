/**
 * S3 — the SIWE authentication domain list must be exact.
 *
 * Regression: the default used to include `*.vercel.app`, so any free Vercel
 * project could present a SIWE message whose domain passed the worker's check.
 * The WS origin allowlist keeps the wildcard (preview deployments connect from
 * there); authentication must bind to the exact production hosts only.
 */
import { describe, expect, it } from 'vitest';
import { OriginValidator } from '../auth/origin-validator.js';
import { DEFAULT_ALLOWED_ORIGINS, DEFAULT_SIWE_DOMAINS } from './env-schema.js';

describe('S3 — SIWE domain defaults are exact', () => {
  it('does not trust an arbitrary *.vercel.app subdomain for authentication', () => {
    const v = OriginValidator.fromEnv(DEFAULT_SIWE_DOMAINS);
    expect(v.isAllowedDomain('evil-project.vercel.app')).toBe(false);
    expect(v.isAllowedDomain('cryptoduels-evil.vercel.app')).toBe(false);
  });

  it('still authenticates the production hosts', () => {
    const v = OriginValidator.fromEnv(DEFAULT_SIWE_DOMAINS);
    expect(v.isAllowedDomain('cryptoduels.gg')).toBe(true);
    expect(v.isAllowedDomain('www.cryptoduels.gg')).toBe(true);
  });

  it('authenticates the project-owned preview host, which is a fixed domain we control', () => {
    const v = OriginValidator.fromEnv(DEFAULT_SIWE_DOMAINS);
    expect(v.isAllowedDomain('preview.cryptoduels.gg')).toBe(true);
    expect(v.isAllowedOrigin('https://preview.cryptoduels.gg')).toBe(true);
  });

  it('authenticates the production deployment host, which is where the app runs today', () => {
    // Our own project's canonical URL, one exact name — not the *.vercel.app
    // namespace. Without it, unsetting the Railway override locks everyone out.
    const v = OriginValidator.fromEnv(DEFAULT_SIWE_DOMAINS);
    expect(v.isAllowedDomain('cryptoduels.vercel.app')).toBe(true);
  });

  it('keeps the Vercel wildcard where it belongs: the WS origin allowlist', () => {
    const v = OriginValidator.fromEnv(DEFAULT_ALLOWED_ORIGINS);
    expect(v.isAllowedOrigin('https://cryptoduels-teams-projects.vercel.app')).toBe(true);
  });
});
