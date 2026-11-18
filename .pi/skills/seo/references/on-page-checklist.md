# On-page SEO Checklist

## Critical
- [ ] `next` >= 16.4.5 in apps/web (16.4.5 fixes GHSA-vc7v-qv4w-wrv8 + GHSA-mfr8-8qww-v76h, the newest advisory pair as of 2026-11-17; required before any AVIF OG/marketing asset or `'use cache'` metadata)
- [ ] metadataBase set in root layout
- [ ] title.template configured: %s | CryptoDuels
- [ ] Every public page has unique title + description
- [ ] html lang="es" set
- [ ] Single h1 per page
- [ ] `app/(interactive)/(app)/layout.tsx` and `app/(interactive)/(matchmaking)/layout.tsx` export `privateRouteMetadata` (robots: { index: false }) server-side (never client-side after wallet detection)
- [ ] Duel flow does not hijack the browser back button (spam policy 2026-04-13)

## High priority
- [ ] sitemap.ts with all public pages, no `lastModified: new Date()` (build time is not a content-change date)
- [ ] robots.ts blocking app screens (+ "other" field for AI crawler fallback, Next.js 16.3+)
- [ ] canonical on every public page
- [ ] OG images for landing + game pages
- [ ] Structured data: Organization + WebApplication + VideoGame

## Medium priority
- [ ] FAQPage JSON-LD (for AI citation)
- [ ] Game info pages with descriptive metadata
- [ ] Image alt text (in Spanish)
- [ ] Internal linking from landing to game pages
- [ ] prefers-reduced-motion for GSAP animations
- [ ] Verify prefetchInlining doesn't hurt LCP (Next.js 16.3+)

## AI / 2026 layer
- [ ] Direct quotable definitions in landing copy
- [ ] Entity disambiguation in Organization schema
- [ ] Inverted-pyramid structure on FAQ + games pages
- [ ] AI crawler policy decision documented (robots.ts rules + htmlLimitedBots)
- [ ] ImageObject in game-page @graph with the exact og:image URL (preferred image)
- [ ] Preferred sources button evaluated for landing (AI Overviews/AI Mode citation signal)
- [ ] No aggregateRating on VideoGame without real, disclosed reviews (2026-07-24 guideline)

## Monitoring
- [ ] Google Search Console configured
- [ ] Rich Results Test passes
- [ ] Core Web Vitals passing
- [ ] No crawl errors
