---
name: core-web-vitals
description: >-
  Core Web Vitals (LCP, INP, CLS) diagnostico y optimizacion para Next.js 16.4.5 + React 19.3.1
  (PPR/cacheComponents OFF en este repo). web-vitals 6.2.3 Soft Nav support, thresholds Google,
  fixes React Compiler + PWA Serwist. CrUX 2026 (Soft Nav EXPERIMENTAL), INP bfcache,
  scheduler.yield(), RequestIdleCallback cap, medicion real con scripts/measure-web-vitals.mjs.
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

## Metricas y Thresholds (noviembre 2026 — SIN cambios)

| Metrica | Que mide | Bueno | Necesita | Malo |
|---------|----------|-------|---------|------|
| **LCP** | Carga visual | ≤ 2.5s | 2.5–4.0s | > 4.0s |
| **INP** | Responsividad | ≤ 200ms | 200–500ms | > 500ms |
| **CLS** | Estabilidad visual | ≤ 0.1 | 0.1–0.25 | > 0.25 |

> **Verificado 2026-11-17**: Google thresholds NO han cambiado. Las tres bandas (bueno / necesita mejora / malo) y el p75 estan en la tabla oficial de [defining-core-web-vitals-thresholds](https://web.dev/articles/defining-core-web-vitals-thresholds) (`LCP ≤2500 / >4000`, `INP ≤200 / >500`, `CLS ≤0.1 / >0.25`, `75th percentile`); el [artículo de vitals](https://web.dev/articles/vitals#core_web_vitals) solo repite los umbrales "good". `web-vitals` latest stable sigue siendo **6.2.3** (2026-10-05): dist-tags `latest`, `soft-navs` y `next` apuntan los tres a 6.2.3 ([registry](https://registry.npmjs.org/web-vitals)) — sin release nueva ni breaking changes desde v6.0.0 ([CHANGELOG](https://raw.githubusercontent.com/GoogleChrome/web-vitals/main/CHANGELOG.md)). `web-vitals` v6 exporta `LCPThresholds = [2500, 4000]`, `INPThresholds = [200, 500]`, `CLSThresholds = [0.1, 0.25]` — mismos valores que v5. INP: reemplazo formal a FID (marzo 2024), stable desde entonces.

### CrUX 2026 (referencia)
- Los porcentajes de orígenes que pasan CWV cambian mes a mes: **no los copies de memoria ni de blogs**.
  Fuente primaria: [CrUX Dashboard / BigQuery](https://developer.chrome.com/docs/crux) con fecha del dataset consultado.
- Contexto que sí es estable: **CryptoDuels es mobile-first**. Medir siempre a 412x915
  (`measure-web-vitals.mjs`) y segmentar por dispositivo: el percentile de mobile suele divergir del de desktop.
- **Soft Navigation metrics en CrUX son EXPERIMENTALES**: disponibles desde las APIs de **Chrome 151**,
  disponibles en CrUX como *experimental metrics* y con promoción a *stable* anunciada para **mayo 2027**.
  No las trates como señal de ranking estable hoy.
  [developer.chrome.com/docs/web-platform/soft-navigations](https://developer.chrome.com/docs/web-platform/soft-navigations)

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

// 4. Cache Components — NO activo en este repo (ver "Cache Components: OFF" abajo)
//    Lo que sí aplica: static shell no existe, así que el HTML inicial sale del RSC render normal.
//    Mejora TTFB/LCP por streaming, no por PPR.

// 5. fetchpriority="high" en LCP image (Chrome 101+, Firefox 132+, Safari 17.2+)
// Elimina resource load delay: el preload LCP debe salir con high fetch priority
// https://web.dev/articles/optimize-lcp#1_eliminate_resource_load_delay
// Soporte: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/fetchpriority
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

// 3. scheduler.yield() — Chrome/Edge 129+, Firefox 142+, sin Safari
//    Soporte: https://web.dev/articles/optimize-long-tasks#scheduler_yield
// ⚠️ API SIN parametros (MDN: "Parameters None"): la prioridad ya es 'user-visible' por defecto
//    y solo cambia si se hereda de un Scheduler.postTask(). No pases opciones.
//    https://developer.mozilla.org/en-US/docs/Web/API/Scheduler/yield
// ⚠️ NO usar para updates React — preferir useTransition. Usar solo para loops no-React.
async function processLargeList<T>(items: T[], handler: (item: T) => void) {
  for (let i = 0; i < items.length; i++) {
    handler(items[i])
    if (i % 50 === 0 && i > 0) {
      await scheduler.yield()
    }
  }
}

// 4. <Activity mode="hidden"> para tabs ocultos (React 19.2+)
<Activity mode={activeTab === 'history' ? 'visible' : 'hidden'}>
  <HistoryTab />
</Activity>

// 5. BFCache: INP y CLS se resetean a 0 al restaurar de bfcache (comportamiento del browser +
//    PerformanceObserver, NO un fix de libreria). web-vitals lo maneja; para medirlo a mano, resetea
//    el valor en `pageshow`. Fuente: https://web.dev/articles/bfcache
```

**Regla**: feedback visual en < 200ms. Si el procesamiento tarda mas, usar `useTransition`/yield.

### Checklist INP
- [ ] React Compiler habilitado
- [ ] `useTransition` para filtros y busquedas
- [ ] `scheduler.yield()` sin argumentos en loops largos (Chrome/Edge 129+, FF 142+)
- [ ] Fallback si no existe: `if ('scheduler' in globalThis)` antes de llamarlo (Safari no lo tiene)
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

### CLS en Suspense / streaming (CRITICO — aplica aunque PPR esté OFF)
PPR/cacheComponents **no están activos** en `apps/web/next.config.mjs` (verificado 2026-11-17: solo
`reactCompiler: true`). Pero el streaming con `<Suspense>` sí se usa, y el riesgo es el mismo:
Suspense fallbacks deben ser **dimensionalmente identicos** al contenido real. Si difieren, layout shift al reemplazar.

> Si algún día se activa PPR, este riesgo empeora (el shell se sirve antes del contenido). Ver
> `references/rules.yaml` → regla `cache-components`: queda OFF porque el nonce CSP es incompatible
> con PPR y SRI no cubre los flight scripts inline.

### Checklist CLS
- [ ] `width` + `height` o `fill` + `aspect-ratio` en imagenes
- [ ] `next/font` (elimina FOUT)
- [ ] Skeletons dimensionados igual que contenido real (riesgo CLS en streaming)
- [ ] `min-height` en wrappers de altura variable
- [ ] `loading.tsx` solo para route transitions

## Soft Navigation CWV (web-vitals v6 — CRITICO)

web-vitals v6 soporta metricas CWV para navegaciones soft (SPA). Antes de v5, solo hard navigation (full page load).

> **Chrome 151 APIs**: Chrome 151 introdujo dos nuevas performance APIs que permiten medir
> Core Web Vitals para sitios SPA directamente desde el browser, y esas métricas se publican en CrUX
> como *experimentales*. [soft-navigations](https://developer.chrome.com/docs/web-platform/soft-navigations)
> — navegación soft es nativa en el lifecycle del browser, no solo en web-vitals. En navegadores sin
> soporte, `reportSoftNavs` no cambia nada ([README web-vitals 6.2.3](https://unpkg.com/web-vitals@6.2.3/README.md)).

### Por que importa para CryptoDuels
CryptoDuels es PWA + Serwist + TanStack Query → las interacciones SPA son predominantes.
INP de navegaciones soft no era medido correctamente en v5/v4.
Las navegaciones del App Router (y los soft reloads del service worker de Serwist) son soft navigations
de hecho, aunque **PPR y Partial Prefetching están OFF** en este repo: no hay "instant navigations"
que medir todavía, pero sí navegación cliente normal.

> **Soft Nav en CrUX es experimental** (Chrome 151+, promoción a stable anunciada para mayo 2027)
> [developer.chrome.com/docs/web-platform/soft-navigations](https://developer.chrome.com/docs/web-platform/soft-navigations).
> Medirlas en tu propio RUM con `reportSoftNavs: true` sí es estable en web-vitals 6.x.

> **IFRAME INP**: web.dev/optimize-inp — cada iframe tiene su propio main thread, pero INP se report a nivel de pagina incluyendo iframes lentos.
> CryptoDuels puede tener iframes de analytics embeds que impacten INP. Usar `<Script strategy="lazyOnLoad">` para scripts terceros.
> Dispositivos con recursos limitados (mobile) pueden sentir impacto cross-thread.

### Activacion automatica (bfcache + Hard Nav)
```tsx
'use client'
import { useReportWebVitals } from 'next/web-vitals'
export function WebVitals() {
  useReportWebVitals((metric) => {
    console.log(metric.name, metric.value, metric.rating)
  })
  return null
}
```

> **Verificado en el source de Next.js 16.4.5**
> ([packages/next/src/client/web-vitals.ts](https://github.com/vercel/next.js/blob/v16.4.5/packages/next/src/client/web-vitals.ts)):
> `useReportWebVitals` ya registra `onCLS/onLCP/onINP/onFCP` con **`{ reportSoftNavs: true }`**
> (solo `onTTFB` va sin el flag), así que `metric.navigationType` puede valer `soft-navigation`
> en Chromium 151+ sin que tú añadas nada.
>
> **Consecuencia a vigilar**: con `reportSoftNavs` activo, las métricas del URL inicial se cierran en la
> primera soft nav (CLS/INP se "lockean") y TTFB de soft nav se reporta como `0`. Si comparas series
> históricas de antes de esta versión, sepáralas. [README web-vitals 6.2.3](https://unpkg.com/web-vitals@6.2.3/README.md)

### Long Animation Frame LoAF API
INP attribution usa Long Animation Frame entries para debug.
[web.dev/top-cwv](https://web.dev/articles/top-cwv) — LoAF show longest script and buckets.

### Atribuir INP
Input Delay / Processing Duration / Presentation Delay, LoAF (`forcedStyleDuration`
vs `styleDuration`), `onINP()` de `web-vitals/attribution`:
ver `references/inp-attribution.md`.

## bfcache INP reset
Cuando una pagina se restaura de bfcache, INP **y CLS** se resetean a 0: el usuario LO VE como una visita nueva.
Regla oficial: seguir con el mismo `PerformanceObserver` y poner el valor a 0 en `pageshow`
([web.dev/articles/bfcache](https://web.dev/articles/bfcache)). `web-vitals` ya reporta cada metrica
otra vez tras un restore ([README](https://unpkg.com/web-vitals@6.2.3/README.md)).
Para INP concreto, ver tambien [web.dev/articles/inp](https://web.dev/articles/inp) (atribucion, no bfcache).

### Patches 6.2.x que afectan a este repo
6.2.0 evita el CLS=0 espurio tras bfcache restore (Serwist + soft reloads lo ejercitan a diario);
6.2.2 capa pending LoAFs (memory leak en sesiones PWA largas); 6.2.3 corrige LCP attribution e INP cleanup.
Detalle: references/web-vitals-changelog.md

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
`reportSoftNavs` es el **segundo argumento** de `onLCP/onINP/onCLS` (nunca una opción suelta). Con el flag,
las metricas del URL inicial se cierran en la primera soft nav (CLS/INP se "lockean") y TTFB de soft nav se
reporta como `0`; sin el flag = hard navigation only. Attribution solo existe en `web-vitals/attribution`.
Detalle: references/web-vitals-v6-instrumentation.md

### Medición en este repo (lab real, sin dependencia nueva)
`apps/web/scripts/measure-web-vitals.mjs` (desde la raíz: `pnpm measure:vitals`) abre Chromium vía
Playwright, inyecta `PerformanceObserver` **antes** de que corra cualquier script y reporta por ruta
LCP / CLS / TBT / INP con mediana de N runs a **412x915** (Android medio, la audiencia que importa).
Umbrales cableados en el script: LCP 2500ms, CLS 0.1, INP 200ms, TBT 200ms.

```bash
pnpm --filter web build
pnpm --filter web start -- --port 3100   # el script apunta a 127.0.0.1:3100
node apps/web/scripts/measure-web-vitals.mjs --routes /,/lobby --runs 5   # desde la raíz
pnpm measure:vitals                       # sin flags: rutas y runs por defecto
```

No es un gate (exit 0 = midió, exit 2 = target inalcanzable); el que rompe builds por bytes es
`check-bundle-size.mjs`. Medir bytes no sustituye medir main thread.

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

// MAL: Suspense fallback sin dimensiones (CLS en streaming y en PPR)
<Suspense fallback={<div />}>
// BIEN: fallback dimensionalmente identico
<Suspense fallback={<DynamicContentSkeleton />}>

// MAL: medir LHR en dev
// BIEN: build + start, luego medir
```

## Next.js 16 — Cambios Relevantes

### Actualidad: 16.4.6 latest stable (2026-11-09), repo pin 16.4.5
- **Repo**: `next` pin exacto **16.4.5** en `apps/web/package.json`. npm latest **16.4.6** (2026-11-09).
- **16.4.6** (2026-11-09): backports, sin advisory nuevo (Tailwind pinned en create-next-app,
  compresión de route handler responses, fixes Turbopack GC en dev).
  [v16.4.6](https://github.com/vercel/next.js/releases/tag/v16.4.6)
- **16.4.5** (2026-11-03, security-only): 7 advisories *moderate* (`use cache` cross-tenant disclosure
  GHSA-mfr8-8qww-v76h, cache leak GHSA-vc7v-qv4w-wrv8, poisoning de shells GHSA-vvgp-ww4w-46vf). Sin
  impacto en métricas CWV — pero es la razón de NO encender `cacheComponents` con nonce CSP activo.
  [v16.4.5](https://github.com/vercel/next.js/releases/tag/v16.4.5)

Detalle: references/nextjs-16-cwv.md

### Cache Components: OFF en este repo (no es default)
`cacheComponents: true` → static shell + `'use cache'` + dinámico (`Suspense`), y cuida el error
`Uncached data was accessed outside of`. **Verificado 2026-11-17**: `apps/web/next.config.mjs` solo tiene
`reactCompiler: true`; ni `cacheComponents` ni `partialPrefetching` aparecen. Motivo (regla
`cache-components` de `references/rules.yaml`): el nonce CSP es incompatible con PPR y SRI no cubre los
flight scripts inline. Revisarlo es una migración aparte, no un cambio de una línea.

### Turbopack default
2-5x builds faster (dev y build, Next.js 16). Mejoras 16.3: Memory Eviction (dev), Persistent Cache for Builds, Rust React Compiler, `import.meta.glob`.

## Falsos rumores SEO
- LCP 2.0s → NO (docs muestran 2.5s)
- "Core Web Vitals 2.0" → NO existe
- INP señal primaria → ya lo era desde marzo 2024
- CWV tightening a 0.05 para CLS → mencionado pero sin timeline

> **Actualizado 2026-11-17** (evidencia primaria, una URL por claim):
> - web-vitals **6.2.3** sigue siendo latest (2026-10-05; tags `latest`/`soft-navs`/`next` iguales).
>   [registry.npmjs.org/web-vitals](https://registry.npmjs.org/web-vitals) · [CHANGELOG](https://raw.githubusercontent.com/GoogleChrome/web-vitals/main/CHANGELOG.md)
> - Sin advisories de seguridad para `web-vitals` ([GitHub advisories](https://github.com/advisories?query=web-vitals)).
> - Thresholds y bandas: [defining-core-web-vitals-thresholds](https://web.dev/articles/defining-core-web-vitals-thresholds)
>   (LCP ≤2500/>4000, INP ≤200/>500, CLS ≤0.1/>0.25, p75). `web.dev/articles/defining-thresholds` es 404 — no usar.
> - Soft Nav: APIs desde **Chrome 151**, en CrUX como **experimental**, promoción a stable **mayo 2027**.
>   [developer.chrome.com/docs/web-platform/soft-navigations](https://developer.chrome.com/docs/web-platform/soft-navigations)
> - `reportSoftNavs` es el 2º argumento de `onLCP/onINP/onCLS` y altera la medición del primer page load.
>   [README 6.2.3](https://unpkg.com/web-vitals@6.2.3/README.md)
> - Next.js **16.4.6** latest (2026-11-09, backports sin advisory); repo pin **16.4.5**.
>   [v16.4.6](https://github.com/vercel/next.js/releases/tag/v16.4.6) · [v16.4.5](https://github.com/vercel/next.js/releases/tag/v16.4.5)
> - Sin cambios en `next.config.mjs` del repo: `reactCompiler: true`, sin `cacheComponents`/`partialPrefetching`.
> - React **19.3.1** latest (2026-10-14). [registry.npmjs.org/react](https://registry.npmjs.org/react)
>
> Lo que **no** se escribe aquí porque no hay fuente primaria: porcentajes mensuales de CrUX, estado
> "Baseline newly available" por navegador, y cualquier fecha de cambio de thresholds. Consúltalos en el
> CrUX Dashboard con la fecha del dataset.
