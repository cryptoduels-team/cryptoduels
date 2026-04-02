---
name: seo
description: SEO optimization for CryptoDuels — Next.js 16 App Router metadata API, structured data, sitemap/robots, Spanish locale (es-ES), GSAP ScrollTrigger considerations, Web3 crawlability. Use when asked to "improve SEO", "optimize for search", "fix meta tags", "add structured data", "sitemap", or "search engine optimization".
license: MIT
metadata:
  author: web-quality-skills (adapted for CryptoDuels)
  version: "2.0"
  updated: "2026-04-01"
  stack: "Next.js 16.2, App Router, Tailwind CSS 4, GSAP 3.14"
---

# SEO optimization — CryptoDuels

SEO for a Web3 P2P gaming platform on Ronin. Focus on **public pages** (landing, games info, FAQ, legal) — app screens behind wallet auth are NOT indexable.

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
  // Map slug to game info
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

  // Add individual game pages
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

---

## Structured data (JSON-LD)

Render JSON-LD in Server Components. NEVER use `next-seo` for this.

### Organization (root layout)

```tsx
// apps/web/app/(public)/layout.tsx or landing page
function OrganizationJsonLd() {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'CryptoDuels',
    url: 'https://cryptoduels.gg',
    logo: 'https://cryptoduels.gg/logo.png',
    sameAs: ['https://x.com/CryptoDuels', 'https://discord.gg/cryptoduels'],
    description: 'Plataforma de duelos P2P con USDC en la blockchain Ronin.',
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}
```

### WebApplication (landing page)

```tsx
function WebAppJsonLd() {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'CryptoDuels',
    url: 'https://cryptoduels.gg',
    applicationCategory: 'GameApplication',
    operatingSystem: 'Web',
    description: 'Duelos P2P instantáneos con USDC en Ronin. Cara o cruz, dados y más.',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    inLanguage: 'es-ES',
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}
```

### FAQ (if FAQ page exists)

```tsx
function FaqJsonLd({ items }: { items: { q: string; a: string }[] }) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
    inLanguage: 'es-ES',
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}
```

**Security**: `JSON.stringify` is safe here because we control the data. If user-generated content enters JSON-LD, sanitize `<` as `\u003c` to prevent XSS.

### Validation

Test structured data at:
- [Google Rich Results Test](https://search.google.com/test/rich-results)
- [Schema.org Validator](https://validator.schema.org/)

---

## Spanish locale SEO (es-ES)

### Language declaration

Already set: `<html lang="es">`. This is correct for CryptoDuels (single-language site, Spain Spanish).

If CryptoDuels adds English later:
- Use `<html lang="es-ES">` for specificity
- Add `alternates.languages` in metadata:

```tsx
alternates: {
  canonical: '/',
  languages: {
    'es-ES': '/',
    'en': '/en',
    'x-default': '/',
  },
},
```

### Content guidelines for SEO in Spanish

- **Title case prohibited**: "Cara o cruz" not "Cara o Cruz" (RAE standard, project convention)
- **Keyword targets**: "duelos cripto", "juegos blockchain", "duelos P2P USDC", "Ronin blockchain juegos"
- **Meta descriptions**: Natural Spanish, include primary keyword, 150-160 chars
- **NEVER "apuestas" or "casino"**: Use "duelos", "desafíos", "partidas" — this is a P2P facilitator, not gambling
- **Structured data `inLanguage`**: Always `"es-ES"` for Spanish content

### OG locale

```tsx
openGraph: {
  locale: 'es_ES', // underscore format for OG protocol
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
    // Full scroll animations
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

---

## Generative Engine Optimization (GEO)

AI assistants (ChatGPT, Perplexity, Gemini, Claude) now summarize and cite content. To appear in AI-generated answers:

- **Direct definitions**: "CryptoDuels es una plataforma de duelos P2P..." — clear, quotable sentences
- **FAQ structured data**: AI models favor FAQ schema for direct answers
- **Unique terminology**: "duelos P2P", "facilitador peer-to-peer" — not generic "crypto games"
- **Factual claims with specifics**: "Verificado por VRF en Ronin" > vague "blockchain verified"
- **Schema.org WebApplication**: Helps AI categorize the platform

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
- [ ] Structured data: Organization + WebApplication

### Medium priority

- [ ] FAQ page with FAQPage JSON-LD
- [ ] Game info pages with descriptive metadata
- [ ] Image alt text (in Spanish) on all public page images
- [ ] Internal linking from landing to game pages
- [ ] `prefers-reduced-motion` support for GSAP animations

### Monitoring

- [ ] Google Search Console configured
- [ ] Rich Results Test passes for all structured data
- [ ] Core Web Vitals passing (see core-web-vitals skill)
- [ ] No crawl errors in Search Console

---

## Anti-patterns

| Anti-pattern | Why it's wrong | Do instead |
|--------------|---------------|------------|
| `next-seo` package | Conflicts with built-in Metadata API | Use `export const metadata` or `generateMetadata` |
| `opacity: 0` in CSS on H1/H2 | Googlebot may devalue hidden content | Let GSAP `from()` handle initial state client-side |
| Unlimited USDC approval on public page | SEO pages should not have Web3 logic | Separate `(public)/` and `(app)/` layouts |
| "Apuestas" or "casino" in metadata | Legal risk + wrong positioning | "Duelos", "desafíos", "partidas" |
| Missing `metadataBase` | OG images break with relative URLs | Set in root layout |
| Title case in Spanish metadata | Violates RAE and project conventions | "Cara o cruz", not "Cara o Cruz" |
| Web3 providers on landing page | Kills LCP, adds unnecessary JS | Load only in `(app)/` layout |
| Static `sitemap.xml` file | Goes stale, manual maintenance | Use `sitemap.ts` (auto-generated) |

---

## Tools

| Tool | Use |
|------|-----|
| Google Search Console | Monitor indexing, fix issues, submit sitemap |
| Google Rich Results Test | Validate JSON-LD structured data |
| Lighthouse SEO audit | Full technical SEO check |
| Google PageSpeed Insights | Performance + Core Web Vitals (affects SEO) |
| Schema.org Validator | Validate structured data syntax |

## References

- [Next.js Metadata API](https://nextjs.org/docs/app/api-reference/functions/generate-metadata)
- [Next.js Metadata & OG Images Guide](https://nextjs.org/docs/app/getting-started/metadata-and-og-images)
- [Next.js JSON-LD Guide](https://nextjs.org/docs/app/guides/json-ld)
- [Google Search Central](https://developers.google.com/search)
- [Schema.org](https://schema.org/)
- [Core Web Vitals](../core-web-vitals/SKILL.md)
- [GSAP ScrollTrigger SEO discussion](https://gsap.com/community/forums/topic/39195-gsap-and-google-indexing-seo/)
- [Web3 Technical SEO](https://victoriaolsina.com/blog/technical-seo-web3-blockchain/)
