# Structured data 2026 — schema priorities for CryptoDuels

> Verified May 2026 (actualizado 2026-09-01). Sources: Google Search Central, schema.org v30.0, Microsoft Bing webmaster guidelines, Stackmatix.

JSON-LD remains the gold standard. This document covers what changed in 2026 and the concrete schema patterns for CryptoDuels.

## Critical update: Google's official position on structured data + generative AI (2026-07-10)

Google's [Optimizing for generative AI search guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide#overfocusing-on-structured-data) now explicitly states:

> **"Structured data isn't required for generative AI search, and there's no special schema.org markup you need to add. However, it's a good idea to continue using it as part of your overall SEO strategy, as it helps with being eligible for rich results on Google Search."**

**What this means for CryptoDuels**:
- Schema is NOT a "citation hack" or AI search requirement
- Implement schema because it enables rich results on Google Search (unchanged benefit)
- AI models may use schema for entity disambiguation, but that's a secondary benefit
- Do NOT deprioritize other SEO fundamentals (content quality, technical SEO, Core Web Vitals) in favor of adding more schema types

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

Schema.org está en **v30.0** (2026-03-19) — https://schema.org/docs/releases.html. La 29.4 añadió propiedades legales a `Organization`: `companyRegistration`, `legalAddress`, `legalRepresentative`. Las implementaciones con `@id` estables y `sameAs` son las más robustas para AI engines.

### Deprecaciones enero–mayo 2026

Google deprecó varios tipos de rich results. **No generan penalización** dejar el markup — simplemente deja de mostrarse como rich result. El schema sigue siendo extraído por AI.

| Tipo deprecado | Efectivo | Relevancia para CryptoDuels |
|----------------|----------|------------------------------|
| **Practice Problem** | Ene 2026 | No aplica |
| **Dataset** (search general) | Ene 2026 | No aplica |
| **SpecialAnnouncement** | Ene 2026 | No aplica (COVID-era) |
| **Q&A** (limited adoption) | Ene 2026 | No aplica |
| **FAQPage rich results** | **7 mayo 2026** | **Aplica** — implementar solo para AI citation. La documentación `/search/docs/appearance/structured-data/faqpage` fue eliminada de Search Central el 2026-06-15 ([updates](https://developers.google.com/search/updates)) — ya no es destino citable |
| **Sitelinks Search Box** | Ene 2026 | No aplica (Google lo controla algorítmicamente) |

Tooling de soporte (Search Console, Rich Results Test) para FAQPage será retirado en **junio 2026**.

### March 2026 core update — schema impact

Google's March 2026 core update **increased** the influence of schema markup, but shifted it. Schema now influences:

1. **Traditional rich result eligibility** (unchanged)
2. **AI Mode source selection** (new — schema helps Gemini pick credible sources)
3. **Knowledge Graph entity relationships** (strengthened)

**Key takeaway**: Sites with shallow schema (just `Organization` with `name` + `url`) get less benefit than sites with deep entity disambiguation.

### Confirmed AI uses (Google + Microsoft, March 2025 — still active as of Aug 2026)

Both Google and Microsoft publicly stated in March 2025 that they use schema markup in their generative AI features. Microsoft's Fabrice Canel: *"Schema markup helps Microsoft's LLMs understand content."*

ChatGPT confirmed using product schema for shopping responses.

**Important context (July 2026)**: Google subsequently stated that structured data is NOT required for generative AI search. Schema's value for AI is a secondary benefit, not a primary one. The primary benefit of schema remains **rich results eligibility on Google Search**.

This means: **schema is primarily for rich results eligibility on Google Search**. The secondary benefit is entity disambiguation which AI models may use.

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
| `HowTo` | Step-by-step guides | Optional (deposit/withdraw guides) |
| `Article` | News/blog content | If blog launches |
| `LocalBusiness` | Physical locations | Not applicable |
| `VideoGame` | Video game | Recommended (per-game pages) |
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

**Optional trust properties (schema.org 29.4+)**: once a legal entity is registered, add `companyRegistration`, `legalAddress`, and `legalRepresentative` to the Organization — extra entity-disambiguation and trust signal for a YMYL-adjacent money-handling platform ([schema.org releases](https://schema.org/docs/releases.html)).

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
    '@type': 'VideoGame',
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

**Preferred image (Google)**: Google picks result thumbnails from schema.org `ImageObject` and `og:image` ([Google — specify preferred image](https://developers.google.com/search/docs/appearance/google-images#specify-preferred-image)). Emit an `ImageObject` node in the page's `@graph` whose `url` is the **exact same URL** as the OG image:

```jsonc
{ "@type": "ImageObject", "@id": "https://cryptoduels.gg/games/coin-flip#image",
  "url": "https://cryptoduels.gg/og-games/coin-flip.jpg", "width": 1200, "height": 630 }
```

and reference it from `VideoGame.image` via `{ "@id": "...#image" }`. Divergent OG vs schema image URLs split the thumbnail signal.

**Ratings**: do NOT add `aggregateRating` to `VideoGame` unless real, disclosed user reviews exist — Google's guidelines (updated 2026-07-24) prohibit undisclosed incentivized reviews ([Google — review snippet guidelines](https://developers.google.com/search/docs/appearance/structured-data/review-snippet#guidelines)).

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

AI models trust entities they can resolve confidently. When ChatGPT sees a query about "CryptoDuels", it cross-references the entity across multiple sources. If schema.org `sameAs` provides the trail, citation probability rises significantly.

Without `sameAs`, the model treats "CryptoDuels" as ambiguous and may either skip citation or cite a competitor with stronger entity signals.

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
| schema.org JSON-LD | Per-page semantic metadata | Search engines (+ secondary: AI entity disambiguation) | Yes (confirmed by Google + Microsoft + ChatGPT) |
| llms.txt | Site-wide LLM index | LLM training/retrieval | **No** — Google explicitly ignores it ([Google AI Optimization Guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide#llms.txt)) |

**For 2026 prioritization**: schema.org > sitemap > robots. **Skip llms.txt** — Google's official guidance says it's irrelevant for Google Search.
