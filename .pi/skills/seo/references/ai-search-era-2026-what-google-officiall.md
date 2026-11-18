# seo — reference material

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
| Unlimited USDC approval on public page | SEO pages should not have Web3 logic | Keep wallet code out of `app/layout.tsx`; it starts at `app/(interactive)/(app)/layout.tsx` |
| "Apuestas" or "casino" in metadata | Legal risk + ranking penalty (YMYL gambling category) | "Duelos", "desafíos", "partidas" |
| Missing `metadataBase` | OG images break with relative URLs | Set in root layout |
| Title case in Spanish metadata | Violates RAE and project conventions | "Cara o cruz", not "Cara o Cruz" |
| Web3 providers on the root layout | Kills LCP/INP, adds unnecessary JS | Providers only in `app/(interactive)/` |
| Static `sitemap.xml` file | Goes stale, manual maintenance | Use `sitemap.ts` (auto-generated) |
| Eliminar FAQPage schema porque no hay rich snippets | Los modelos AI lo extraen para citación — sigue teniendo valor | Mantener el schema; descartar la expectativa de rich snippet |
| Expecting FAQPage rich snippet | Eliminado definitivamente el 7 mayo 2026 (Google Search Central) | Implementar solo para AI extraction — nunca para rich snippets |
| Believing "LCP threshold dropped to 2.0s" | Clickbait myth — Google has not changed it | Verify via web.dev / Google Search Central |
| Skipping `sameAs` in Organization | Misses AI citation opportunity in 2026 | Link to social + Wikidata/Crunchbase when available |
| Using sync `id` in multi-sitemap (Next.js 16) | `generateSitemaps` id is now `Promise<string>` | `await props.id` in sitemap function |
| Flipping `robots.index` client-side after wallet detection | Google: `noindex` from JavaScript has undefined behavior ([source](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)) | `privateRouteMetadata` exported statically from `app/(interactive)/(app)/layout.tsx` lands in the server HTML |
| Duel-flow redirects that hijack the browser back button | "Back button hijacking" is a spam policy — malicious practices ([Google — Spam policies](https://developers.google.com/search/docs/essentials/spam-policies#malicious-practices), 2026-04-13) | Normal navigations + allow-listed redirects; never `history.replaceState` loops to trap the user |
| AVIF OG/marketing assets while pinned `next` < 16.3.3 | Unauthenticated RCE via Image Optimization, fixed in 16.3.3 ([GHSA-2xp9-vwfh-vxw4](https://github.com/vercel/next.js/releases/tag/v16.3.3)) | Bump to 16.3.3+ first |
| Dynamic OG images (`next/og`) while pinned `next` < 16.3.6 | RCE via next/og ImageResponse ([GHSA-vcvr-r3jv-pc5j](https://github.com/vercel/next.js/releases/tag/v16.3.6)) | Bump to >= 16.4.5 (current pin) |
| `'use cache'` anywhere near metadata while pinned `next` < 16.4.5 | Cache leak across root params ([GHSA-vc7v-qv4w-wrv8](https://github.com/advisories/GHSA-vc7v-qv4w-wrv8)) and info disclosure via `unstable_cache()` ([GHSA-mfr8-8qww-v76h](https://github.com/advisories/GHSA-mfr8-8qww-v76h)), both fixed in 16.4.5 | Keep the 16.4.5 pin; evaluate 16.4.6 (bugfix only) on the normal cadence |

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
- [Next.js 16.3.6 Release Notes](https://github.com/vercel/next.js/releases/tag/v16.3.6) — next/og RCE fix (GHSA-vcvr-r3jv-pc5j, 2026-09-22)
- [Next.js 16.3.7 Release Notes](https://github.com/vercel/next.js/releases/tag/v16.3.7) — turbo-tasks-backend bugfix (2026-09-29)
- [Next.js 16.3.8 Release Notes](https://github.com/vercel/next.js/releases/tag/v16.3.8) — 7 advisories patches (2026-09-30)
- [Next.js Releases](https://github.com/vercel/next.js/releases) — latest stable releases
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
