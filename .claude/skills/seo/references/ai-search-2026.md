# AI search era 2026 — playbook for CryptoDuels

> Verified May 2026. Sources: Google Search Central, BrightEdge, Pew Research, Anthropic, llmstxt.org.

The shift from "10 blue links" to AI-summarized search is real and measurable. This document covers what changed, what works, and what to ignore as clickbait.

## State of AI search (Q2 2026)

| Metric | 2025 | 2026 | Source |
|--------|------|------|--------|
| AI Overviews appearance rate (all queries) | 31% | 48% | BrightEdge |
| AI Overviews on healthcare queries | ~40% | 88% | BrightEdge |
| AI Overviews on B2B tech queries | 36% | 82% | BrightEdge |
| AI Overviews on e-commerce queries | 29% | **4%** | BrightEdge |
| Organic CTR drop on informational queries | -18% | -25% (avg) | Pew Research |
| Position 1 CTR with AI Overview present | 31.7% → 23.4% | Sustained | various |
| Click rate on traditional SERP results when AI summary appears | 15% | **8%** | Pew Research |
| Pages cited in AI Overviews that turn over in 90 days | n/a | ~70% | Authoritas |

**Implication for CryptoDuels**: The landing page targets transactional/branded queries ("CryptoDuels", "duelos USDC Ronin", "juegos blockchain Ronin"). These are closer to e-commerce than informational, so AI Overviews exposure is lower than for blogs/docs. But brand and category queries CAN trigger AI Overviews summarizing the platform — being the cited source matters.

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

### 4. FAQ schema for AI extraction (NOT for rich snippets)

FAQPage rich results are restricted to government and health sites since 2023 — still in effect 2026. **Do not expect a rich snippet for CryptoDuels FAQ**. But the schema is still extracted by AI models for direct answer composition.

Implement FAQPage schema. Just don't pitch it internally as "we'll get the FAQ rich result" — you won't.

### 5. AI citation tracking

Traditional rank tracking misses AI visibility. Use:

- **Otterly.ai** — paid, tracks brand mentions in ChatGPT/Gemini/Perplexity
- **Profound** — enterprise AI visibility analytics
- **Semrush AI Visibility Overview** — bundled with existing Semrush plans
- **Manual sampling** — periodically query "duelos P2P USDC Ronin", "best Ronin gaming platform", etc., on ChatGPT/Perplexity, log if CryptoDuels appears

For CryptoDuels (early-stage), manual sampling weekly is enough until volume justifies a paid tool.

## llms.txt — the realistic 2026 take

**Status**: Proposed standard by Jeremy Howard (Sept 2024). Adopted by Anthropic, Stripe, Zapier, Cloudflare, and a long list of dev-tool companies.

**Reality (April 2026)**:
- John Mueller (Google) explicitly stated: "None of the AI crawlers have claimed they extract information via llms.txt yet"
- CDN log audits across 1,000 domains: **zero** requests from GPTBot, ClaudeBot, PerplexityBot for `/llms.txt`
- Real consumers: **AI coding assistants** (Cursor, Aider, Continue, Claude Code) and MCP servers — they fetch it when present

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

## Google Search updates (recent, verified)

- **Feb 2026 Discover Core Update**: Boosts locally relevant content, reduces clickbait, rewards in-depth original content. Topic-by-topic expertise (niche sites get equal opportunity)
- **Jan 2026**: Practice Problem structured data deprecated (not relevant for CryptoDuels)
- **Mar 2026**: Crawler IP range files relocated to `developers.google.com/crawling/ipranges/` (operational, not strategic)
- **Mar 2026**: Algorithm update penalizing video sites that block Googlebot from fetching video files (not relevant)
- **Continuous core updates**: Google clarified it makes smaller core updates between major announced updates. Sites that improve content can see ranking lifts without waiting for the next named update.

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
5. **llms.txt**: Implement as static route (low effort, forward-compatible)
6. **AI crawler policy**: Document explicit allow/block decision in `robots.ts`
7. **Tracking**: Weekly manual sampling of brand queries on ChatGPT + Perplexity until volume justifies paid tool
