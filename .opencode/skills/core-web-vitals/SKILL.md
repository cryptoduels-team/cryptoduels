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

## Metricas y Thresholds (junio 2026 — SIN cambios)

| Metrica | Que mide | Bueno | Necesita | Malo |
|---------|----------|-------|---------|------|
| **LCP** | Carga visual | ≤ 2.5s | 2.5–4.0s | > 4.0s |
| **INP** | Responsividad | ≤ 200ms | 200–500ms | > 500ms |
| **CLS** | Estabilidad visual | ≤ 0.1 | 0.1–0.25 | > 0.25 |

> **Verificado 2026-07-16**: Google thresholds NO han cambiado. `web-vitals` exporta `LCPThresholds = [2500, 4000]`, `INPThresholds = [200, 500]`, `CLSThresholds = [0.1, 0.25]`. Core updates diciembre 2025 / marzo 2026 fueron de calidad, NO page experience. **web-vitals v5.3.0** latest stable.

### CrUX 2026 (referencia)
- 56.5% origenes pasan 3 CWV (56.4% marzo)
- LCP: 69% good, INP: 87.2% good, CLS: 81.2% good
- Mobile: ~48% pasan CWV. Desktop: ~63%. Gap ~15pp. **CryptoDuels mobile-first**.
- LCP e INP: **Baseline Newly available** (Safari 26.2, diciembre 2025). CLS aun no.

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
// 2. useTransition para updates no urgentes
const [isPending, startTransition] = useTransition()
startTransition(() => setFilter(value))  // No bloquea input

// 3. Yield to main thread — reduce INP p75 60-65%
async function processLargeList<T>(items: T[], handler: (item: T) => void) {
  for (let i = 0; i < items.length; i++) {
    handler(items[i])
    if (i % 50 === 0 && i > 0) {
      if ('scheduler' in window) await (window as any).scheduler.yield()
      else await new Promise(r => { const ch = new MessageChannel(); ch.port1.onmessage = r; ch.port1.postMessage(null); })
    }
  }
}

// 4. <Activity mode="hidden"> para tabs ocultos (React 19.2+)
<Activity mode={activeTab === 'history' ? 'visible' : 'hidden'}>
  <HistoryTab />
</Activity>
```

**Regla**: feedback visual en < 200ms. Si el procesamiento tarda mas, usar `useTransition`/yield.

### Checklist INP
- [ ] React Compiler habilitado
- [ ] `useTransition` para filtros y busquedas
- [ ] Yield to main thread en loops largos
- [ ] Above-fold en Server Components
- [ ] Tags terceros: `<Script strategy="lazyOnload">`
- [ ] `<Activity mode="hidden">` para paneles ocultos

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

### web-vitals library v5 (analytics custom)
```typescript
import { onLCP, onINP, onCLS } from 'web-vitals'
import { onINP as onINPAttrib } from 'web-vitals/attribution'  // debug

// web-vitals v5: LCPAttribution.element → LCPAttribution.target
onLCP(m => console.log(m.name, m.value, m.rating))
onINP(m => console.log(m.attribution.inputDelay, m.attribution.processingDuration, m.attribution.presentationDelay))
onCLS(m => console.log(m.value, m.entries))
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

### 16.2 Estable (marzo 2026) — CWV
- **~50% faster rendering** en server — mejora TTFB y LCP directo
- **~400% faster `next dev` startup** — DX, no prod
- **Turbopack Server Fast Refresh** — no afecta prod
- **200+ bug fixes** Turbopack — estabilidad
- **Subresource Integrity** para JS — seguridad, no CWV

### 16.3 Preview (junio 2026) — INSTANT NAVIGATIONS (CRITICO CWV)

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

**Nota**: 16.3 Preview no es estable. Se activa con `npm install next@preview`.

### Cache Components (default futuro)
`cacheComponents: true` → static shell + cacheado (`'use cache'`) + dinamico (`Suspense`). Cuidado `Uncached data was accessed outside of ` error. `partialPrefetching` y `cacheComponents` se volveran default en proximo major.

### Turbopack default
2-5x builds faster. **16.3 improvements**: Memory Eviction (dev), Persistent Cache for Builds, Rust React Compiler, `import.meta.glob`.

## Falsos rumores SEO
- LCP 2.0s → NO (docs muestran 2.5s)
- "Core Web Vitals 2.0" → NO existe
- INP señal primaria → ya lo era desde marzo 2024
- CWV tightening a 0.05 para CLS → mencionado pero sin timeline

> Verificado: 2026-07-16 — web-vitals v5.3.0, Google thresholds estables desde 2024, CrUX 18.2M origenes, Next.js 16.2 estable (rendering +50%, Turbopack Server Fast Refresh), Next.js 16.3 Preview (Partial Prefetching, Instant Navigations, Memory Eviction), React 19.2.7 Activity+Performance Tracks, scheduler.yield() Chrome 129+.
