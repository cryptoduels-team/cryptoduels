# AI search era 2026 — playbook for CryptoDuels

> Verified May 2026 (actualizado 2026-05-30). Official sources: Google Search Central (incl. guía "Optimizing for generative AI search", mayo 2026), web.dev, schema.org. Third-party data noted with ⚠️ — includes SEO vendors (BrightEdge, Amsive, Seer Interactive, Authoritas) who sell AI-visibility services; treat their numbers as directionally useful but unaudited.

The shift from "10 blue links" to AI-summarized search is real and measurable. This document covers what changed, what works, and what to ignore as clickbait.

## State of AI search (Q2 2026)

> ⚠️ The table below uses third-party vendor data (BrightEdge, Amsive Digital, Seer Interactive, Authoritas, Stackmatix). None of these figures are published by Google. They are directionally useful but should not be cited as authoritative.

| Metric | 2025 | 2026 | Source |
|--------|------|------|--------|
| AI Overviews appearance rate (all queries) | 31% | 48% | ⚠️ BrightEdge (vendor, category-specific) |
| AI Overviews — U.S. blended all queries | — | **25.8%** (enero 2026) | ⚠️ Stackmatix (vendor) |
| AI Overviews on healthcare queries | ~40% | 88% | ⚠️ BrightEdge |
| AI Overviews on B2B tech queries | 36% | 82% | ⚠️ BrightEdge |
| AI Overviews on e-commerce queries | 29% | **4%** | ⚠️ BrightEdge |
| Organic CTR drop on informational queries | -18% | -25% (avg) | ⚠️ Pew Research (independent, methodology not audited) |
| CTR drop — rigorous study (68k queries) | — | **-46.7%** relativo | ⚠️ Amsive Digital (agency) |
| Position 1 CTR con AI Overview presente | 31.7% → 23.4% | Sustained | ⚠️ varios estudios de agencia |
| CTR recovery (AIO-present) | — | 1.3% dic-25 → 2.4% feb-26 | ⚠️ Seer Interactive (agency) |
| Zero-click searches U.S. | — | **58.5%** | ⚠️ Pew Research 2026 |
| Pages cited in AI Overviews que rotan en 90 días | n/a | ~70% | ⚠️ Authoritas (vendor) |
| **Ventaja de ser citado en AIO** | — | **+35% organic clicks, +91% paid clicks** | ⚠️ Seer Interactive (agency — no verificado por Google) |
| Dominios en top-10 orgánico que obtienen citas AIO | — | **92.36%** | ⚠️ Amsive Digital (agency) |

**Implication for CryptoDuels**: El landing page apunta a queries transaccionales/branded ("CryptoDuels", "duelos USDC Ronin", "juegos blockchain Ronin"). Son más cercanas a e-commerce (bajo riesgo de AI Overview según BrightEdge) que a informacionales. Google no publica datos de este tipo; usar para orientación, no para decisiones de arquitectura.

## What's actually documented about schema and AI

**Google (mayo 2026, fuente directa)**: "Structured data isn't required for generative AI search, and there's no special schema.org markup you need to add." — [developers.google.com/search/docs/fundamentals/ai-optimization-guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)

Schema sigue siendo valioso para:
1. **Rich result eligibility** (unchanged — Google's core documented use)
2. **Entity disambiguation** — `@id` + `sameAs` ayuda a Google a resolver inequívocamente qué es CryptoDuels
3. **Knowledge Graph relationships** — inferido del comportamiento, no declarado explícitamente

Microsoft Bing: Fabrice Canel (Bing engineer) ha declarado públicamente que schema ayuda a los LLMs de Microsoft a entender el contenido. Es una declaración de un empleado, no una política documentada oficial.

"ChatGPT confirmed product schema for shopping" — circula en blogs SEO sin URL oficial de OpenAI. **No tratar como confirmado.**

**Bottom line**: Schema es best practice por rich results y entity disambiguation. No es una palanca documentada para aumentar citas en AI Overviews.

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

## llms.txt — the realistic 2026 take

**Status**: Proposed standard by Jeremy Howard (Sept 2024). Adoptado por Anthropic, Stripe, Zapier, Cloudflare, y muchas dev-tool companies.

**Reality (mayo 2026)**:
- John Mueller (Google) explícitamente: "None of the AI crawlers have claimed they extract information via llms.txt yet"
- CDN log audits en 1,000 dominios: **zero** requests de GPTBot, ClaudeBot, PerplexityBot a `/llms.txt`
- **Google oficial (mayo 2026)**: Guía "Optimizing for generative AI" lo categoriza explícitamente como mito: "not needed; no special treatment given"
- Consumidores reales: **AI coding assistants** (Cursor, Aider, Continue, Claude Code) y MCP servers — lo consumen cuando está presente

**Recommendation for CryptoDuels**:
- Implement `llms.txt` if it costs <1 hour — it's forward-compatible, won't hurt anything
- DO NOT prioritize it over schema.org or Core Web Vitals
- DO NOT expect traffic from it in 2026
- If implemented, treat it as documentation-for-AI for the project's public surface (landing, FAQ, game rules)

### Minimal llms.txt for CryptoDuels (if implemented)

```markdown
# CryptoDuels

> P2P 1v1 dueling platform on Ronin blockchain with USDC entry fees.
> Instant games (coin flip, dice, higher/lower). VRF-verified outcomes.
> Not a casino — peer-to-peer facilitator with prize pool, not house odds.

## Core docs

- [Game catalog](https://cryptoduels.gg/games): All available duel formats
- [How it works](https://cryptoduels.gg/how-it-works): Connect → deposit → duel → withdraw
- [FAQ](https://cryptoduels.gg/faq): Common questions about deposits, fees, VRF, withdrawals

## Optional

- [Terms of service](https://cryptoduels.gg/terms)
- [Privacy policy](https://cryptoduels.gg/privacy)
```

Serve at `/llms.txt`. No CMS plugin needed for Next.js — add a static `app/llms.txt/route.ts` returning plain text.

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

## Guía oficial Google: "Optimizing for generative AI search" (mayo 2026)

Google publicó una guía dedicada en `developers.google.com/search/docs/fundamentals/ai-optimization-guide`. Reemplaza la dispersión de consejos contradictorios de agencias SEO con una fuente autoritativa.

**Hallazgos clave — deben conocerse para no sobre-ingeniear:**

| Recomendación | Detalle |
|--------------|---------|
| SEO fundacional sigue siendo la base | Indexabilidad, snippet-eligibility, crawlabilidad JavaScript son prerequisitos para aparecer en AI features |
| Contenido con primera persona/experiencia | "First-hand perspectives" > contenido genérico parafraseado |
| Estructura clara para humanos | Headings, párrafos lógicos — no optimizar para "parseo AI", sino para legibilidad humana |
| `llms.txt` — explícitamente NO requerido | Mencionado en mythbusting: "not needed; no special treatment given" |
| Schema markup — explícitamente NO requerido para AI | "Structured data isn't required for generative AI search, and there's no special schema.org markup you need to add." (Google, mayo 2026) — sigue útil para rich results tradicionales |
| "Chunking" contenido — no necesario | "Systems handle multi-topic pages" |
| Menciones de marca inauténticas — no funcionan | Spam systems las contrarrestan |

**Implicación para CryptoDuels**: La guía confirma que los fundamentos (landing page pública, bien indexada, con contenido claro y crawlable) son suficientes como punto de partida para aparecer en AI features. Schema.org mejora la elegibilidad para rich results y la resolución de entidades, pero no es prerequisito para citación AI.

## Google Search updates (recent, verified)

- **Feb 2026 Discover Core Update**: Boosts locally relevant content, reduces clickbait, rewards in-depth original content. Topic-by-topic expertise (niche sites get equal opportunity)
- **Jan 2026**: Practice Problem structured data deprecated (not relevant for CryptoDuels)
- **Mar 2026**: Crawler IP range files relocated to `developers.google.com/crawling/ipranges/` (operational, not strategic)
- **Mar 2026**: Algorithm update penalizing video sites that block Googlebot from fetching video files (not relevant)
- **Continuous core updates**: Google clarified it makes smaller core updates between major announced updates. Sites that improve content can see ranking lifts without waiting for the next named update.

## E-E-A-T en 2026 — señales de confianza reforzadas

E-E-A-T (Experience, Expertise, Authoritativeness, Trustworthiness) no es un ranking factor directo — es el framework de evaluación de calidad que usan los quality raters de Google para entrenar al algoritmo. Tras el core update de marzo 2026, Google reforzó su peso.

**Dato documentado por Google**: La guía oficial confirma que "first-hand perspectives" y contenido único original tienen más peso que contenido genérico parafraseado. Las cifras específicas "+22% visibilidad" y "-71% tráfico" no tienen fuente verificable en Google Search Central — no citar como hechos.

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
| "AI is replacing Google search by 2026" | Overstated. Gartner (analyst firm) projects ~25% shift — not a Google source, treat as directional |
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
5. **llms.txt**: Implement as static route (low effort, forward-compatible)
6. **AI crawler policy**: Document explicit allow/block decision in `robots.ts`
7. **Tracking**: Weekly manual sampling of brand queries on ChatGPT + Perplexity until volume justifies paid tool
