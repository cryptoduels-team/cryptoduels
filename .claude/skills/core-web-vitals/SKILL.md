---
name: core-web-vitals
description: >-
  Core Web Vitals (LCP, INP, CLS) diagnostico y optimizacion para Next.js 16.
  Thresholds de Google, causas comunes, fixes especificos para React 19 + Vercel.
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

Guia dedicada a las 3 metricas que Google usa como senales de ranking. Evaluadas al percentil 75 de visitas reales.

## Metricas y Thresholds

| Metrica | Que mide | Bueno | Necesita mejora | Malo |
|---------|----------|-------|-----------------|------|
| **LCP** | Carga visual (elemento mas grande) | ≤ 2.5s | 2.5–4.0s | > 4.0s |
| **INP** | Responsividad (latencia de interaccion) | ≤ 200ms | 200–500ms | > 500ms |
| **CLS** | Estabilidad visual (saltos de layout) | ≤ 0.1 | 0.1–0.25 | > 0.25 |

## LCP — Largest Contentful Paint

### Causas comunes de LCP lento

1. **TTFB alto** (> 800ms) — servidor lento, sin CDN, sin cache
2. **Render-blocking resources** — CSS/JS que bloquean el primer paint
3. **LCP element carga tarde** — imagen hero sin preload, lazy-loaded
4. **Client-side rendering** — contenido principal renderizado en JS

### Fixes para Next.js 16

```tsx
// 1. Hero image con priority (LCP element)
import Image from 'next/image'
<Image src="/hero.webp" alt="Dashboard" width={1200} height={600}
  priority  // Agrega fetchpriority="high" + loading="eager"
  quality={85} />

// 2. Preload de recursos criticos en layout
// next/font ya hace preload automatico
import { Inter } from 'next/font/google'
const inter = Inter({ subsets: ['latin'], display: 'swap' })

// 3. Server Components por defecto — sin JS bundle para contenido estatico
// Next.js 16: RSC es default, el HTML llega renderizado del server

// 4. Streaming con Suspense — no bloquear LCP por datos lentos
<Suspense fallback={<HeroSkeleton />}>
  <HeroSection />  {/* Se envia tan pronto como este listo */}
</Suspense>
```

**Regla clave**: el LCP element (normalmente hero image o heading principal) debe estar en el HTML inicial del server, no depender de JS client-side.

### Checklist LCP

- [ ] `priority` en la imagen hero / above-fold
- [ ] Fonts con `display: 'swap'` (next/font lo hace automatico)
- [ ] Server Components para contenido above-fold
- [ ] TTFB < 800ms (verificar en Vercel Speed Insights)
- [ ] Sin redirects innecesarios en la ruta critica

## INP — Interaction to Next Paint

> INP reemplazo oficialmente a FID como Core Web Vital en marzo 2024. Mide responsividad a lo largo de toda la sesion (no solo la primera interaccion). A enero 2026, 87.1% de origenes tienen buen INP — ha mejorado significativamente. Solo el 55.7% pasa los tres CWV juntos (LCP+INP+CLS).

### Causas comunes de INP alto

1. **Long tasks** (> 50ms) — JS bloqueando el main thread
2. **Hydration pesada** — React re-renderizando todo el DOM
3. **Event handlers sincronos** — logica pesada en onClick/onChange
4. **Re-renders excesivos** — state updates que causan cascada

### Fixes para Next.js 16

```tsx
// 1. React Compiler (auto-memoization) — habilitado en next.config.ts
// reactCompiler: true — elimina re-renders innecesarios automaticamente

// 2. useTransition para updates no urgentes
import { useTransition } from 'react'
function SearchFilter() {
  const [isPending, startTransition] = useTransition()
  const handleChange = (value: string) => {
    startTransition(() => setFilter(value))  // No bloquea input
  }
}

// 3. Defer analytics y scripts no criticos
// En layout: <Script strategy="lazyOnload" src="/analytics.js" />

// 4. Debounce handlers costosos
import { useDebouncedCallback } from 'use-debounce'
const debouncedSearch = useDebouncedCallback((term: string) => {
  // busqueda costosa
}, 300)
```

**Regla clave**: toda interaccion debe dar feedback visual en < 200ms. Si el procesamiento toma mas, usar `useTransition` o `startTransition` para no bloquear la UI.

### Checklist INP

- [ ] React Compiler habilitado (`reactCompiler: true`)
- [ ] Sin `useEffect` sincronos pesados (mover a web workers o server)
- [ ] Event handlers con debounce donde aplique
- [ ] `useTransition` para filtros, busquedas, navegacion
- [ ] Sin `JSON.parse`/`stringify` de objetos grandes en handlers

## CLS — Cumulative Layout Shift

### Causas comunes de CLS alto

1. **Imagenes sin dimensiones** — browser no reserva espacio
2. **Fonts que causan FOUT** — texto cambia de tamano al cargar font
3. **Contenido inyectado dinamicamente** — banners, ads, embeds sin espacio reservado
4. **Animaciones de layout** — `top`/`left`/`width`/`height` en vez de `transform`

### Fixes para Next.js 16

```tsx
// 1. SIEMPRE width + height en imagenes (o fill con aspect-ratio)
<Image src="/photo.webp" alt="..." width={800} height={600} />
// O con fill:
<div className="relative aspect-video">
  <Image src="/photo.webp" alt="..." fill className="object-cover" />
</div>

// 2. next/font elimina FOUT (preload + swap automatico)
// Configurar con next/font (ej: Inter + Geist Mono)

// 3. Reservar espacio para contenido dinamico
<div className="min-h-[200px]">  {/* Placeholder con altura minima */}
  <Suspense fallback={<Skeleton className="h-[200px]" />}>
    <DynamicContent />
  </Suspense>
</div>

// 4. Animar con transform, no con propiedades de layout
// MAL: animate top/left/width (causa layout shift)
// BIEN: animate transform/opacity (composited, sin layout)
<div className="transition-transform hover:-translate-y-1">Card</div>
```

**Regla clave**: todo elemento que aparece despues del render inicial debe tener espacio reservado. `aspect-ratio` y `min-h-[]` son tus aliados.

### Checklist CLS

- [ ] Todas las imagenes con `width` + `height` o `fill` + `aspect-ratio`
- [ ] Fonts via `next/font` (no `@import url()` en CSS)
- [ ] Skeleton/placeholder para contenido async (Suspense)
- [ ] Sin `top`/`left`/`width`/`height` en animaciones — usar `transform`
- [ ] Embeds (videos, iframes) con `aspect-ratio` container

## Medicion

### web-vitals library (RUM — Real User Monitoring)

```typescript
// src/lib/web-vitals.ts
import { onLCP, onINP, onCLS, type Metric } from 'web-vitals'

function sendToAnalytics(metric: Metric) {
  // Enviar a Vercel Analytics, Sentry, o endpoint custom
  console.log(metric.name, metric.value, metric.rating) // "good" | "needs-improvement" | "poor"
}

onLCP(sendToAnalytics)
onINP(sendToAnalytics)
onCLS(sendToAnalytics)
```

### Herramientas de diagnostico

| Herramienta | Tipo | Uso |
|-------------|------|-----|
| **Vercel Speed Insights** | RUM (usuarios reales) | Monitoring continuo en produccion |
| **Lighthouse** | Lab (sintetico) | Audit en desarrollo y CI |
| **Chrome DevTools → Performance** | Lab | Debug de long tasks, layout shifts |
| **web-vitals** (npm) | RUM | Metricas custom en tu app |
| **PageSpeed Insights** | Lab + Field | Vista rapida con datos CrUX |

```bash
# Lighthouse CLI
npx lighthouse https://cryptoduels.com --only-categories=performance --output html

# Con preset mobile (mas exigente)
npx lighthouse https://cryptoduels.com --preset=perf --emulated-form-factor=mobile
```

## Anti-patrones

```tsx
// MAL: imagen hero sin priority (LCP lento)
<Image src="/hero.webp" alt="..." width={1200} height={600} />
// BIEN: priority en LCP element
<Image src="/hero.webp" alt="..." width={1200} height={600} priority />

// MAL: contenido above-fold en Client Component (requiere JS para render)
'use client'
export default function Hero() { return <h1>CryptoDuels</h1> }
// BIEN: Server Component (HTML inmediato, sin JS)
export default function Hero() { return <h1>CryptoDuels</h1> }

// MAL: medir Lighthouse en dev server (no representativo)
// BIEN: npm run build && npm run start, luego medir

// MAL: una sola ejecucion de Lighthouse (alta varianza)
// BIEN: 3+ runs, tomar mediana (Lighthouse CI: numberOfRuns: 3)
```

## Related Skills

| Necesidad | Skill |
|-----------|-------|
| Load testing + Lighthouse CI setup | `performance-load-testing` |
| Monitoring en produccion | `monitoring-observability` |
| Image optimization con Next Image | `next-best-practices` |
| React performance patterns | `vercel-react-best-practices` |

> **Metricas experimentales en investigacion (no son CWV todavia):**
> - **Soft Navigation Measurement**: Para SPAs (Single Page Applications), Chrome 139 (agosto 2025) lanzó un origin trial para medir LCP/CLS/INP en navegaciones soft (client-side routing sin full page load). No es CWV oficial aun, pero relevante para Next.js App Router.
> - **Animation Smoothness**: Metrica experimental para scroll y animaciones fluidas. Sin fecha de produccion.
> - **CLS aspiracional**: Google menciona posible tightening a 0.05, pero sin timeline anunciado.
> Los thresholds actuales (LCP 2.5s, INP 200ms, CLS 0.1) estan estables. Google no cambia CWV mas de una vez por ano.

> Verificado: 2026-03-20 — Fuentes: web.dev/vitals, developers.google.com/search/docs/appearance/core-web-vitals, CrUX data enero 2026, Next.js 16 docs
