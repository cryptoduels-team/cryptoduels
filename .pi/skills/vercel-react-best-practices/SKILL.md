---
name: vercel-react-best-practices
description: Guia de optimizacion de rendimiento para React 19.3.1 y Next.js 16.4.x basada en las directrices de Vercel Engineering. Incluye React Compiler 1.0 (stable), Activity, useEffectEvent, cacheSignal, useOptimistic, PPR APIs, ensureStatic, React Performance Tracks, y las APIs estables de React 19.3 (ViewTransition, addTransitionType, Fragment Refs, browser(), Trusted Types, <Context> en RSC). Adaptada al stack de CryptoDuels (React Compiler, Tailwind v4, shadcn/ui, motion 14, GSAP).
license: MIT
metadata:
  author: vercel (adaptada para CryptoDuels)
  version: "2.13.0"
  updated: "2026-11-18"
  stack:
    react: "19.3.1"
    nextjs: "16.4.5 (pinned) — latest stable: 16.4.6"
    compiler: "babel-plugin-react-compiler 1.0 (estable)"
    tailwind: "4.2.4"
    ui: "shadcn/ui"
    animations: "motion 14.8.0 (game UI) + GSAP 3.15.1 (landing/scroll)"
scope: frontend
auto_invoke:
  - "Use when relevant: Guia de optimizacion de rendimiento para React 19.3.1 y Next.js 16.4.x basada en las directrices de Vercel Engineering"
---

> Actualizado 2026-11-18: React 19.3.1 (latest estable) y Next.js **16.4.6** (latest, 2026-11-09) [verified] https://registry.npmjs.org/react · https://registry.npmjs.org/next. CryptoDuels pone **16.4.5** (`apps/web/package.json`). Novedades estables de React 19.3 que esta guia ya cubre: `<ViewTransition>` + `addTransitionType()`, Fragment Refs, `browser()` de `react-dom`, Trusted Types y `<Context>` renderizable en Server Components [verified] https://react.dev/blog/2026/09/09/react-19-3. Advisories `GHSA-xqc2-xf4c-x3h3` (Critical RCE RSC) y `GHSA-h3gv-c5rc-p453` (High DoS Server Functions) parchean en **19.3.1** — el proyecto ya esta protegido [verified] https://github.com/react/react/security/advisories/GHSA-xqc2-xf4c-x3h3.

# Vercel React Best Practices (CryptoDuels)

Guia completa de optimizacion de rendimiento para React y Next.js, mantenida por Vercel y adaptada al stack de CryptoDuels. Contiene 69 reglas en 8 categorias, priorizadas por impacto para guiar refactoring automatizado y generacion de codigo.

## Stack de CryptoDuels

- **React 19.3.1** con React Compiler 1.0 (`babel-plugin-react-compiler`) — NO usar `useMemo`/`useCallback` manuales
- **Next.js 16.4.5** (pinned, latest stable **16.4.6**) App Router — Server Components por defecto, `'use client'` solo cuando necesario
- **Tailwind CSS v4.2.4** (pinned, sin `^`) + **shadcn/ui** customizado
- **`motion` 14.8.0** (sucesor de Framer Motion) para game UI (coin flip, dice, reveals)
- **GSAP 3.15.1** para landing page y scroll animations (useGSAP hook)
- **Turbopack** como bundler por defecto (dev y produccion)
- **`cacheComponents` OFF**: el CSP con nonce de `apps/web/proxy.ts` es incompatible con PPR (ver `references/rules.yaml`). Las APIs `use cache` / `cacheLife` / `cacheTag` se documentan aqui para la migracion futura, no estan activas — no escribir `'use cache'` asumiendo soporte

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
- `bundle-conditional-loading` - Cargar modulos grandes solo cuando se necesitan (ej: frames de animacion lazy-load). Para excluir un componente del SSR usa `use(browser())` (React 19.3), no `typeof window` (ver seccion dedicada)
- `bundle-analyzable-paths` - **NUEVA (Vercel oficial 2026-04)**: preferir paths estaticamente analizables (no `import(\`./games/${id}\`)`). Critico para output tracing en Vercel y para split correcto en Turbopack
- `bundle-dynamic-imports` - Usar next/dynamic para componentes pesados (chess board, game animations)
- `bundle-defer-third-party` - Cargar analytics/logging despues de hidratacion (error tracking, Vercel Analytics)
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

## Contexto CryptoDuels: React 19.3 y Next.js 16.3

### React Compiler (CRITICO para CryptoDuels)

El React Compiler (`babel-plugin-react-compiler` 1.0) esta activo en CryptoDuels:

- **NO usar** `useMemo`, `useCallback`, ni `React.memo` manualmente — el compiler los infiere
- El compiler estabiliza referencias de objetos automaticamente
- Seguir las Rules of React estrictamente: no mutacion de estado, no efectos en render
- El compiler genera memoizacion granular (por expresion, no por componente)
- **ESLint**: `eslint-plugin-react-hooks@7.1.1` incluye las reglas del compiler en el preset `recommended-latest`. Reglas clave: `purity` (flags impure code in render), `refs` (flags reading/writing refs during render, con validacion mejorada en 7.1.x), `set-state-in-effect` (flags setState inside effect, con deteccion mejorada en 7.1.x), `preserve-manual-memoization` (avisa cuando remover manual memoization cambiaria behavior), `component-hook-factories` (flags hooks que crean factories/closures de forma condicional — re-agregada en 7.1.1 tras ser removida accidentalmente en 7.1.0)
- **Escape hatch**: usar la directiva `"use no memo"` al inicio de un componente para excluirlo del compiler temporalmente (fix el problema subyacente y elimina la directiva despues)
- **Pinear version exacta en CI**: `--save-exact babel-plugin-react-compiler@1.0.0` si la cobertura de tests es baja

### Cuando manual memoization SI es necesaria

React Compiler maneja ~80% de casos automaticamente. Manual memoization sigue siendo necesaria para:

1. **Effect dependencies** — cuando un valor memoizado se usa especificamente para evitar que `useEffect` se re-ejecute repetidamente. El compiler no puede garantizar que su memoizacion sea estable entre versiones.

2. **Third-party hooks/libraries** — D3, AG Grid, TanStack Table comparan props por referencia, no por valor. El compiler es opaco para ti aqui.

3. **Profiled bottlenecks** — si has medido un cuello de botella especifico, `useMemo` da control preciso que las heuristicas del compiler no pueden igualar.

**Regla general**: para nuevo codigo, NO agregar memoizacion manual. Dejar que el compiler haga su trabajo. Para codigo existente, NO remover memoizacion sin testear primero.

### cacheSignal (React 19.2+)

Detecta cuando el lifetime de un `cache()` ha expirado. Util en CryptoDuels para invalidar cache de datos on-chain cuando un duelo termina o un jugador cambia de tier.

**Reglas**:
- Solo usar en Server Components
- El signal se aborta automaticamente cuando el lifecycle del render termina
- Util para cancelar requests de red costosos en RSCs que se desmontan

### useEffectEvent (React 19.2+)

Reemplaza el patron `useLatest` manual.

**Reglas**:
- Solo usar para logica "tipo evento" dentro de effects
- NO pasar useEffectEvent como props — rompe garantias
- El React Compiler excluye automaticamente funciones `useEffectEvent` de los dependency arrays

### use() API (React 19)

`use()` es una API (no un hook) que permite leer Promises y Context condicionalmente. Puede llamarse dentro de condicionales y loops.

**Reglas criticas**:
- **Preferir `use(Context)` sobre `useContext`** — misma funcionalidad, mas flexible
- **Las Promises deben crearse fuera del render** — crear en Server Component o cacheadas en modulo
- **Siempre envolver con `<Suspense>` + ErrorBoundary** (ErrorBoundary envuelve Suspense)
- **NO llamar dentro de `try/catch`** — usar ErrorBoundary para errores de Promise
- **En Server Components**, preferir `async/await` sobre `use()` — `use()` es para Client Components con Promises del servidor

### Activity (React 19.2+)

Componente para preservar estado/DOM de UI oculta.

Aplicaciones en CryptoDuels:
- Tabs de juego (preservar estado del tablero al cambiar de tab)
- Modales de deposito/retiro (preservar formulario al cerrar/abrir)
- Sidebar del lobby (preservar scroll position)

Nuevas APIs en 19.2:
- `Activity.pre()` — pre-renderiza contenido oculto para navegacion rapida
- `startTransition` obligatorio para que `<ViewTransition>` capture cambios de visibilidad

### View Transitions (React 19.3, estable)

`<ViewTransition>` dejo de ser experimental en React 19.3: se importa de `react` (ya no `unstable_ViewTransition`) [verified] https://react.dev/blog/2026/09/09/react-19-3.

- Solo funciona en DOM; anima `enter`, `exit`, `update` y `share` (un `<ViewTransition>` con `name` que se desmonta en un sitio y monta en otro).
- La animacion se dispara dentro de una Transition: envolver el cambio de estado en `startTransition`.
- Personalizacion: View Transition Class (CSS) via `enter` / `exit` / `update` / `share`, o imperativo con `onEnter` / `onExit` / `onShare` / `onUpdate`.
- `addTransitionType('next' | 'previous' | ...)` junto al `startTransition` etiqueta la causa, y luego se mapea por clase: `enter={{ next: 'from-right', previous: 'from-left' }}`.

Aplicacion en CryptoDuels (todavia no implementado: 0 usos en `apps/web`):
- Cambio de fase del duelo (waiting → playing → resolved) con `addTransitionType('resolve')` para distinguir victoria de derrota.
- Transiciones lobby → sala de duelo; el `share` sirve para el avatar del jugador que se mueve al panel de resultado.
- No reemplaza a `motion` para animaciones de game UI: `<ViewTransition>` anima *cambios de arbol*, no coreografia de frames. Sigue siendo `motion` para coin flip / dice / reveals.

El flag `viewTransition` que elimino Next de `next.config.mjs` (commit 82844866, 2026-09-21) era la integracion de Next, no la API de React: `<ViewTransition>` es un componente de React y no requiere flag.

### browser() (React 19.3, estable)

`use(browser())` de `react-dom` marca un subtree como browser-only sin `typeof window` y sin `useState`+`useEffect` de montaje [verified] https://react.dev/blog/2026/09/09/react-19-3.

- En el servidor suspende (se sirve el fallback del `<Suspense>` mas cercano); en el cliente no suspende nunca.
- Se puede llamar condicionalmente o tras un early return — a diferencia de otros hooks.

```tsx
'use client';
import { use } from 'react';
import { browser } from 'react-dom';

function WalletBalance() {
  use(browser()); // no suspende en cliente, solo en SSR
  return <span>{readLocalWallet()}</span>;
}
```

El componente debe ser cliente (`'use client'`) para renderizar en SSR y hidratar; el `<Suspense>` que lo envuelve lo pone el padre.

Aplicacion en CryptoDuels: `apps/web` tiene 9 archivos con `typeof window !== 'undefined'`. Los que montan UI dependiente de `localStorage` / `window.ethereum` / `Intl` del dispositivo (balance del wallet, zona horaria del historial de duelos, tema persistido) son candidatos a `use(browser())`, siempre dentro de un `<Suspense>`. Regla: sigue siendo valido `typeof window` en modulos que no renderizan React (utils, adapters, guards); `browser()` solo aplica a componentes y hooks.

### Trusted Types (React 19.3)

React 19.3 deja de coercionar (`'' + value`) los valores que llegan a sinks DOM: pasa `TrustedHTML` / `TrustedScript` / `TrustedScriptURL` intactos, asi que las policies de Trusted Types funcionan cuando el sitio declara `Content-Security-Policy: require-trusted-types-for 'script'` [verified] https://react.dev/blog/2026/09/09/react-19-3.

CryptoDuels ya declara esas directivas en el CSP de `apps/web/proxy.ts`; antes de 19.3 React podia romper la policy al convertir el objeto a string. No requiere cambios de codigo: es la razon por la que `dangerouslySetInnerHTML` con `TrustedHTML` ahora valida en vez de fallar.

### <Context> renderizable en Server Components (React 19.3)

Un Server Component no puede *crear* Context, pero desde 19.3 puede *renderizarlo* importandolo de un modulo `'use client'`, sin el wrapper `XProvider` de un solo prop [verified] https://react.dev/blog/2026/09/09/react-19-3:

```tsx
// wallet-context.tsx
'use client';
export const WalletContext = createContext<WalletState | null>(null);

// app/layout.tsx (Server Component)
<WalletContext value={walletState}>{children}</WalletContext>
```

Aplicacion en CryptoDuels: elimina providers de paso que solo reenvian un prop desde el layout (tema, locale, sesion SIWE ya verificada). No aplica a contexts con `useState`/acciones dentro: esos siguen necesitando su provider cliente.

### useOptimistic + useFormStatus (React 19.2+ estables)

Para optimistic UI en Server Actions sin `useEffect` hacks:

- `useOptimistic` — muestra estado optimista mientras Server Action procesa
- `useFormStatus` — estado `pending` del ultimo submit del formulario padre
- Ambos estables en React 19.2+

### Next.js 16.2: Error boundaries granulares

`unstable_catchError` alternativas a `error.js` con control component-level. CryptoDuels lo usa en: panel de duelo activo, formularios de deposito/retiro, leaderboard.

---

## Notas de version

### Next.js 16.4.x (Oct-Nov 2026)

- **16.4.6** (2026-11-09, latest stable): patch release - mismo modelo PPR, no breaking changes [verified] https://registry.npmjs.org/next
- **16.4.5** (CryptoDuels pinned, `apps/web/package.json` + `eslint-config-next` + `@next/bundle-analyzer`): incluye todos los fixes de seguridad de 16.4.1
- **16.4.3/16.4.4** (Nov 2026): patches incrementales; `ensureStatic` estable desde 16.4.0
- **16.4.2** (Oct 2026): viewTransition flag eliminado de next.config.mjs (commit 82844866)
- **16.4.1** (Oct 2026): critical security fixes (ver CVEs abajo)
### React 19.3.1 (Oct 2026) — Ultima version estable

- Patch release — mismo modelo `cacheComponents` PPR, no breaking changes vs 19.3.0
- Incluye todos los fixes de 19.3.0

### React 19.3.0 (Sep 2026)

- **RSC decoding performance improvement** — [PR #37087](https://github.com/facebook/react/pull/37087): 3.5x speedup en deserializacion de RSC payload. Flushes de Suspense mas rapidos. Batched Suspense boundaries for SSR — React agrupa reveals para revelar mas contenido junto. Performance tracking integrado en Chrome DevTools (panel "React") con Performance Tracks para scheduler, components, y render phases. **CryptoDuels**: beneficia los Server Components en App Router — RSC stream parsing mas rapido, mejor TTFB en SSR. No breaking.
- **APIs estables en 19.3.0** (detalle en la seccion "Contexto CryptoDuels"): `<ViewTransition>` + `addTransitionType()`, Fragment Refs (`<Fragment ref>` → `FragmentInstance`), `browser()` de `react-dom`, Trusted Types, `<Context>` en RSC [verified] https://react.dev/blog/2026/09/09/react-19-3
- **Cambios de comportamiento 19.3.0** (no rompen el render, si el codigo que asume lo anterior) [verified] https://react.dev/blog/2026/09/09/react-19-3:
  - Las Transitions se renderizan de forma independiente: una Transition lenta ya no bloquea a las no relacionadas ([#37290](https://github.com/react/react/pull/37290)). Afecta a `startTransition` de matchmaking: menos acoplamiento, mismo codigo.
  - Strict Mode ejecuta el doble los Effects durante la hidratacion, igual que en roots client-only ([#35961](https://github.com/react/react/pull/35961)). Los tests con `createRoot`/`hydrateRoot` en StrictMode pueden ver doble suscripcion WS.
  - Warning en DEV cuando `use` se usa incorrectamente en un condicional ([#37104](https://github.com/react/react/pull/37104)).
  - Mensajes de `useActionState` renombran "form state" → "action state" ([#35790](https://github.com/react/react/pull/35790)): rompe asserts de texto, no codigo.
- **Bug fixes 19.3.0 relevantes para CryptoDuels** [verified] https://react.dev/blog/2026/09/09/react-19-3:
  - Falso positivo de hydration mismatch en el atributo `nonce` ([#37030](https://github.com/react/react/pull/37030)) — directo para el CSP nonce de `proxy.ts`.
  - `useSyncExternalStore` ya no pierde mutaciones ocurridas mientras un arbol `<Activity>` estaba oculto ([#36947](https://github.com/react/react/pull/36947)) — aplica al store del cliente WS.
  - `useEffectEvent` lee los valores mas recientes en componentes `forwardRef` y `memo` ([#34831](https://github.com/react/react/pull/34831)).
  - `fetchPriority` para module resources ([#36835](https://github.com/react/react/pull/36835)) — refuerza la regla `rendering-resource-hints`.
  - Updates de `resize` se agrupan hasta el siguiente frame ([#35117](https://github.com/react/react/pull/35117)) — tableros y canvas en movil.
  - Nuevos eventos `onFullscreenChange` / `onFullscreenError` ([#34621](https://github.com/react/react/pull/34621)) — modo pantalla completa del duelo.
  - `<Activity>` soportado en Flight ([#34697](https://github.com/react/react/pull/34697)).
- `useId` prefix cambiado de `:r:` → `_r_` (19.2+) — breaking si tienes tests que dependen del prefix
- **Web Streams SSR para Node.js**: `renderToReadableStream` y `prerender` disponibles para Node (no solo browser)
- **Bug fix 19.2.7** (Jun 1): missing `FormData` entries en Server Actions (regresion en 19.2.6) — [PR #36566](https://github.com/facebook/react/pull/36566)
- **Bug fix 19.2.6** (May 6): type hardening y performance improvements en RSC — [PR #36425](https://github.com/facebook/react/pull/36425)
- **Bug fix 19.2.5** (Mar 18): cycle protections adicionales en RSC — [PR #36236](https://github.com/facebook/react/pull/36236)
- **Bug fix 19.2.4** (Jan 26): DoS mitigations en Server Actions y hardening de RSC — [PR #35632](https://github.com/facebook/react/pull/35632) | CVE-2026-23864
- **Bug fix 19.2.2** (Dec 11): patch a Promise cycles y toString en Server Functions — [PR #35289](https://github.com/facebook/react/pull/35289)
- **Bug fix 19.2.1** (Dec 3): RSC fixes a Server Actions (CVE-2025-55182) — [PR #35277](https://github.com/facebook/react/pull/35277)
- **Bug fix 19.2.0**: `useDeferredValue` initial value bug fix — [PR #34376](https://github.com/facebook/react/pull/34376)
- **Bug fix 19.2.0**: crash fix al submit forms con Client Actions — [PR #33055](https://github.com/facebook/react/pull/33055)
- **Bug fix 19.2.10+**: FormEvent → SubmitEvent deprecation (futuro) — FormEvent heredaba de Event, no de SubmitEvent. Actualizar handlers de formulario para usar SubmitEvent cuando se necesite. Marcar como future-only, no cambiar comportamiento actual.

### React Compiler 1.0 (estable)

- Purity, refs, set-state-in-effect, preserve-manual-memoization, component-hook-factories rules en `eslint-plugin-react-hooks@7.1.1`
- "use no memo" como escape hatch para excluir un componente del compiler temporalmente
- 7.1.x: validacion mejorada en `refs` y `set-state-in-effect` (detecta mas patrones problematicos), `component-hook-factories` re-agregada tras remocion accidental en 7.1.0

### Next.js 16.4.x

- **Cached Navigations** (16.2): cachea estatico+dinamico por separado en navegaciones — require `cacheComponents`
- **`experimental.prefetchInlining`** (16.2): bundlea segment data en una sola response (menos requests, costa duplicar layouts compartidos — evaluar trade-off)
- Turbopack es bundler por defecto — `next dev` ~400% mas rapido vs 16.1, ~50% mejor renderizado
- PPR con `use cache`, `cacheLife`, `cacheTag` — Suspense obligatorio alrededor de contenido dinamico
- **16.4.1**: critical security fixes (ver CVEs abajo)

### Next.js 16.3.x

- **Cached Navigations** (16.2): cachea estatico+dinamico por separado en navegaciones — require `cacheComponents`
- **`experimental.prefetchInlining`** (16.2): bundlea segment data en una sola response (menos requests, costa duplicar layouts compartidos — evaluar trade-off)
- Turbopack es bundler por defecto — `next dev` ~400% mas rapido vs 16.1, ~50% mejor renderizado
- PPR con `use cache`, `cacheLife`, `cacheTag` — Suspense obligatorio alrededor de contenido dinamico
- **16.3.1**: literal exports in 'use cache' (#97312), HMR dynamic imports from layouts (#97317), optimistic routing fix (#97325), headers() live view restore (#97311), back-before-hydration (#97321), Turbopack shared runtime fix (#96653)

### Partial Pre-rendering (PPR) APIs (React 19.2)

Usar para servir shell estatico desde CDN mientras contenido dinamico se resume despues:

- `prerender()` — pre-renderiza parte de la app
- `resume(postponed)` — reanuda un prerender a un stream
- `resumeAndPrerender(postponed)` — reanuda un prerender a HTML
- `resumeToPipeableStream(postponed)` — Node.js resume a pipeable stream
- `resumeAndPrerenderToNodeStream(postponed)` — Node.js resume a HTML

### ensureStatic (Next.js 16.4.x estable)

Garantiza que una ruta NO renderice contenido dinamico (request-time), reduciendo compute cost y asegurando que la pagina sirva 100% desde CDN.

**Valores**:
- `'navigation'` — la forma mas restrictiva: falla el build si algun contenido dinamico aparece en la ruta (navegacion completa). Ideal para landing page de CryptoDuels.
- `'prefetch'` — solo los links con `prefetch` explicito deberan fetchear contenido estatico.
- `'shell'` — solo contenido estatico en el primer descubrimiento de la ruta.

**Aplicacion en CryptoDuels**:
- `app/layout.tsx` (root layout) → `export const ensureStatic = 'navigation'` para forzar que toda la shell de la app sea estatica (header, footer, nav).
- `app/(landing)/page.tsx` → `export const ensureStatic = 'navigation'` para landing page 100% estatica (SEO + Zero compute).
- Pages con datos on-chain (lobby, duel screens) NO deben usar `ensureStatic` — necesitan contenido dinamico.

**Cuidado**: cualquier componente async/`use client` dentro de una ruta con `ensureStatic = 'navigation'` hara fallar el build. Es un guard, no un warning.

[verified] https://nextjs.org/docs/app/api-reference/file-conventions/route-segment-config/ensureStatic

### Reglas de bundle especificas CryptoDuels

| Componente | Estrategia |
|-----------|------------|
| Chess board (`react-chessboard`) | `next/dynamic` con SSR off |
| Framer Motion game animations | `next/dynamic` con SSR off |
| GSAP + ScrollTrigger | `next/dynamic` solo en landing |
| Error tracking | Defer post-hidratacion |
| Vercel Analytics + Speed Insights | Defer post-hidratacion |
| Wallet (Tanto Widget + Wagmi) | `next/dynamic` con SSR off |
| Chart/leaderboard components | `next/dynamic` con loading skeleton |

## Seguridad: CVEs activos

**CVE-2025-55182 "React2Shell" — RCE critico (CVSS 10.0)**
- Deserealizacion insegura en el protocolo Flight de React Server Components
- Afecta React 19.0.0–19.2.0. Fix en **19.0.1 / 19.1.2 / 19.2.1**
- CryptoDuels usa **React 19.3.1** — protegido
- Explotacion activa documentada (diciembre 2025): tunnelers, backdoors, crypto miners

**CVE-2025-55184 / CVE-2025-67779 — DoS Server Functions (CVSS 7.5)**
- HTTP requests crafteados a Server Functions causan infinite loop → CPU exhaustion
- Fix en **19.2.4+** (cryptoDuels protegido con 19.3.1)

**CVE-2025-55183 — Source Code Exposure (CVSS 5.3)**
- Server Functions con stringified arguments exponen codigo fuente
- Fix en **19.2.4+** (cryptoDuels protegido con 19.3.1)

**CVE-2026-23864 — DoS Server Functions (CVSS 7.5, Jan 2026)**
- DoS adicional en Server Functions, mitigado en **19.2.4+**
- Fix en [PR #35632](https://github.com/facebook/react/pull/35632)

**CVE-2026-23870 — RSC DoS (mayo 2026)**
- Atacantes no autenticados envian requests HTTP especialmente crafteados que causan CPU exhaustion durante deserializacion de Server Functions
- Afecta Next.js App Router con Server Functions expuestos
- Mitigacion: upgrade a Next.js 16.2.6+ (protegido) + WAF rules (Cloudflare Managed Ruleset activo por defecto)

**GHSA-xqc2-xf4c-x3h3 — Unauthenticated RCE en React Server Components (Critical)**
- Payloads crafteados contra frameworks que sirven RSC ejecutan codigo remoto (caso raro: responses que transportan multiples trees)
- Afecta React 19.0.0 → 19.3.0. Parcheado en **19.0.9 / 19.1.10 / 19.2.9 / 19.3.1**
- CryptoDuels usa **React 19.3.1** — protegido [verified] https://github.com/react/react/security/advisories/GHSA-xqc2-xf4c-x3h3

**GHSA-h3gv-c5rc-p453 — DoS en Server Functions (High)**
- HTTP requests crafteados a endpoints de Server Functions → out-of-memory / consumo excesivo
- Afecta React 19.0.0 → 19.3.0. Parcheado en **19.0.9 / 19.1.10 / 19.2.9 / 19.3.1**
- CryptoDuels protegido con **19.3.1** [verified] https://github.com/react/react/security/advisories/GHSA-h3gv-c5rc-p453

**CVE-2026-96889 — RCE via Image Optimization SVG (Oct 2026)** — [GHSA-2464-fhr4-w9xw](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw)
- Unauthenticated Remote Code Execution in Image Optimization API when SVG files are used
- Severity: **high**
- Afecta Next.js 16.0.0 → 16.4.0
- Fix en **16.4.1** (CryptoDuels protegido con 16.4.5)

**GHSA-673q-mjm6-r5xr — RCE in `use cache` typed arrays (Oct 2026)**
- Unauthenticated Remote Code Execution in `use cache` functions returning typed arrays
- Severity: **high**
- Afecta Next.js 16.0.0 → 16.4.0
- Fix en **16.4.1** (CryptoDuels protegido con 16.4.5)

**GHSA-p3m5-59mp-jv5r — DoS via Server Actions (Oct 2026)**
- Denial of Service in App Router using Server Actions
- Severity: **high**
- Afecta Next.js 16.0.0 → 16.4.0
- Fix en **16.4.1** (CryptoDuels protegido con 16.4.5)

## Version history

| Fecha | Version | Cambio | Fuentes |
|-------|---------|--------|---------|
| 2026-11-18 | 2.13.0 | React 19.3: ViewTransition/addTransitionType/Fragment Refs/browser()/Trusted Types/<Context> en RSC (+ changelog y bug fixes de 19.3.0), advisories 19.3.x, Next pinned 16.4.5, correction: cacheComponents OFF, motion 14.8.0 | [react.dev 19.3](https://react.dev/blog/2026/09/09/react-19-3), [advisory RCE](https://github.com/react/react/security/advisories/GHSA-xqc2-xf4c-x3h3), [advisory DoS](https://github.com/react/react/security/advisories/GHSA-h3gv-c5rc-p453), [npm registry](https://registry.npmjs.org/next), [apps/web/package.json](apps/web/package.json) |
| 2026-11-11 | 2.12.0 | Next.js 16.4.3 (pinned), latest 16.4.6, ensureStatic, Tailwind 4.3.5 delta (irrelevantes para CryptoDuels) | [pnpm-lock.yaml](pnpm-lock.yaml), [apps/web/package.json](apps/web/package.json), [npm registry](https://registry.npmjs.org/next), [Next.js blog](https://nextjs.org/blog/next-16-4) |
| 2026-10-21 | 2.11.0 | React 19.3.0 → 19.3.1, Next.js 16.3.8 → 16.4.2, CVE notes 16.4.1 | [pnpm-lock.yaml](pnpm-lock.yaml), [apps/web/package.json](apps/web/package.json) |
| 2026-10-05 | 2.10.1 | Next.js 16.3.5 → 16.3.8, Framer Motion 12 → 13.4.0 | [pnpm-lock.yaml](pnpm-lock.yaml), [apps/web/package.json](apps/web/package.json) |
| 2026-09-21 | 2.10.0 | Metadata sync, View Transitions eliminado | — |

## Como usar

Para la guia completa con todas las reglas expandidas y ejemplos detallados: `AGENTS.md` (documento compilado).

Para reglas individuales con ejemplos correctos/incorrectos: archivos en `rules/` + `references/rules.yaml` (reglas verificables por verify-skills).