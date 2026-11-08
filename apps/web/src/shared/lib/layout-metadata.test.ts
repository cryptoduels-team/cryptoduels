import { describe, expect, it } from 'vitest';
import {
  duelMetadata,
  gamesMetadata,
  lobbyMetadata,
  practicaMetadata,
  rootMetadata,
} from './site-metadata';

describe('rootMetadata', () => {
  it('title uses template object with "%s | CryptoDuels" pattern', () => {
    expect(rootMetadata.title).toEqual(expect.objectContaining({ template: '%s | CryptoDuels' }));
  });

  it('title has a default value for pages without explicit title', () => {
    expect(rootMetadata.title).toEqual(expect.objectContaining({ default: expect.any(String) }));
  });

  it('metadataBase is set for absolute URL resolution', () => {
    expect(rootMetadata.metadataBase).toBeInstanceOf(URL);
  });

  it('openGraph has title, description, locale, type, and siteName', () => {
    expect(rootMetadata.openGraph).toEqual(
      expect.objectContaining({
        title: expect.any(String),
        description: expect.any(String),
        locale: 'es_ES',
        type: 'website',
        siteName: 'CryptoDuels',
      }),
    );
  });

  it('twitter card is configured', () => {
    expect(rootMetadata.twitter).toEqual(expect.objectContaining({ card: 'summary_large_image' }));
  });

  it('twitter card includes images for card preview', () => {
    expect(rootMetadata.twitter).toEqual(
      expect.objectContaining({
        card: 'summary_large_image',
        images: expect.any(Array),
      }),
    );
  });
});

describe('route metadata descriptions', () => {
  const routes = [
    ['games', gamesMetadata],
    ['practica', practicaMetadata],
    ['lobby', lobbyMetadata],
    ['duel', duelMetadata],
  ] as const;

  it('every route declares its own non-empty description', () => {
    for (const [name, metadata] of routes) {
      expect(typeof metadata.description, `${name} description`).toBe('string');
      expect(metadata.description?.length ?? 0, `${name} description`).toBeGreaterThan(20);
    }
  });

  it('no two descriptions are duplicates', () => {
    const all = [rootMetadata, ...routes.map(([, metadata]) => metadata)];
    const descriptions = all.map((metadata) => metadata.description);
    expect(new Set(descriptions).size).toBe(descriptions.length);
  });

  // Both pages render for visitors without a wallet (proved by e2e/routes.spec.ts),
  // so they override the noindex inherited from the (app) route group.
  it.each([
    ['games', gamesMetadata, '/games'],
    ['practica', practicaMetadata, '/practica'],
  ])('%s opts back into indexing', (_name, metadata) => {
    expect(metadata.robots).toEqual(expect.objectContaining({ index: true, follow: true }));
  });

  it('practica declares itself canonical despite its ?game= variants', () => {
    expect(practicaMetadata.alternates).toEqual(
      expect.objectContaining({ canonical: '/practica' }),
    );
  });

  it('wallet-gated routes inherit the group noindex instead of overriding it', () => {
    for (const metadata of [lobbyMetadata, duelMetadata]) {
      expect(metadata.robots).toBeUndefined();
    }
  });

  // The root layout title template is '%s | CryptoDuels', so a page title that
  // already carries the brand renders as "Salón — CryptoDuels | CryptoDuels".
  it('no route title repeats the brand the root template appends', () => {
    for (const [name, metadata] of routes) {
      expect(String(metadata.title), `${name} title`).not.toContain('CryptoDuels');
    }
  });

  it('route metadata objects are frozen, nested objects included', () => {
    for (const [name, metadata] of routes) {
      expect(Object.isFrozen(metadata), `${name} frozen`).toBe(true);
      // A shallow freeze would still let a consumer rewrite `robots` or
      // `alternates` in place, which is the mutation that matters here.
      for (const nested of [metadata.robots, metadata.alternates]) {
        if (nested !== undefined) expect(Object.isFrozen(nested), `${name} nested`).toBe(true);
      }
      // Behaviour, not just the mechanism: in strict mode the write throws.
      expect(() => {
        (metadata as Record<string, unknown>).published = true;
      }, `${name} rejects writes`).toThrow(TypeError);
    }
  });
});
