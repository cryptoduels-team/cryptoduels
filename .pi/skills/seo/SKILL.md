---
name: seo
description: "SEO optimization for CryptoDuels — Next.js 16 App Router metadata API (ResolvingMetadata parent, htmlLimitedBots, React cache()), structured data, ARIA 1.3 impact on Core Vitals, sitemap/robots, Spanish locale (es-ES), GSAP ScrollTrigger considerations, Web3 crawlability, Google AI Optimization Guide (llms.txt de-emphasized), Preferred sources/image"
license: MIT
metadata:
  author: web-quality-skills (adapted for CryptoDuels)
  version: "2.7"
  updated: "2026-09-01"
  stack: "Next.js 16.3.4+, App Router, Tailwind CSS 4, GSAP 3.15, ARIA 1.3, Google AI Optimization Guide (2026-07-10)"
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

NEVER use `next/head` or `next-seo` — use the built-in Metadata API exclusively. Key patterns: `metadataBase` in root layout, `title.template`, `generateMetadata` with `ResolvingMetadata` parent, `htmlLimitedBots` for bot streaming control, React `cache()` for memoization. App screens use `robots: { index: false }` in `(app)/layout.tsx`.

> **Full code examples** (root layout, dynamic metadata, noindex layout, streaming notes): see [references/metadata-examples.md](references/metadata-examples.md)

---

## Sitemap (programmatic)

```tsx
// apps/web/app/sitemap.ts
import type { MetadataRoute } from 'next';

const BASE = 'https://cryptoduels.gg';

export default function sitemap(): MetadataRoute.Sitemap {
  const staticPages = [
    { url: BASE, lastModified: new Date(), changeFrequency: 'weekly' as const, priority: 1.0 },
    { url: `${BASE}/games`, lastModified: new Date(), changeFrequency: 'monthly' as const, priority: 0.8 },
    { url: `${BASE}/faq`, lastModified: new Date(), changeFrequency: 'monthly' as const, priority: 0.5 },
    { url: `${BASE}/terms`, lastModified: new Date(), changeFrequency: 'yearly' as const, priority: 0.3 },
    { url: `${BASE}/privacy`, lastModified: new Date(), changeFrequency: 'yearly' as const, priority: 0.3 },
  ];

const gamePages = ['coin-flip', 'dice', 'higher-lower'].map((slug) => ({
    url: `${BASE}/games/${slug}`,
    lastModified: new Date(),
    changeFrequency: 'monthly' as const,
    priority: 0.7,
  }));

  return [...staticPages, ...gamePages];
}
```

Served automatically at `/sitemap.xml`. No plugin needed.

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

Google's official AI Optimization Guide (2026-07-10) de-emphasizes special AI crawler handling. Standard robots.txt and meta robots remain the canonical mechanisms. The `htmlLimitedBots` config in Next.js remains relevant for HTML-level control of crawlers that don't parse robots.txt.

**Decision for CryptoDuels** (business/legal, not pure SEO):
- Allow citation crawlers (PerplexityBot, OAI-SearchBot) — they surface your content in search results
- Block pure training crawlers (GPTBot, ClaudeBot, CCBot, Google-Extended) — they use content for model training without surfacing your links
- Use `htmlLimitedBots` in `next.config` for crawlers that don't support robots.txt
- Use `robots.ts` rules for crawlers that respect robots.txt
- Document the rationale in `robots.ts` as a comment

See [references/ai-search-2026.md](references/ai-search-2026.md) for full crawler policy details.

### Deprecated: `experimental.dynamicIO` (Next.js 16.3)

`experimental.dynamicIO` is deprecated in Next.js 16.3.0. It previously controlled whether server components could render after hydration for metadata generation. The new default behavior (streaming metadata for bots via `htmlLimitedBots`) replaces its use case. **Action**: Remove any `experimental.dynamicIO` config from `next.config.ts`/`.js`.

### Version floor: Next.js 16.3.4 (security — 2026-08-31)

Next.js 16.3.3 fixed **two unauthenticated RCEs**: Windows-hosted servers ([GHSA-p293-qw3h-jr36](https://github.com/vercel/next.js/releases/tag/v16.3.3)) and Image Optimization via AVIF ([GHSA-2xp9-vwfh-vxw4](https://github.com/vercel/next.js/releases/tag/v16.3.3)). 16.3.3 shipped with AVIF **disabled**; 16.3.4 re-enabled it with the fix ([v16.3.4 release notes](https://github.com/vercel/next.js/releases/tag/v16.3.4)).

**Action for CryptoDuels**: bump `next` in `apps/web/package.json` from `16.3.2` → `16.3.4+` **before** using AVIF in OG/marketing assets (Vercel hosts the image optimizer; the AVIF RCE is reachable through it). Any SEO work touching `next/image` output formats waits on this bump.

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

### Image and video sitemaps (Next.js 16)

Add `images` and `videos` properties to sitemap entries for media-rich site indexing.

```tsx
import type { MetadataRoute } from 'next'

const BASE = 'https://cryptoduels.gg'

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${BASE}/games/coin-flip`,
      lastModified: new Date(),
      changeFrequency: 'monthly' as const,
      priority: 0.7,
      images: [`${BASE}/og/coin-flip.png`],
      videos: [
        {
          title: 'Coin Flip — CryptoDuels Game',
          thumbnail_loc: `${BASE}/thumbs/coin-flip.jpg`,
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

const BASE = 'https://cryptoduels.gg'

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: BASE,
      lastModified: new Date(),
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

When **Cache Components** (`cacheComponents: true`) is enabled, `generateMetadata` follows the same rules as other components. If metadata accesses runtime data (`cookies()`, `headers()`, `params`, `searchParams`) or uncached data fetching, it defers to request time.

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

**FAQPage rich results fueron eliminados de Google Search el 7 mayo 2026** (fuente: [Google Search Central](https://developers.google.com/search/blog/2025/11/update-on-our-efforts)). Google retiró también el reporte en Search Console y el soporte en el Rich Results Test en junio 2026 — la documentación `/search/docs/appearance/structured-data/faqpage` fue eliminada de Search Central el 2026-06-15 ([Google Search Updates](https://developers.google.com/search/updates)); ya no es un destino citable: usar el post del blog enlazado arriba como fuente primaria.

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
| Landing hero, feature grid, CTA | Yes | Fully SSR, public route |
| Game rules, tier info | Yes | Static pages under `(public)/` |
| FAQ, terms, privacy | Yes | Static pages |
| Lobby (requires auth) | No | `noindex` via `(app)/` layout |
| Duel UI, deposit flow | No | `noindex` + `robots.txt` disallow |
| Live stats (if public) | Conditional | SSR with ISR if needed |

**noindex must be server-side** (Google clarified 2026): `noindex` applied only from JavaScript has **undefined behavior** — Google may or may not honor it. The `robots: { index: false }` in `(app)/layout.tsx` must be emitted in the original server-rendered HTML; NEVER gate indexing client-side on wallet detection (e.g., flipping `index: true` after connect). If the crawler sees one HTML response, that response's robots directive is what counts ([Google — JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)).

### Heavy Web3 libraries and performance

Web3 libraries (wagmi, viem, wallet connectors) are large. They impact Core Web Vitals on pages where they load.

**Rule**: NEVER import wallet/Web3 code on public SEO pages. The landing page should not load wagmi or wallet providers.

```tsx
// apps/web/app/(public)/layout.tsx — NO WalletShell, NO QueryProvider with Web3
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

// apps/web/app/(app)/layout.tsx — Web3 providers here only
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <WalletShell>{children}</WalletShell>
    </QueryProvider>
  );
}
```

> **Core Web Vitals reminder**: INP became a ranking signal in March 2024 and remains the primary interaction metric in 2026. LCP threshold is still 2.5s (the "lowered to 2.0s" claim circulating in clickbait blogs is **false**). See `core-web-vitals` skill.

> **Next.js 16.3+ `prefetchInlining` (Aug 2026)**: Prefetching is now enabled by default for `next/image` and `next/link`. The inlining strategy injects critical resource hints directly into the rendered HTML (no separate prefetch request). **SEO impact**: Can improve LCP by preloading images and fonts above the fold without manual `<link rel="preload">`. Verify LCP with PageSpeed Insights after enabling. Not a replacement for proper image sizing and font display strategies.

---

## AI search era (2026) — what Google officially says

> **Google's official AI Optimization Guide** (last updated 2026-07-10): [developers.google.com/search/docs/fundamentals/ai-optimization-guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)

Google's definitive stance: **optimizing for generative AI search IS optimizing for search**. There is no separate "AEO" or "GEO" discipline. The best practices for SEO continue to be relevant because generative AI features on Google Search are rooted in core Search ranking and quality systems ([Google Search Central](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)).

### Core rules for CryptoDuels

1. **Traditional SEO fundamentals**: Create valuable, non-commodity content that's helpful, reliable, and people-first. Build clear technical structure. This is what matters for generative AI features ([Google Search Central](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide#create-valuable-content)).
2. **Structured data is NOT required for generative AI**: Google explicitly states "Structured data isn't required for generative AI search" — but it remains part of overall SEO strategy for rich results eligibility ([Google Search Central](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide#overfocusing-on-structured-data)).
3. **Schema markup still valuable for rich results**: Google AI Mode and ChatGPT use schema.org for entity verification and source selection, but this is a secondary benefit, not a generative-AI requirement. Implement for rich snippets, not as a "citation hack".
4. **AI Overviews ≠ death of SEO**: E-commerce queries trigger AI Overviews only ~4% of the time; transactional intent still goes through traditional SERP. CryptoDuels targets transactional/branded queries, so impact is low.
5. **Don't write content just for AI**: "You don't need to write in a specific way just for generative AI search" — write for humans ([Google Search Central](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide#rewrite-content-just-for-ai-systems)).
6. **llms.txt is irrelevant for Google Search**: Google explicitly says "LLMs.txt files and other 'special' markup... Google Search itself doesn't use them" and "Google Search ignores them" ([Google Search Central](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide#llms.txt)). You can create them for other services, but they neither help nor hurt rankings in Google Search.

### Publisher control features (Search Central, Aug 2026)

- **Preferred sources** — interactive custom button, documented 2026-08-20, available in AI Overviews and AI Mode in all languages. Readers tap it to prioritize (or exclude) your site as an AI citation source ([Google — Preferred sources](https://developers.google.com/search/docs/appearance/preferred-sources)). **CryptoDuels candidate**: landing page — being opt-in-prioritized for "duelos P2P USDC" queries is a durable AI-citation signal; pair with the `sameAs`/`knowsAbout` entity work.
- **Preferred image** — Google uses schema.org `ImageObject` and `og:image` to pick which image represents a page in results ([Google — Specify a preferred image](https://developers.google.com/search/docs/appearance/google-images#specify-preferred-image)). **CryptoDuels rule**: every game page includes an `ImageObject` in the `@graph` pointing at the **exact same URL** as its OG image — divergent URLs split the thumbnail signal.

### Measuring AI search visibility

Use the **Generative AI performance report** in Search Console — the official Google tool for tracking how content performs in generative AI features: [support.google.com/webmasters/answer/16984139](https://support.google.com/webmasters/answer/16984139).

### Agentic experiences (emerging)

AI agents (browser agents that interact with websites) are an emerging area. Google's guidance on agent-friendly website best practices: [web.dev/articles/ai-agent-site-ux](https://web.dev/articles/ai-agent-site-ux). Protocols like Universal Commerce Protocol (UCP) are emerging for Search agents. Not urgent, but worth monitoring.

---

## Clickbait myths to ignore (Google-verified)

| Myth | Reality | Source |
|------|---------|--------|
| "llms.txt is critical for AI search" | **False.** Google explicitly ignores llms.txt and says you don't need it. It won't help or hurt rankings. | [Google AI Optimization Guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide#llms.txt) |
| "You need special AI markup or machine-readable files" | **False.** Google: "You don't need to create new machine readable files, AI text files, markup, or Markdown to appear in Google Search." | [Google AI Optimization Guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide#llms.txt) |
| "You need to chunk content for AI" | **False.** No requirement to break content into tiny pieces. Google understands nuance across topics on a page. | [Google AI Optimization Guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide#chunking-content) |
| "Schema directly increases ranking" | **False.** Schema improves rich results eligibility and entity disambiguation, not ranking position. Not required for generative AI. | [Google AI Optimization Guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide#overfocusing-on-structured-data) |
| "AEO/GEO is a separate optimization discipline" | **False.** Google: "optimizing for generative AI search is optimizing for the search experience, and thus still SEO." | [Google AI Optimization Guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) |
| "LCP threshold dropped to 2.0s in 2026" | **False.** Still 2.5s. Verify on web.dev/articles/vitals. | [web.dev Core Web Vitals](https://web.dev/articles/vitals) |
| "Seeking inauthentic mentions helps" | **False.** Core ranking systems focus on quality; spam systems block fake mentions. | [Google AI Optimization Guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide#seeking-inauthentic-mentions) |

---

## On-page SEO checklist

> **Full checklist** (critical, high, medium, AI/2026, monitoring): see [references/on-page-checklist.md](references/on-page-checklist.md)

## Anti-patterns

| Anti-pattern | Why it's wrong | Do instead |
|--------------|---------------|------------|
| `next-seo` package | Conflicts with built-in Metadata API | Use `export const metadata` or `generateMetadata` |
| `opacity: 0` in CSS on H1/H2 | Googlebot may devalue hidden content | Let GSAP `from()` handle initial state client-side |
| Unlimited USDC approval on public page | SEO pages should not have Web3 logic | Separate `(public)/` and `(app)/` layouts |
| "Apuestas" or "casino" in metadata | Legal risk + ranking penalty (YMYL gambling category) | "Duelos", "desafíos", "partidas" |
| Missing `metadataBase` | OG images break with relative URLs | Set in root layout |
| Title case in Spanish metadata | Violates RAE and project conventions | "Cara o cruz", not "Cara o Cruz" |
| Web3 providers on landing page | Kills LCP/INP, adds unnecessary JS | Load only in `(app)/` layout |
| Static `sitemap.xml` file | Goes stale, manual maintenance | Use `sitemap.ts` (auto-generated) |
| Eliminar FAQPage schema porque no hay rich snippets | Los modelos AI lo extraen para citación — sigue teniendo valor | Mantener el schema; descartar la expectativa de rich snippet |
| Expecting FAQPage rich snippet | Eliminado definitivamente el 7 mayo 2026 (Google Search Central) | Implementar solo para AI extraction — nunca para rich snippets |
| Believing "LCP threshold dropped to 2.0s" | Clickbait myth — Google has not changed it | Verify via web.dev / Google Search Central |
| Skipping `sameAs` in Organization | Misses AI citation opportunity in 2026 | Link to social + Wikidata/Crunchbase when available |
| Using sync `id` in multi-sitemap (Next.js 16) | `generateSitemaps` id is now `Promise<string>` | `await props.id` in sitemap function |
| Flipping `robots.index` client-side after wallet detection | Google: `noindex` from JavaScript has undefined behavior ([source](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)) | Emit `robots: { index: false }` statically in `(app)/layout.tsx` server HTML |
| Duel-flow redirects that hijack the browser back button | "Back button hijacking" is a spam policy — malicious practices ([Google — Spam policies](https://developers.google.com/search/docs/essentials/spam-policies#malicious-practices), 2026-04-13) | Normal navigations + allow-listed redirects; never `history.replaceState` loops to trap the user |
| AVIF OG/marketing assets while pinned `next` < 16.3.4 | Unauthenticated RCE via Image Optimization, fixed in 16.3.3/16.3.4 ([GHSA-2xp9-vwfh-vxw4](https://github.com/vercel/next.js/releases/tag/v16.3.4)) | Bump to 16.3.4+ first |

---

## Tools

| Tool | Use |
|------|-----|
| Google Search Console | Monitor indexing, fix issues, submit sitemap |
| Google Rich Results Test | Validate JSON-LD structured data |
| Lighthouse SEO audit | Full technical SEO check |
| Google PageSpeed Insights | Performance + Core Web Vitals (affects SEO) |
| Schema.org Validator | Validate structured data syntax |
| Otterly.ai / Profound / Semrush AI Visibility | Track brand citation in ChatGPT/Perplexity/AI Overviews |

## References

### Official sources (always verify here first)

- [Next.js Metadata API](https://nextjs.org/docs/app/api-reference/functions/generate-metadata)
- [Next.js Metadata & OG Images Guide](https://nextjs.org/docs/app/getting-started/metadata-and-og-images)
- [Next.js JSON-LD Guide](https://nextjs.org/docs/app/guides/json-ld)
- [Next.js htmlLimitedBots config](https://nextjs.org/docs/app/api-reference/config/next-config-js/htmlLimitedBots)
- [Next.js 16.3.0 Release Notes](https://github.com/vercel/next.js/releases/tag/v16.3.0) — prefetchInlining default, robots.ts "other" field, deprecated edgeRuntime/dynamicIO
- [Next.js 16.3.3 Release Notes](https://github.com/vercel/next.js/releases/tag/v16.3.3) — 2 unauthenticated RCE fixes (GHSA-p293-qw3h-jr36, GHSA-2xp9-vwfh-vxw4), AVIF disabled
- [Next.js 16.3.4 Release Notes](https://github.com/vercel/next.js/releases/tag/v16.3.4) — AVIF re-enabled with fix (current stable, 2026-08-31)
- [Google Search — Preferred sources](https://developers.google.com/search/docs/appearance/preferred-sources) — custom button, Aug 2026
- [Google Search — Google images (preferred image)](https://developers.google.com/search/docs/appearance/google-images#specify-preferred-image) — ImageObject + og:image selection
- [Google Search — JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics) — noindex-from-JS undefined behavior
- [Google Search — Spam policies](https://developers.google.com/search/docs/essentials/spam-policies#malicious-practices) — back button hijacking (2026-04-13)
- [Google Search — Review snippet](https://developers.google.com/search/docs/appearance/structured-data/review-snippet#guidelines) — incentivized-reviews prohibition (2026-07-24)
- [Google Search — Updates](https://developers.google.com/search/updates) — FAQPage docs removal (2026-06-15)
- [Schema.org releases](https://schema.org/docs/releases.html) — v30.0 (2026-03-19), 29.4 Organization legal properties
- [Next.js Sitemap XML API Reference](https://nextjs.org/docs/app/api-reference/file-conventions/metadata/sitemap)
- [Next.js 16 Upgrade Guide — Async params in image/icon/sitemap](https://nextjs.org/docs/app/guides/upgrading/version-16#async-parameters-for-icon-and-open-graph-image), sitemap id as Promise
- [Next.js 16 Upgrade Guide — Async params in image/icon/sitemap](https://nextjs.org/docs/app/guides/upgrading/version-16) — `params` and `id` in opengraph-image, twitter-image, icon, apple-icon, and sitemap functions now async (Promise<T>)
- [Google Search Central — Updates](https://developers.google.com/search/updates)
- [Google Search Central — Core Updates](https://developers.google.com/search/docs/appearance/core-updates)
- [Google Optimizing for generative AI search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) — updated 2026
- [Google Search Generative AI reports in Search Console](https://developers.google.com/search/blog/2026/06/gen-ai-performance-reports) — launched Jun 2026
- [Google Structured Data Intro](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data)
- [Schema.org](https://schema.org/)
- [ARIA 1.3 Editor's Draft](https://w3c.github.io/aria/)
- [W3C WCAG](https://www.w3.org/WAI/standards-guidelines/wcag/) — current specs + WCAG 3.0 status
- [web.dev Core Web Vitals](https://web.dev/articles/vitals)

### Internal references (deep-dive)

- [Metadata code examples — root layout, dynamic metadata, noindex layout](references/metadata-examples.md)
- [GSAP SEO — content visibility, ScrollTrigger patterns](references/gsap-seo.md)
- [On-page SEO checklist — critical, high, medium, AI/2026, monitoring](references/on-page-checklist.md)
- [AI search era 2026 — AI Overviews, GEO, llms.txt, AI crawlers](references/ai-search-2026.md)
- [Structured data 2026 — schema patterns, deprecations, entity disambiguation](references/structured-data-2026.md)
- [GSAP ScrollTrigger SEO discussion](https://gsap.com/community/forums/topic/39195-gsap-and-google-indexing-seo/)
