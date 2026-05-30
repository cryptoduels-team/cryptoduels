# Structured data 2026 — schema priorities for CryptoDuels

> Verified May 2026 (actualizado 2026-05-22). Sources: Google Search Central, schema.org v30.0 (2026-03-19), Microsoft Bing webmaster guidelines, Stackmatix.

JSON-LD remains the gold standard. This document covers what changed in 2026 and the concrete schema patterns for CryptoDuels.

## Format: JSON-LD only

JSON-LD delivered in `<head>` is **explicitly recommended by Google** (2026 guidelines). Avoid Microdata and RDFa unless your CMS forces them. Multiple JSON-LD blocks per page are supported.

In Next.js 16 App Router:

```tsx
// Server Component — no 'use client'
function JsonLd<T>({ data }: { data: T }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}
```

Use the `@graph` array to nest related entities in a single block:

```jsonc
{
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": "https://cryptoduels.gg/#org", /* ... */ },
    { "@type": "WebSite", "@id": "https://cryptoduels.gg/#site", "publisher": { "@id": "https://cryptoduels.gg/#org" }, /* ... */ },
    { "@type": "WebApplication", "@id": "https://cryptoduels.gg/#app", "publisher": { "@id": "https://cryptoduels.gg/#org" }, /* ... */ }
  ]
}
```

This is preferred over multiple `<script>` tags when entities are related.

## What changed in 2026

### Schema.org version

Schema.org está en **v30.0** (2026-03-19). Versión anterior relevante: v29.2 (2025-05-13). v30.0 añade la clase `Error` con `errorCode`, anotaciones de equivalencia (GS1, Dublin Core, Open Graph), y nuevos tipos para `Credential`. Para CryptoDuels: sin cambios disruptivos — las implementaciones con `@id` estables y `sameAs` siguen siendo el estándar. Fuente: [schema.org/docs/releases.html](https://schema.org/docs/releases.html).

### Deprecaciones enero–mayo 2026

Google deprecó varios tipos de rich results. **No generan penalización** dejar el markup — simplemente deja de mostrarse como rich result. El schema sigue siendo extraído por AI.

| Tipo deprecado | Efectivo | Relevancia para CryptoDuels |
|----------------|----------|------------------------------|
| **Practice Problem** | Ene 2026 | No aplica |
| **Dataset** (search general) | Ene 2026 | No aplica |
| **SpecialAnnouncement** | Ene 2026 | No aplica (COVID-era) |
| **Q&A** (limited adoption) | Ene 2026 | No aplica |
| **FAQPage rich results** | **7 mayo 2026** | **Aplica** — implementar solo para AI citation |
| **Sitelinks Search Box** | Ene 2026 | No aplica (Google lo controla algorítmicamente) |

Tooling de soporte (Search Console, Rich Results Test) para FAQPage será retirado en **junio 2026**.

### What's documented about schema and AI (Google, mayo 2026)

Google's official guide "Optimizing for generative AI search" (developers.google.com/search/docs/fundamentals/ai-optimization-guide) clarifies:

1. **Traditional rich result eligibility** — unchanged, schema still required
2. **AI features** — schema explicitly NOT required; "Structured data isn't required for generative AI search"
3. **Entity disambiguation** — `sameAs` and deep schema improve how Google resolves your entity, which can support AI source selection indirectly

**Key takeaway**: Deep entity disambiguation (`Organization` with `sameAs`, `@id` cross-references) has the best documented value. "Schema directly increases AI citations" is not confirmed by Google.

> Note: Any claim that a specific core update "increased schema influence" in 2026 has no verifiable source on developers.google.com/search/updates (page last updated Dec 2025). Treat such claims as unverified.

### Schema and AI (verified sources only)

Google's official statement (mayo 2026, developers.google.com/search/docs/fundamentals/ai-optimization-guide): *"Structured data isn't required for generative AI search, and there's no special schema.org markup you need to add."*

Microsoft Fabrice Canel stated in 2025 that schema helps their LLMs understand content — this is a public statement from a Microsoft Bing engineer, not an official policy doc. Treat as supportive context, not a guarantee.

The "ChatGPT confirmed product schema for shopping" claim circulates in SEO blogs but has no verifiable URL from OpenAI. **Do not treat as confirmed.**

El valor documentado de schema sigue siendo: rich results tradicionales y entity disambiguation (resolución inequívoca de la entidad CryptoDuels para Knowledge Graph y AI models).

## Active rich result types (2026)

31 schema types retain rich result eligibility. The ones with **strongest performance** in 2026:

| Type | Use case | CryptoDuels relevance |
|------|----------|----------------------|
| `Organization` | Company/brand entity | Required (root layout) |
| `WebSite` | Site-level metadata + SearchAction | Recommended |
| `WebApplication` | Web apps (CryptoDuels = GameApplication) | Required (landing) |
| `Product` | Physical/digital products | Not directly applicable |
| `BreadcrumbList` | Navigation breadcrumbs | Recommended (game pages) |
| `FAQPage` | FAQ content | Implement, no rich snippet expected (gov/health restriction) |
| `HowTo` | Step-by-step guides | ~~Removed Sep 2023 — no longer shown in Google Search~~ (source: developers.google.com/search/updates) |
| `Article` | News/blog content | If blog launches |
| `LocalBusiness` | Physical locations | Not applicable |
| `VideoGame` | Video game | Recommended (per-game pages) — **must co-type with `SoftwareApplication`** for rich result eligibility; VideoGame-only is blocked (source: developers.google.com/search/docs/appearance/structured-data/software-app) |
| `Event` | Events | If tournaments launch |
| `Person` | People | If team page surfaces |

## CryptoDuels schema implementation

### Root: Organization with full disambiguation

```tsx
function OrganizationJsonLd() {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': 'https://cryptoduels.gg/#org',
    name: 'CryptoDuels',
    legalName: 'CryptoDuels', // Update when legal entity registered
    url: 'https://cryptoduels.gg',
    logo: {
      '@type': 'ImageObject',
      url: 'https://cryptoduels.gg/logo.png',
      width: 512,
      height: 512,
    },
    description:
      'Plataforma de duelos P2P 1v1 con USDC en la blockchain Ronin. ' +
      'Juegos instantáneos verificados por VRF nativo de Ronin.',
    foundingDate: '2026',
    sameAs: [
      'https://x.com/CryptoDuels',
      'https://discord.gg/cryptoduels',
      'https://github.com/cryptoduels-team',
      // 'https://www.crunchbase.com/organization/cryptoduels',  // when listed
      // 'https://www.wikidata.org/wiki/Q...',                   // when listed
    ],
    knowsAbout: [
      'Ronin blockchain',
      'P2P gaming',
      'USDC stablecoin',
      'Verifiable random function',
      'Web3 gaming',
      'Smart contracts',
    ],
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: 'support@cryptoduels.gg',
      availableLanguage: ['Spanish', 'English'],
    },
  };

  return <JsonLd data={data} />;
}
```

### Site: WebSite with SearchAction (when search exists)

```tsx
function WebSiteJsonLd() {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': 'https://cryptoduels.gg/#site',
    url: 'https://cryptoduels.gg',
    name: 'CryptoDuels',
    inLanguage: 'es-ES',
    publisher: { '@id': 'https://cryptoduels.gg/#org' },
    // Add when site has search:
    // potentialAction: {
    //   '@type': 'SearchAction',
    //   target: 'https://cryptoduels.gg/search?q={search_term_string}',
    //   'query-input': 'required name=search_term_string',
    // },
  };

  return <JsonLd data={data} />;
}
```

### Landing: WebApplication

```tsx
function WebApplicationJsonLd() {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    '@id': 'https://cryptoduels.gg/#app',
    name: 'CryptoDuels',
    url: 'https://cryptoduels.gg',
    applicationCategory: 'GameApplication',
    applicationSubCategory: 'P2P duel platform',
    operatingSystem: 'Web (any modern browser)',
    description:
      'Duelos P2P instantáneos con USDC en Ronin. ' +
      'Cara o cruz, dados y más. Resultados verificados por VRF.',
    inLanguage: 'es-ES',
    publisher: { '@id': 'https://cryptoduels.gg/#org' },
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
      description: 'Free to use; entry fees per duel set by player choice.',
    },
    featureList: [
      'P2P duels (no house odds)',
      'USDC entry fees',
      'VRF-verified outcomes',
      'Instant payouts on Ronin',
    ],
  };

  return <JsonLd data={data} />;
}
```

### Per-game pages: VideoGame

```tsx
// apps/web/app/(public)/games/[slug]/page.tsx
function VideoGameJsonLd({ game }: { game: GameInfo }) {
  const data = {
    '@context': 'https://schema.org',
    // VideoGame-only does NOT generate rich results. Co-type with SoftwareApplication.
    // Source: developers.google.com/search/docs/appearance/structured-data/software-app
    '@type': ['VideoGame', 'SoftwareApplication'],
    applicationCategory: 'GameApplication',
    name: game.title, // "Cara o cruz"
    alternateName: game.englishName, // "Coin flip"
    description: game.description,
    url: `https://cryptoduels.gg/games/${game.slug}`,
    image: `https://cryptoduels.gg/og-games/${game.slug}.jpg`,
    genre: ['P2P duel', game.genreTag], // e.g. 'Casual', 'Skill'
    gamePlatform: ['Web', 'Ronin blockchain'],
    playMode: 'MultiPlayer',
    numberOfPlayers: { '@type': 'QuantitativeValue', value: 2 },
    inLanguage: 'es-ES',
    publisher: { '@id': 'https://cryptoduels.gg/#org' },
    contentRating: '+18', // adjust based on legal review
  };

  return <JsonLd data={data} />;
}
```

### Game pages: BreadcrumbList

```tsx
function BreadcrumbsJsonLd({ slug, title }: { slug: string; title: string }) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: 'https://cryptoduels.gg' },
      { '@type': 'ListItem', position: 2, name: 'Juegos', item: 'https://cryptoduels.gg/games' },
      { '@type': 'ListItem', position: 3, name: title, item: `https://cryptoduels.gg/games/${slug}` },
    ],
  };

  return <JsonLd data={data} />;
}
```

### FAQ page: FAQPage (no rich snippet, but AI extraction)

Already covered in main SKILL.md. Reminder: **FAQPage rich results restricted to gov/health since 2023**. Implement for AI citation, not for rich snippets.

## Entity disambiguation — the 2026 differentiator

The single highest-leverage 2026 schema improvement: **`sameAs` linking to authoritative external IDs**.

### Priority list for CryptoDuels

| Source | Status | When to add |
|--------|--------|-------------|
| X (Twitter) profile | ✅ Add now | Day 1 |
| Discord invite | ✅ Add now | Day 1 |
| GitHub org | ✅ Add now | Day 1 |
| LinkedIn company page | ⚠️ Add when created | Pre-launch |
| Crunchbase profile | ⚠️ Add when listed | Post-funding or post-launch |
| Wikidata item | ⚠️ Add when listed | Post product-market-fit |
| AngelList / Wellfound | ⚠️ Optional | If raising |

**Wikidata listing**: Anyone can create a Wikidata item, but it must satisfy notability criteria. CryptoDuels likely needs press coverage or sustained user base before a Wikidata item survives community review.

### Why this matters

Entity disambiguation via `sameAs` reduce la ambigüedad de la entidad "CryptoDuels" para los modelos AI. Cuando un modelo puede cruzar referencias (X, Discord, GitHub, Wikidata), trata la entidad como resuelta. Esto no garantiza citación AI — Google es explícito en que schema no la garantiza — pero mejora la confianza en la entidad para rich results y la selección de fuentes en AI Mode cuando el modelo ya encontró el contenido por otros medios.

## Validation tooling

| Tool | URL | Use |
|------|-----|-----|
| Google Rich Results Test | search.google.com/test/rich-results | Validate eligibility for Google rich results |
| Schema.org Validator | validator.schema.org | Validate schema syntax (more permissive than Google) |
| URL Inspection (Search Console) | search.google.com/search-console | Verify what Google actually parsed in production |
| Bing Markup Validator | bing.com/webmaster | Validate for Bing/Copilot |

**Workflow**:
1. Develop locally
2. Validate JSON-LD with Schema.org Validator (catches syntax errors)
3. Deploy to staging
4. Run Google Rich Results Test against staging URL (catches eligibility issues)
5. After production deploy, use URL Inspection in Search Console to verify Google parsed the schema correctly

## Common pitfalls

| Pitfall | Why it fails | Fix |
|---------|-------------|-----|
| Schema doesn't match visible page content | Google policy violation — manual penalty risk | Schema content MUST appear on the page |
| Marking up hidden content | Same as above | If the user can't see it, don't mark it up |
| Stuffing irrelevant schema | "Spam" classification | Only mark up what genuinely describes the content |
| Forgetting `@id` for entity relationships | Entities can't be cross-referenced | Use `@id` URLs for Organization, WebSite, WebApplication |
| Multiple Organization schemas | Confuses entity resolution | One canonical Organization per site, referenced via `@id` |
| Mixing JSON-LD and Microdata for same entity | Conflicts | Pick one format (JSON-LD recommended) |
| Stale `dateModified` on Article | Trust signal degraded | Update dynamically from CMS/file system |
| FAQPage on marketing pages expecting rich result | Restricted to gov/health since 2023 | Implement for AI extraction, not rich snippets |

## Schema vs llms.txt vs robots.txt

| Tool | Purpose | Audience | Read by AI? |
|------|---------|----------|-------------|
| robots.txt | Crawl permission | All crawlers | Yes (controls access) |
| sitemap.xml | URL inventory | Search crawlers | Yes (for discovery) |
| schema.org JSON-LD | Per-page semantic metadata | Search engines + AI models | **Yes (confirmed by Google + Microsoft + ChatGPT)** |
| llms.txt | Site-wide LLM index | LLM training/retrieval | **Not yet** (dev tools only as of April 2026) |

**For 2026 prioritization**: schema.org > sitemap > robots > llms.txt. Don't waste time on llms.txt before schema is solid.
