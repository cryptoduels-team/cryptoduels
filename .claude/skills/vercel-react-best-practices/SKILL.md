---
name: vercel-react-best-practices
description: Guia de optimizacion de rendimiento para React 19.2 y Next.js 16.2 basada en las directrices de Vercel Engineering. Usar al escribir, revisar o refactorizar componentes React, paginas Next.js, data fetching, optimizacion de bundle o mejoras de rendimiento. Adaptada al stack de CryptoDuels (React Compiler, Tailwind v4, shadcn/ui, Framer Motion, GSAP).
license: MIT
metadata:
  author: vercel (adaptada para CryptoDuels)
  version: "2.4.0"
  updated: "2026-05-29"
  stack:
    react: "19.2.6"
    nextjs: "16.2.6"
    compiler: "babel-plugin-react-compiler 1.0 (estable)"
    tailwind: "4.2.4"
    ui: "shadcn/ui"
    animations: "Framer Motion 12 (game UI) + GSAP 3.15 (landing/scroll)"
scope: frontend
auto_invoke:
  - "Use when relevant: Guia de optimizacion de rendimiento para React 19.2 y Next.js 16.2 basada en las directrices de Vercel Engineering"
---

# Vercel React Best Practices (CryptoDuels)

Guia completa de optimizacion de rendimiento para React y Next.js, mantenida por Vercel y adaptada al stack de CryptoDuels. Contiene 69 reglas en 8 categorias, priorizadas por impacto para guiar refactoring automatizado y generacion de codigo.

> **Refresh 2026-05-29** (v2.4.0): ESLint: `eslint-plugin-react-hooks` **v7** — 2 configs (`recommended` / `recommended-latest`); removidos `recommended-latest-legacy` y `flat/recommended`; nuevas reglas compiler en `recommended` (`purity`, `refs`, `set-state-in-effect`, `error-boundaries`); ESLint v10 soportado. Next.js 16: `middleware.ts` → `proxy.ts` (runtime Node.js, Edge NO soportado). React 19: `useFormState` **deprecado** — usar `useActionState`. Anadida seccion `useActionState` / `useOptimistic` / `useFormStatus` para formularios de deposito/retiro.
>
> **Refresh 2026-05-22** (v2.3.0): **CORRECCIÓN**: CVE-2026-23870 NO tiene mitigacion WAF eficaz — solo upgrade protege. Anadido `cacheSignal` (React 19.2, RSC). Gotcha `useId` prefijo `_r_` (rompe snapshots). ESLint: `eslint-plugin-react-hooks` v6 — flat config por defecto en `recommended`, usuarios legacy migrar a `recommended-legacy`. CVE chain expandida: 4 CVEs adicionales (55183, 55184/67779, 23864, + SSRF WS May 2026). WebSocket upgrade SSRF critico para CryptoDuels (WS en mismo puerto HTTP).
>
> **Refresh 2026-05-15**: versiones bumped a React 19.2.6 + Next.js 16.2.6. Anadido `use()` API. CVE-2025-55182 fix en 19.2.1. ESLint: `eslint-plugin-react-compiler` deprecado. `<Activity>` + `<ViewTransition>` documentada. `"use no memo"` documentada.

## Stack de CryptoDuels

- **React 19.2.6** con React Compiler 1.0 (`babel-plugin-react-compiler`) — NO usar `useMemo`/`useCallback` manuales
- **Next.js 16.2.6** App Router — Server Components por defecto, `'use client'` solo cuando necesario
- **Tailwind CSS v4.2.2** (pinned, sin `^`) + **shadcn/ui** customizado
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
- **ESLint** (`eslint-plugin-react-hooks` **v7**): `eslint-plugin-react-compiler` esta **deprecado** — reglas migradas aqui. V7 solo tiene **2 configs** (`recommended` / `recommended-latest`); removidos `recommended-latest-legacy` y `flat/recommended`. Soporta ESLint v9/v10:

```js
// eslint.config.js (flat config — recomendado)
import reactHooks from 'eslint-plugin-react-hooks'
import { defineConfig } from 'eslint/config'
export default defineConfig([reactHooks.configs.flat.recommended])
// Para reglas experimentales del compiler: usar 'recommended-latest'
```

```json
// .eslintrc legacy (ESLint < 9)
{ "extends": ["plugin:react-hooks/recommended"] }
```

Nuevas reglas en `recommended` (v7): `purity`, `refs`, `set-state-in-effect`, `error-boundaries`, `preserve-manual-memoization`. Para reglas experimentales adicionales: `recommended-latest`.

- **Escape hatch**: usar la directiva `"use no memo"` al inicio de un componente para excluirlo del compiler temporalmente (fix el problema subyacente y elimina la directiva despues):

```tsx
function BuggyComponent() {
  'use no memo' // temporal — fix Rules of React violation first
  // ...
}
```

- Pinear version exacta en CI: `--save-exact babel-plugin-react-compiler@1.0.0` si la cobertura de tests es baja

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

### cacheSignal (React 19.2 — RSC only)

`cacheSignal()` devuelve un `AbortSignal` vinculado al lifetime de la entrada `cache()` actual. Util para cancelar fetches cuando el cache expira.

```tsx
import { cache, cacheSignal } from 'react'

const dedupedFetch = cache(async (url: string) => {
  const res = await fetch(url, { signal: cacheSignal() })
  return res.json()
})
```

- Solo disponible en Server Components (RSC)
- El signal se activa cuando el render completa, aborta o falla
- En CryptoDuels: usar en `server-cache-react` + fetches de leaderboard/game configs

### Gotcha: useId prefix change (React 19.2)

El prefijo de `useId` cambio en 19.2 a `_r_` (antes `:r:` en 19.0, `«r»` en 19.1).

**Impacto**: snapshot tests con selectores CSS o texto que contengan el prefijo antiguo fallaran. Actualizar tras upgrade.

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
- **En CryptoDuels**: para datos de duelo, usar TanStack Query v5. `use()` es util para datos one-shot Server → Client: pasar `Promise` sin `await` desde el Server Component y leerla con `use()` en el Client, envuelta en `<Suspense>` + `<ErrorBoundary>`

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

### View Transitions API (React 19.2)

React 19.2 incluye soporte nativo para View Transitions. **CryptoDuels** lo usa para:
- Animacion lobby → matchmaking → duelo (mantiene contexto visual del oponente)
- Transiciones entre rondas de torneos (post-MVP)

```tsx
import { unstable_ViewTransition as ViewTransition } from 'react'

<ViewTransition name="duel-card">
  <DuelCard duel={duel} />
</ViewTransition>
```

Combinar con Framer Motion solo cuando necesitas physics (spring, drag). Para transiciones de ruta/layout, View Transitions es mas barato y trabaja con SSR.

**Combo `<Activity>` + `<ViewTransition>` + `startTransition`** — patron oficial React para show/hide con animacion y preservacion de estado. Envolver `<GameBoard>` en `<Activity mode={isVisible ? 'visible' : 'hidden'}>` y dentro `<ViewTransition enter="auto" exit="auto">`. Cambiar visibilidad siempre dentro de `startTransition` — es obligatorio para que ViewTransition capture el cambio.

### Mejoras de rendimiento React 19.2 (no son reglas, son contexto)

- **3.5x speedup en deserializacion de RSC payload** — flushes de Suspense mas rapidos
- Performance tracking integrado en Chrome DevTools (panel "React") — usar antes de optimizar manualmente
- Fast Refresh server components en Turbopack (16.2)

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

### Actions y formularios (React 19 — deposito/retiro en CryptoDuels)

`useFormState` esta **deprecado** en React 19 — usar `useActionState` en su lugar.

Los tres hooks que componen el patron moderno de formularios con Server Actions:

| Hook | Rol |
|------|-----|
| `useActionState` | Estado del action + pending + ultima respuesta del servidor |
| `useOptimistic` | UI optimista instantanea antes de confirmar en servidor |
| `useFormStatus` | Estado de submission leido desde componentes hijo del `<form>` |

```tsx
// Server Action (apps/web/src/vault/actions/deposit.ts)
'use server'
export async function depositAction(prevState: State, formData: FormData) {
  const amount = formData.get('amount')
  // validar y ejecutar tx on-chain
  if (!amount) return { error: 'Importe requerido' }
  // ...
  return { success: true }
}

// Client Component (apps/web/src/vault/deposit-form.tsx)
'use client'
import { useActionState, useOptimistic } from 'react'
import { depositAction } from '../actions/deposit'

export function DepositForm() {
  const [state, action, isPending] = useActionState(depositAction, null)
  return (
    <form action={action}>
      <input name="amount" disabled={isPending} />
      {state?.error && <p role="alert">{state.error}</p>}
      <SubmitButton /> {/* useFormStatus dentro */}
    </form>
  )
}

// SubmitButton — usa useFormStatus para leer pending del form padre
import { useFormStatus } from 'react-dom'
function SubmitButton() {
  const { pending } = useFormStatus()
  return <button disabled={pending}>{pending ? 'Procesando…' : 'Depositar'}</button>
}
```

**Reglas criticas**:
- `useFormStatus` solo funciona dentro de un componente hijo del `<form>` — NO en el mismo componente que tiene el `<form>`
- Para Server Functions fuera de forms (ej. llamada desde click), envolver en `startTransition`
- `useActionState` es tambien la API para errores conocidos de validacion — devolver el error como parte del state, no lanzar excepciones
- `useOptimistic` combina con `useActionState` para feedback inmediato (ej. mostrar balance optimista mientras la tx se confirma)

### Next.js 16: proxy.ts (reemplaza middleware.ts)

Desde Next.js 16, `middleware.ts` es `proxy.ts`. El nombre refleja mejor su proposito: interceptar y redirigir peticiones HTTP.

```
# Codemod oficial para migrar
npx @next/codemod upgrade major
```

**Diferencias criticas vs middleware anterior**:
- Runtime: **Node.js** (no Edge). Edge runtime NO esta soportado en proxy.
- Funcion exportada: `export function proxy(request)` (antes `middleware`)
- Config flag: `skipProxyUrlNormalize` (antes `skipMiddlewareUrlNormalize`)
- `middleware.ts` sigue funcionando pero esta **deprecated**

**CryptoDuels**: usar `proxy.ts` para redirecciones de auth (SIWE) y cabeceras de seguridad. NO para logica de autorizacion compleja ni llamadas a la base de datos — eso va en Server Actions o API routes.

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

### Seguridad: cadena de CVEs React RSC (dic 2025 — mayo 2026)

> **IMPORTANTE**: Vercel confirmó en mayo 2026 que estos CVEs **no pueden bloquearse a nivel WAF**. El único fix completo es hacer upgrade.
> CryptoDuels usa React **19.2.6** + Next.js **16.2.6** — protegido contra toda la cadena.

| CVE | CVSS | Tipo | Afecta → Fix |
|-----|------|------|--------------|
| CVE-2025-55182 | 10.0 | RCE — deserializacion insegura en RSC Flight | 19.0–19.2.0 → 19.2.1 |
| CVE-2025-55183 | 5.3 | Source code exposure — Server Function devuelve codigo fuente | 19.0–19.2.0 → 19.2.1 |
| CVE-2025-55184 / 67779 | 7.5 | DoS — infinite loop en deserializacion de Server Actions | 19.0–19.2.2 → 19.2.3 |
| CVE-2026-23864 | 7.5 | DoS — fix incompleto del anterior; OOM / CPU spike | 19.0–19.2.3 → 19.2.4 |
| CVE-2026-23870 | Alto | DoS — 4a entrada en la cadena; CPU exhaustion en Server Functions | 19.0–19.2.5 → **19.2.6** |

**Notas clave**:
- CVE-2025-55182 tuvo explotacion activa (dic 2025): cloud credentials, XMRig, RATs
- El patron "fix incompleto" se repitio 3 veces — la cadena crecio desde RCE hasta DoS iterativos
- Si se usaron versiones < 19.2.1 en produccion: rotar secrets y auditar logs

**CVE critico para CryptoDuels — WebSocket upgrade SSRF (Next.js May 2026, High)**
- Afecta apps que manejan WebSocket upgrade requests — CryptoDuels worker usa WS en el mismo puerto HTTP
- Fix en **Next.js 16.2.6** (el upgrade ya cubre esto)
- Validar que el worker (apps/worker/) no proxy WebSocket upgrades sin sanitizar el destino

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
