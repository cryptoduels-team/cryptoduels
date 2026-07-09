import { describe, it, expect } from 'vitest';
import robots from '../../../app/robots';

describe('robots.ts', () => {
  it('returns rules with userAgent, allow, and disallow', () => {
    const result = robots();
    expect(result.rules).toBeDefined();
    const rules = Array.isArray(result.rules) ? result.rules : [result.rules];
    expect(rules.length).toBeGreaterThan(0);

    const rule = rules[0];
    expect(rule.userAgent).toBe('*');
    expect(rule.allow).toBeDefined();
    expect(rule.disallow).toBeDefined();
    expect(Array.isArray(rule.disallow)).toBe(true);
  });

  it('disallows private routes (api, lobby, wallet, matchmaking, duel)', () => {
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules : [result.rules];
    const disallow = rules[0].disallow as string[];
    expect(disallow).toContain('/api/');
    expect(disallow).toContain('/lobby/');
    expect(disallow).toContain('/wallet/');
    expect(disallow).toContain('/matchmaking/');
    expect(disallow).toContain('/duel/');
  });

  it('includes the sitemap URL', () => {
    const result = robots();
    expect(result.sitemap).toBe('https://cryptoduels.gg/sitemap.xml');
  });
});
