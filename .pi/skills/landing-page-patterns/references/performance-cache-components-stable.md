# landing-page-patterns — material de referencia

## Performance (Cache Components stable)

| Regla | Implementacion | Por que |
|-------|----------------|---------|
| Hero con `priority` | `<Image priority>` / `<video poster>` | LCP < 2.5s |
| Lazy below fold | `loading="lazy"` | Bandwidth + INP |
| Minimizar JS client | Server Components | INP < 200ms |
| WebSocket stats client-only | Aislar live activity | Resto Server Component |
| Cache Components stable | `cacheComponents: true` en next.config | PPR estable (reemplaza PPR experimental) |

**Target Core Web Vitals 2026**: LCP < 2.5s, CLS < 0.1, **INP < 200ms**.

### Impacto de Core Web Vitals en conversion

No son solo metrics de performance — son conversion factors directos:
- Paginas CWV-compliant tienen **24% menos abandono**
- Cada segundo de delay en LCP reduce conversiones **~7%**
- CLS > 0.1 causa **~10% loss** en interacciones (clicks perdidos)
- INP > 200ms hace la interaccion percibida como "lenta" → abandonment incrementado

<!-- markdown-link-check-disable-next-line -->
> Ver Next.js docs: [Migrating to Cache Components](https://nextjs.org/docs/app/guides/migrating-to-cache-components).

## AI Search Optimization

Google [Optimizing for Generative AI Search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) — actualizado 2026-07-10. **Hallazgo critico 2026-08**: Google explicitamente dice que NO necesitas `llms.txt`, markup especial, ni `robots.ts` `other: ['generative-ai']` para ser citado en AI Overviews. Las practicas de SEO traditional (texto visible, FAQPage schema, contenido estructurado, `sitemap.xml`) SON lo que importa.

**Lo que SÍ importa para AO (2026-08 actualizado):**

| Pratica | Impacto en AO | Estado |
|---------|---------------|--------|
| Texto visible completo (no oculto)? | Alto — base para citation | ✅ |
| FAQPage schema JSON-LD? | Medio — ayuda a estructura de respuesta | ✅ (seccion FAQ) |
| Secciones con H2 descriptivo? | Medio — secciones citables | ✅ |
| `sitemap.xml` con `lastmod`? | Bajo-medio — descubrimiento | ⬚ (Revisar) |
| Contenido unico y verificable? | Alto — diferencia de contenido genérico | ✅ (actividad on-chain) |

**robots.ts `other` (16.3 stable):** No es necesario para AI, pero no hace daño si ya lo tienes. Google no lo menciona como factor de ranking.

```ts
// apps/web/app/robots.ts
export default function robots() {
  return {
    rules: {
      userAgent: '*',
      disallow: ['/api/', '/admin/'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
```

> **Next.js 16.3 Agent Rules**: Next.js stable 16.3 introduce `agentRules` en config que permite bundlear AGENTS.md docs en la app. No aplica a CryptoDuels (deploy en Vercel sin acceso directo al AGENTS.md), pero relevante para futuros proyectos. Ver: [Next.js 16.3 blog](https://nextjs.org/blog/next-16-3-instant-navigations).

## Anti-Patrones (actualizado 2026)

Un solo CTA primario en hero. Wallet connect post-scroll. NUNCA terminologia de casino (apostar, bet, gamble, casino). Loops reales > stock photos. Live activity > logo walls. Headline de outcome, no mecanismo. Forms ≤ 5 campos con validacion en tiempo real. FAQPage visible (no tooltip oculto). No multi-CTA. No filler words. No "Conectar wallet" above fold. Gameplay-first messaging > tokenomics. No `viewport`/`themeColor` directos en metadata (usar `generateViewport()`). No animated GIF donde video comprimido es adecuado. No motion autoplay >5s sin controles pause/stop/hide (WCAG 2.2.2). No loop decorativo que ignore `prefers-reduced-motion`. No accion gesture-only sin alternativa tap/click + keyboard. Ver: [referencias inline](#anti-patrones)

## Conversion Benchmarks (referencia 2024)

| Vertical | Median | Top quartile |
|----------|--------|--------------|
| Events & entertainment | 12.3% | 18%+ |
| SaaS / tech | 3.8% | 11.6% |
| Crypto (signup) | 3-8% | 10%+ |
| Crypto (waitlist) | 8-15% | 18%+ |

CryptoDuels es **gaming + entertainment** — apuntar a 12.3% median, top >18%. Si convierte <6%, problemas estructurales. Tracking minimo: visitor → conecta wallet → primer deposito.

## Cross-References

| Skill | Relacion | Cuando leer |
|-------|----------|-------------|
| `web-design-guidelines` | Spacing, contraste, accesibilidad WCAG 2.2 | Visual design y a11y |
| `tailwind-v4-shadcn` | Design tokens y variantes CVA | Consistencia visual |
| `core-web-vitals` | LCP, CLS, INP (ranking signal) | Performance |
| `seo` | FAQPage schema, generative search optimization (SEO basico, no markup especial) | SEO, AI Overviews, crawlability |
| `gsap-scrolltrigger` | Scrolltelling en landing (NO Framer Motion) | Hero reveal, stats counter |
| `siwe-authentication` | Flujo connect-wallet en seccion 8 (no en hero) | CTA "Conectar Wallet" |
| `frontend-web3` | Tanto widget, Wagmi v2, aprobacion USDC | Seccion "Como funciona" |
| `sileo-toast-notifications` | Feedback al conectar wallet o errores | Interacciones CTA |
| `qa-visual` | A11y check pre-deploy (target size, focus) | QA pre-deploy |

## Stack pinning

- Next.js **16.4.x LTS** (latest 16.4.2 — stable, no breaking changes from 16.3). App Router (Server Components default, `'use client'` solo cuando necesario). Stable: **v16.4.2** LTS. Project pinned `next@^16.3.8` — upgrade at convenience. 16.3 → 16.4 migration: `npx next@canary upgrade --agent=latest` ([Next.js 16 guide](https://nextjs.org/docs/app/guides/upgrading/version-16)).
  **Security (16.3.6+):** GHSA-vcvr-r3jv-pc5j RCE via `next/og` patched. **16.3.8**: 7+ security advisories patched (2026-09-30). 16.4.2 LTS includes all security fixes. Always pin to latest patch.
  **AVIF**: Re-habilita Image Optimization AVIF ([#97949](https://github.com/vercel/next.js/pull/97949)).
  **`catchError` (16.3 stable):** New error boundary helper for Server Components — enables recovery via re-fetching instead of full fallback UI. Use for landing sections that can gracefully reload data. [Docs](https://nextjs.org/blog/next-16-3).
  **Breaking 16.3**: `experimental.edgeRuntime` eliminado (Edge runtime deprecated, `proxy.ts` usa `nodejs`). `experimental.dynamicIO` y `experimental.ppr` eliminados → migrar a `cacheComponents: true`. `experimental.useCache` deprecated → migra a `cacheComponents: true`. `prefetchInlining` activado por defecto. `unstable_io` stabilizado (ya no flag). robots.ts: nuevo campo `other` para bots arbitrary (AI crawlers). `cacheComponents: true` and `partialPrefetching: true` declared as future defaults.
  **Breaking adicional**: `revalidateTag` single-arg => TS error (necesita `cacheLife` profile). Iconos y sitemap: `params` y `id` ahora son `Promise`. `images.minimumCacheTTL` default: 60s → 4h. `next lint` removed. AMP removed. `devIndicators` fields removed. `runtime prefetching` → `runtime optimising`. `next build` output: removed `size` y `First Load JS` metrics. `unstable_` prefixes removed. `buildAdapters` API (alpha).
  **Performance**: Native Node.js streams for SSR (+22% throughput). [Next.js 16.3 blog](https://nextjs.org/blog/next-16-3).
  **TypeScript 7**: `next build` can use TS 7 for type checking (10x faster). Root params (`next/root-params`) allow accessing parent route params from any Server Component.
- React 19.3.0 (`react`/`react-dom`+`react-server-dom-turbopack`) — RSC decoding performance (#37087). React Compiler activo via `reactCompiler: true` (stable) — NO useMemo/useCallback manuales. React 19.3 features: View Transitions, `useEffectEvent`, Activity.
- Tailwind v4.2.4 con `@theme inline` (cero hex literals). v4.2: `font-features-*`, `@container`, `start-*`/`end-*` deprecated. v4.3: `scroll-*`, `zoom-*`, `tab-*`, `@variant` stacked.
- GSAP **3.15.0** + `@gsap/react` 2.1.2 para landing scrolltelling. Fix 3.15: ScrollTrigger snap callbacks dentro de `useGSAP()` limpian correctamente. Nueva prop: `easeReverse` (reemplaza `yoyoEase`, deprecado).
- **TanStack Query 5.104.x** (latest 5.104.0). `queryClient.query()` es la API preferida para reads solo de Server Components (reemplaza `queryClient.fetchQuery()`). Retorna `data` directamente. TanStack Table v9 (headless data table) cross-ref: `tanstack-table`.
- **Framer Motion → `motion`**: package renombrado a `motion`, import `motion/react`. Version actual **13.4.0** (CryptoDuels `motion@^13.4.0`); npm latest 16.x (16.4.x — 2026-10, removing internal APIs). **14.x breaking**: internal APIs removed — no impact for CryptoDuels since Motion is BANNED on landing pages (`gsap-scrolltrigger` only). 13.4.x highlights: AnimatePresence reentry fix (13.4.6), scroll perf -44% (13.4.4), ScrollTimeline callbacks removed (13.4.4). 14.x relevant to landing: stagger from:edges, animateLayout — but NUNCA applies (landing = GSAP only). Source: [npm registry motion/latest](https://registry.npmjs.org/motion/latest), [CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md).
- shadcn/ui customizado con **Radix primitives** (`radix-ui@^1.6.7` en `apps/web/package.json`). shadcn/ui v4 upstream cambio el default de primitives a Base UI (eso es lo que documenta `web-design-guidelines`), pero **este repo fijo Radix** — para CryptoDuels, Radix es la verdad operativa.
- Serwist 9.5+ para PWA (Service Worker, manifest, installability). CryptoDuels ya integrado (serwist.config.ts + `ServiceWorkerProvider`).

> Verificado: 2026-10-21 — Fuentes con URL: Next.js 16.4.2 LTS ([npm latest 16.x](https://registry.npmjs.org/next), [release](https://github.com/vercel/next.js/releases/tag/v16.4.2)), Motion 14.x ([npm latest](https://registry.npmjs.org/motion/latest), [CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)), Vercel WIG [commit 51af38a](https://github.com/vercel-labs/web-interface-guidelines/commit/51af38ae05cb72533cd591a1fd46325a8903baa0) (2026-08-18). Claims sin URL primaria en este archivo (Veo 3.1, benchmarks de conversión Unbounce, Google AI Optimization Guide, tendencias Web3 Gaming 2026): tratar como heurísticas editoriales, no como datos verificados. WCAG 2.2 vigente (https://www.w3.org/WAI/standards-guidelines/wcag/).
