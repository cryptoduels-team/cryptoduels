---
name: core-web-vitals
description: >-
  Core Web Vitals (LCP, INP, CLS) diagnostico y optimizacion para Next.js 16 + PPR.
  web-vitals 6.2.3 Soft Nav support, thresholdes Google, web.dev latest, fixes React 19 + PPR + PWA.
  CrUX 2026, INP bfcache, scheduler.yield(), Soft Navigation, RequestIdleCallback cap.
trigger: "cuando diagnostiques LCP, INP, CLS, o optimices Core Web Vitals"
scope: frontend
auto_invoke:
  - "diagnosticar Core Web Vitals"
  - "optimizar LCP/INP/CLS"
  - "mejorar ranking Google"
  - "analizar metricas de rendimiento"
  - "medir web vitals"
  - "soft navigation CWV"
  - "INP bfcache"
  - "fetchpriority LCP"
  - "INP attribution"
  - "LCP subparts"
  - "scheduler yield"
  - "Long Animation Frame"
  - "cacheComponents CWV"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# Core Web Vitals — Diagnostico y Optimizacion

## Metricas y Thresholds (julio 2026 — SIN cambios)

| Metrica | Que mide | Bueno | Necesita | Malo |
|---------|----------|-------|---------|------|
| **LCP** | Carga visual | ≤ 2.5s | 2.5–4.0s | > 4.0s |
| **INP** | Responsividad | ≤ 200ms | 200–500ms | > 500ms |
| **CLS** | Estabilidad visual | ≤ 0.1 | 0.1–0.25 | > 0.25 |

> **Verificado 2026-10-12**: Google thresholds NO han cambiado. `web-vitals` latest stable es **6.2.3** (2026-10-05) — todos los releases 6.x post-6.0.0 son minor/patch, sin breaking changes ([CHANGELOG](https://raw.githubusercontent.com/GoogleChrome/web-vitals/main/CHANGELOG.md)). `web-vitals` v6 exporta `LCPThresholds = [2500, 4000]`, `INPThresholds = [200, 500]`, `CLSThresholds = [0.1, 0.25]` — mismos valores que v5. [web.dev/vitals](https://web.dev/articles/vitals#core_web_vitals) confirmed (ultima actualizacion 2024-10-31, estable). Core Web Vitals lifecycle: LCP=Stable, INP=Stable, CLS=Stable. INP: reemplazo formal a FID (marzo 2024), ahora stable desde hace mas de un ano.

### CrUX 2026 (referencia)
- 56.5% origenes pasan 3 CWV (56.4% marzo). [web.dev/vitals](https://web.dev/articles/vitals)
- LCP: 69% good, INP: 87.2% good, CLS: 81.2% good
- Mobile: ~48% pasan CWV. Desktop: ~63%. Gap ~15pp. **CryptoDuels mobile-first**.
- LCP e INP: **Baseline Newly available** (Safari 26.2, diciembre 2025). CLS aun no.
- **web-vitals v6 Soft Nav**: CrUX ahora soporta Soft Navigation metrics cuando browser lo soporta. [web.dev/articles/vitals](https://web.dev/articles/vitals)

## LCP — Largest Contentful Paint

### Fixes Next.js 16
```tsx
// 1. Hero con preload (LCP element SOLO UNA vez)
<Image src="/hero.webp" preload sizes="(max-width: 768px) 100vw, 50vw" quality={85} />

// 2. next/font preload + swap + size-adjust automatico
import { Inter } from 'next/font/google'
const inter = Inter({ subsets: ['latin'], display: 'swap' })

// 3. LCP element FUERA de Suspense boundary
<Suspense fallback={<HeroSkeleton />}>
  <HeroSection />
</Suspense>

// 4. Cache Components (Next.js 16) — static shell mejora TTFB/LCP
// Habilitar: cacheComponents: true en next.config.ts

// 5. fetchpriority="high" en LCP image (Chrome 102+, Edge 102+, Firefox 132+, Safari 17.2+)
// Reduce resource load delay — 35% de LCP images no son discoverables en HTML
// web.dev/optimize-lcp#1_eliminate_resource_load_delay
<Image src="/hero.webp" fetchpriority="high" sizes="..." quality={85} />
```

**Regla**: LCP element en HTML inicial del server, fuera de `<Suspense>`.

### Checklist LCP
- [ ] `preload` en UNA sola imagen hero
- [ ] `priority` deprecated → usar `preload`
- [ ] TTFB < 800ms
- [ ] LCP element fuera de Suspense
- [ ] Server Components above-fold
- [ ] Turbopack default (Next.js 16)

## INP — Interaction to Next Paint

Reemplazo a FID (marzo 2024). CryptoDuels necesita INP < 200ms en duel.

### Fixes Next.js 16 + React 19
```tsx
// 1. React Compiler 1.0 STABLE — memoizacion automatica

// 2. useTransition para updates no urgentes — React Compiler 1.0+ memoiza automatico
const [isPending, startTransition] = useTransition()
startTransition(() => setFilter(value))  // No bloquea input

// 3. scheduler.yield({ priority: 'user-visible' }) — Chrome 129+ (Chrome, Edge, Firefox 142+)
// Reduce INP p75 60-65% en loops largos. Siempre con 'user-visible' priority para animations.
// ⚠️ NO usar para updates React — preferir useTransition. Usar solo para loops no-React.
// web.dev/optimize-long-tasks#scheduler_yield
async function processLargeList<T>(items: T[], handler: (item: T) => void) {
  for (let i = 0; i < items.length; i++) {
    handler(items[i])
    if (i % 50 === 0 && i > 0) {
      await scheduler.yield({ priority: 'user-visible' })
    }
  }
}

// 4. <Activity mode="hidden"> para tabs ocultos (React 19.2+)
<Activity mode={activeTab === 'history' ? 'visible' : 'hidden'}>
  <HistoryTab />
</Activity>

// 5. BFCache INP fix (web-vitals 6.2.2) — ver tambien "bfcache CLS fix" mas abajo (6.2.0 #786)
// INP se resetea a 0 cuando page se restaura de bfcache
// user-agent reset: page becomes hidden, INP measured from scratch
// web.dev/articles/inp#whats_in_an_interaction — bfcache section
```

**Regla**: feedback visual en < 200ms. Si el procesamiento tarda mas, usar `useTransition`/yield.

### Checklist INP
- [ ] React Compiler habilitado
- [ ] `useTransition` para filtros y busquedas
- [ ] `scheduler.yield({ priority: 'user-visible' })` en loops largos (Chrome 129+)
- [ ] Above-fold en Server Components
- [ ] Tags terceros: `<Script strategy="lazyOnload">`
- [ ] `<Activity mode="hidden">` para paneles ocultos
- [ ] Soft Navigation INP — web-vitals v6 soporta Soft Navigation metrics
  (navegaciones SPA sin reload) — [web.dev/explore/how-to-optimize-inp](https://web.dev/explore/how-to-optimize-inp)

## CLS — Cumulative Layout Shift

### Fixes Next.js 16
```tsx
// 1. width + height SIEMPRE en imagenes (o fill + aspect-ratio)
<Image src="/photo.webp" width={800} height={600} />
<div className="relative aspect-video">
  <Image fill className="object-cover" />
</div>

// 2. Skeleton para Suspense (dimensionalmente identico al contenido)
<div className="min-h-[120px]">
  <Suspense fallback={<div className="h-[120px] bg-muted animate-pulse" />}>
    <DynamicContent />
  </Suspense>
</div>

// 3. Animar con transform, no width/height/top/left
<div className="transition-transform hover:-translate-y-1">Card</div>
```

### PPR CLS Risk (CRITICO — Next.js 16)
Suspense fallbacks deben ser **dimensionalmente identicos** al contenido real. Si difieren, layout shift al reemplazar.

### Checklist CLS
- [ ] `width` + `height` o `fill` + `aspect-ratio` en imagenes
- [ ] `next/font` (elimina FOUT)
- [ ] Skeletons dimensionados igual que contenido real (PPR CLS risk)
- [ ] `min-height` en wrappers de altura variable
- [ ] `loading.tsx` solo para route transitions

## Soft Navigation CWV (web-vitals v6 — CRITICO)

web-vitals v6 soporta metricas CWV para navegaciones soft (SPA). Antes de v5, solo hard navigation (full page load).

> **Chrome 151 APIs** (ago 2026): Chrome 151 introdujo nuevas APIs que permiten medir Core Web Vitals
> para sitios SPA directamente desde el browser. [vitals-spa-faq](https://web.dev/articles/vitals-spa-faq)
> — las metricas de navegacion soft ahora son nativas en el lifecycle del browser, no solo en web-vitals.

### Por que importa para CryptoDuels
CryptoDuels usa PWA + Serwist + TanStack Query → las interacciones SPA son predominantes.
INP de navegaciones soft no era medido correctamente en v5/v4.
Next.js 16 PPR con Partial Prefetching simula SPA — las navegaciones instantaneas son soft navigations de hecho.

> **IFRAME INP**: web.dev/optimize-inp — cada iframe tiene su propio main thread, pero INP se report a nivel de pagina incluyendo iframes lentos.
> CryptoDuels puede tener iframes de analytics embeds que impacten INP. Usar `<Script strategy="lazyOnLoad">` para scripts terceros.
> Dispositivos con recursos limitados (mobile) pueden sentir impacto cross-thread.

### Activacion automatica (bfcache + Hard Nav)
```tsx
'use client'
import { useReportWebVitals } from 'next/web-vitals'
export function WebVitals() {
  useReportWebVitals((metric) => {
    console.log(metric.name, metric.value, metric.rating, metric.navigationType)
    // metric.navigationType: 'navigate' | 'reload' | 'back-forward' | 'back-forward-cache' | 'prerender' | 'restore' | 'soft-navigation'
  })
  return null
}
```

> **web.dev/vitals** ([web.dev/articles/vitals](https://web.dev/articles/vitals)):
> `soft-navigation` aparece como `navigationType` cuando el browser soporta Soft Navigation Lifecycle.

### Long Animation Frame LoAF API
INP attribution usa Long Animation Frame entries para debug.
[web.dev/top-cwv](https://web.dev/articles/top-cwv) — LoAF show longest script and buckets.

### Atribuir INP
Input Delay / Processing Duration / Presentation Delay, LoAF (`forcedStyleDuration`
vs `styleDuration`), `onINP()` de `web-vitals/attribution`:
ver `references/inp-attribution.md`.

## bfcache INP reset (2025)
Cuando una pagina se restaura de bfcache, INP se resetea a 0.
El usuario LO VE como una visita nueva. [web.dev/articles/inp#whats_in_an_interaction](https://web.dev/articles/inp#whats_in_an_interaction)

### bfcache CLS fix (web-vitals 6.2.0, 2026-08-24) — relevante CryptoDuels
Hasta 6.1.x, tras restaurar de bfcache se reportaba un **spurious CLS = 0** (ensuciaba el dato real).
Corregido en 6.2.0 ([#786](https://github.com/GoogleChrome/web-vitals/pull/786)). IMPORTANTE aqui: la navegacion
del service-worker de **Serwist + soft reloads ejercitan bfcache** de forma habitual, asi que medir CLS
requiere >= 6.2.0 para datos limpios. [CHANGELOG](https://raw.githubusercontent.com/GoogleChrome/web-vitals/main/CHANGELOG.md)

### LoAF leak fix (web-vitals 6.2.2, 2026-09-14)
`onLCP` y `onCLS` capaban LoAF (Long Animation Frame) pending entries para evitar memory leak.
Si mides CWV a lo largo de sesiones largas (PWA Serwist con bfcache + SPA navigation), esto previene acumulacion.
[web-vitals #796](https://github.com/GoogleChrome/web-vitals/pull/796)

### LCP attribution fix + INP cleanup (web-vitals 6.2.3, 2026-10-05)
Fix negativo `resourceLoadDuration` en LCP attribution ([#803](https://github.com/GoogleChrome/web-vitals/pull/803))
+ fix cleanup de INP que causaba memory leak ([#799](https://github.com/GoogleChrome/web-vitals/pull/799)).
Ambos son bugfixes sin breaking changes. [CHANGELOG](https://raw.githubusercontent.com/GoogleChrome/web-vitals/main/CHANGELOG.md)

## Medicion

### Web Vitals en app
```tsx
// app/web-vitals.tsx — component leaf, NO en layout raiz
'use client'
import { useReportWebVitals } from 'next/web-vitals'
export function WebVitals() {
  useReportWebVitals((metric) => { console.log(metric.name, metric.value, metric.rating) })
  return null
}
```

### web-vitals library v6 (analytics custom) — versión objetivo 6.2.3 (no instalada)
```typescript
// Versión objetivo del ecosistema: web-vitals 6.2.3 (latest stable, 2026-10-05) — sin breaking changes desde v6.0.0 — no es dependencia del proyecto
// Fuente: https://github.com/GoogleChrome/web-vitals/releases/tag/v6.2.3 + CHANGELOG.md (main)
// 6.2.3 (2026-10-05): fix negative resourceLoadDuration LCP attribution (#803) + INP cleanup memory leak (#799)
// 6.2.2 (2026-09-14): cap pending LoAFs para evitar memory leak (PR #796)
// 6.2.1 (2026-08-26): fix negative inputDelay en INP attribution (PR #789)
// 6.2.0 (2026-08-24): evita spurious CLS=0 tras bfcache restore (PR #786) + guard supportedEntryTypes (PR #787)
// 6.1.1 (2026-08-15): conteo de interacciones de navegacion scoped per InteractionManager (PR #783)
// 6.1.0 (2026-08-05): Resource Timing buffer para LCP attribution (PR #776)
// (los #NNN son PRs: https://github.com/GoogleChrome/web-vitals/pull/NNN — detalle en el CHANGELOG enlazado arriba)
import { onLCP, onINP, onCLS } from 'web-vitals'
import { onINP as onINPAttrib } from 'web-vitals/attribution'  // debug

// v6: Soft Navigation support — reportSoftNavs: true — navigationType incluido en metric
// v6: bfcache INP reset automatico
// v6: RequestIdleCallback cap 1s — metrics reportan incluso cuando busy
// v6: includeProcessedEventEntries default false
// v6: new properties — navigationId, navigationInteractionId, navigationStartTime, navigationURL
onLCP(m => console.log(m.name, m.value, m.rating, m.navigationType, m.navigationURL))
onINP(m => console.log(m.attribution.inputDelay, m.attribution.processingDuration, m.attribution.presentationDelay))
onCLS(m => console.log(m.value, m.entries))

// v6: Reportar soft navigations directamente con web-vitals library
onCLS(m => analytics(m, {reportSoftNavs: true}), {reportSoftNavs: true})
onINP(m => analytics(m, {reportSoftNavs: true}), {reportSoftNavs: true})
onLCP(m => analytics(m, {reportSoftNavs: true}), {reportSoftNavs: true})
// Sin reportSoftNavs = hard navigation only (backwards compatible)
```

### Herramientas
| Herramienta | Tipo | Uso |
|-------------|------|-----|
| **Vercel Speed Insights** | RUM | Monitoring continuo (10k/mes free) |
| **Search Console → CWV** | Field | LO QUE INFLUYE EN RANKING |
| **Lighthouse CI** | Lab | Desarrollo (no ranking Google) |
| **CrUX Dashboard** (BigQuery) | Field | Tendencias meseales |
| **React 19.2 Performance Tracks** | Lab | Scheduler: Blocking/Transition/Suspense/Idle |

> **Lighthouse NO determina ranking**. Google usa SOLO CrUX.

## Anti-Patrones

```tsx
// MAL: imagen hero sin preload
<Image src="/hero.webp" alt="..." width={1200} height={600} />
// BIEN: preload en LCP element
<Image src="/hero.webp" alt="..." width={1200} height={600} preload />

// MAL: 3+ imagenes con preload (compiten por bandwidth)
// BIEN: SOLO UNA imagen

// MAL: Suspense fallback sin dimensiones (CLS en PPR)
<Suspense fallback={<div />}>
// BIEN: fallback dimensionalmente identico
<Suspense fallback={<DynamicContentSkeleton />}>

// MAL: medir LHR en dev
// BIEN: build + start, luego medir
```

## Next.js 16 — Cambios Relevantes

### Actualidad: 16.4.2 latest stable (2026-09-30, bugfix-only)
- Linea estable actual: **16.4.2**. 16.3.7 (2026-09-29) y 16.3.6 (2026-09-22, security fix: GHSA-vcvr-r3jv-pc5j) son releases de seguimiento (bugfix-only). 16.3.4 (2026-08-31) re-habilito AVIF (#97949), fix testmode fetch (#97691), fix TS alias (#97997), fix Turbopack crossOrigin (#97930).
- CryptoDuels: pinned `^16.4.2` → resuelto en pnpm-lock.yaml **16.4.2** (npm latest 16.4.2). Sin cambios de config respecto a 16.3.0.
- [v16.3.4 release](https://github.com/vercel/next.js/releases/tag/v16.3.4)

### 16.3.5 (2026-09-11, bugfix-only)
- Release de seguimiento, bugfix-only. Sin CVEs nuevos.
- [v16.3.5 release](https://github.com/vercel/next.js/releases/tag/v16.3.5)

### 16.3.6 (2026-09-22, security fix)
- Security fix: GHSA-vcvr-r3jv-pc5j (RCE en next/og ImageResponse).
- [v16.3.6 release](https://github.com/vercel/next.js/releases/tag/v16.3.6)

### 16.3.7 (2026-09-29, bugfix backports)
- Bugfix backports. Supercede 16.3.6.
- [v16.3.7 release](https://github.com/vercel/next.js/releases/tag/v16.3.7)

### 16.4.2 (2026-09-30, latest published)
- npm latest. Supersede 16.3.7.
- [v16.4.2 release](https://github.com/vercel/next.js/releases/tag/v16.4.2)

### Actualidad anterior: 16.3.4 (2026-08-31, bugfix-only)
- Release de seguimiento de 16.3.3: re-habilita **AVIF Image Optimization** ([#97949](https://github.com/vercel/next.js/pull/97949)), fix recursion infinita en testmode passthrough fetch ([#97691](https://github.com/vercel/next.js/pull/97691)), fix alias `@typescript/typescript6` en build ([#97997](https://github.com/vercel/next.js/pull/97997)), fix `crossOrigin` sin set en manifests Turbopack ([#97930](https://github.com/vercel/next.js/pull/97930)). [v16.3.4 release](https://github.com/vercel/next.js/releases/tag/v16.3.4)

### 16.2 Estable (marzo 2026) — CWV
- **~50% faster rendering** en server — mejora TTFB y LCP directo
- **~400% faster `next dev` startup** — DX, no prod
- **Turbopack Server Fast Refresh** — no afecta prod
- **200+ bug fixes** Turbopack — estabilidad
- **Subresource Integrity** para JS — seguridad, no CWV

### 16.3 (hoy linea estable — 16.4.2) — INSTANT NAVIGATIONS (CRITICO CWV)

Partial Prefetching: prefetches un shell reusable por ruta en vez de por enlace. Navegaciones se sienten como SPA sin perder beneficios server-driven.

```ts
// next.config.ts — requiere Cache Components primero
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,  // ← nueva
}
export default nextConfig
```

**Estrategias de navegacion instantanea:**
- **Stream** con `<Suspense>` — loading state instantaneo, contenido stream
- **Cache** con `'use cache'` — contenido cacheado reusable entre requests
- **Block** con `export const instant = false` — opt-out de navegación instantanea

**Deep prefetch por enlace:**
```tsx
<Link prefetch={true} href="/duel/123">  // deep prefetch (no solo shell)
// + 'use cache' en data fetch = contenido pre-rendered
```

**Testing:** `instant()` helper de Playwright (`@next/playwright`)
**Debug:** Navigation Inspector en Next.js DevTools

**Nota**: 16.3 ya no es preview — la linea estable actual es **16.4.2** (latest stable, bugfix-only). No usar `next@preview`; el pin del proyecto es `^16.3.2`.

### Cache Components (default futuro)
`cacheComponents: true` → static shell + cacheado (`'use cache'`) + dinamico (`Suspense`). Cuidado `Uncached data was accessed outside of ` error. `partialPrefetching` y `cacheComponents` se volveran default en proximo major.

### Turbopack default
2-5x builds faster. **16.3 improvements**: Memory Eviction (dev), Persistent Cache for Builds, Rust React Compiler, `import.meta.glob`.

## Falsos rumores SEO
- LCP 2.0s → NO (docs muestran 2.5s)
- "Core Web Vitals 2.0" → NO existe
- INP señal primaria → ya lo era desde marzo 2024
- CWV tightening a 0.05 para CLS → mencionado pero sin timeline

> Actualizado 2026-11-05: web-vitals 6.2.3 sigue siendo el latest (sin release nueva) [verified] https://registry.npmjs.org/web-vitals. Proyecto en `next@16.4.3`; latest 16.4.5 (2026-11-03, security-only: sin impacto en metricas) [verified] https://github.com/vercel/next.js/releases/tag/v16.4.5.

> Verificado: 2026-10-12 — web-vitals **6.2.3** (Soft Nav support, bfcache INP, RequestIdleCallback cap, reportSoftNavs, navigationURL, includeProcessedEventEntries=false by default; fixes post-6.0.0: LCP attribution buffer 6.1.0 #776, interaction count scoping 6.1.1 #783, spurious CLS=0 post-bfcache 6.2.0 #786, negative inputDelay INP attribution 6.2.1 #789, LoAF memory leak cap 6.2.2 #796, negative resourceLoadDuration LCP fix 6.2.3 #803, INP cleanup memory leak fix 6.2.3 #799), Google thresholds estables (LCP≤2.5s/4.0s INP≤200ms/500ms CLS≤0.1/0.25), CrUX data (fecha 2026-09-28), Next.js **16.4.2** latest stable (npm latest, 2026-09-30; bugfix-only, 16.3.7 resuelto en pnpm-lock.yaml), render 16.2 +50%/Turbopack Server Fast Refresh/SRI, Next.js 16.3 estable (Partial Prefetching, Instant Navigations, Memory Eviction), React 19.3.1, scheduler.yield() Chrome 129+ (Chrome/Edge/FF 142+), Chrome 151 soft nav APIs (web.dev/articles/vitals-spa-faq, ago 2026), web.dev/top-cwv actualizado, fetchpriority high (LCP 35% detectable), LoAF/INP attribution, iframe INP cross-thread warning (web.dev/optimize-inp). Fuentes version: web-vitals [releases/v6.2.3](https://github.com/GoogleChrome/web-vitals/releases/tag/v6.2.3) + [CHANGELOG](https://raw.githubusercontent.com/GoogleChrome/web-vitals/main/CHANGELOG.md); Next.js [releases/tag/v16.3.4](https://github.com/vercel/next.js/releases/tag/v16.3.4). web.dev/vitals last update 2024-10-31 (stable metrics), web.dev/optimize-inp last update 2025-09-02, web.dev/defining-thresholds last update 2025-05-07, web.dev/optimize-lcp last update 2025-03-31.
