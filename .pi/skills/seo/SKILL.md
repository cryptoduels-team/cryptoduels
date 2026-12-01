---
name: seo
description: "SEO optimization for CryptoDuels — Next.js 16 App Router metadata API (ResolvingMetadata parent, htmlLimitedBots, React cache()), structured data, PWA/Serwist crawlability, ARIA 1.3 impact on Core Vitals, sitemap/robots, Spanish locale (es-ES), GSAP ScrollTrigger considerations, Web3 crawlability, Google AI Optimization Guide (llms.txt neutral: Google Search ignores it), Preferred sources/image"
license: MIT
metadata:
  author: web-quality-skills (adapted for CryptoDuels)
  version: "2.13"
  updated: "2026-11-24"
  stack: "Next.js 16.4.5 (project pin) / 16.4.6 (latest), React 19.3.1 (reactCompiler stable), App Router, TanStack Query 5.103.1 (project pin) / 5.104.x (latest), web-vitals 6.2.x, Tailwind CSS 4, GSAP 3.15, PWA (Serwist 9.5+), ARIA 1.3"
scope: design
auto_invoke:
  - "improve SEO"
  - "optimize for search"
  - "fix meta tags"
  - "add structured data"
  - "sitemap"
  - "search engine optimization"
---

# SEO optimization — CryptoDuels

SEO for a Web3 P2P gaming platform on Ronin. Focus on **public pages** (landing, games info, FAQ, legal) — app screens behind wallet auth are NOT indexable.

> **2026 reality check**: AI Overviews appear in ~48% of tracked queries (BrightEdge, Feb 2026) and reduce organic CTR 18-25% on informational queries (Pew Research, 2025-2026). Google's official stance (July 2026): optimizing for generative AI search IS optimizing for search — no special tactics needed. Traditional SEO fundamentals remain what matters. See [references/ai-search-2026.md](references/ai-search-2026.md).

## Scope: what to optimize vs what to skip

| Page type | SEO treatment | Why |
|-----------|---------------|-----|
| Landing page (`/`) | Full optimization | Primary acquisition channel |
| Game info pages (public) | Full optimization | Keyword targets |
| FAQ, legal, about | Standard metadata | Informational, trust signals |
| Lobby, deposit, matchmaking | `noindex` | Behind wallet auth, dynamic state |
| Duel screens, game UI | `noindex` | Ephemeral, user-specific |

**Rule**: If the page requires wallet connection to show meaningful content, it gets `noindex`.

---

## Next.js 16 metadata API

NEVER use `next/head` or `next-seo` — use the built-in Metadata API exclusively. Key patterns: `metadataBase` in root layout, `title.template`, `generateMetadata` with `ResolvingMetadata` parent, `htmlLimitedBots` for bot streaming control, React `cache()` for memoization. Private screens inherit `robots: { index: false }` from `privateRouteMetadata` (`apps/web/src/shared/lib/site-metadata.ts`), applied by `app/(interactive)/(app)/layout.tsx` and `app/(interactive)/(matchmaking)/layout.tsx`.

**Note**: `experimental.useCache` was the experimental gateway to Cache Components in early Next.js 16 betas — it was stabilized as `cacheComponents` (now default). `edgeRuntime` and `dynamicIO` are fully removed in 16.3.5; do not reference them in config.

**Canonical docs (verified 2026-11-24)** — the old `/docs/app/building-your-application/seo` path **returns 404**; do not cite it in ADRs, PRs or skills:

- Metadata + OG images: <https://nextjs.org/docs/app/getting-started/metadata-and-og-images>
- `generateMetadata` reference (full field list, incl. `pagination`): <https://nextjs.org/docs/app/api-reference/functions/generate-metadata>
- `sitemap` file convention: <https://nextjs.org/docs/app/api-reference/file-conventions/metadata/sitemap>
- `robots` file convention: <https://nextjs.org/docs/app/api-reference/file-conventions/metadata/robots>

> **Full code examples** (root layout, dynamic metadata, noindex layout, streaming notes): see [references/metadata-examples.md](references/metadata-examples.md)

---

## Sitemap (programmatic)

```tsx
// apps/web/app/sitemap.ts
import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/shared/lib/site-metadata';

export default function sitemap(): MetadataRoute.Sitemap {
  const staticPages = [
    { url: SITE_URL, changeFrequency: 'weekly' as const, priority: 1.0 },
    { url: `${SITE_URL}/games`, changeFrequency: 'monthly' as const, priority: 0.8 },
    { url: `${SITE_URL}/faq`, changeFrequency: 'monthly' as const, priority: 0.5 },
    { url: `${SITE_URL}/terms`, changeFrequency: 'yearly' as const, priority: 0.3 },
    { url: `${SITE_URL}/privacy`, changeFrequency: 'yearly' as const, priority: 0.3 },
  ];

  const gamePages = ['coin-flip', 'dice', 'higher-lower'].map((slug) => ({
    url: `${SITE_URL}/games/${slug}`,
    changeFrequency: 'monthly' as const,
    priority: 0.7,
  }));

  return [...staticPages, ...gamePages];
}
```

Served automatically at `/sitemap.xml`. No plugin needed.

**`lastmod` — do not fake it.** Google **ignores `<priority>` and `<changefreq>`** entirely and only uses `<lastmod>` "if it's consistently and verifiably (for example by comparing to the last modification of the page) accurate" ([Google — Build and submit a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)). `lastModified: new Date()` emits the build timestamp, which is not a content-change date — omit the field instead (`apps/web/app/sitemap.ts` already does, and documents why). `<priority>`/`<changefreq>` stay in the `MetadataRoute` type, so emitting them is harmless, not useful.

**Sitemap content rule**: only list indexable pages. Listing a route that inherits `noindex` (anything under `(interactive)/(app)` or `(interactive)/(matchmaking)` without an explicit opt-out such as `/games` or `/practica`) asks crawlers to fetch a page that refuses indexing.

> **Next.js 16+**: Multiple sitemaps use `generateSitemaps()` + `id: Promise<string>`. Image/video sitemaps supported via `images` and `videos` properties. Localized via `alternates.languages` on each entry.

---

## robots.ts (programmatic)

```tsx
// apps/web/app/robots.ts
import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/app/', '/lobby/', '/deposit/', '/matchmaking/', '/duel/'],
      },
    ],
    sitemap: 'https://cryptoduels.gg/sitemap.xml',
    // Next.js 16.3+: "other" field for NGINX-style AI crawler blocking.
    // Blocks crawlers that don't support robots.txt (GPT-5, etc.) by returning
    // a robots.html that denies access — see htmlLimitedBots for HTML-level control.
    // other: ['GPTBot', 'ClaudeBot', 'CCBot', 'Google-Extended'], // optional
  };
}
```

**Key**: Block all app screens (wallet-gated). Allow landing + public info pages.

### AI crawler control (2026)

Google's official [AI Optimization Guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) (published 2026-05-15, with later updates — [Google Search Updates](https://developers.google.com/search/updates)) is the primary source for AI search optimization. Standard robots.txt and meta robots remain the canonical mechanisms. **llms.txt**: Google's position, clarified 2026-06-15, is that it is "completely fine" to maintain an llms.txt — but Google Search **ignores it entirely** (no help, no harm): neutral SEO, not an optimization tactic. Full quote and crawler policy in [references/ai-search-2026.md](references/ai-search-2026.md).

**Preferred sources** (AI Overviews + AI Mode, [2026-05-27](https://developers.google.com/search/updates)): readers can prioritize or exclude a site as an AI citation source; Google added an interactive custom button to steer users (2026-08-20). CryptoDuels action = keep the entity strategy (`Organization.sameAs`/`knowsAbout`) so we are eligible when cited — see [references/ai-search-2026.md](references/ai-search-2026.md).

**Decision for CryptoDuels** (business/legal, not pure SEO):
- Allow citation crawlers (PerplexityBot, OAI-SearchBot) — they surface your content in search results
- Block pure training crawlers (GPTBot, ClaudeBot, CCBot, Google-Extended) — they use content for model training without surfacing your links
- Use `htmlLimitedBots` in `next.config` for crawlers that don't support robots.txt
- Use `robots.ts` rules for crawlers that respect robots.txt
- Document the rationale in `robots.ts` as a comment

See [references/ai-search-2026.md](references/ai-search-2026.md) for full crawler policy details.

### Deprecated / removed runtime configs

| Old config | Status | Replacement |
|-----------|--------|-------------|
| `experimental.useCache` | Deprecated (16.3) → removed | Use **Cache Components** (`cacheComponents: true` in `next.config`) |
| `experimental.dynamicIO` | Removed (16.3+) | Streaming metadata is the default; use `htmlLimitedBots` for bot control |
| `edgeRuntime` | Removed (16.3+) | Use `runtime: 'nodejs'` or omit (default). Edge runtime no longer supported. |

**Action**: Audit `next.config.ts`/`.js` for any legacy `experimental.*` or `edgeRuntime` keys and remove them. If you need cache-aware components, set `cacheComponents: true` (stable default in 16.3.5+).

### Version floor: Next.js 16.4.5 (current project pin)

`apps/web/package.json` pins **`next: 16.4.5`** (published 2026-11-03). No advisory is open against it as of **2026-11-17** — it is itself the fix for the two newest ones:

- [GHSA-vc7v-qv4w-wrv8](https://github.com/advisories/GHSA-vc7v-qv4w-wrv8) — cache leak across root `params` in nested `'use cache'` functions via delayed inner-stream metadata. Introduced 16.2.0, **fixed in 16.4.5**.
- [GHSA-mfr8-8qww-v76h](https://github.com/advisories/GHSA-mfr8-8qww-v76h) — information disclosure across root params when a `'use cache'` function is called through `unstable_cache()`. Introduced 16.3.0, **fixed in 16.4.5**.

**`16.4.6` (2026-11-09)** is a bug-fix backport with **no security content** ([release](https://github.com/vercel/next.js/releases/tag/v16.4.6), `dist-tag latest` = 16.4.6). Bumping is housekeeping, not a P0.

Earlier floors, still relevant when reading pre-November PRs: 16.3.3 fixed the AVIF + Windows unauthenticated RCEs ([GHSA-2xp9-vwfh-vxw4](https://github.com/vercel/next.js/releases/tag/v16.3.3), [GHSA-p293-qw3h-jr36](https://github.com/vercel/next.js/releases/tag/v16.3.3)); **16.3.6 fixed the `next/og` ImageResponse RCE** ([GHSA-vcvr-r3jv-pc5j](https://github.com/vercel/next.js/releases/tag/v16.3.6)) — that one matters for every dynamic OG route; 16.3.8 patched 7 advisories disclosed 2026-09-30 (incl. GHSA-cjq9-62q9-8jv4 high SSRF in the image optimizer).

**Action for CryptoDuels**: keep `next` at **`>= 16.4.5`** in `apps/web/package.json`. Any SEO work touching `next/image` output formats, `next/og` dynamic routes, or `'use cache'` is safe only from that version up.

### Next.js 16+ async params in image/icon/sitemap (breaking)

In Next.js 16, `params` and `id` in `opengraph-image`, `twitter-image`, `icon`, `apple-icon`, and `sitemap` functions are now `Promise<T>` (async). Always `await` them.

```tsx
// opengraph-image.tsx — Next.js 16+
export default async function Image({
  params,
  id,
}: {
  params: Promise<{ slug: string }>
  id: Promise<string>
}) {
  const { slug } = await params
  const imageId = await id
  // ...
}
```

```ts
// sitemap.ts — Next.js 16+ (multiple sitemaps)
export async function generateSitemaps() {
  return [{ id: 0 }, { id: 1 }]
}

export default async function sitemap({
  id,
}: {
  id: Promise<string>
}): Promise<MetadataRoute.Sitemap> {
  const pageId = await id
  // Google's limit: 50,000 URLs per sitemap
  // ...
}
```

### Turbopack cache (production default — Next.js 16.3.5)

Turbopack is the default bundler in production builds for Next.js 16.3.5+. It includes a content-hash cache that automatically invalidates on source changes. **SEO impact**: faster cold starts and incremental builds mean your sitemap and robots.ts regenerate faster during CI/CD previews. No config change needed.

### Image and video sitemaps (Next.js 16)

Add `images` and `videos` properties to sitemap entries for media-rich site indexing. VideoObject structured data gained `creator` and updated `interactionStatistic` types (2026-09-24, [Google Search Updates](https://developers.google.com/search/updates)) — include `creator` on any video schema added later.

```tsx
import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/shared/lib/site-metadata'

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${SITE_URL}/games/coin-flip`,
      changeFrequency: 'monthly' as const,
      priority: 0.7,
      images: [`${SITE_URL}/og/coin-flip.png`],
      videos: [
        {
          title: 'Coin Flip — CryptoDuels Game',
          thumbnail_loc: `${SITE_URL}/thumbs/coin-flip.jpg`,
          description: 'Play Coin Flip P2P duels with USDC on Ronin',
        },
      ],
    },
  ]
}
```

### Sitemap localization

Add `alternates.languages` to each sitemap entry for hreflang support.

```tsx
import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/shared/lib/site-metadata'

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE_URL,
      changeFrequency: 'weekly' as const,
      priority: 1.0,
      alternates: {
        languages: {
          es: '/',
          en: '/en',
        },
      },
    },
  ]
}
```

---

## Streaming metadata and Cache Components

Next.js 16 streaming metadata improves perceived performance by rendering UI before `generateMetadata` resolves. Bots that can't execute JS (Googlebot runs JS, but Facebook/Slack don't) get blocking metadata via `htmlLimitedBots`.

Cache Components are **stable and enabled by default** in Next.js 16.3.5+ (previously `cacheComponents: true` was experimental). When enabled, `generateMetadata` follows the same caching rules as other Server Components: it is memoized across requests when possible, and defers to request time when accessing runtime data (`cookies()`, `headers()`, `params`, `searchParams`) or uncached data fetching.

### `generateMetadata` + `'use cache'` — return value must be serializable

If `generateMetadata` is marked `'use cache'`, its return value goes through Cache Function serialization and **`URL` instances are not supported**. `metadataBase` must then be returned as a string (`new URL(SITE_URL).toString()`). Verbatim from the reference: "When `generateMetadata` uses `'use cache'`, its return value must be serializable. `URL` instances are not supported by Cache Functions, so values such as `metadataBase` should be returned as strings (for example, `url.toString()`)" ([generateMetadata reference](https://nextjs.org/docs/app/api-reference/functions/generate-metadata)).

That constraint does **not** apply to the current `apps/web/src/shared/lib/site-metadata.ts`: it exports a static `metadata` object with `metadataBase: new URL(SITE_URL)`, which is not a cached function. Re-check it the day a page adds `'use cache'` to `generateMetadata`.

### `ensureStatic` and `navigation()`/`prefetch()` (Next.js 16.4)

Next.js 16.4 adds `export const ensureStatic = 'shell' | 'prefetch' | 'navigation'` — the build **fails** if dynamic content leaks back into a page that must stay static ([Next.js 16.4 announcement](https://nextjs.org/blog/next-16-4)). For CryptoDuels this is the guarantee that public SEO pages (landing, games info, legal) keep their static SSR: adding a `headers()` or `cookies()` read on one of them breaks the build instead of silently degrading LCP/crawlability. `navigation()` and `prefetch()` from `next/cache` let you exclude cached content from prefetched shells so stale data does not render in the static layer.

### `pagination` metadata field (Next.js 16.4)

Next.js 16.4 added `metadata.pagination` — "describes the previous and next pages in a paginated sequence" ([reference](https://nextjs.org/docs/app/api-reference/functions/generate-metadata), [v16.4.0 release](https://github.com/vercel/next.js/releases/tag/v16.4.0)):

```tsx
export const metadata: Metadata = {
  pagination: {
    previous: 'https://cryptoduels.gg/historial?page=1',
    next: 'https://cryptoduels.gg/historial?page=3',
  },
};
```

Relevant only for **public, indexable paginated lists** (a public duel-history or leaderboard pager). It complements `alternates.canonical`, it does not replace it. If the list is behind wallet auth, `noindex` applies and `pagination` adds nothing.

### DynamicMarker pattern — forced deferred metadata with static content

If metadata needs runtime data but the page should still prerender statically, use a `DynamicMarker`:

```tsx
// app/page.tsx — Next.js 16+ with Cache Components
import { Suspense } from 'react'
import { cookies } from 'next/headers'
import { connection } from 'next/server'

export async function generateMetadata() {
  const token = (await cookies()).get('token')?.value
  // fetch personalized metadata using token
  return { title: 'Personalized Title' }
}

const Connection = async () => {
  await connection()
  return null
}

async function DynamicMarker() {
  return (
    <Suspense>
      <Connection />
    </Suspense>
  )
}

export default function Page() {
  // Static content prerenders; DynamicMarker signals deferred metadata
  return (
    <>
      <article>Static content</article>
      <DynamicMarker />
    </>
  )
}
```

The `DynamicMarker` component renders nothing but tells Next.js the page has intentional dynamic content. Static content still prerenders normally inside `Suspense`.

See also: `blocking-prerender-metadata-runtime` and `blocking-prerender-metadata-dynamic` error docs in Next.js.

---

## Structured data (JSON-LD)

Render JSON-LD in Server Components. NEVER use `next-seo` for this. Format: JSON-LD only (Google's explicit recommendation).

> **2026 critical update**: Schema markup is now a **citation signal for AI Overviews and AI Mode** (confirmed publicly by Google, Microsoft, and ChatGPT in 2025). Sites with strong entity disambiguation (`sameAs`, `knowsAbout`, Wikidata links) get cited more frequently. **Full schema patterns + 2026 strategy in [references/structured-data-2026.md](references/structured-data-2026.md)** — Organization, WebSite, WebApplication, VideoGame, BreadcrumbList, FAQ, with `@graph` nesting.

### Minimal helper

```tsx
// Server Component — reusable
function JsonLd<T>({ data }: { data: T }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}
```

### Required schema for CryptoDuels (priority order)

| Page | Schema | Notes |
|------|--------|-------|
| Root layout | `Organization` (with `sameAs` + `knowsAbout`) | Required day 1 |
| Landing | `WebApplication` (applicationCategory: `GameApplication`) | Required |
| Per-game | `VideoGame` + `BreadcrumbList` + `ImageObject` | Required when games pages launch — `ImageObject.url` = exact OG image URL (preferred image) |
| FAQ | `FAQPage` | For AI citation only — see warning below |
| All public | `WebSite` (with `SearchAction` if search exists) | Recommended |

### FAQPage warning — definitivamente eliminado (mayo 2026)

**FAQPage rich results fueron eliminados de Google Search el 7 mayo 2026** (fuente primaria: [Google Search Updates](https://developers.google.com/search/updates) — "Deprecating the FAQ rich result feature", 2026-05-08). Google retiró también el reporte en Search Console y el soporte en el Rich Results Test en junio 2026 — la documentación `/search/docs/appearance/structured-data/faqpage` fue eliminada de Search Central el 2026-06-15; ya no es un destino citable.

El schema sigue siendo útil exclusivamente como señal de citación para AI Overviews y ChatGPT — los modelos lo extraen para componer respuestas directas. **Implementar para AI extraction**, nunca para rich snippets. No esperar ningún resultado visual en SERPs.

**Review snippet constraint (2026-07-24)**: if `aggregateRating` is ever added to `VideoGame`, Google's updated guidelines prohibit marking up **undisclosed incentivized reviews** ([Google — Review snippet guidelines](https://developers.google.com/search/docs/appearance/structured-data/review-snippet#guidelines)). No fake or comped ratings — YMYL-adjacent crypto/gaming is exactly where manual actions land.

### Validation

- [Google Rich Results Test](https://search.google.com/test/rich-results) — eligibility check
- [Schema.org Validator](https://validator.schema.org/) — syntax check (more permissive)
- Search Console URL Inspection — verify what Google parsed in production

**ARIA 1.3 note (Jul 2026)**: `aria-details` is a new attribute that accepts multiple IDREFs — use when connecting content to supplementary information without hiding it from screen readers. Does not replace HTML attributes (`aria-describedby` for single reference). `aria-atomic` no longer defaults to `false` — must be declared explicitly. See [ARIA 1.3 Editor's Draft](https://w3c.github.io/aria/).

**ARIA 1.3 breaking**: `aria-errormessage` now accepts IDREF list (multiple references). `aria-level` restricted to values 1-6 only.

**Security**: `JSON.stringify` is safe when we control the data. If user-generated content ever enters JSON-LD, sanitize `<` as `<` to prevent XSS.

### WCAG 3.0 status (2026)

WCAG 3.0 is currently a **Working Draft** (Mar 2026) with a Bronze/Silver/Gold conformance model. Target release: ~2028-2030. **Not adoptable yet.** Continue targeting WCAG 2.2 AA as the compliance baseline. Monitor [W3C WCAG page](https://www.w3.org/WAI/standards-guidelines/wcag/) for updates.

---

## Spanish locale SEO (es-ES)

- `<html lang="es">` already set (correct for single-language site)
- **Title case prohibited**: "Cara o cruz" not "Cara o Cruz" (RAE + project convention)
- **Keyword targets**: "duelos cripto", "juegos blockchain", "duelos P2P USDC", "Ronin blockchain juegos"
- **Meta descriptions**: 150-160 chars, natural Spanish, include primary keyword
- **NEVER "apuestas" or "casino"**: Use "duelos", "desafíos", "partidas". P2P facilitator, not gambling. Also **ranking penalty risk** (YMYL/gambling category triggers stricter quality thresholds)
- **Structured data `inLanguage`**: Always `"es-ES"` for Spanish content
- **OG locale**: `openGraph.locale: 'es_ES'` (underscore for OG protocol)

If English added later:

```tsx
alternates: {
  canonical: '/',
  languages: { 'es-ES': '/', 'en': '/en', 'x-default': '/' },
}
```

---

## GSAP ScrollTrigger and SEO

The landing page uses GSAP ScrollTrigger for scroll-based animations. Key SEO considerations:

### Content visibility for crawlers

**Problem**: GSAP animations often start elements at `opacity: 0` or `translateY(100px)`. Googlebot renders JavaScript but may not scroll — content could appear "hidden".

**Solution**: SSR renders full content visible. GSAP animates AFTER hydration.

```tsx
// Pattern: content is visible in SSR, animated only client-side
'use client';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export function HeroSection() {
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    // Elements start visible in HTML (no CSS opacity:0)
    // GSAP sets initial state and animates
    gsap.from('.hero-text', {
      opacity: 0,
      y: 50,
      duration: 1,
      scrollTrigger: { trigger: '.hero-text', start: 'top 80%' },
    });
  }, { scope: containerRef });

  return (
    <div ref={containerRef}>
      {/* Content is fully visible in SSR — no inline opacity:0 */}
      <h1 className="hero-text">Duelos P2P en Ronin</h1>
    </div>
  );
}
```

### Critical rules

| Rule | Why |
|------|-----|
| NEVER set `opacity: 0` in CSS/inline styles on SEO content | Googlebot sees the initial HTML — hidden content may be devalued |
| Use `gsap.from()` not `gsap.to()` for reveal animations | `from()` starts hidden and reveals; the SSR HTML is the "visible" end state |
| All heading text in SSR HTML, never injected by JS | Crawlers index the server-rendered HTML |
| `prefers-reduced-motion` via `gsap.matchMedia()` | Accessibility + avoids CLS for users who disable animations |
| Lazy-load GSAP only on landing page | Don't bloat app screen bundles with animation code |

### Reduced motion support

```tsx
useGSAP(() => {
  const mm = gsap.matchMedia();

  mm.add('(prefers-reduced-motion: no-preference)', () => {
    gsap.from('.feature-card', {
      opacity: 0, y: 30, stagger: 0.15,
      scrollTrigger: { trigger: '.features', start: 'top 75%' },
    });
  });

  // If reduced motion preferred: no animations, content stays visible
}, { scope: containerRef });
```

---

## Web3-specific crawlability

### The wallet-gate problem

Googlebot always sees the "disconnected wallet" state. SEO-critical content MUST render without wallet connection.

| Content | Crawlable? | Action |
|---------|-----------|--------|
| Landing hero, feature grid, CTA | Yes | Fully SSR at `app/(interactive)/page.tsx` — static content, no wallet |
| Game rules, tier info | Yes | Static pages at the top level (`app/privacy`, `app/terms`, `app/accesibilidad`, …) |
| FAQ, terms, privacy | Yes | Static pages |
| Lobby (requires auth) | No | `noindex` via `app/(interactive)/(app)/layout.tsx` |
| Duel UI, deposit flow | No | `noindex` + `robots.txt` disallow |
| Live stats (if public) | Conditional | SSR with ISR if needed |

**noindex must be server-side** (Google clarified: noindex + JavaScript behavior is "not well defined" — December 2025; robots meta tags outside `<head>` documented — March 2026; [Google Search Updates](https://developers.google.com/search/updates)): `noindex` applied only from JavaScript has **undefined behavior** — Google may or may not honor it. The `robots: { index: false }` emitted by `privateRouteMetadata` from `app/(interactive)/(app)/layout.tsx` and `app/(interactive)/(matchmaking)/layout.tsx` must ship in the original server-rendered HTML; NEVER gate indexing client-side on wallet detection (e.g., flipping `index: true` after connect). If the crawler sees one HTML response, that response's robots directive is what counts ([Google — JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)).

### Heavy Web3 libraries and performance

Web3 libraries (wagmi, viem, wallet connectors) are large. They impact Core Web Vitals on pages where they load.

**Rule**: NEVER import wallet/Web3 code on public SEO pages. In this repo the split is already in place and load-bearing: `apps/web/app/layout.tsx` is pure server HTML with **no client component and no Web3 provider** (measured 2026-11-08: a single client component there cost 126 KB gzip on every static page); the landing at `app/(interactive)/page.tsx` gets query/motion providers but **not** the wallet, which starts one level deeper in `app/(interactive)/(app)/layout.tsx`.

```tsx
// apps/web/app/layout.tsx — no 'use client', no provider, no wallet
import { rootMetadata } from '@/shared/lib/site-metadata';
export const metadata = rootMetadata;

// apps/web/app/(interactive)/(app)/layout.tsx — wallet + socket start here
export const metadata = privateRouteMetadata; // robots: { index: false, follow: false }

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <WalletShell>
      <WsShell>
        <AppShell>{children}</AppShell>
      </WsShell>
    </WalletShell>
  );
}
```

Keeping the root layout free of client code is a SEO decision as much as a bundle one: it keeps LCP/INP on `/`, `/privacy`, `/terms` and `/accesibilidad` independent of the wallet stack.

> **Core Web Vitals reminder**: INP became a ranking signal in March 2024 and remains the primary interaction metric in 2026. LCP threshold is still 2.5s (the "lowered to 2.0s" claim circulating in clickbait blogs is **false**). See `core-web-vitals` skill.

> **Next.js 16.3.5+ `prefetchInlining`**: Prefetching is enabled by default for `next/image` and `next/link`. The inlining strategy injects critical resource hints directly into the rendered HTML (no separate prefetch request). **SEO impact**: Can improve LCP by preloading images and fonts above the fold without manual `<link rel="preload">`. Verify LCP with PageSpeed Insights after enabling. Not a replacement for proper image sizing and font display strategies.
>
> **TanStack Query**: Project pin is **5.103.1** (lockfile, `pnpm-lock.yaml`); latest is **5.104.1** (2026-10-02). The recommended pattern for server-side prefetching shifted from `queryClient.prefetchQuery()` to `queryClient.query()` — the latter is now the single source of truth for fetching data in Server Components, with automatic dedupe across parallel components. For SEO metadata that depends on async data, prefer `queryClient.query()` to avoid double-fetching. Note: 5.104.x moved the build to Vite 8 (build-time only, no runtime API change).
>
> **PWA + SEO (Serwist 9.5+)**: The PWA service worker can affect crawlability if misconfigured. Key SEO considerations:
> - **Cache API**: Ensure Googlebot (`Googlebot` UA) is not blocked from fetching critical content by the service worker cache. Use the `navigateFallback` / `navigationPreload` patterns judiciously.
> - **Stale-while-revalidate**: For content-heavy pages (landing, game info), serve cached HTML and revalidate in background — Googlebot gets instant content.
> - **`scope`**: The service worker scope should not restrict Googlebot's ability to crawl subpaths.
> - See `pwa-mobile-optimization` skill for full Serwist setup.

---

## Reference material

El contenido de profundidad de este documento vive en [`references/ai-search-era-2026-what-google-officiall.md`](references/ai-search-era-2026-what-google-officiall.md): AI search era (2026) — what Google officially says, Clickbait myths to ignore (Google-verified), On-page SEO checklist, Anti-patterns, Tools, References.
