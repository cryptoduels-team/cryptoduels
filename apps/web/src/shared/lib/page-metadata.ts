/** Factory for Next.js 16 generateMetadata with Open Graph and Twitter cards. */

import type { Metadata } from 'next';
import { webEnv } from '@/config/env.server';

const SITE_NAME = 'CryptoDuels';

interface PageMetadataConfig {
  title: string;
  description: string;
  path: string;
  overrides?: Partial<Metadata>;
}

const DEFAULT_OG_IMAGE = { url: '/og-default.jpg' };

export function createPageMetadata({
  title,
  description,
  path,
  overrides,
}: PageMetadataConfig): Metadata {
  const baseUrlStr = webEnv.NEXT_PUBLIC_SITE_URL || 'https://cryptoduels.app';
  const metadataBase = new URL(baseUrlStr);
  const fullTitle = `${title} | ${SITE_NAME}`;
  const url = `${baseUrlStr}${path}`;

  const base: Metadata = {
    metadataBase,
    title: fullTitle,
    description,
    robots: { index: true, follow: true },
    openGraph: {
      title: fullTitle,
      description,
      url,
      siteName: SITE_NAME,
      type: 'website',
      locale: 'es_ES',
      images: [DEFAULT_OG_IMAGE],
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
