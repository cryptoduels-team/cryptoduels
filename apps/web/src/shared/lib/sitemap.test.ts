import { describe, expect, it } from 'vitest';
import sitemap from '../../../app/sitemap';
import { SITE_URL } from './site-metadata';

describe('sitemap.ts', () => {
  it('returns an array of sitemap entries', () => {
    const result = sitemap();
    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBeGreaterThan(0);
  });

  it('each entry has url, changeFrequency, and priority', () => {
    const result = sitemap();
    for (const entry of result) {
      expect(typeof entry.url).toBe('string');
      expect(entry.url.length).toBeGreaterThan(0);
      expect(typeof entry.changeFrequency).toBe('string');
      expect(typeof entry.priority).toBe('number');
    }
  });

  it('does not declare lastModified — build time is not a content-change date', () => {
    for (const entry of sitemap()) {
      expect(entry.lastModified).toBeUndefined();
    }
  });

  it('includes the landing page with priority 1.0', () => {
    const result = sitemap();
    const landing = result.find((e) => e.url === SITE_URL);
    expect(landing!.priority).toBe(1.0);
  });

  it('lists every indexable public page', () => {
    const urls = sitemap().map((e) => e.url);
    for (const path of ['/games', '/practica', '/accesibilidad', '/privacy', '/terms']) {
      expect(urls).toContain(`${SITE_URL}${path}`);
    }
  });

  it('lists no noindex route', () => {
    const urls = sitemap().map((e) => e.url);
    for (const path of ['/lobby', '/wallet', '/history', '/duel', '/matchmaking']) {
      expect(urls).not.toContain(`${SITE_URL}${path}`);
    }
  });

  it('each URL is a valid HTTPS URL with non-empty hostname', () => {
    const result = sitemap();
    for (const entry of result) {
      const url = new URL(entry.url);
      expect(url.protocol).toBe('https:');
      expect(url.hostname).toBeTruthy();
    }
  });
});
