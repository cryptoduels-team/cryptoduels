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
// apps/web/app/games/[slug]/page.tsx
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
// apps/web/app/(interactive)/(app)/layout.tsx
export const metadata = privateRouteMetadata; // { robots: { index: false, follow: false } }
```

This MUST be a static server-exported `metadata` object so the directive ships in the original server-rendered HTML. `noindex` applied only from JavaScript has undefined behavior per Google ([JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)) — never flip `index: true` client-side after wallet detection.

---

## Deprecated (Next.js 16.3+, gone in 16.4.x)

- `experimental.edgeRuntime` — deprecated, safe to remove. Has no impact on metadata behavior.
- `experimental.dynamicIO` — deprecated in 16.3. Previously controlled server component rendering after hydration for metadata. The new default behavior (streaming metadata for bots via `htmlLimitedBots`) replaces its use case. **Action**: Remove from `next.config.ts`/`.js`.
- Old docs path `/docs/app/building-your-application/seo` — 404 since 2026; canonical pages are `/docs/app/getting-started/metadata-and-og-images` and `/docs/app/api-reference/functions/generate-metadata`.

## `'use cache'` + `generateMetadata` (Next.js 16.4.x)

`metadataBase: new URL(SITE_URL)` is fine in a static `export const metadata`. If `generateMetadata` is marked `'use cache'`, its return value must be serializable and `URL` instances are not supported — return `metadataBase` as `new URL(SITE_URL).toString()` ([reference](https://nextjs.org/docs/app/api-reference/functions/generate-metadata)).

Next.js 16.4 also adds `metadata.pagination = { previous, next }` with absolute URLs, for public indexable paginated lists.
