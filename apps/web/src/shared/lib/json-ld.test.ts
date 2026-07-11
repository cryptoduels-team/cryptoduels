/**
 * JSON-LD structured data tests — Organization + WebSite schema.
 * Covers: Organization type, name, sameAs links (AI citation signals),
 * WebSite type with URL.
 */

import { describe, expect, it } from 'vitest';
import { organizationSchema, websiteSchema } from '@/shared/lib/json-ld';

describe('JSON-LD — organizationSchema', () => {
  it('JL.1 — returns Organization type with name CryptoDuels', () => {
    const schema = organizationSchema();
    expect(schema['@type']).toBe('Organization');
    expect(schema.name).toBe('CryptoDuels');
  });

  it('JL.2 — includes sameAs array with GitHub and Twitter/X links', () => {
    const schema = organizationSchema();
    expect(Array.isArray(schema.sameAs)).toBe(true);
    expect(schema.sameAs).toContain('https://github.com/cryptoduels');
    expect(schema.sameAs).toContain('https://x.com/cryptoduels');
  });

  it('JL.3 — includes URL pointing to production site', () => {
    const schema = organizationSchema();
    expect(schema.url).toContain('cryptoduels.gg');
  });
});

describe('JSON-LD — websiteSchema', () => {
  it('JL.4 — returns WebSite type with URL and name', () => {
    const schema = websiteSchema();
    expect(schema['@type']).toBe('WebSite');
    expect(schema.url).toContain('cryptoduels.gg');
    expect(schema.name).toBe('CryptoDuels');
  });
});
