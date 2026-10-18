# AI search era 2026 — playbook for CryptoDuels

> Verified May 2026 (actualizado 2026-09-01). Sources: Google Search Central, BrightEdge, Pew Research, Anthropic, llmstxt.org, Stackmatix, Seer Interactive, Ahrefs.

## October 2026 updates

- **Google Search Central "What's new"** (2026-10-06): Regular updates page refreshed. See [developers.google.com/search/news](https://developers.google.com/search/news) for the full changelog.
- **Preferred sources — all languages**: The custom interactive button for AI Overviews and AI Mode is now confirmed available in **all supported languages** (previously noted as English-only in earlier docs). Readers in any locale can prioritize or exclude your site as an AI citation source. Source: [Google — Preferred sources](https://developers.google.com/search/docs/appearance/preferred-sources).
- **Product structured data — new properties**: `hasAdultConsideration` and other new fields added to Product structured data types for richer product signals in shopping and AI responses. Relevant for platforms selling age-gated or regulated products. **CryptoDuels relevance**: low — we are a gaming platform, not a product catalog. Not applicable to current schema strategy.
- **Update to Site Reputation Policy** (2026-08-28): Google clarified what counts as a "reputable" source for AI citation selection. Sites with manipulative review practices, review gating, or review seeding face reduced visibility in AI-generated answers. Source: [Google Search Blog](https://developers.google.com/search/blog/2026/08/update-site-reputation-policy). **CryptoDuels relevance**: moderate — we must avoid incentivized reviews in VideoGame schema (`aggregateRating`) and ensure organic review practices. See `review-snippet` guidelines in references.

## August 2026 updates

- **Google "Optimizing for generative AI search" guide** updated: [developers.google.com/search/docs/fundamentals/ai-optimization-guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide). Key addition: explicit guidance on structuring content for AI-composed answers (definition-first, entity-rich, factually precise). The llms.txt mythbusting note was added to this official page on 2026-06-15 ([updates](https://developers.google.com/search/updates)) — optional/harmless to keep an llms.txt, zero effect on Google Search rankings.
- **Preferred sources**: custom interactive button documented 2026-08-20, available in AI Overviews and AI Mode in all languages — readers choose which sites to prioritize as AI citation sources ([Google — Preferred sources](https://developers.google.com/search/docs/appearance/preferred-sources)). **CryptoDuels candidate**: landing page; complements the entity-disambiguation strategy (button + `sameAs`/`knowsAbout` = both sides of the citation signal).
- **Preferred image**: Google uses schema.org `ImageObject` + `og:image` to choose result thumbnails ([Google — Google images](https://developers.google.com/search/docs/appearance/google-images#specify-preferred-image)) — see structured-data-2026.md for the game-page pattern.
- **Google Search Generative AI reports** launched in Search Console (Jun 2026): [developers.google.com/search/blog/2026/06/gen-ai-performance-reports](https://developers.google.com/search/blog/2026/06/gen-ai-performance-reports). Monitor AI overview appearance rate and source citation for your domain.
- **Google Platform properties rollout** (Jul 2026): [developers.google.com/search/blog/2026/07/platform-properties-social-video-guide](https://developers.google.com/search/blog/2026/07/platform-properties-social-video-guide). X.com and YouTube content can now be attributed to the platform rather than the individual site source. Not applicable to CryptoDuels.

The shift from "10 blue links" to AI-summarized search is real and measurable. This document covers what changed, what works, and what to ignore as clickbait.

## State of AI search (Q2 2026)

| Metric | 2025 | 2026 | Source |
|--------|------|------|--------|
| AI Overviews appearance rate (all queries) | 31% | 48% | BrightEdge (by category) |
| AI Overviews — U.S. blended all queries | — | **25.8%** (enero 2026) | Stackmatix |
| AI Overviews on healthcare queries | ~40% | 88% | BrightEdge |
| AI Overviews on B2B tech queries | 36% | 82% | BrightEdge |
| AI Overviews on e-commerce queries | 29% | **4%** | BrightEdge |
| Organic CTR drop on informational queries | -18% | -25% (avg) | Pew Research |
| CTR drop — rigorous study (68k queries) | — | **-46.7%** relativo | Amsive Digital |
| Position 1 CTR con AI Overview presente | 31.7% → 23.4% | Sustained | varios |
| CTR recovery (AIO-present) | — | 1.3% dic-25 → 2.4% feb-26 | Seer Interactive |
| Zero-click searches U.S. | — | **58.5%** | Pew Research 2026 |
| Pages cited in AI Overviews que rotan en 90 días | n/a | ~70% | Authoritas |
| **Ventaja de ser citado en AIO** | — | **+35% organic clicks, +91% paid clicks** | Seer Interactive |
| Dominios en top-10 orgánico que obtienen citas AIO | — | **92.36%** | Amsive Digital |

**Implication for CryptoDuels**: El landing page apunta a queries transaccionales/branded ("CryptoDuels", "duelos USDC Ronin", "juegos blockchain Ronin"). Estas son más cercanas a e-commerce (4% AIO) que a informacionales. El riesgo de CTR por AI Overviews es bajo para CryptoDuels. **El dato más accionable**: si CryptoDuels aparece citado en un AIO, obtiene un 35% más de clicks orgánicos — priorizar convertirse en la fuente citada.

## Why schema markup is now non-negotiable

Both Google (Gemini AI Mode) and Microsoft (Bing/Copilot) confirmed in March 2025 that they use schema.org markup to:

1. **Verify entity claims** during answer synthesis
2. **Establish entity relationships** (Organization ↔ Product ↔ Person)
3. **Assess source credibility** for citation selection

ChatGPT followed in 2025 confirming product schema is used to populate ChatGPT shopping responses.

**Concrete impact**: Sites with comprehensive schema (Organization with `sameAs`, WebApplication, Product/VideoGame, FAQPage) report higher citation rates in AI-generated responses. Conversely, sites with no schema or generic schema rarely surface in AI Overviews even when traditionally well-ranked.

## Generative Engine Optimization (GEO) — what actually works

GEO is real but suffers heavy clickbait. These are the patterns repeatedly validated by independent research (Searchlab, ALMcorp, Stackmatix 2026):

### 1. Inverted-pyramid content structure

AI models extract content from the **top** of a page. Lead with the answer, then expand.

```
H1: What is CryptoDuels?
H2: TL;DR (1-2 sentences definition)
H2: How it works (3-5 bullets)
H2: Detailed walkthrough
H2: FAQ
```

NOT:
```
H1: Welcome to the future of...
H2: Our story
H2: Why we built this
[...buried definition far below...]
```

### 2. Direct, quotable definitions

AI models cite sentences they can lift verbatim. Write definitions as **standalone factual statements**.

Good (quotable):
> "CryptoDuels es una plataforma de duelos P2P 1v1 con USDC en la blockchain Ronin. Los resultados se determinan por VRF nativo de Ronin."

Bad (vague, needs context):
> "Estamos cambiando el juego con tecnología Web3 innovadora..."

### 3. Entity disambiguation via `sameAs`

Link Organization schema to authoritative external IDs. AI models trust entities they can resolve confidently.

Priority order:
1. Wikidata (when listed) — strongest signal
2. Crunchbase
3. LinkedIn company page
4. Verified social profiles (X, Discord, GitHub org)

```jsonc
{
  "@type": "Organization",
  "name": "CryptoDuels",
  "sameAs": [
    "https://x.com/CryptoDuels",
    "https://discord.gg/cryptoduels",
    "https://github.com/cryptoduels-team",
    "https://www.crunchbase.com/organization/cryptoduels", // when available
    "https://www.wikidata.org/wiki/Q..." // when listed
  ]
}
```

### 4. FAQ schema para AI extraction (rich results eliminados — mayo 2026)

**FAQPage rich results fueron eliminados definitivamente de Google Search el 7 mayo 2026** (fuente oficial: [Google Search Central](https://developers.google.com/search/blog/2025/11/update-on-our-efforts)). Google retirará el reporte en Search Console y el soporte en Rich Results Test en junio 2026.

El schema `FAQPage` **sigue siendo válido y útil** para extracción por modelos AI (ChatGPT, Perplexity, Gemini AI Mode). Los modelos lo parsean para componer respuestas directas y generar citas. Implementar, pero nunca comunicar internamente como "vamos a tener el rich snippet de FAQ" — no va a ocurrir.

### 5. AI citation tracking

Traditional rank tracking misses AI visibility. Use:

- **Otterly.ai** — paid, tracks brand mentions in ChatGPT/Gemini/Perplexity
- **Profound** — enterprise AI visibility analytics
- **Semrush AI Visibility Overview** — bundled with existing Semrush plans
- **Manual sampling** — periodically query "duelos P2P USDC Ronin", "best Ronin gaming platform", etc., on ChatGPT/Perplexity, log if CryptoDuels appears

For CryptoDuels (early-stage), manual sampling weekly is enough until volume justifies a paid tool.

## llms.txt — Google's official position

> **CRITICAL UPDATE (2026-07-10)**: Google's [Optimizing for generative AI search guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide#llms.txt) now explicitly states:

> **"'LLMs.txt files and other 'special' markup': You don't need to create new machine readable files, AI text files, markup, or Markdown to appear in Google Search (including its generative AI capabilities), as Google Search itself doesn't use them. Note that Google may discover, crawl, and index many kinds of files in addition to HTML on a website: this doesn't mean that the file is treated in a special way.** It's completely fine if you decide to create and maintain LLMS.txt files (or other similar files) for other services or systems that use these files. Doing so will neither harm nor help your site's visibility or rankings in Google Search, as Google Search ignores them."

**Practical reality**:
- CDN log audits across 1,000+ domains: **zero** requests from GPTBot, ClaudeBot, PerplexityBot for `/llms.txt`
- Real consumers: **AI coding assistants** (Cursor, Aider, Continue, Claude Code) and MCP servers — they fetch it when present
- Google Search: **ignores it completely** — no SEO benefit, no penalty for missing it

**Recommendation for CryptoDuels**:
- DO NOT implement `llms.txt` for SEO purposes — Google explicitly ignores it
- If building an AI tool that needs it as a data source, treat it as product-specific, not platform-SEO
- DO NOT mention it in any SEO documentation as an optimization tactic

**Deprecated**: The "minimal llms.txt for CryptoDuels" template is removed. Do not add this file unless required by a product feature (not SEO).

## AI crawler control via robots.txt

If you want to **block** specific AI training crawlers (separate from indexing crawlers):

```ts
// apps/web/app/robots.ts
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: ['/api/', '/app/'] },

      // Optional: AI training crawlers (decide explicitly)
      // Allow citation crawling, block training:
      { userAgent: 'GPTBot', disallow: '/' },           // OpenAI training
      { userAgent: 'ClaudeBot', disallow: '/' },        // Anthropic training (note: separate from Claude search)
      { userAgent: 'CCBot', disallow: '/' },            // Common Crawl (used by many models)
      { userAgent: 'Google-Extended', disallow: '/' },  // Google Gemini training (does NOT affect Search ranking)
      { userAgent: 'anthropic-ai', disallow: '/' },     // Older Anthropic crawler
      { userAgent: 'PerplexityBot', allow: '/' },       // Perplexity citation
      { userAgent: 'OAI-SearchBot', allow: '/' },       // ChatGPT search citation
    ],
    sitemap: 'https://cryptoduels.gg/sitemap.xml',
  };
}
```

**Decision for CryptoDuels** (recommendation, not yet decided):
- ALLOW citation crawlers (PerplexityBot, OAI-SearchBot, Google-Extended is search-relevant... actually no, Google-Extended is training-only — Googlebot handles search)
- BLOCK pure training crawlers (GPTBot, ClaudeBot, CCBot) until a training-data licensing strategy exists
- This is a **business/legal decision**, not a pure SEO one. Document the rationale.

## Google Search updates (recent, verified)

- **Feb 2026 Discover Core Update**: Boosts locally relevant content, reduces clickbait, rewards in-depth original content. Topic-by-topic expertise (niche sites get equal opportunity)
- **Jan 2026**: Practice Problem structured data deprecated (not relevant for CryptoDuels)
- **Mar 2026**: Crawler IP range files relocated to `developers.google.com/crawling/ipranges/` (operational, not strategic)
- **Mar 2026**: Algorithm update penalizing video sites that block Googlebot from fetching video files (not relevant)
- **Continuous core updates**: Google clarified it makes smaller core updates between major announced updates. Sites that improve content can see ranking lifts without waiting for the next named update.

## E-E-A-T en 2026 — señales de confianza reforzadas

E-E-A-T (Experience, Expertise, Authoritativeness, Trustworthiness) no es un ranking factor directo — es el framework de evaluación de calidad que usan los quality raters de Google para entrenar al algoritmo. Tras el core update de marzo 2026, Google reforzó su peso.

**Dato clave (marzo 2026)**: Sitios con datos originales ganaron +22% de visibilidad. Contenido "AI-paraphrased" (sin fuentes ni datos propios) perdió 71% del tráfico.

### Trust signals técnicos relevantes para CryptoDuels

| Signal | Por qué importa | Acción |
|--------|----------------|--------|
| HTTPS + sin mixed content | Pilar básico de Trustworthiness | Verificar en Vercel (siempre activo) |
| Página de contacto visible | Transparencia de identidad | Email de soporte en footer |
| Política de privacidad + términos | Requerido en YMYL-adjacent (finanzas crypto) | Ya en sitemap |
| `Organization` con `contactPoint` | Schema de trust para AI | Incluido en OrganizationJsonLd |
| Menciones externas (sin links) | Authoritativeness — Google detecta brand mentions | Presencia en Discord, X, GitHub |
| VRF como fuente de verdad | Experience on-chain verificable | Mencionar en landing copy + schema |

### YMYL para CryptoDuels

CryptoDuels maneja USDC (dinero real). Google clasifica estos sites como YMYL-adjacent, aplicando umbrales más altos de E-E-A-T. Implicaciones:
- Copy engañoso o impreciso sobre riesgos → penalización mayor que en sitios neutros
- Vocabulario "casino"/"apuestas" → categoría YMYL gambling, umbrales altísimos
- Transparencia sobre comisiones y mecánicas → reduce riesgo de penalización por Trust

**E-E-A-T no se construye con un commit — es reputación acumulada.** Priorizar: contenido factual, contacto visible, schema de organización completo, y menciones en medios de Web3/gaming.

---

## Clickbait myths to ignore

| Myth | Reality |
|------|---------|
| "LCP threshold dropped to 2.0s in 2026" | False. Still 2.5s. Verify on web.dev/articles/vitals |
| "AI Overviews killed SEO" | Half-true. Informational queries lost CTR, transactional/e-commerce barely affected |
| "llms.txt is now critical for ranking" | False. AI crawlers don't read it yet. Forward-compatible only |
| "Schema markup directly increases ranking" | False. Schema improves eligibility for rich results and AI citation, not ranking position |
| "Just add FAQPage schema for instant rich snippets" | False. Restricted to gov/health since 2023 |
| "AI is replacing Google search by 2026" | Overstated. Gartner projects 25% traffic shift to AI by end-2026 — still 75% on search |
| "E-E-A-T is a direct ranking factor" | Misleading. E-E-A-T is a quality framework Google's algorithms approximate, not a single signal |

**Senior filter**: When you read an SEO claim that sounds dramatic, verify on:
1. [Google Search Central blog](https://developers.google.com/search/blog) — official source
2. [web.dev](https://web.dev) — Google's developer guidance
3. [schema.org](https://schema.org) — for structured data spec
4. Pew Research, BrightEdge, Authoritas — independent data (not selling SEO services)

Skip: agency blogs ranking for "SEO 2026", LinkedIn thought-leader threads, Twitter SEO influencer claims without sources.

## CryptoDuels-specific AI/SEO action items

1. **Landing copy**: Lead with quotable definition in H1+lede ("CryptoDuels es una plataforma de duelos P2P...")
2. **Schema**: Organization with `sameAs` (X, Discord, GitHub now; Wikidata + Crunchbase later) + `knowsAbout`
3. **Per-game pages**: VideoGame schema with `playMode: MultiPlayer`, `numberOfPlayers: 2`, `gamePlatform: ['Web', 'Ronin blockchain']`
4. **FAQ page**: Implement FAQPage schema for AI extraction (no rich snippet expected)
5. **llms.txt**: Skip for SEO — Google ignores it ([official AI Optimization Guide note](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide#mythbusting)); only add if a product feature (AI tooling) needs it
6. **AI crawler policy**: Document explicit allow/block decision in `robots.ts` (+ `htmlLimitedBots` config + `robots.ts` "other" field in Next.js 16.3+)
7. **Tracking**: Weekly manual sampling of brand queries on ChatGPT + Perplexity until volume justifies paid tool
8. **Search Console**: Monitor "Search Generative AI" report (launched Jun 2026) for AI overview appearance rate and source citation metrics
