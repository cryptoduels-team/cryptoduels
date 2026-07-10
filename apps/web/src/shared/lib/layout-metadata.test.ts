import { describe, expect, it } from 'vitest';
import { rootMetadata } from './site-metadata';

describe('rootMetadata', () => {
  it('title uses template object with "%s | CryptoDuels" pattern', () => {
    expect(rootMetadata.title).toEqual(
      expect.objectContaining({ template: '%s | CryptoDuels' }),
    );
  });

  it('title has a default value for pages without explicit title', () => {
    expect(rootMetadata.title).toEqual(
      expect.objectContaining({ default: expect.any(String) }),
    );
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
    expect(rootMetadata.twitter).toEqual(
      expect.objectContaining({ card: 'summary_large_image' }),
    );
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
