# Metadata Code Examples — Next.js 16

Detailed code examples for the Next.js 16 Metadata API. See SKILL.md for patterns and rules.

## Root layout metadata (static)

```tsx
// apps/web/app/layout.tsx
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  metadataBase: new URL('https://cryptoduels.gg'),
  title: { default: 'CryptoDuels — Duelos P2P en Ronin', template: '%s | CryptoDuels' },
  description: 'Duelos P2P con USDC en la blockchain Ronin.',
  openGraph: {
    title: 'CryptoDuels — Duelos P2P en Ronin',
    description: 'Duelos instantaneos con USDC. Verificados por VRF en Ronin.',
    images: ['/og-default.jpg'], locale: 'es_ES', type: 'website', siteName: 'CryptoDuels',
  },
  twitter: { card: 'summary_large_image', site: '@CryptoDuels' },
  alternates: { canonical: '/' },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0a0a0a' };
```

## Dynamic metadata (per-page)

```tsx
// apps/web/app/(public)/games/[slug]/page.tsx
import type { Metadata, ResolvingMetadata } from 'next';
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const game = GAMES[slug];
  if (!game) return {};
  return {
    title: game.title,
    description: game.description,
    openGraph: { images: [`/og-games/${slug}.jpg`] },
    alternates: { canonical: `/games/${slug}` },
  };
}
```

## Streaming metadata notes

- generateMetadata streams for regular users; bots receive blocking metadata by default.
- Customize with htmlLimitedBots in next.config.ts.
- Use React cache() for shared metadata/page data fetches.

## App screens: noindex via layout

```tsx
// apps/web/app/(app)/layout.tsx
export const metadata = { robots: { index: false, follow: false } };
```
