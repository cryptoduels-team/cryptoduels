/**
 * Unit tests for OriginValidator — exact matches, suffix patterns, and edge cases.
 */

import { describe, it, expect } from 'vitest';
import { OriginValidator } from './origin-validator.js';

// ── Construction ─────────────────────────────────────────────────────

describe('OriginValidator construction', () => {
  it('discards empty and whitespace-only entries', () => {
    const v = new OriginValidator(['', '  ', 'https://a.com', '']);
    expect(v.isAllowedOrigin('https://a.com')).toBe(true);
  });

  it('trims entries', () => {
    const v = new OriginValidator(['  https://a.com  ']);
    expect(v.isAllowedOrigin('https://a.com')).toBe(true);
  });

  it('rejects arbitrary wildcard patterns (not starting with *.)', () => {
    const v = new OriginValidator(['http*://evil.com', 'foo*bar.com']);
    expect(v.isAllowedOrigin('http://evil.com')).toBe(false);
    expect(v.isAllowedOrigin('https://evil.com')).toBe(false);
  });
});

// ── fromEnv ──────────────────────────────────────────────────────────

describe('OriginValidator.fromEnv', () => {
  it('parses comma-separated values', () => {
    const v = OriginValidator.fromEnv('https://a.com, https://b.com , *.c.com');
    expect(v.isAllowedOrigin('https://a.com')).toBe(true);
    expect(v.isAllowedOrigin('https://b.com')).toBe(true);
    expect(v.isAllowedOrigin('https://sub.c.com')).toBe(true);
  });

  it('handles empty string', () => {
    const v = OriginValidator.fromEnv('');
    expect(v.isAllowedOrigin('https://anything.com')).toBe(false);
  });
});

// ── isAllowedOrigin (exact) ──────────────────────────────────────────

describe('isAllowedOrigin — exact matches', () => {
  const v = new OriginValidator([
    'https://cryptoduels.gg',
    'https://www.cryptoduels.gg',
    'http://localhost:3000',
  ]);

  it('matches exact full URL', () => {
    expect(v.isAllowedOrigin('https://cryptoduels.gg')).toBe(true);
    expect(v.isAllowedOrigin('https://www.cryptoduels.gg')).toBe(true);
    expect(v.isAllowedOrigin('http://localhost:3000')).toBe(true);
  });

  it('is case-insensitive', () => {
    expect(v.isAllowedOrigin('HTTPS://CRYPTODUELS.GG')).toBe(true);
    expect(v.isAllowedOrigin('Https://Www.CryptoDuels.GG')).toBe(true);
  });

  it('rejects unknown origins', () => {
    expect(v.isAllowedOrigin('https://evil.com')).toBe(false);
    expect(v.isAllowedOrigin('https://not-cryptoduels.gg')).toBe(false);
  });

  it('rejects empty and invalid inputs', () => {
    expect(v.isAllowedOrigin('')).toBe(false);
    expect(v.isAllowedOrigin('not-a-url')).toBe(false);
  });
});

// ── isAllowedOrigin (suffix patterns) ────────────────────────────────

describe('isAllowedOrigin — suffix patterns', () => {
  const v = new OriginValidator([
    '*.cryptoduels-teams-projects.vercel.app',
    '*.preview.cryptoduels.gg',
  ]);

  it('matches single subdomain', () => {
    expect(v.isAllowedOrigin('https://my-branch.cryptoduels-teams-projects.vercel.app')).toBe(true);
  });

  it('matches deeply nested subdomains', () => {
    expect(v.isAllowedOrigin('https://a.b.c.cryptoduels-teams-projects.vercel.app')).toBe(true);
  });

  it('does NOT match the base domain itself', () => {
    expect(v.isAllowedOrigin('https://cryptoduels-teams-projects.vercel.app')).toBe(false);
  });

  it('does NOT match partial domain prefix (no dot boundary bypass)', () => {
    // "malicious-cryptoduels-teams-projects.vercel.app" should NOT match
    // because the suffix is ".cryptoduels-teams-projects.vercel.app"
    // and "malicious-cryptoduels-teams-projects.vercel.app" does NOT have
    // the dot boundary in the right place — wait, it actually DOES end with
    // ".cryptoduels-teams-projects.vercel.app"... let me think more carefully.
    // Actually: "malicious-cryptoduels-teams-projects.vercel.app" DOES end with
    // "cryptoduels-teams-projects.vercel.app" but the suffix pattern stores
    // ".cryptoduels-teams-projects.vercel.app" (with leading dot), so the hostname
    // must end with that exact string. "malicious-cryptoduels-teams-projects.vercel.app"
    // does NOT end with ".cryptoduels-teams-projects.vercel.app" — it has a hyphen,
    // not a dot. So this is safe.
    expect(v.isAllowedOrigin('https://malicious-cryptoduels-teams-projects.vercel.app')).toBe(false);
  });

  it('is case-insensitive for suffix matching', () => {
    expect(v.isAllowedOrigin('HTTPS://FOO.CRYPTODUELS-TEAMS-PROJECTS.VERCEL.APP')).toBe(true);
  });

  it('matches subdomains on second pattern', () => {
    expect(v.isAllowedOrigin('https://feat-123.preview.cryptoduels.gg')).toBe(true);
  });
});

// ── isAllowedOrigin (mixed) ──────────────────────────────────────────

describe('isAllowedOrigin — mixed exact + suffix', () => {
  const v = new OriginValidator([
    'https://cryptoduels.gg',
    '*.cryptoduels-teams-projects.vercel.app',
    'http://localhost:3000',
  ]);

  it('matches exact entries', () => {
    expect(v.isAllowedOrigin('https://cryptoduels.gg')).toBe(true);
    expect(v.isAllowedOrigin('http://localhost:3000')).toBe(true);
  });

  it('matches suffix patterns', () => {
    expect(v.isAllowedOrigin('https://pr-42.cryptoduels-teams-projects.vercel.app')).toBe(true);
  });

  it('rejects unmatched origins', () => {
    expect(v.isAllowedOrigin('https://other-project.vercel.app')).toBe(false);
  });
});

// ── isAllowedDomain (exact) ──────────────────────────────────────────

describe('isAllowedDomain — exact matches', () => {
  const v = new OriginValidator([
    'cryptoduels.gg',
    'www.cryptoduels.gg',
  ]);

  it('matches exact domain', () => {
    expect(v.isAllowedDomain('cryptoduels.gg')).toBe(true);
    expect(v.isAllowedDomain('www.cryptoduels.gg')).toBe(true);
  });

  it('is case-insensitive', () => {
    expect(v.isAllowedDomain('CRYPTODUELS.GG')).toBe(true);
  });

  it('rejects unknown domains', () => {
    expect(v.isAllowedDomain('evil.com')).toBe(false);
  });

  it('rejects empty input', () => {
    expect(v.isAllowedDomain('')).toBe(false);
  });
});

// ── isAllowedDomain (suffix) ─────────────────────────────────────────

describe('isAllowedDomain — suffix patterns', () => {
  const v = new OriginValidator([
    '*.cryptoduels-teams-projects.vercel.app',
  ]);

  it('matches subdomain', () => {
    expect(v.isAllowedDomain('my-pr.cryptoduels-teams-projects.vercel.app')).toBe(true);
  });

  it('matches nested subdomain', () => {
    expect(v.isAllowedDomain('a.b.cryptoduels-teams-projects.vercel.app')).toBe(true);
  });

  it('does NOT match base domain', () => {
    expect(v.isAllowedDomain('cryptoduels-teams-projects.vercel.app')).toBe(false);
  });

  it('does NOT match partial domain (no dot boundary bypass)', () => {
    expect(v.isAllowedDomain('evil-cryptoduels-teams-projects.vercel.app')).toBe(false);
  });
});

// ── Real-world Vercel preview URL scenario ───────────────────────────
//
// Vercel preview URLs have the format:
//   <project>-<hash>-<team-scope>.vercel.app
// e.g., cryptoduels-bpojs5ojr-cryptoduels-teams-projects.vercel.app
//
// The team scope is part of the third-level label (hyphen-separated, not
// a DNS subdomain). So *.vercel.app is the correct suffix pattern — it
// matches any deployment under vercel.app via dot-boundary checking.
// Using *.cryptoduels-teams-projects.vercel.app would NOT work because
// the preview hostname is a sibling under vercel.app, not a subdomain.

describe('Real-world: Vercel preview deployment', () => {
  const v = OriginValidator.fromEnv(
    'https://cryptoduels.gg,https://www.cryptoduels.gg,https://*.vercel.app,http://localhost:3000',
  );
  const domainValidator = OriginValidator.fromEnv(
    'cryptoduels.gg,*.vercel.app',
  );

  it('production origin works', () => {
    expect(v.isAllowedOrigin('https://cryptoduels.gg')).toBe(true);
  });

  it('localhost works', () => {
    expect(v.isAllowedOrigin('http://localhost:3000')).toBe(true);
  });

  it('Vercel preview deployment origin works', () => {
    const previewUrl = 'https://cryptoduels-bpojs5ojr-cryptoduels-teams-projects.vercel.app';
    expect(v.isAllowedOrigin(previewUrl)).toBe(true);
  });

  it('SIWE domain for production works', () => {
    expect(domainValidator.isAllowedDomain('cryptoduels.gg')).toBe(true);
  });

  it('SIWE domain for Vercel preview works', () => {
    expect(domainValidator.isAllowedDomain(
      'cryptoduels-bpojs5ojr-cryptoduels-teams-projects.vercel.app',
    )).toBe(true);
  });

  it('SIWE URI for Vercel preview works', () => {
    expect(v.isAllowedOrigin(
      'https://cryptoduels-bpojs5ojr-cryptoduels-teams-projects.vercel.app',
    )).toBe(true);
  });

  it('random attacker origin is rejected', () => {
    expect(v.isAllowedOrigin('https://attacker.com')).toBe(false);
    expect(domainValidator.isAllowedDomain('attacker.com')).toBe(false);
  });

  it('base domain vercel.app itself is rejected', () => {
    expect(v.isAllowedOrigin('https://vercel.app')).toBe(false);
    expect(domainValidator.isAllowedDomain('vercel.app')).toBe(false);
  });
});
