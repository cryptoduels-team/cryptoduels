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

/**
 * Metadata of every route in the `(app)` and `(matchmaking)` groups.
 *
 * Titles carry no brand: the root layout template is `'%s | CryptoDuels'`, so a
 * title that already ends in the brand renders as `X — CryptoDuels | CryptoDuels`.
 * Each route carries its own description instead of inheriting the root one
 * verbatim. Routes that stay wallet-gated (`lobby`, `duel`) declare no `robots`
 * field at all, so they keep inheriting the group `noindex`.
 *
 * Frozen because pages and tests import the same object by reference: a consumer
 * that mutates it would silently rewrite another route's metadata.
 */
export const gamesMetadata: Readonly<Metadata> = Object.freeze({
  title: 'Juegos',
  description:
    'Catálogo de juegos de CryptoDuels: duelos 1v1 de habilidad y de azar verificada, con USDC en la blockchain Ronin.',
  // Public catalog: renders without a wallet, so it opts out of the noindex that
  // the (app) route group applies to everything else.
  robots: Object.freeze({ index: true, follow: true }),
});

export const practicaMetadata: Readonly<Metadata> = Object.freeze({
  title: 'Modo práctica',
  description:
    'Entrena cada juego de CryptoDuels en modo práctica, sin USDC en juego, antes de retar a un oponente real.',
  robots: Object.freeze({ index: true, follow: true }),
  // ?game= selects one game; every variant is the same page.
  alternates: Object.freeze({ canonical: '/practica' }),
});

export const lobbyMetadata: Readonly<Metadata> = Object.freeze({
  title: 'Salón',
  description:
    'Salón de duelos: elige juego y nivel de entrada, encuentra oponente y empieza tu duelo 1v1 en Ronin.',
});

export const duelMetadata: Readonly<Metadata> = Object.freeze({
  title: 'Duelo',
  description:
    'Duelo en curso con resultado verificado on-chain por VRF, y el bote y el premio visibles en todo momento.',
});
