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

> **Verdad de origen (abril 2026)**: La libreria `web-vitals` oficial sigue exportando `LCPThresholds = [2500, 4000]`, `INPThresholds = [200, 500]`, `CLSThresholds = [0.1, 0.25]`. Web.dev y developers.google.com confirman 2.5s para LCP. Hay blogs SEO afirmando que Google bajo LCP a 2.0s en marzo 2026 — **NO ESTA CONFIRMADO oficialmente**. Si lees ese claim, ignorarlo. Optimizar contra los thresholds oficiales.

### CrUX abril 2026 (referencia industria)

Google publica datos agregados de CrUX cada mes. Snapshot 14-abril-2026 (18.2M origenes):
- **56.5%** de origenes pasan los 3 CWV juntos (subiendo lentamente)
- **LCP**: 69.0% good (mejor metrica en mejora)
- **INP**: 87.2% good (la mas pasada — pero la mas critica como senal de ranking)
- **CLS**: 81.2% good (estable)

Como referencia para CryptoDuels: si tu p75 INP esta por encima de 200ms, estas peor que el 87% de la web. El bar es alto.

### Mobile gaming = prioridad (CryptoDuels)

CryptoDuels es mobile-first. Google evalua por dispositivo (mobile y desktop por separado) y el ranking de busqueda movil pesa mas (60%+ del trafico web es movil). Optimiza primero contra el percentil 75 mobile, no desktop. Lighthouse en CI debe correr con `--emulated-form-factor=mobile`.

### Soporte cross-browser (Baseline Newly available)

Desde Safari 26.2 (diciembre 2025), tanto **LCP como INP son Baseline Newly available** — todos los navegadores principales soportan las APIs `LargestContentfulPaint` y `Event Timing`. CLS aun no esta en Baseline pero fue propuesta para Interop 2026. En la practica: la libreria `web-vitals` mide consistente en todos los browsers modernos, no necesitas polyfills.

## LCP — Largest Contentful Paint

### Causas comunes de LCP lento

1. **TTFB alto** (> 800ms) — servidor lento, sin CDN, sin cache
2. **Render-blocking resources** — CSS/JS que bloquean el primer paint
3. **LCP element carga tarde** — imagen hero sin preload, lazy-loaded
4. **Client-side rendering** — contenido principal renderizado en JS

### Fixes para Next.js 16

```tsx
// 1. Hero image con preload (LCP element) — NOTA: priority esta deprecated en Next.js 16
// Usar preload={true} que inserta un <link rel="preload"> explicito en el <head>
import Image from 'next/image'
<Image src="/hero.webp" alt="Dashboard" width={1200} height={600}
  preload  // Reemplaza a `priority` (deprecated en Next.js 16)
  sizes="(max-width: 768px) 100vw, 50vw"  // Evita descargar imagen 1920px para columnas de 400px
  quality={85} />

// Si tienes varias imagenes above-fold, NO marques todas con preload.
// Cada preload anade un <link> en el <head> — demasiados compiten por ancho de banda.
// Marca SOLO la imagen que ES el elemento LCP (la mas grande above-the-fold).

// 2. Preload de recursos criticos en layout
// next/font ya hace preload automatico
import { Inter } from 'next/font/google'
const inter = Inter({ subsets: ['latin'], display: 'swap' })

// 3. Server Components por defecto — sin JS bundle para contenido estatico
// Next.js 16: RSC es default, el HTML llega renderizado del server

// 4. Streaming con Suspense — no bloquear LCP por datos lentos
// El LCP element debe estar FUERA del Suspense boundary para llegar en el shell inicial.
<Suspense fallback={<HeroSkeleton />}>
  <HeroSection />  {/* Se envia tan pronto como este listo */}
</Suspense>
```

**Regla clave**: el LCP element (normalmente hero image o heading principal) debe estar en el HTML inicial del server, no depender de JS client-side. Verificar que el elemento LCP no este dentro de un `<Suspense>` boundary — si lo esta, el browser no puede empezar a descargarlo hasta que el boundary se resuelva.

### Checklist LCP

- [ ] `preload` en la imagen hero / above-fold (UNA sola — no abusar)
- [ ] `priority` deprecated en Next.js 16 — migrar a `preload`
- [ ] `sizes` correcto en next/image (evita descargar imagenes sobredimensionadas)
- [ ] Elemento LCP fuera de `<Suspense>` boundaries
- [ ] Fonts con `display: 'swap'` (next/font lo hace automatico)
- [ ] Server Components para contenido above-fold
- [ ] TTFB < 800ms (verificar en Vercel Speed Insights)
- [ ] Sin redirects innecesarios en la ruta critica

## INP — Interaction to Next Paint

> INP reemplazo oficialmente a FID como Core Web Vital en marzo 2024. Mide responsividad a lo largo de toda la sesion (no solo la primera interaccion). A abril 2026, 87.2% de origenes tienen buen INP — la metrica mas pasada de las 3, pero aun asi 43% de sitios falla el threshold de 200ms. Solo el 56.5% pasa los tres CWV juntos (LCP+INP+CLS). Para CryptoDuels (juegos en tiempo real, mobile gaming): INP es la metrica mas critica — un coin flip que tarda 350ms en responder rompe la experiencia.

### Causas comunes de INP alto

1. **Long tasks** (> 50ms) — JS bloqueando el main thread
2. **Hydration pesada** — React re-renderizando todo el DOM
3. **Event handlers sincronos** — logica pesada en onClick/onChange
4. **Re-renders excesivos** — state updates que causan cascada

### Fixes para Next.js 16 + React 19

```tsx
// 1. React Compiler 1.0 STABLE (oct 2025) — habilitado en next.config.ts
// reactCompiler: true — memoizacion automatica granular (JSX + calculos)
// Datos reales de produccion 2026:
//   - Subito (Italia): INP 345ms -> 271ms solo activando el compiler
//   - Wakelet: 10% LCP / 15% INP de mejora
//   - Sanity Studio: 20-30% reduccion en render time
// El compiler memoiza individual JSX elements, no solo componentes enteros.
// Detecta mutabilidad y deoptimiza automaticamente — mas robusto que useMemo manual.

// 2. useTransition para updates no urgentes
import { useTransition } from 'react'
function SearchFilter() {
  const [isPending, startTransition] = useTransition()
  const handleChange = (value: string) => {
    startTransition(() => setFilter(value))  // No bloquea input
  }
}

// 3. Yield to main thread — pattern probado para reducir INP p75 60-65%
// Cuando tienes una tarea larga (filtrar lista grande, parsear datos),
// fragmentarla y dar prioridad al render entre fragmentos.
//
// Estado soporte 2026: Chrome ✅ Edge ✅ Firefox ✅ (desde ago 2025) Safari ❌
// No es Baseline todavia — Safari no implementado. El fallback setTimeout(0)
// es obligatorio. scheduler.yield prioriza la continuacion sobre nuevas tareas
// en cola (a diferencia de setTimeout que las pone al final).
async function processLargeList<T>(items: T[], handler: (item: T) => void) {
  for (let i = 0; i < items.length; i++) {
    handler(items[i])
    // Cada 50 items, ceder control al main thread
    if (i % 50 === 0 && i > 0) {
      // scheduler.yield() (Chrome/Edge/Firefox) o fallback con setTimeout
      if ('scheduler' in window && 'yield' in (window as any).scheduler) {
        await (window as any).scheduler.yield()
      } else {
        await new Promise((r) => setTimeout(r, 0))
      }
    }
  }
}

// 3b. useDeferredValue — para listas controladas por props externas
// Mejor que useTransition cuando el valor viene de fuera (props, URL params).
// React muestra los resultados anteriores mientras calcula los nuevos.
// Para CryptoDuels: filtro del historial de duelos, busqueda en leaderboard.
import { useDeferredValue, useMemo } from 'react'
function DuelHistory({ filter }: { filter: string }) {
  const deferredFilter = useDeferredValue(filter)
  const filtered = useMemo(
    () => duels.filter((d) => d.opponent.includes(deferredFilter)),
    [deferredFilter],
  )
  return <DuelList items={filtered} />
}
// Usa useTransition cuando controlas el setState directamente.
// Usa useDeferredValue cuando el valor viene de fuera (props/store/URL).
// Ambos mejoran INP — el criterio es quien "posee" la actualizacion.

// 4. Defer analytics y scripts no criticos
// En layout: <Script strategy="lazyOnload" src="/analytics.js" />

// 5. Debounce handlers costosos
import { useDebouncedCallback } from 'use-debounce'
const debouncedSearch = useDebouncedCallback((term: string) => {
  // busqueda costosa
}, 300)

// 6. Server Components agresivos (CryptoDuels)
// Los RSC reducen JS client-side 40-60%. Para lobby con catalogo de juegos,
// resultados historicos, leaderboards: TODO Server Component salvo el boton/input.
// Menos JS en el main thread = INP mas bajo automaticamente.

// 7. React <Activity> API (React 19+) — updates de UI oculta a prioridad minima
// Componentes dentro de <Activity> re-renderizan a lowest priority cuando estan ocultos.
// Ideal para tabs inactivos, paneles colapsados — sus updates no bloquean interacciones visibles.
// ADVERTENCIA (mayo 2026): bugs conocidos con libs de terceros:
//   - deck.gl: la view state se resetea al restaurar un Activity oculto (perder pan/zoom)
//   - React Aria Tabs: los TabList items desaparecen del DOM al restaurar un Activity
//   - MobX: warnings al comparar props fuera de una reaction
// Para CryptoDuels: seguro usar con componentes propios (HistoryTab, LeaderboardTab).
// Evitar wrapping de componentes de UI libraries hasta que reporten soporte oficial.
import { Activity } from 'react'
<Activity mode={activeTab === 'history' ? 'visible' : 'hidden'}>
  <HistoryTab />  {/* Re-renders a minima prioridad cuando esta oculto */}
</Activity>
```

**Regla clave**: toda interaccion debe dar feedback visual en < 200ms. Si el procesamiento toma mas, usar `useTransition`/`startTransition` o el pattern yield-to-main-thread.

### Checklist INP

- [ ] React Compiler 1.0 habilitado (`reactCompiler: true` en `next.config.ts`)
- [ ] Sin `useEffect` sincronos pesados (mover a web workers o server)
- [ ] Event handlers con debounce donde aplique
- [ ] `useTransition` para filtros, busquedas, navegacion (cuando controlas el setState)
- [ ] `useDeferredValue` para filtros de listas largas (historial, leaderboard) cuando el valor viene de props
- [ ] Sin `JSON.parse`/`stringify` de objetos grandes en handlers
- [ ] Yield to main thread en loops largos (`scheduler.yield()` o `setTimeout(0)`)
- [ ] Above-the-fold en Server Components (menos JS hidratado = INP mas bajo)
- [ ] Tags de terceros (analytics, GTM) en `<Script strategy="lazyOnload">`
- [ ] `<Activity mode="hidden">` para tabs y paneles ocultos (React 19+)
- [ ] React 19.2 Performance Tracks activados en DevTools (Scheduler subtrack muestra Blocking/Transition/Idle)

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

// 5. Framer Motion (juegos in-app) — usar 'transform' siempre
// Coin flip, dice roll, contador: animar 'rotate', 'scale', 'x', 'y' (no 'top/left')
<motion.div animate={{ rotateY: 720, scale: [1, 1.2, 1] }} />

// 6. GSAP ScrollTrigger (landing page only)
// Reservar el espacio del pin desde el server (height fija) o usar pinSpacing.
// Si la animacion modifica altura del documento -> CLS al recalcular pin position.

// 7. Viewport mobile — SIEMPRE min-h-[100dvh], no h-screen
// h-screen usa svh estatico = barra de iOS toggle causa salto.
// 100dvh = viewport dinamico, sin salto cuando aparece/desaparece la barra.
<main className="min-h-[100dvh] flex flex-col">...</main>
```

**Regla clave**: todo elemento que aparece despues del render inicial debe tener espacio reservado. `aspect-ratio`, `min-h-[]`, `min-h-[100dvh]` son tus aliados.

### Checklist CLS

- [ ] Todas las imagenes con `width` + `height` o `fill` + `aspect-ratio`
- [ ] Fonts via `next/font` (no `@import url()` en CSS)
- [ ] Skeleton/placeholder para contenido async (Suspense)
- [ ] Sin `top`/`left`/`width`/`height` en animaciones — usar `transform`
- [ ] Embeds (videos, iframes) con `aspect-ratio` container

## Listas largas — Lobby, Historial, Leaderboard (CryptoDuels)

Las tres vistas principales de CryptoDuels tienen listas potencialmente largas. Estrategia por caso:

### content-visibility: auto (< 500 filas, actualizaciones infrecuentes)

```css
/* globals.css — para filas del historial de duelos o entradas del leaderboard */
.duel-row,
.leaderboard-row {
  content-visibility: auto;
  /* Altura estimada del item — evita el scroll jumpiness al recalcular layout */
  contain-intrinsic-size: auto 72px;
}
```

El browser omite layout + paint de filas fuera del viewport. Impacto directo en LCP
(primer render mas rapido) y en INP (menos trabajo en scroll). Sin cambios en React.

**Limitacion**: `content-visibility: auto` provoca repintados continuos durante el scroll
(CPU mas alto). Para listas con actualizaciones frecuentes o > 1000 filas, combinar con
virtualizacion (`react-window` / `@tanstack/react-virtual`).

| Estrategia | Hasta ~500 filas | > 500 filas o updates frecuentes |
|------------|-----------------|----------------------------------|
| `content-visibility: auto` | ✅ CSS puro, sin cambios React | ❌ CPU alto en scroll |
| Virtualizacion (`react-virtual`) | Overkill | ✅ DOM minimo en todo momento |
| Combo (ambas) | — | ✅ Maximo rendimiento |

### Patron para leaderboard con actualizaciones en tiempo real

```tsx
// Usar useDeferredValue para actualizaciones frecuentes via WebSocket
// El render anterior permanece visible mientras llegan nuevos datos del servidor
function Leaderboard({ entries }: { entries: LeaderboardEntry[] }) {
  const deferredEntries = useDeferredValue(entries)
  return (
    <ul>
      {deferredEntries.map((entry) => (
        <li key={entry.playerId} className="leaderboard-row">
          <LeaderboardRow entry={entry} />
        </li>
      ))}
    </ul>
  )
}
```

> Ver `references/inp-advanced-patterns.md` para: `yieldUnlessUrgent` (handlers criticos
> que no deben interrumpirse), batching de yields, y `webVitalsAttribution` con `generateTarget()`.

## Medicion

### Patron Next.js — useReportWebVitals (recomendado para App Router)

```tsx
// app/web-vitals.tsx — componente leaf, NO en el layout raiz directamente
'use client'
import { useReportWebVitals } from 'next/web-vitals'

export function WebVitals() {
  useReportWebVitals((metric) => {
    // metric.name: 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB'
    // metric.rating: 'good' | 'needs-improvement' | 'poor'
    console.log(metric.name, metric.value, metric.rating)
    // Enviar a Vercel Analytics, Sentry, o endpoint custom aqui
  })
  return null
}

// app/layout.tsx — importar el componente leaf para confinar el client boundary
import { WebVitals } from './web-vitals'
export default function RootLayout({ children }) {
  return (
    <html>
      <body>
        <WebVitals />  {/* Client boundary minimo — el resto del layout es Server */}
        {children}
      </body>
    </html>
  )
}
```

> **Por que este patron**: poner `'use client'` en el layout raiz convierte TODO el arbol en client-side. Extraer a un componente leaf confina el boundary al minimo.

### web-vitals library v5 (para analytics custom o fuera de Next.js)

```typescript
// src/lib/web-vitals.ts — version 5.2.0 (mayo 2026)
import { onLCP, onINP, onCLS, type Metric } from 'web-vitals'

function sendToAnalytics(metric: Metric) {
  console.log(metric.name, metric.value, metric.rating) // "good" | "needs-improvement" | "poor"
}

onLCP(sendToAnalytics)
onINP(sendToAnalytics)
onCLS(sendToAnalytics)
```

> **web-vitals v5 breaking changes** (si migras desde v4):
> - `LCPAttribution.element` renombrado a `LCPAttribution.target`
> - `INPAttribution.interactionTargetElement` eliminado (usar `attribution.interactionTarget` en su lugar)
> - Solo APIs Baseline Widely Available — sin polyfills necesarios para browsers modernos

### Attribution build (debug de causa raiz)

```typescript
// Para diagnosticar DONDE viene el problema, no solo el valor
import { onINP } from 'web-vitals/attribution'

onINP((metric) => {
  const { attribution } = metric
  // Desglose INP = inputDelay + processingDuration + presentationDelay
  console.log('Input delay:', attribution.inputDelay, 'ms')       // Tiempo hasta que React procesa el evento
  console.log('Processing:', attribution.processingDuration, 'ms') // Tiempo de ejecucion de handlers
  console.log('Presentation:', attribution.presentationDelay, 'ms') // Tiempo hasta que el browser pinta
  console.log('Target:', attribution.interactionTarget)            // Selector del elemento interactuado
  console.log('LoAF entries:', attribution.longAnimationFrameEntries) // Long Animation Frames que bloquearon
})
```

### Herramientas de diagnostico

| Herramienta | Tipo | Uso |
|-------------|------|-----|
| **Vercel Speed Insights** | RUM (usuarios reales) | Monitoring continuo en produccion (free tier 10k events/mes) |
| **Lighthouse** | Lab (sintetico) | Audit en desarrollo y CI (Lighthouse en CI != ranking de Google) |
| **Chrome DevTools → Performance** | Lab | Debug de long tasks, layout shifts |
| **React 19.2 Performance Tracks** | Lab | Panel en Chrome DevTools — visualiza Scheduler (Blocking/Transition/Suspense/Idle). Para diagnosticar que subtrack esta bloqueando INP. Solo disponible con React 19.2+ |
| **web-vitals** v5.2 (npm) | RUM | Metricas custom en tu app (fuera de Next.js) |
| **PageSpeed Insights** | Lab + Field | Vista rapida con datos CrUX |
| **Search Console → Core Web Vitals** | Field (CrUX) | LO QUE REALMENTE INFLUYE EN EL RANKING |
| **CrUX Dashboard** (BigQuery) | Field historico | Tendencias de mes a mes |

> **Important**: Lighthouse en lab no determina tu ranking. Google usa SOLO datos de campo (CrUX) — usuarios reales, devices reales, redes reales, ventana 28 dias rolling. Cambios tardan ~28 dias en reflejarse en datos de campo. Pasar Lighthouse 100/100 no garantiza pasar CWV.

```bash
# Lighthouse CLI
npx lighthouse https://cryptoduels.com --only-categories=performance --output html

# Con preset mobile (mas exigente)
npx lighthouse https://cryptoduels.com --preset=perf --emulated-form-factor=mobile
```

## Anti-patrones

```tsx
// MAL: imagen hero sin preload (LCP lento)
<Image src="/hero.webp" alt="..." width={1200} height={600} />
// BIEN: preload en LCP element (priority esta deprecated en Next.js 16)
<Image src="/hero.webp" alt="..." width={1200} height={600} preload />

// MAL: marcar 3+ imagenes con preload (compiten por bandwidth)
<Image src="/hero.webp" preload ... />
<Image src="/secondary.webp" preload ... />  // ← NO — solo el elemento LCP real
<Image src="/tertiary.webp" preload ... />   // ← NO

// MAL: next/image sin sizes prop (descarga imagen 1920px para columna de 400px)
<Image src="/hero.webp" alt="..." width={600} height={400} />
// BIEN: sizes describe el ancho renderizado real
<Image src="/hero.webp" alt="..." width={600} height={400} sizes="(max-width: 768px) 100vw, 50vw" />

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
| Patrones avanzados INP (yieldUnlessUrgent, webVitalsAttribution) | `references/inp-advanced-patterns.md` |

> **Metricas experimentales en investigacion (no son CWV todavia):**
> - **Soft Navigation Measurement**: Para SPAs (Single Page Applications), Chrome 139 (agosto 2025) lanzó un origin trial para medir LCP/CLS/INP en navegaciones soft (client-side routing sin full page load). No es CWV oficial aun, pero relevante para Next.js App Router.
> - **Animation Smoothness**: Metrica experimental para scroll y animaciones fluidas. Sin fecha de produccion.
> - **CLS aspiracional**: Google menciona posible tightening a 0.05, pero sin timeline anunciado.
> - **Engagement Reliability (ER) y Visual Stability Index (VSI)**: aparecen frecuentemente en blogs SEO de 2026 como "Core Web Vitals 2.0", pero **NO ESTAN DOCUMENTADOS en web.dev ni developers.google.com**. Tratar como rumor SEO hasta que Google los publique oficialmente.
> Los thresholds actuales (LCP 2.5s, INP 200ms, CLS 0.1) estan estables. Google promete no cambiar metricas estables mas de una vez por ano y siempre con anuncio en el changelog oficial.

> **Update marzo-abril 2026** (segun anuncio de Google Search Central):
> - INP elevado a senal de ranking primaria (igualado a LCP y CLS, ya no es supplementary)
> - Evaluacion site-level: si >25% de URLs de un dominio fallan una metrica, todo el dominio se ve afectado en ranking
> - LCP y INP ahora son Baseline Newly available (Safari 26.2 cerro el gap cross-browser)
>
> **Falsos rumores SEO (NO confirmados oficialmente):**
> - LCP threshold bajado a 2.0s (web.dev sigue mostrando 2.5s, libreria web-vitals exporta [2500, 4000])
> - "Core Web Vitals 2.0" con VSI/ER (no existe en docs oficiales)

> Verificado: 2026-05-29 — Fuentes: developers.google.com/search/docs/appearance/core-web-vitals, web.dev/articles/vitals, web.dev/articles/lcp, web.dev/articles/inp, web.dev/articles/optimize-long-tasks, libreria @googlechrome/web-vitals v5.2.0 (LCPThresholds[2500,4000]/INPThresholds[200,500]/CLSThresholds[0.1,0.25]), CrUX snapshot abril 2026, Next.js 16 docs (nextjs.org/docs/app/api-reference/components/image), React 19.2.6 Performance Tracks + Activity bugs (react.dev/reference/react/Activity, github.com/facebook/react/releases/tag/v19.2.0), React Compiler 1.0 datos produccion (Subito/Wakelet/Sanity). scheduler.yield: caniuse.com/mdn-api_scheduler_yield (Safari sin soporte mayo 2026). content-visibility MDN. web-vitals CHANGELOG.md github.com/GoogleChrome/web-vitals. web.dev/case-studies/quintoandar-inp.
