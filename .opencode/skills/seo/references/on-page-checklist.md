# On-page SEO Checklist

## Critical
- [ ] metadataBase set in root layout
- [ ] title.template configured: %s | CryptoDuels
- [ ] Every public page has unique title + description
- [ ] html lang="es" set
- [ ] Single h1 per page
- [ ] (app)/ layout has robots: { index: false }

## High priority
- [ ] sitemap.ts with all public pages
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

## Monitoring
- [ ] Google Search Console configured
- [ ] Rich Results Test passes
- [ ] Core Web Vitals passing
- [ ] No crawl errors
