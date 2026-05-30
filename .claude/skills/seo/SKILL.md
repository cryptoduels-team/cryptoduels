---
name: seo
description: SEO optimization for CryptoDuels — Next.js 16 App Router metadata API, structured data, sitemap/robots, Spanish locale (es-ES), GSAP ScrollTrigger considerations, Web3 crawlability. Use when asked to "improve SEO", "optimize for search", "fix meta tags", "add structured data", "sitemap", or "search engine optimization".
license: MIT
metadata:
  author: web-quality-skills (adapted for CryptoDuels)
  version: "2.3"
  updated: "2026-05-30"
  stack: "Next.js 16.2, App Router, Tailwind CSS 4, GSAP 3.14"
scope: frontend
auto_invoke:
  - "Use when asked to \"improve SEO\", \"optimize for search\", \"fix meta tags\", \"add structured data\", \"sitemap\", or \"search engine optimization\""
---

# SEO optimization — CryptoDuels

SEO for a Web3 P2P gaming platform on Ronin. Focus on **public pages** (landing, games info, FAQ, legal) — app screens behind wallet auth are NOT indexable.

> **2026 reality check**: Google's official guide "Optimizing for generative AI search" (mayo 2026) confirms that foundational SEO — indexability, crawlability, snippet eligibility — is a prerequisite for AI features. Schema markup helps with rich result eligibility and entity disambiguation but is explicitly **not required for generative AI search**. `llms.txt` is also explicitly not required. See [references/ai-search-2026.md](references/ai-search-2026.md).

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

NEVER use `next/head` or `next-seo` — use the built-in Metadata API exclusively.

### Root layout metadata (static)

```tsx
// apps/web/app/layout.tsx
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  metadataBase: new URL('https://cryptoduels.gg'),
  title: {
    default: 'CryptoDuels — Duelos P2P en Ronin',
    template: '%s | CryptoDuels',
  },
  description:
    'Duelos P2P con USDC en la blockchain Ronin. Cara o cruz, dados y más. Resultados verificados por VRF.',
  openGraph: {
    title: 'CryptoDuels — Duelos P2P en Ronin',
    description: 'Duelos instantáneos con USDC. Verificados por VRF en Ronin.',
    images: ['/og-default.jpg'],
    locale: 'es_ES',
    type: 'website',
    siteName: 'CryptoDuels',
  },
  twitter: {
    card: 'summary_large_image',
    site: '@CryptoDuels',
  },
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0a0a0a',
};
```

### Dynamic metadata (per-page)

```tsx
// apps/web/app/(public)/games/[slug]/page.tsx
import type { Metadata } from 'next';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const game = GAMES[slug];
  if (!game) return {};

  return {
    title: game.title,
    description: game.description,
    openGraph: {
      title: `${game.title} | CryptoDuels`,
      description: game.description,
      images: [`/og-games/${slug}.jpg`],
    },
    alternates: {
      canonical: `/games/${slug}`,
    },
  };
}
```

> **Streaming metadata (Next.js 15.2+, stable in 16)**: `generateMetadata` ya no bloquea la UI inicial para usuarios normales — Next.js inyecta el metadata en el HTML una vez que la Promise resuelve. **Excepción importante**: el comportamiento de bloqueo se preserva para crawlers mediante `htmlLimitedBots`, por lo que Googlebot y otros bots siguen recibiendo el metadata correctamente en el `<head>` inicial. No requiere cambios de código; es transparente. Sobreescribir `htmlLimitedBots` puede aumentar TTFB — mantener el default salvo necesidad explícita.

> **ImageResponse (Next.js 16.2)**: `ImageResponse` es 2x–20x más rápida que en 16.1 (compleja hasta 20x). Font por defecto cambiada a Geist Sans. Nuevas propiedades CSS: inline CSS variables, `text-indent`, `box-sizing`, `display: contents`, `position: static`, `gap` con porcentajes. Fuente: [nextjs.org/docs/app/api-reference/functions/image-response](https://nextjs.org/docs/app/api-reference/functions/image-response).

### App screens: noindex via layout

```tsx
// apps/web/app/(app)/layout.tsx
import type { Metadata } from 'next';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};
```

This propagates `noindex` to ALL routes under `(app)/` — lobby, deposit, matchmaking, duel screens. No per-page boilerplate needed.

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
  };
}
```

**Key**: Block all app screens (wallet-gated). Allow landing + public info pages.

> **AI crawler control (2026)**: To opt-in/out of AI training crawlers (GPTBot, ClaudeBot, PerplexityBot, Google-Extended), add specific user-agent rules. Detail in [references/ai-search-2026.md](references/ai-search-2026.md).

---

## Structured data (JSON-LD)

Render JSON-LD in Server Components. NEVER use `next-seo` for this. Format: JSON-LD only (Google's explicit recommendation).

> **2026 update**: Schema markup ayuda en la selección de fuentes en AI Mode (confirmado por Google y Microsoft en 2025). **Matiz oficial (mayo 2026)**: la guía de Google "Optimizing for generative AI search" declara explícitamente que el structured data NO es requerido para AI features — mejora elegibilidad para rich results y puede apoyar la selección de fuentes, pero no es prerequisito para ser citado. Implementar por sus beneficios en rich results tradicionales y entity disambiguation, no como garantía de citación AI. **Full schema patterns en [references/structured-data-2026.md](references/structured-data-2026.md)**.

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
| Per-game | `VideoGame` + `SoftwareApplication` (co-type) + `BreadcrumbList` | Required when games pages launch — VideoGame-only does not generate rich results |
| FAQ | `FAQPage` | For AI citation only — see warning below |
| All public | `WebSite` (with `SearchAction` if search exists) | Recommended |

### FAQPage warning — definitivamente eliminado (mayo 2026)

**FAQPage rich results fueron eliminados de Google Search el 7 mayo 2026** (fuente: [developers.google.com/search/docs/appearance/structured-data/faqpage](https://developers.google.com/search/docs/appearance/structured-data/faqpage)). Reporte en Search Console y soporte en Rich Results Test serán retirados en junio 2026; Search Console API en agosto 2026.

El schema sigue siendo útil para extracción por modelos AI (Gemini AI Mode, ChatGPT, Perplexity). **Implementar para AI extraction**, nunca para rich snippets. No esperar ningún resultado visual en SERPs.

### Validation

- [Google Rich Results Test](https://search.google.com/test/rich-results) — eligibility check
- [Schema.org Validator](https://validator.schema.org/) — syntax check (more permissive)
- Search Console URL Inspection — verify what Google parsed in production

**Security**: `JSON.stringify` is safe when we control the data. If user-generated content ever enters JSON-LD, sanitize `<` as `<` to prevent XSS.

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

---

## AI search era (2026) — quick orientation

The detailed playbook lives in [references/ai-search-2026.md](references/ai-search-2026.md). Core rules for CryptoDuels:

1. **Schema markup ayuda pero no es prerequisito** — Google (mayo 2026): "Structured data isn't required for generative AI search." Implementar por rich results y entity disambiguation, no como garantía de citación AI.
2. **Contenido indexable y con snippet-eligibility es el requisito real** — la guía oficial de Google confirma que las AI features requieren exactamente lo mismo que el SEO tradicional
3. **GEO/AEO complement SEO, don't replace it** — well-structured content with clear definitions wins citations
4. **Direct, quotable sentences win**: "CryptoDuels es una plataforma de duelos P2P con USDC en Ronin" beats marketing fluff
5. **llms.txt not needed** — Google mayo 2026: "not needed; no special treatment given." Implement if low cost, don't expect traffic.

---

## On-page SEO checklist

### Critical

- [ ] `metadataBase` set in root layout
- [ ] `title.template` configured: `%s | CryptoDuels`
- [ ] Every public page has unique `title` + `description`
- [ ] `<html lang="es">` set
- [ ] Single `<h1>` per page
- [ ] `(app)/` layout has `robots: { index: false }`

### High priority

- [ ] `sitemap.ts` with all public pages
- [ ] `robots.ts` blocking app screens
- [ ] `canonical` on every public page
- [ ] OG images for landing + game pages
- [ ] Structured data: Organization (with `sameAs` + `knowsAbout`) + WebApplication + VideoGame per game

### Medium priority

- [ ] FAQ page with FAQPage JSON-LD (for AI citation, not rich snippets)
- [ ] Game info pages with descriptive metadata + VideoGame schema
- [ ] Image alt text (in Spanish) on all public page images
- [ ] Internal linking from landing to game pages
- [ ] `prefers-reduced-motion` support for GSAP animations

### AI / 2026 layer

- [ ] Direct quotable definitions in landing copy ("CryptoDuels es...")
- [ ] Entity disambiguation in Organization schema (`sameAs` to Wikidata when listed)
- [ ] Inverted-pyramid structure on FAQ + games pages (TL;DR first)
- [ ] AI crawler policy decision documented (allow/block GPTBot, ClaudeBot, etc.) — see references

### Monitoring

- [ ] Google Search Console configured
- [ ] Rich Results Test passes for all structured data
- [ ] Core Web Vitals passing (see `core-web-vitals` skill — INP is primary signal)
- [ ] No crawl errors in Search Console
- [ ] AI citation tracking (Otterly.ai, Profound, or manual ChatGPT/Perplexity sampling)

---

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
| Expecting FAQPage rich snippet | Eliminado el 7 mayo 2026 (Google Search Central oficial) | Implementar solo para AI extraction — nunca para rich snippets |
| VideoGame-only schema en juegos | Google no genera rich results con VideoGame solo | Co-tipar con `SoftwareApplication` — ver structured-data-2026.md |
| Believing "LCP threshold dropped to 2.0s" | Clickbait myth — Google has not changed it | Verify via web.dev / Google Search Central |
| Skipping `sameAs` in Organization | Misses AI citation opportunity in 2026 | Link to social + Wikidata/Crunchbase when available |
| "Schema is required for AI citation" | Google mayo 2026: "Structured data isn't required for generative AI search" (fuente directa) | Implementar por rich results y entity disambiguation — no como garantía AI |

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
- [Google Search Central — Updates](https://developers.google.com/search/updates)
- [Google Search Central — Optimizing for generative AI search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)
- [Google Search Central — Core Updates](https://developers.google.com/search/docs/appearance/core-updates)
- [Google Structured Data Intro](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data)
- [Schema.org](https://schema.org/)
- [web.dev Core Web Vitals](https://web.dev/articles/vitals)

### Internal references (deep-dive)

- [AI search era 2026 — AI Overviews, GEO, llms.txt, AI crawlers](references/ai-search-2026.md)
- [Structured data 2026 — schema priorities, deprecations, entity disambiguation](references/structured-data-2026.md)
- [Core Web Vitals skill](../core-web-vitals/SKILL.md)
- [GSAP ScrollTrigger SEO discussion](https://gsap.com/community/forums/topic/39195-gsap-and-google-indexing-seo/)
