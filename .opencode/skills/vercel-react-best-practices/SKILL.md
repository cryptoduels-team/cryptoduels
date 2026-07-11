---
name: vercel-react-best-practices
description: Guia de optimizacion de rendimiento para React 19.2 y Next.js 16.2 basada en las directrices de Vercel Engineering. Incluye React Compiler 1.0 (stable), Activity, useEffectEvent, cacheSignal, useOptimistic, PPR APIs, ViewTransition (Canary). Adaptada al stack de CryptoDuels (React Compiler, Tailwind v4, shadcn/ui, Framer Motion, GSAP).
license: MIT
metadata:
  author: vercel (adaptada para CryptoDuels)
  version: "2.3.0"
  updated: "2026-07-11"
  stack:
    react: "19.2.x"
    nextjs: "16.2.6"
    compiler: "babel-plugin-react-compiler 1.0 (estable)"
    tailwind: "4.3.2"
    ui: "shadcn/ui"
    animations: "Framer Motion 12 (game UI) + GSAP 3.15 (landing/scroll)"
scope: frontend
auto_invoke:
  - "Use when relevant: Guia de optimizacion de rendimiento para React 19.2 y Next.js 16.2 basada en las directrices de Vercel Engineering"
---

# Vercel React Best Practices (CryptoDuels)

Guia completa de optimizacion de rendimiento para React y Next.js, mantenida por Vercel y adaptada al stack de CryptoDuels. Contiene 69 reglas en 8 categorias, priorizadas por impacto para guiar refactoring automatizado y generacion de codigo.

> **Refresh 2026-06-17**: React bumped to 19.2.7 (19.2.6 fix: missing FormData entries in Server Actions). Añadida `cacheSignal` API (detecta cuando lifetime de `cache()` expira). Actualizada seccion de React Compiler: cuando manual memoization SI es necesaria (effect deps, third-party hooks, bottlenecks medidos). Añadidas APIs estables `useOptimistic` + `useFormStatus`. Añadidas APIs PPR `prerender`/`resume` para Partial Pre-rendering. `eslint-plugin-react-hooks@6` con preset `recommended-latest` (incluye reglas del compiler). `useId` prefix cambiado de `:r:` a `_r_`. Batched Suspense boundaries para SSR. ViewTransition API movida a Canary (19.3).

## Stack de CryptoDuels

- **React 19.2.7** con React Compiler 1.0 (`babel-plugin-react-compiler`) — NO usar `useMemo`/`useCallback` manuales
- **Next.js 16.2.6** App Router — Server Components por defecto, `'use client'` solo cuando necesario
- **Tailwind CSS v4.2.4** (pinned, sin `^`) + **shadcn/ui** customizado
- **Framer Motion 12** para game UI (coin flip, dice, reveals)
- **GSAP 3.14** para landing page y scroll animations (useGSAP hook)
- **Turbopack** como bundler por defecto (dev y produccion)
- **`use cache`** + **`cacheLife`** + **`cacheTag`** para Cache Components (PPR habilitado)

## Cuando aplicar

Referenciar estas guias al:
- Escribir nuevos componentes React o paginas Next.js
- Implementar data fetching (cliente o servidor)
- Revisar codigo por problemas de rendimiento
- Refactorizar codigo React/Next.js existente
- Optimizar tamano de bundle o tiempos de carga
- Implementar animaciones (Framer Motion para juegos, GSAP para landing)

## Categorias de reglas por prioridad

| Prioridad | Categoria | Impacto | Prefijo |
|-----------|-----------|---------|---------|
| 1 | Eliminar waterfalls | CRITICO | `async-` |
| 2 | Optimizacion de bundle | CRITICO | `bundle-` |
| 3 | Rendimiento servidor | ALTO | `server-` |
| 4 | Data fetching cliente | MEDIO-ALTO | `client-` |
| 5 | Optimizacion re-renders | MEDIO | `rerender-` |
| 6 | Rendimiento de rendering | MEDIO | `rendering-` |
| 7 | Rendimiento JavaScript | BAJO-MEDIO | `js-` |
| 8 | Patrones avanzados | BAJO | `advanced-` |

## Referencia rapida

### 1. Eliminar waterfalls (CRITICO)

- `async-cheap-condition-before-await` - Evaluar condiciones sync baratas antes de await
- `async-defer-await` - Mover await a las ramas donde se usa
- `async-parallel` - Usar Promise.all() para operaciones independientes
- `async-dependencies` - Usar better-all para dependencias parciales
- `async-api-routes` - Iniciar promises temprano, await tarde en API routes
- `async-suspense-boundaries` - Usar Suspense para streaming de contenido

### 2. Optimizacion de bundle (CRITICO)

- `bundle-barrel-imports` - Importar directo, evitar barrel files (convencion CryptoDuels: importar desde archivo fuente)
- `bundle-analyzable-paths` - **NUEVA (Vercel oficial 2026-04)**: preferir paths estaticamente analizables (no `import(\`./games/${id}\`)`). Critico para output tracing en Vercel y para split correcto en Turbopack
- `bundle-dynamic-imports` - Usar next/dynamic para componentes pesados (chess board, game animations)
- `bundle-defer-third-party` - Cargar analytics/logging despues de hidratacion (Sentry, Vercel Analytics)
- `bundle-conditional` - Cargar modulos solo cuando la feature esta activa
- `bundle-preload` - Precargar en hover/focus para velocidad percibida

### 3. Rendimiento servidor (ALTO)

- `server-auth-actions` - Autenticar server actions como API routes
- `server-cache-react` - Usar React.cache() para deduplicacion per-request
- `server-cache-lru` - Usar LRU cache para caching cross-request
- `server-dedup-props` - Evitar serializacion duplicada en RSC props
- `server-hoist-static-io` - Elevar I/O estatico (fuentes, logos) a nivel de modulo
- `server-no-shared-module-state` - Evitar estado mutable a nivel de modulo en RSC/SSR
- `server-serialization` - Minimizar datos pasados a client components
- `server-parallel-fetching` - Reestructurar componentes para paralelizar fetches
- `server-parallel-nested-fetching` - Encadenar fetches anidados por item en Promise.all
- `server-after-nonblocking` - Usar after() para operaciones no bloqueantes

### 4. Data fetching cliente (MEDIO-ALTO)

- `client-swr-dedup` - Usar SWR/TanStack Query para deduplicacion automatica (CryptoDuels usa TanStack Query v5)
- `client-event-listeners` - Deduplicar event listeners globales
- `client-passive-event-listeners` - Usar listeners pasivos para scroll
- `client-localstorage-schema` - Versionar y minimizar datos en localStorage

### 5. Optimizacion re-renders (MEDIO)

> **NOTA CryptoDuels**: React Compiler esta activo. NO usar `useMemo`/`useCallback` manualmente — el compiler optimiza automaticamente. Las reglas `rerender-memo` y `rerender-simple-expression-in-memo` son menos relevantes pero utiles para entender que optimiza el compiler.

- `rerender-defer-reads` - No suscribirse a estado solo usado en callbacks
- `rerender-memo` - Extraer trabajo costoso en componentes memoizados (lo hace el compiler)
- `rerender-memo-with-default-value` - Elevar valores default no primitivos a constantes
- `rerender-dependencies` - Usar dependencias primitivas en effects
- `rerender-derived-state` - Suscribirse a booleanos derivados, no valores crudos
- `rerender-derived-state-no-effect` - Derivar estado durante render, no en effects
- `rerender-functional-setstate` - Usar setState funcional para callbacks estables
- `rerender-lazy-state-init` - Pasar funcion a useState para valores costosos
- `rerender-simple-expression-in-memo` - Evitar memo para primitivos simples (compiler lo maneja)
- `rerender-split-combined-hooks` - Dividir hooks con dependencias independientes
- `rerender-move-effect-to-event` - Poner logica de interaccion en event handlers
- `rerender-transitions` - Usar startTransition para actualizaciones no urgentes
- `rerender-use-deferred-value` - Diferir renders costosos para mantener input responsive
- `rerender-use-ref-transient-values` - Usar refs para valores transitorios frecuentes
- `rerender-no-inline-components` - No definir componentes dentro de componentes

### 6. Rendimiento de rendering (MEDIO)

- `rendering-animate-svg-wrapper` - Animar div wrapper, no el SVG directamente
- `rendering-content-visibility` - Usar content-visibility para listas largas
- `rendering-hoist-jsx` - Extraer JSX estatico fuera de componentes
- `rendering-svg-precision` - Reducir precision de coordenadas SVG
- `rendering-hydration-no-flicker` - Usar inline script para datos client-only
- `rendering-hydration-suppress-warning` - Suprimir mismatches esperados
- `rendering-activity` - Usar `<Activity>` para show/hide (React 19.2 — preserva estado/DOM)
- `rendering-conditional-render` - Usar ternario, no && para condicionales
- `rendering-usetransition-loading` - Preferir useTransition para estado de carga
- `rendering-resource-hints` - Usar React DOM resource hints para preloading
- `rendering-script-defer-async` - Usar defer o async en script tags

### 7. Rendimiento JavaScript (BAJO-MEDIO)

- `js-batch-dom-css` - Agrupar cambios CSS via clases o cssText
- `js-index-maps` - Construir Map para lookups repetidos
- `js-cache-property-access` - Cachear propiedades de objetos en loops
- `js-cache-function-results` - Cachear resultados de funciones en Map a nivel de modulo
- `js-cache-storage` - Cachear lecturas de localStorage/sessionStorage
- `js-combine-iterations` - Combinar multiples filter/map en un loop
- `js-length-check-first` - Verificar array.length antes de comparaciones costosas
- `js-early-exit` - Retornar temprano de funciones
- `js-hoist-regexp` - Elevar creacion de RegExp fuera de loops
- `js-min-max-loop` - Usar loop para min/max en vez de sort
- `js-set-map-lookups` - Usar Set/Map para lookups O(1)
- `js-tosorted-immutable` - Usar toSorted() para inmutabilidad
- `js-flatmap-filter` - Usar flatMap para map y filter en una pasada
- `js-request-idle-callback` - Diferir trabajo no critico a browser idle time

### 8. Patrones avanzados (BAJO)

- `advanced-event-handler-refs` - Almacenar event handlers en refs
- `advanced-init-once` - Inicializar app una sola vez por carga
- `advanced-use-latest` - useEffectEvent para refs de callbacks estables (React 19.2)

## Contexto CryptoDuels: React 19.2 y Next.js 16.2

### React Compiler (CRITICO para CryptoDuels)

El React Compiler (`babel-plugin-react-compiler` 1.0) esta activo en CryptoDuels:

- **NO usar** `useMemo`, `useCallback`, ni `React.memo` manualmente — el compiler los infiere
- El compiler estabiliza referencias de objetos automaticamente
- Seguir las Rules of React estrictamente: no mutacion de estado, no efectos en render
- El compiler genera memoizacion granular (por expresion, no por componente)
- **ESLint**: `eslint-plugin-react-hooks@6` incluye las reglas del compiler en el preset `recommended-latest`. Reglas clave: `purity` (flags impure code in render), `refs` (flags reading/writing refs during render), `set-state-in-effect` (flags setState inside effect), `preserve-manual-memoization` (avisa cuando remover manual memoization cambiaria behavior)
- **Escape hatch**: usar la directiva `"use no memo"` al inicio de un componente para excluirlo del compiler temporalmente (fix el problema subyacente y elimina la directiva despues)
- **Pinear version exacta en CI**: `--save-exact babel-plugin-react-compiler@1.0.0` si la cobertura de tests es baja

### Cuando manual memoization SI es necesaria (2026)

React Compiler maneja ~80% de casos automaticamente. Manual memoization sigue siendo necesaria para:

1. **Effect dependencies** — cuando un valor memoizado se usa especificamente para evitar que `useEffect` se re-ejecute repetidamente. El compiler no puede garantizar que su memoizacion sea estable entre versiones.

```tsx
// El useMemo es necesario: el effect necesita que deps cambie SOLO cuando data.significant cambie
const stableDeps = useMemo(() => ({
  id: data.id,
  significant: data.significant
}), [data])

useEffect(() => {
  subscribe(stableDeps.id, handler)
}, [stableDeps])
```

2. **Third-party hooks/libraries** — D3, AG Grid, TanStack Table comparan props por referencia, no por valor. El compiler es opaco para ti aqui.

```tsx
// TanStack Table necesita referencia estable de columns
const columns = useMemo(() => createColumns(), [])
<DataTable columns={columns} data={items} />
```

3. **Profiled bottlenecks** — si has medido un cuello de botella especifico, `useMemo` da control preciso que las heuristicas del compiler no pueden igualar.

```tsx
// Solo despues de medir: 50ms+ de calculo sincronico
const heavyResult = useMemo(() => computeHeavy(items), [items])
```

**Regla general**: para nuevo codigo, NO agregar memoizacion manual. Dejar que el compiler haga su trabajo. Para codigo existente, NO remover memoizacion sin testear primero.

### cacheSignal (React 19.2)

Detecta cuando el lifetime de un `cache()` ha expirado. Util en CryptoDuels para invalidar cache de datos on-chain cuando un duelo termina o un jugador cambia de tier.

```tsx
import { cache, cacheSignal } from 'react'

const getCachedDuel = cache(async (duelId: string) => {
  const signal = cacheSignal()
  const duel = await fetchDuel(duelId, { signal })
  return duel
})

// Cuando el render tree se desmonta, signal.abort() se llama automaticamente
// Puedes usar el signal para cancelar fetches pendientes
```

**Reglas**:
- Solo usar en Server Components
- El signal se aborta automaticamente cuando el lifecycle del render termina
- Util para cancelar requests de red costosos en RSCs que se desmontan

### useEffectEvent (React 19.2)

Disponible desde React 19.2 (octubre 2025). Reemplaza el patron `useLatest` manual:

```tsx
import { useEffectEvent } from 'react'

// Callback estable que siempre ve los ultimos valores
const onTick = useEffectEvent((count: number) => {
  console.log(`Tick ${count} at ${theme}`) // theme siempre actualizado
})

useEffect(() => {
  const id = setInterval(() => onTick(count), 1000)
  return () => clearInterval(id)
}, [count]) // theme NO necesita estar en deps
```

**Reglas**:
- Solo usar para logica "tipo evento" dentro de effects
- NO pasar useEffectEvent como props — rompe garantias
- NO usarlo para evitar dependencias que SI deberian re-ejecutar el effect
- El React Compiler excluye automaticamente funciones `useEffectEvent` de los dependency arrays

### use() API (React 19)

`use()` es una API (no un hook) que permite leer Promises y Context condicionalmente. A diferencia de todos los hooks, **puede llamarse dentro de condicionales y loops**.

```tsx
import { use } from 'react'

// Leer context condicionalmente
function ThemeButton({ showLabel }: { showLabel: boolean }) {
  if (showLabel) {
    const theme = use(ThemeContext) // permitido en condicional
    return <button className={theme.buttonClass}>Accion</button>
  }
  return <button>X</button>
}

// Leer Promise — suspende hasta que resuelve
function DuelResult({ resultPromise }: { resultPromise: Promise<Result> }) {
  const result = use(resultPromise) // suspende — Suspense muestra fallback
  return <ResultCard result={result} />
}
```

**Reglas criticas**:
- **Preferir `use(Context)` sobre `useContext`** — misma funcionalidad, mas flexible
- **Las Promises deben crearse fuera del render** — crear en Server Component o cacheadas en modulo
- **Siempre envolver con `<Suspense>` + ErrorBoundary** (ErrorBoundary envuelve Suspense)
- **NO llamar dentro de `try/catch`** — usar ErrorBoundary para errores de Promise
- **En Server Components**, preferir `async/await` sobre `use()` — `use()` es para Client Components con Promises del servidor
- **En CryptoDuels**: para datos de duelo, usar TanStack Query v5 (gestiona cache). `use()` es util para datos one-shot pasados de Server → Client Components

```tsx
// Server Component pasa Promise al Client — patron correcto
// server.tsx
export default function DuelPage({ params }) {
  const resultPromise = fetchDuelResult(params.id) // no await
  return (
    <ErrorBoundary fallback={<DuelError />}>
      <Suspense fallback={<ResultSkeleton />}>
        <DuelResult resultPromise={resultPromise} />
      </Suspense>
    </ErrorBoundary>
  )
}
```

### Activity (React 19.2)

Componente para preservar estado/DOM de UI oculta. Util en CryptoDuels para:
- Tabs de juego (preservar estado del tablero al cambiar de tab)
- Modales de deposito/retiro (preservar formulario al cerrar/abrir)
- Sidebar del lobby (preservar scroll position)

```tsx
import { Activity } from 'react'

<Activity mode={isGameVisible ? 'visible' : 'hidden'}>
  <GameBoard /> {/* Estado preservado cuando oculto */}
</Activity>
```

**Nuevas APIs en 19.2**:
- `Activity.pre()` — pre-renderiza contenido oculto para navegacion rapida (precursor de `<Activity>`)
- `startTransition` obligatorio para que `<ViewTransition>` capture cambios de visibilidad correctamente

### View Transitions API (React 19.2 → 19.3 Canary)

**Nota**: `unstable_ViewTransition` estaba en React 19.2 pero se movio a **Canary en 19.3**. No usar en produccion estable de CryptoDuels hasta que sea estable. Para transiciones de ruta/layout, usar CSS `view-transition-name` directamente o Framer Motion.

### Mejoras de rendimiento React 19.2 (no son reglas, son contexto)

- **3.5x speedup en deserializacion de RSC payload** — flushes de Suspense mas rapidos
- **Batched Suspense boundaries for SSR** — React agrupa reveals de Suspense boundaries en server para revelar mas contenido junto (alineado con client-side behavior). Mejora animaciones de reveal
- Performance tracking integrado en Chrome DevTools (panel "React") — usar antes de optimizar manualmente
  - **Performance Tracks** (19.2): tracks custom en Chrome DevTools timeline para scheduler, components, y render phases
- Fast Refresh server components en Turbopack (16.2)
- **`useId` prefix actualizado**: de `:r:` (19.0) / `«r»` (19.1) a `_r_` (19.2+) — breaking change si tienes tests que dependen del prefix
- **Web Streams SSR para Node.js**: `renderToReadableStream` y `prerender` disponibles para Node (no solo browser)
- **Bug fix critico 19.2.7**: missing `FormData` entries en Server Actions (regresion en 19.2.6)

### Next.js 16.2: Cache Components y PPR

CryptoDuels usa `cacheComponents: true` en next.config.ts:

- `'use cache'` + `cacheLife('hours')` para datos estaticos (game configs, tiers)
- `'use cache: remote'` + `cacheTag` para datos compartidos (leaderboard)
- `'use cache: private'` + `cacheLife({ expire: 60 })` para datos por usuario (balance)
- `<Suspense>` obligatorio alrededor de contenido dinamico con PPR activo
- `revalidateTag(tag, profile)` requiere perfil de cacheLife como 2do argumento en Next.js 16
- `updateTag(tag)` en Server Actions para read-your-writes (depositos, retiros)
- Turbopack es bundler por defecto — `next dev` ~400% mas rapido vs 16.1, ~50% mejor renderizado
- **Cached Navigations** (16.2): cachea estatico+dinamico por separado en navegaciones — repeat visits instantaneas (requiere `cacheComponents`)
- **`experimental.prefetchInlining`** (16.2): bundlea segment data en una sola response (menos requests, costa duplicar layouts compartidos — evaluar trade-off)

### Partial Pre-rendering (PPR) APIs (React 19.2)

Para pre-render parcial con Web Streams:

- `prerender()` — pre-renderiza parte de la app y devuelve un objeto con estado `postponed`
- `resume(postponed)` — reanuda un prerender a un stream
- `resumeAndPrerender(postponed)` — reanuda un prerender a HTML
- `resumeToPipeableStream(postponed)` — Node.js resume a pipeable stream
- `resumeAndPrerenderToNodeStream(postponed)` — Node.js resume a HTML

Uso en CryptoDuels: servir shell estatico desde CDN (nav, sidebar, estructura) mientras contenido dinamico (duelos activos, balance) se resume despues.

### useOptimistic + useFormStatus (React 19.2 estables)

Para optimistic UI en Server Actions sin `useEffect` hacks:

```tsx
'use client'
import { useOptimistic, useFormStatus } from 'react'

function DuelForm() {
  const [optimisticDuel, setOptimisticDuel] = useOptimistic(
    currentDuel,
    (_state, newDuel) => newDuel
  )
  const { pending } = useFormStatus()

  return (
    <form action={createDuel}>
      <button disabled={pending}>Crear Duelo{pending ? '...' : ''}</button>
      <DuelCard duel={optimisticDuel} />
    </form>
  )
}
```

- `useOptimistic` — muestra estado optimista mientras Server Action procesa
- `useFormStatus` — estado `pending` del ultimo submit del formulario padre
- Ambos estables en React 19.2+

### Next.js 16.2: Error boundaries granulares (`unstable_catchError`)

Alternativa a `error.js` con control component-level. **CryptoDuels lo usa en**: panel de duelo activo (no tirar la pagina si falla un widget), formularios de deposito/retiro, leaderboard.

```tsx
'use client'
import { unstable_catchError, unstable_retry } from 'next/error'

export function DuelPanel({ duelId }: { duelId: string }) {
  const error = unstable_catchError()
  if (error) {
    return (
      <ErrorState
        message="No se pudo cargar el duelo"
        onRetry={() => unstable_retry()}
      />
    )
  }
  return <DuelContent duelId={duelId} />
}
```

Ventajas vs `<ErrorBoundary>` clasico:
- `unstable_retry()` re-renderiza desde el server en transition (no full reload)
- NO captura `redirect()` ni `notFound()` — framework-aware
- Auto-clear en navegacion client-side
- Server Actions (16.2): errores no manejados surfacean al boundary mas cercano o `useActionState` (no crashean la pagina)

### Animaciones en CryptoDuels

**Framer Motion 12** (game UI — client components):
- Usar `next/dynamic` con `ssr: false` para componentes pesados de animacion
- `AnimatePresence` para transiciones enter/exit de resultados de duelo
- `useAnimate` para secuencias orquestadas (coin flip, dice roll)
- Spring physics para sensacion tactil (stiffness: 300, damping: 20)

**GSAP 3.14** (landing page — `useGSAP` hook):
- `useGSAP()` para cleanup automatico en React
- `gsap.context()` para scoping de animaciones
- ScrollTrigger para secciones de la landing
- Cargar GSAP via `next/dynamic` — NO incluir en bundle de juegos

### Reglas de bundle especificas CryptoDuels

| Componente | Estrategia |
|-----------|------------|
| Chess board (`react-chessboard`) | `next/dynamic` con SSR off |
| Framer Motion game animations | `next/dynamic` con SSR off |
| GSAP + ScrollTrigger | `next/dynamic` solo en landing |
| Sentry | Defer post-hidratacion |
| Vercel Analytics + Speed Insights | Defer post-hidratacion |
| Wallet (Tanto Widget + Wagmi) | `next/dynamic` con SSR off |
| Chart/leaderboard components | `next/dynamic` con loading skeleton |

### Seguridad: CVEs activos en React / Next.js

**CVE-2025-55182 "React2Shell" — RCE critico (CVSS 10.0)**
- Deserealizacion insegura en el protocolo Flight de React Server Components
- Afecta React 19.0.0–19.2.0. Fix en **19.0.1 / 19.1.2 / 19.2.1**
- CryptoDuels usa **React 19.2.7** — protegido
- Explotacion activa documentada (diciembre 2025): tunnelers, backdoors, crypto miners

**CVE-2026-23870 — RSC DoS (mayo 2026)**
- Atacantes no autenticados envian requests HTTP especialmente crafteados que causan CPU exhaustion durante deserializacion de Server Functions
- Afecta Next.js App Router con Server Functions expuestos
- Mitigacion: upgrade a Next.js 16.2.6+ (protegido) + WAF rules (Cloudflare Managed Ruleset activo por defecto)

## Como usar

Leer archivos de reglas individuales para explicaciones detalladas y ejemplos:

```
rules/async-parallel.md
rules/bundle-barrel-imports.md
```

Cada archivo de regla contiene:
- Explicacion breve de por que importa
- Ejemplo de codigo incorrecto con explicacion
- Ejemplo de codigo correcto con explicacion
- Contexto adicional y referencias

## Documento compilado completo

Para la guia completa con todas las reglas expandidas: `AGENTS.md`
