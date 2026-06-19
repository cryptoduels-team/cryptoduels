---
name: core-web-vitals
description: >-
  Core Web Vitals (LCP, INP, CLS) diagnostico y optimizacion para Next.js 16.
  Thresholds de Google, causas comunes, fixes especificos para React 19 + Vercel + PPR.
trigger: "cuando diagnostiques LCP, INP, CLS, o optimices Core Web Vitals"
scope: frontend
auto_invoke:
  - "diagnosticar Core Web Vitals"
  - "optimizar LCP/INP/CLS"
  - "mejorar ranking Google"
  - "analizar metricas de rendimiento"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# Core Web Vitals — Diagnostico y Optimizacion

Guias dedicada a las 3 metricas que Google usa como senales de ranking. Evaluadas al percentil 75 de visitas reales.

## Metricas y Thresholds

| Metrica | Que mide | Bueno | Necesita mejora | Malo |
|---------|----------|-------|-----------------|------|
| **LCP** | Carga visual (elemento mas grande) | ≤ 2.5s | 2.5–4.0s | > 4.0s |
| **INP** | Responsividad (latencia de interaccion) | ≤ 200ms | 200–500ms | > 500ms |
| **CLS** | Estabilidad visual (saltos de layout) | ≤ 0.1 | 0.1–0.25 | > 0.25 |

> **Verdad de origen (junio 2026)**: Los thresholds de Google NO han cambiado en 2026. `web-vitals` exporta `LCPThresholds = [2500, 4000]`, `INPThresholds = [200, 500]`, `CLSThresholds = [0.1, 0.25]`. Los core updates de diciembre 2025 y marzo 2026 fueron de calidad de busqueda, NO de page experience. Optimizar contra los thresholds oficiales.

### CrUX junio 2026 (referencia industria)

Snapshot 14-abril-2026 (18.2M origenes):
- **56.5%** de origenes pasan los 3 CWV juntos (56.4% en marzo, +0.1% mensual)
- **LCP**: 69.0% good (+1.1% mensual)
- **INP**: 87.2% good (plano)
- **CLS**: 81.2% good (-0.1% mensual)

Mobile: ~48% pasan CWV. Desktop: ~63%. El gap mobile-desktop sigue siendo de ~15pp. CryptoDuels es mobile-first — optimiza contra el percentil 75 mobile.

### Mobile gaming = prioridad (CryptoDuels)

Google evalua por dispositivo (mobile y desktop por separado). El ranking de busqueda movil pesa mas (60%+ del trafico web es movil). Lighthouse en CI debe correr con `--emulated-form-factor=mobile`.

### Soporte cross-browser

LCP y INP son **Baseline Newly available** (Safari 26.2, diciembre 2025). CLS aun no en Baseline. `scheduler.yield()` (Chrome 129+, Edge 129+, Opera — ~70% cobertura global; Safari no implementado, Firefox detras de flag).

## LCP — Largest Contentful Paint

### Causas comunes de LCP lento

1. **TTFB alto** (> 800ms) — servidor lento, sin CDN, sin cache
2. **Render-blocking resources** — CSS/JS que bloquean el primer paint
3. **LCP element carga tarde** — imagen hero sin preload, lazy-loaded
4. **Client-side rendering** — contenido principal renderizado en JS

### Fixes para Next.js 16

```tsx
// 1. Hero image con preload (LCP element)
// priority esta deprecated en Next.js 16 — usar preload
import Image from 'next/image'
<Image src="/hero.webp" alt="Dashboard" width={1200} height={600}
  preload  // Inserta <link rel="preload"> en <head> con fetchpriority="high"
  sizes="(max-width: 768px) 100vw, 50vw"
  quality={85} />

// preload anade 300-800ms de mejora en LCP en runs medidos
// SOLO UNA imagen por page — demasiados preloads compiten por bandwidth

// 2. next/font ya hace preload automatico con size-adjust
import { Inter } from 'next/font/google'
const inter = Inter({ subsets: ['latin'], display: 'swap' })

// 3. Server Components por defecto — HTML renderizado del server, sin JS

// 4. Streaming con Suspense — LCP element FUERA del Suspense boundary
<Suspense fallback={<HeroSkeleton />}>
  <HeroSection />
</Suspense>

// 5. Cache Components (Next.js 16) — mueve datos estaticos al shell prerenderizado
// Habilitar: cacheComponents: true en next.config.ts
// Los datos cacheados con 'use cache' se incluyen en el static shell,
// mejorando TTFB y LCP porque no esperan a request-time rendering.
```

**Regla clave**: el LCP element debe estar en el HTML inicial del server, fuera de `<Suspense>` boundaries.

### Checklist LCP

- [ ] `preload` en UNA sola imagen hero/above-fold
- [ ] `priority` deprecated → migrar a `preload`
- [ ] `sizes` correcto en next/image
- [ ] Elemento LCP fuera de `<Suspense>` boundaries
- [ ] Fonts con `display: 'swap'` (next/font automatico)
- [ ] Server Components para contenido above-fold
- [ ] TTFB < 800ms (Vercel Speed Insights)
- [ ] Sin redirects innecesarios en ruta critica
- [ ] Critical CSS inline (Next.js 16 lo hace por defecto)
- [ ] Turbopack como bundler por defecto en Next.js 16 (2-5x builds faster)

## INP — Interaction to Next Paint

> INP reemplazo a FID en marzo 2024. Mide responsividad a lo largo de toda la sesion. 87.2% de origenes tienen buen INP — pero CryptoDuels (juegos en tiempo real, mobile gaming) necesita INP < 200ms en cada interaccion de duel.

### Causas comunes de INP alto

1. **Long tasks** (> 50ms) — JS bloqueando el main thread
2. **Hydration pesada** — React re-renderizando todo el DOM
3. **Event handlers sincronos** — logica pesada en onClick/onChange
4. **Re-renders excesivos** — state updates en cascada

### Fixes para Next.js 16 + React 19

```tsx
// 1. React Compiler 1.0 STABLE — memoizacion automatica granular
// 'use memo' o habilitar experimental.reactCompiler en next.config.ts
// Datos produccion 2026:
//   - Subito (Italia): INP 345ms -> 271ms
//   - Wakelet: 10% LCP / 15% INP mejora
//   - Sanity Studio: 20-30% reduccion en render time
// Memoiza individual JSX elements, no solo componentes enteros.

// 2. useTransition para updates no urgentes
import { useTransition } from 'react'
function SearchFilter() {
  const [isPending, startTransition] = useTransition()
  const handleChange = (value: string) => {
    startTransition(() => setFilter(value))  // No bloquea input
  }
}

// 3. Yield to main thread — reduce INP p75 60-65%
// scheduler.yield() (Chrome 129+, ~70% cobertura) con fallback MessageChannel
async function processLargeList<T>(items: T[], handler: (item: T) => void) {
  for (let i = 0; i < items.length; i++) {
    handler(items[i])
    if (i % 50 === 0 && i > 0) {
      if ('scheduler' in window && 'yield' in (window as any).scheduler) {
        await (window as any).scheduler.yield()
      } else {
        // MessageChannel > setTimeout(0): no clamping de 4ms, misma garantia
        await new Promise(r => {
          const ch = new MessageChannel()
          ch.port1.postMessage(null)
          ch.port1.onmessage = r
          ch.port2.close()
        })
      }
    }
  }
}

// 4. Defer scripts no criticos
<Script strategy="lazyOnload" src="/analytics.js" />

// 5. Debounce handlers costosos
import { useDebouncedCallback } from 'use-debounce'
const debouncedSearch = useDebouncedCallback((term: string) => { /* ... */ }, 300)

// 6. Server Components agresivos (CryptoDuels)
// RSC reducen JS client-side 40-60%. Lobby, catalogos, historicos, leaderboards:
// TODO Server Component salvo el boton/input. Menos JS = INP mas bajo.

// 7. React <Activity> API (React 19.2+) — UI oculta a prioridad minima
import { Activity } from 'react'
<Activity mode={activeTab === 'history' ? 'visible' : 'hidden'}>
  <HistoryTab />  {/* Re-renders a minima prioridad cuando oculto */}
</Activity>

// 8. useActionState (React 19) — Actions dentro de Transitions con side effects
// Los Actions ahora pueden hacer fetch() y el Transition espera el resultado
// para el pending state y error handling.
```

**Regla clave**: toda interaccion debe dar feedback visual en < 200ms. Si el procesamiento toma mas, usar `useTransition`/`startTransition` o yield-to-main-thread.

### Checklist INP

- [ ] React Compiler habilitado
- [ ] Sin `useEffect` sincronos pesados
- [ ] Event handlers con debounce donde aplique
- [ ] `useTransition` para filtros, busquedas, navegacion
- [ ] Sin `JSON.parse`/`stringify` de objetos grandes en handlers
- [ ] Yield to main thread en loops largos (`scheduler.yield()` + MessageChannel fallback)
- [ ] Above-the-fold en Server Components
- [ ] Tags de terceros en `<Script strategy="lazyOnload">`
- [ ] `<Activity mode="hidden">` para tabs y paneles ocultos (React 19.2+)
- [ ] React 19.2 Performance Tracks en DevTools (Scheduler: Blocking/Transition/Idle)
- [ ] Third-party scripts auditados — pueden dominar INP completamente

## CLS — Cumulative Layout Shift

### Causas comunes de CLS alto

1. **Imagenes sin dimensiones** — browser no reserva espacio
2. **Fonts que causan FOUT** — texto cambia de tamano al cargar font
3. **Contenido inyectado dinamicamente** — banners, ads, embeds sin espacio reservado
4. **Animaciones de layout** — `top`/`left`/`width`/`height` en vez de `transform`
5. **PPR Suspense fallbacks con dimensiones distintas** — Next.js 16 nuevo riesgo

### Fixes para Next.js 16

```tsx
// 1. SIEMPRE width + height en imagenes (o fill con aspect-ratio)
<Image src="/photo.webp" alt="..." width={800} height={600} />
<div className="relative aspect-video">
  <Image src="/photo.webp" alt="..." fill className="object-cover" />
</div>

// 2. next/font elimina FOUT (preload + swap + size-adjust automatico)

// 3. Reservar espacio para contenido dinamico
<div className="min-h-[200px]">
  <Suspense fallback={<Skeleton className="h-[200px]" />}>
    <DynamicContent />
  </Suspense>
</div>

// 4. Animar con transform, no con propiedades de layout
<div className="transition-transform hover:-translate-y-1">Card</div>

// 5. Framer Motion (juegos in-app) — 'transform' siempre
<motion.div animate={{ rotateY: 720, scale: [1, 1.2, 1] }} />

// 6. GSAP ScrollTrigger (landing page only) — reservar altura fija para pin

// 7. Viewport mobile — SIEMPRE min-h-[100dvh], no h-screen
<main className="min-h-[100dvh] flex flex-col">...</main>
```

### PPR CLS Risk (Next.js 16 — CRITICO)

> **Nuevo en Next.js 16**: PPR (Partial Prerendering / Cache Components) introduce un riesgo de CLS unico. Cuando un Suspense fallback se reemplaza por contenido real, si las dimensiones difieren, la pagina hace layout shift. Esto es PEOR que CLS de SSR completo porque el usuario YA vio un layout renderizado.

**Regla**: los Suspense fallbacks deben ser dimensionalmente identicos al contenido que reemplazan.

```tsx
// MAL: fallback de altura desconocida → CLS cuando llega contenido real
<Suspense fallback={<p>Loading...</p>}>
  <DynamicReviewCard />  {/* Puede ser 2 lineas o 5 */}
</Suspense>

// BIEN: skeleton con dimensiones explicitas que coinciden con contenido real
<Suspense fallback={<ReviewCardSkeleton />}>
  <DynamicReviewCard />
</Suspense>

// BIEN: min-height en wrapper para contenido de altura variable
<div className="min-h-[120px]">
  <Suspense fallback={<div className="h-[120px] bg-muted animate-pulse" />}>
    <UserReviews />
  </Suspense>
</div>

// loading.tsx como full-page streaming fallback:
// Apto para route transitions (navegando a nueva pagina),
// PERO no usar como unico Suspense en una ruta PPR — haria toda la pagina dinamica.
```

**Gotcha**: si cualquier parent layout tiene `dynamic = 'force-dynamic'`, PPR se deshabilita silenciosamente para ese subtree. No hay warning.

### Checklist CLS

- [ ] Todas las imagenes con `width` + `height` o `fill` + `aspect-ratio`
- [ ] Fonts via `next/font`
- [ ] Skeleton/placeholder para contenido async (Suspense)
- [ ] Sin `top`/`left`/`width`/`height` en animaciones — usar `transform`
- [ ] Embeds con `aspect-ratio` container
- [ ] Suspense fallbacks dimensionados igual que contenido real (PPR CLS risk)
- [ ] `min-height` en wrappers de contenido de altura variable
- [ ] `loading.tsx` solo para route transitions, no como unico boundary PPR

## Medicion

### Patron Next.js — useReportWebVitals (App Router)

```tsx
// app/web-vitals.tsx — componente leaf, NO en el layout raiz
'use client'
import { useReportWebVitals } from 'next/web-vitals'

export function WebVitals() {
  useReportWebVitals((metric) => {
    // metric.name: 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB'
    // metric.rating: 'good' | 'needs-improvement' | 'poor'
    console.log(metric.name, metric.value, metric.rating)
  })
  return null
}

// app/layout.tsx
import { WebVitals } from './web-vitals'
export default function RootLayout({ children }) {
  return (
    <html>
      <body>
        <WebVitals />  {/* Client boundary minimo */}
        {children}
      </body>
    </html>
  )
}
```

> Poner `'use client'` en el layout raiz convierte TODO el arbol en client-side. Extraer a un componente leaf confina el boundary.

### web-vitals library v5 (analytics custom)

```typescript
import { onLCP, onINP, onCLS, type Metric } from 'web-vitals'

function sendToAnalytics(metric: Metric) {
  console.log(metric.name, metric.value, metric.rating)
}

onLCP(sendToAnalytics)
onINP(sendToAnalytics)
onCLS(sendToAnalytics)
```

> **web-vitals v5 breaking changes**: `LCPAttribution.element` → `LCPAttribution.target`. `INPAttribution.interactionTargetElement` eliminado. Solo APIs Baseline Widely Available.

### Attribution build (debug de causa raiz)

```typescript
import { onINP } from 'web-vitals/attribution'

onINP((metric) => {
  const { attribution } = metric
  console.log('Input delay:', attribution.inputDelay, 'ms')
  console.log('Processing:', attribution.processingDuration, 'ms')
  console.log('Presentation:', attribution.presentationDelay, 'ms')
  console.log('Target:', attribution.interactionTarget)
  console.log('LoAF entries:', attribution.longAnimationFrameEntries)
})
```

### Herramientas de diagnostico

| Herramienta | Tipo | Uso |
|-------------|------|-----|
| **Vercel Speed Insights** | RUM | Monitoring continuo en produccion (10k events/mes free) |
| **Lighthouse** | Lab | Audit en desarrollo y CI (no es ranking de Google) |
| **Chrome DevTools → Performance** | Lab | Debug de long tasks, layout shifts |
| **React 19.2 Performance Tracks** | Lab | Scheduler (Blocking/Transition/Suspense/Idle) — React 19.2+ |
| **web-vitals** v5 (npm) | RUM | Metricas custom en tu app |
| **PageSpeed Insights** | Lab + Field | Vista rapida con datos CrUX |
| **Search Console → Core Web Vitals** | Field | LO QUE REALMENTE INFLUYE EN EL RANKING |
| **CrUX Dashboard** (BigQuery) | Field historico | Tendencias de mes a mes |

> **Lighthouse no determina ranking**. Google usa SOLO CrUX (usuarios reales, 28 dias rolling). Pasar Lighthouse 100/100 no garantiza pasar CWV.

```bash
# Lighthouse CLI
npx lighthouse https://cryptoduels.com --only-categories=performance --output html
npx lighthouse https://cryptoduels.com --preset=perf --emulated-form-factor=mobile
```

## Anti-patrones

```tsx
// MAL: imagen hero sin preload (LCP lento)
<Image src="/hero.webp" alt="..." width={1200} height={600} />
// BIEN: preload en LCP element
<Image src="/hero.webp" alt="..." width={1200} height={600} preload />

// MAL: 3+ imagenes con preload (compiten por bandwidth)
<Image src="/hero.webp" preload ... />
<Image src="/secondary.webp" preload ... />  // ← NO
<Image src="/tertiary.webp" preload ... />    // ← NO

// MAL: next/image sin sizes (descarga 1920px para columna de 400px)
<Image src="/hero.webp" alt="..." width={600} height={400} />
// BIEN: sizes describe el ancho renderizado real
<Image src="/hero.webp" alt="..." width={600} height={400} sizes="(max-width: 768px) 100vw, 50vw" />

// MAL: content above-fold en Client Component
'use client'
export default function Hero() { return <h1>CryptoDuels</h1> }
// BIEN: Server Component (HTML inmediato, sin JS)
export default function Hero() { return <h1>CryptoDuels</h1> }

// MAL: Suspense fallback sin dimensiones en PPR
<Suspense fallback={<div />}>  {/* CLS cuando llega contenido */}
  <DynamicContent />
</Suspense>
// BIEN: fallback dimensionalmente identico al contenido
<Suspense fallback={<DynamicContentSkeleton />}>
  <DynamicContent />
</Suspense>

// MAL: medir Lighthouse en dev server
// BIEN: build + start, luego medir

// MAL: una sola ejecucion de Lighthouse (alta varianza)
// BIEN: 3+ runs, tomar mediana
```

## Related Skills

| Necesidad | Skill |
|-----------|-------|
| Load testing + Lighthouse CI setup | `performance-load-testing` |
| Monitoring en produccion | `monitoring-observability` |
| Image optimization con Next Image | `next-best-practices` |
| React performance patterns | `vercel-react-best-practices` |
| Caching strategies (TanStack Query + Redis) | `caching-strategies` |
| Performance budgets + bundle analysis | `performance-load-testing` |

## Next.js 16 — Cambios Relevantes para CWV

### Cache Components (`cacheComponents: true` en next.config.ts)

Reemplaza el old `experimental.ppr` flag. Permite mezclar contenido estatico, cacheado y dinamico en un solo route:
- **Estatico**: renderizado en build time, parte del static shell
- **Cacheado** (`'use cache'` + `cacheLife` + `cacheTag`): renderizado en build/revalidation time, incluido en shell
- **Dinamico**: wrapped en `<Suspense>`, fallback en shell, contenido stream en request-time

**Riesgo**: `Uncached data was accessed outside of ` error si accedes datos dinamicos sin `Suspense` o `use cache`.

### Turbopack por defecto

Next.js 16 usa Turbopack como bundler por defecto — 2-5x builds faster, 10x Fast Refresh. No hay configuracion extra necesaria.

### `loading.tsx` como PPR boundary

`loading.tsx` crea un Suspense boundary que envuelve toda la pagina. Apto para route transitions, pero NO como unico Suspense en una ruta PPR — haria toda la pagina dinamica.

## Metricas experimentales (no son CWV)

- **Soft Navigation Measurement**: Chrome 139 (agosto 2025) origin trial para LCP/CLS/INP en client-side routing. No es CWV oficial aun.
- **Animation Smoothness**: experimental, sin fecha de produccion.
- **CLS aspiracional**: Google menciona posible tightening a 0.05, sin timeline.
- **ER y VSI**: "Core Web Vitals 2.0" en blogs SEO 2026 — **NO existen en docs oficiales**. Tratar como rumor SEO.

> Los thresholds actuales (LCP 2.5s, INP 200ms, CLS 0.1) estan estables. Google promete no cambiar metricas estables mas de una vez por ano.

## Falsos rumores SEO (NO confirmados)

- LCP threshold bajado a 2.0s → web.dev muestra 2.5s, web-vitals exporta [2500, 4000]
- "Core Web Vitals 2.0" con VSI/ER → no existe en docs oficiales
- INP elevado a senal primaria → ya lo era desde marzo 2024, no es nuevo
- Core updates de marzo 2026 cambiaron CWV → fueron de calidad de busqueda, NO page experience

> Verificado: 2026-06-17 — Fuentes: developers.google.com/search/docs/appearance/core-web-vitals, web.dev/articles/vitals, web.dev/articles/defining-core-web-vitals-thresholds, Next.js 16 docs (cacheComponents, preload, Turbopack default), CrUX 202603 dataset (18.2M origenes), React 19.2.6 (Activity, Performance Tracks), web-vitals v5.2, scheduler.yield() Chrome 129+ docs, PPR CLS risk analysis (samcheek.com, dev.to/nayankyada 2026-03/06).
