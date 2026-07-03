/** page-metadata.ts — factory for Next.js 16 generateMetadata.
 *
 *  Standardizes SEO metadata across CryptoDuels pages with Open Graph,
 *  Twitter cards, and canonical URLs. Returns a `Metadata` object
 *  compatible with `export function generateMetadata()`.
 *
 *  @example
 *    export function generateMetadata() {
 *      return createPageMetadata({
 *        title: 'Lobby',
 *        description: 'Encuentra tu oponente',
 *        path: '/lobby',
 *      });
 *    }
 */

import type { Metadata } from 'next';

const BASE_URL = 'https://cryptoduels.app';
const SITE_NAME = 'CryptoDuels';

interface PageMetadataConfig {
  title: string;
  description: string;
  path: string;
  overrides?: Partial<Metadata>;
}

export function createPageMetadata({
  title,
  description,
  path,
  overrides,
}: PageMetadataConfig): Metadata {
  const fullTitle = `${title} | ${SITE_NAME}`;
  const url = `${BASE_URL}${path}`;

  const base: Metadata = {
    title: fullTitle,
    description,
    openGraph: {
      title: fullTitle,
      description,
      url,
      siteName: SITE_NAME,
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description,
    },
    alternates: {
      canonical: url,
    },
  };

  if (!overrides) return base;

  return {
    ...base,
    ...overrides,
    openGraph: { ...base.openGraph, ...overrides.openGraph },
    twitter: { ...base.twitter, ...overrides.twitter },
    alternates: { ...base.alternates, ...overrides.alternates },
  };
}
