import { describe, it, expect } from 'vitest';
import sitemap from '../../../app/sitemap';

describe('sitemap.ts (seo-01/seo-08)', () => {
  it('returns an array of sitemap entries', () => {
    const result = sitemap();
    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBeGreaterThan(0);
  });

  it('each entry has url, lastModified (Date), changeFrequency, and priority', () => {
    const result = sitemap();
    for (const entry of result) {
      expect(entry.url).toBeDefined();
      expect(typeof entry.url).toBe('string');
      expect(entry.lastModified).toBeInstanceOf(Date);
      expect(entry.changeFrequency).toBeDefined();
      expect(typeof entry.priority).toBe('number');
    }
  });

  it('includes the landing page with priority 1.0', () => {
    const result = sitemap();
    const landing = result.find((e) => e.url === 'https://cryptoduels.gg');
    expect(landing).toBeDefined();
    expect(landing?.priority).toBe(1.0);
  });
});
