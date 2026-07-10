import type { Metadata } from 'next';

/** Production site URL — single source of truth for metadata, sitemap, robots. */
export const SITE_URL = 'https://cryptoduels.gg';

/** Root layout metadata — public landing page, indexable. */
export const rootMetadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'CryptoDuels — Duelos P2P en Ronin',
    template: '%s | CryptoDuels',
  },
  description: 'Duelos P2P con USDC en la blockchain Ronin. Resultados verificados por VRF.',
  manifest: '/manifest.json',
  openGraph: {
    title: 'CryptoDuels — Duelos P2P en Ronin',
    description: 'Duelos instantáneos con USDC. Verificados por VRF en Ronin.',
    locale: 'es_ES',
    type: 'website',
    siteName: 'CryptoDuels',
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/opengraph-image'],
  },
};

/** Private route metadata — noindex + nofollow for authenticated routes. */
export const privateRouteMetadata: Metadata = {
  robots: { index: false, follow: false },
};
