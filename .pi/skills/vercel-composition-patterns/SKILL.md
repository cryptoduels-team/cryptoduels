---
name: vercel-composition-patterns
description:
  Patrones de composicion React que escalan. Usar al refactorizar componentes
  con proliferacion de boolean props, construir librerias de componentes
  flexibles, o disenar APIs reutilizables. Se activa en tareas con compound
  components, render props, context providers, o arquitectura de componentes.
  Incluye React 19 APIs y React Compiler.
license: MIT
metadata:
  author: vercel (adaptado para CryptoDuels)
  version: '2.9.0'
  react: '19.3.1'
  nextjs: '16.4.5'
  react-compiler: 'babel-plugin-react-compiler 1.0'
  eslint-plugin-react-hooks: '7.1.1'
  tailwind: '4.2.4'
  ui: 'shadcn/ui'
  last-verified: '2026-11-16'
scope: frontend
auto_invoke:
  - "Use when relevant: Patrones de composicion React que escalan"
---

> Actualizado 2026-11-16: React 19.3.0 (2026-09-09) estabiliza `<ViewTransition>` y Fragment Refs, anade `addTransitionType()`, `browser()` de react-dom y soporte Trusted Types, y permite renderizar `<Context>` directamente desde un Server Component sin wrapper Provider. Next.js del repo: 16.4.5 (latest 16.4.6) [verified] https://react.dev/blog/2026/09/09/react-19-3 · https://github.com/vercel/next.js/releases/tag/v16.4.6

# Patrones de composicion React

Patrones de composicion para construir componentes React flexibles y
mantenibles. Evitar la proliferacion de boolean props usando compound
components, elevando estado, y componiendo internals. Estos patrones hacen
que los codebases sean mas faciles de trabajar a medida que escalan.

## Contexto CryptoDuels

Este proyecto usa **arquitectura domain-first** — los componentes viven dentro
de su dominio de negocio (`duels/`, `games/`, `wallet/`, `lobby/`, `auth/`),
NO en carpetas genericas `components/`. Cada dominio es autocontenido.

**Stack relevante:**
- React 19.3.0 + React Compiler activo (`babel-plugin-react-compiler`)
- Next.js 16.4.5 (App Router, Server Components por defecto)
- Tailwind CSS v4.2.4 + shadcn/ui customizado
- NO usar `useMemo`/`useCallback` manualmente — el compiler optimiza
- `useContext()` para lecturas INCONDICIONALES (canónico: `wallet/context/WalletContext.ts`); `use()` solo si el contexto se lee condicionalmente (dentro de un `if`/loop). React 19.3 añade un warning en DEV cuando `use` se usa mal dentro de un condicional (`#37104`): la lectura condicional sigue siendo legal, el warning marca el uso incorrecto
- Ref como prop regular (sin `forwardRef`); `<Fragment ref>` (Fragment Refs) cuando el grupo de nodos no tiene padre único
- Server Components por defecto, `'use client'` solo cuando necesario

## Cuando aplicar

Referir estas guias cuando:

- Refactorizando componentes con muchos boolean props
- Construyendo componentes reutilizables dentro de un dominio
- Disenando APIs de componentes flexibles (compound pattern)
- Revisando arquitectura de componentes
- Trabajando con compound components o context providers
- Componiendo Server Components y Client Components en Next.js 16

## Categorias de reglas por prioridad

| Prioridad | Categoria | Impacto | Prefijo |
| --------- | ----------------------- | ------- | --------------- |
| 1 | Arquitectura de componentes | ALTO | `architecture-` |
| 2 | Gestion de estado | MEDIO | `state-` |
| 3 | Patrones de implementacion | MEDIO | `patterns-` |
| 4 | APIs de React 19 | ALTO | `react19-` |
| 5 | React Compiler | ALTO | `compiler-` |
| 6 | Server/Client composition | ALTO | `nextjs-` |
| 7 | Profiling y Performance | MEDIO | `profiling-` |

## Referencia rapida

### 1. Arquitectura de componentes (ALTO)

- `architecture-avoid-boolean-props` — No agregar boolean props para personalizar
  comportamiento; usar composicion
- `architecture-compound-components` — Estructurar componentes complejos con
  contexto compartido. **Gotcha Next.js 16**: exports como namespace
  (`export const Dialog = { Root, Trigger }`) rompen SSR — usar named exports
  siempre.
- `architecture-generic-compound` — Para compound components con valores tipados,
  usar generics: `Select<string>` o `Select<"heads" | "tails">`. El provider
  infiere el tipo; los subcomponentes heredan las restricciones. **CryptoDuels**:
  `GameBoard<"coinflip" | "dice">` para games con tipos restringidos.

### 2. Gestion de estado (MEDIO)

- `state-decouple-implementation` — El provider es el unico que sabe como se
  gestiona el estado
- `state-context-interface` — Definir interfaz generica con state, actions, meta
  para inyeccion de dependencias
- `state-lift-state` - Mover estado a componentes provider para acceso entre
  siblings
- `state-context-splitting` - Cuando un contexto causa re-renders innecesarios,
  separar en `state` (lectura) y `dispatch` (acciones). Evita que consumidores
  de solo lectura se actualicen en cada accion.

### 3. Patrones de implementacion (MEDIO)

- `patterns-explicit-variants` — Crear variantes explicitas en vez de modos
  boolean
- `patterns-children-over-render-props` — Usar children para composicion en vez
  de props renderX

### 4. APIs de React 19 (ALTO)

- `react19-no-forwardref` — No usar `forwardRef`; ref como prop regular. Lectura de
  contexto: `useContext()` incondicional, `use()` solo para lectura condicional
  (inside `if`/loops). Syntax simplificada de Provider: `<Ctx value={...}>` sin `.Provider`.
- `react19-actions-composition` — Componer mutaciones con Actions
  (`<form action>`, `useActionState`, `useOptimistic`). Server Functions
  como props, sin endpoints manuales. **CryptoDuels**: DepositForm/WithdrawForm
  en `wallet/`, SIWE en `auth/`.
- `react19-activity` — `<Activity mode="visible|hidden">` estable para rendering
  priorizado de sibling branches con Suspense; usa `display: "none"` para
  ocultar, destruye Effects, preserva estado interno y DOM. Ideal para
  tabs/drawers que el usuario alterna rapidamente. **CryptoDuels**: Sidebar
  en lobby con estado preservado entre toggles.
  Patrones de composicion:
  - Tabbed interface: envolver cada panel/tab en su propia `<Activity>`.
    El usuario alterna tabs sin perder input en textareas ni estado de select.
  - Sidebar toggle: `<Activity mode={isShowing ? "visible" : "hidden"}>`.
    Preserva expand/collapse state, scroll position y focus.
  source: https://react.dev/reference/react/Activity
- `react19-viewtransition` — **ESTABLE desde 19.3.0** (ya no es experimental/Canary):
  importar de `react`, no el alias `unstable_ViewTransition`.
  `<ViewTransition>` para animaciones de navegacion nativas via Web Animations API.
  React coordina enter/exit/update/share automaticamente — no usar `startViewTransition`
  manualmente. Props: `enter`, `exit`, `update`, `share`, `default` (auto/none/className),
  eventos `onEnter`/`onExit`/`onUpdate`/`onShare` con Web Animations API.
  Solo anima updates dentro de un Transition (`startTransition`, reveal de `<Suspense>`,
  `useDeferredValue`): un setState urgente no dispara animacion. `addTransitionType('<tipo>')`
  dentro del `startTransition` permite mapear animaciones por causa (`enter={{next: 'from-right'}}`).
  Combinar con `<Activity>` para preservar estado durante animaciones.
  **CryptoDuels**: transiciones entre duelos/lobby; las animaciones de resultado de partida
  siguen en `motion` 14.8.0 (Framer Motion) — no duplicar el mismo movimiento con ambas APIs.
  source: https://react.dev/blog/2026/09/09/react-19-3 · https://react.dev/reference/react/ViewTransition
- `react19-browser` — `browser()` de `react-dom` (19.3+): `use(browser())` opta un
  componente fuera del server rendering. Suspende en SSR (se muestra el fallback del
  `<Suspense>` mas cercano) y no suspende en el cliente tras hidratar. Sustituye el hack
  `useState(mounted)` + `useEffect` y el `typeof window !== 'undefined'` en render.
  `use()` permite llamarlo tras un early return, asi que el componente solo suspende si
  no recibio un valor por props (`if (defaultValue) return ...`).
  **CryptoDuels**: UI que depende de APIs del browser o del wallet real (cadena activa,
  clipboard, `Intl` del dispositivo) dentro de un Server Component boundary.
  source: https://react.dev/blog/2026/09/09/react-19-3
- `react19-useeffectevent` — `useEffectEvent` separa handlers de UI del scope
  closure de `useEffect`. Envolver callbacks pasados a efectos (WS `onmessage`,
  event listeners, timeouts) para evitar re-creacion del efecto en cada render.
  **CryptoDuels**: `useWebSocket` usa `useEffectEvent` para el callback `onMessage`,
  permitiendo que el handler acceda a props del componente sin invalidar deps del
  `useEffect`.
  Patrón `useInterval`: envolver el callback de `setInterval` con `useEffectEvent`
  para evitar reset del timer cuando el callback cambia — el delay es la única dep.
  Caveats: solo se llama desde dentro de `useEffect` u otros Effect Events.
  Identity no estable (intencional) — incluir en deps del efecto causa re-run
  infinito. source: https://react.dev/reference/react/useEffectEvent
- `react19-useformstatus` — `useFormStatus()` lee el estado del form proximo a submit
  (`pending`, `data`, `method`, `action`). Alternativa a envolver cada submit
  en `useState(true)` manual. Composible con `useActionState` para mostrar
  estado de submit + loading en UI. **CryptoDuels**: SIWE login form muestra
  "Conectando..." via `pending` sin estado manual. **Gotcha**: `pending` es
  `true` DESPUES de `startTransition`, no antes — timing critico para UI.
  source: https://react.dev/reference/react/useFormStatus
- `react19-cachesignal` — `cacheSignal()` devuelve un `AbortSignal` que se aborta
  automaticamente cuando un Server Component se desmonta o el request lifecycle
  expira. Usar con `cache()` para fetch cancellation en Server Components.
  **CryptoDuels**: `createCancellableCache()` envuelve `cache()` + `cacheSignal()`
  para cancelacion automatica de fetches on-chain al navegar fuera del component.
  source: https://react.dev/reference/react/cacheSignal
- `react19-performance-tracks` — React DevTools Performance Tracks: entradas
  personalizadas en el Performance panel del browser que muestran eventos
  de React (renders, effects, hydration) junto a network/JS. Los componentes
  dentro de `<Profiler>` se marcan visualmente en las Component tracks.
  Disponible en dev y profiling builds. Para medir rendimiento de composicion
  a nivel de sub-arbol: envolver ramas criticas en `<Profiler id="..." onRender={...}>`.
  **CryptoDuels**: envolver `GameBoard` o `DuelTable` en Profiler para medir
  impacto de re-renders en composicion de compound components.
  source: https://react.dev/reference/dev-tools/react-performance-tracks
- **Cambio de comportamiento 19.3** — las Transitions renderizan de forma
  independiente; una Transition lenta ya no bloquea a las no relacionadas.
  Consecuencia practica: dos `startTransition` concurrentes pueden intercalar sus
  estados intermedios — si la UI asume orden (cola de matchmaking, fases de una
  animacion) hay que serializar con una sola Transition o con estado explicito,
  no confiar en el bloqueo implicito de versiones previas.
  source: https://react.dev/blog/2026/09/09/react-19-3

### 5. React Compiler (ALTO)

- `compiler-no-manual-memoization` — NO usar `useMemo`/`useCallback`/`React.memo`
  manualmente. El React Compiler (babel-plugin-react-compiler) memoriza
  automaticamente. Escapa hatch: `"use no memo"` (temporal).
- `compiler-conditional-memoization` — El Compiler memoriza incluso tras
  `return` conditionales. No hay que evitar early returns:

  ```tsx
  // ✅ El compiler memoriza `theme` incluso con early return
  export default function ThemeProvider(props) {
    if (!props.children) return null;
    const theme = mergeTheme(props.theme, use(ThemeContext));
    return <ThemeContext value={theme}>{props.children}</ThemeContext>;
  }
  ```

- `compiler-rules-of-react` — Seguir Rules of React: no mutar estado en render,
  no efectos secundarios en render. El compiler aplica lint rules via
  `eslint-plugin-react-hooks@latest` `recommended` preset (catch render loops,
  expensive effects, unsafe refs). Reemplazo de deprecated
  `eslint-plugin-react-compiler`. source: https://react.dev/blog/2025/10/07/react-compiler-1

### 6. Server/Client composition (ALTO)

- `nextjs-server-client-boundary` — Server Components por defecto, `'use client'`
  solo para interactividad. Pasar Server Components como children de Client
  Components para composicion optima.
- `nextjs-context-in-server-components` — React 19.3: un Server Component puede
  importar y renderizar un Context de un modulo `'use client'` **directamente**
  (`<UserContext value={currentUser}>{children}</UserContext>`), sin exportar un
  componente wrapper `UserProvider` que solo reenvia la prop. Sirve para contextos
  que existen unicamente para compartir datos del servidor con el arbol cliente.
  **CryptoDuels**: un `layout.tsx` que ya resolvio la sesion SIWE puede inyectar
  `WalletContext`/SessionContext sin un Provider intermedio. Los Server Components
  pueden renderizar el Context pero no crearlo: `createContext` sigue viviendo en
  un modulo `'use client'`.
  source: https://react.dev/blog/2026/09/09/react-19-3
- `nextjs-partial-prerendering` — Next.js 16 PPR: prerender static, resume
  dynamic. Pages mixtas (SSR + SSG) en la misma ruta. El router ajusta dinamicamente
  cada segment. **CryptoDuels**: landing page (SSG) + dashboard (SSR) en la misma
  rama sin boundary manual — PPR decide por segmento (Next.js 16.4.5).

## Aplicacion en dominios CryptoDuels

Estos patrones se aplican directamente a los dominios del proyecto:

| Dominio | Ejemplo de composicion |
| ------- | ---------------------- |
| `games/` | Compound GameBoard con GameBoard.Header, GameBoard.Arena, GameBoard.Controls |
| `duels/` | DuelCard como Server Component, DuelActions como Client Component |
| `wallet/` | DepositForm con useActionState (pending + error), WalletProvider con state/actions/meta + context splitting |
| `lobby/` | LobbyLayout compone Server Components (lista) + Client Components (filtros); useOptimistic para join instantaneo |
| `auth/` | SIWE form con useActionState (nonce → sign → verify) |

## Como usar

Leer archivos de reglas individuales para explicaciones detalladas y ejemplos:

```
rules/architecture-avoid-boolean-props.md
rules/state-context-interface.md
rules/compiler-no-manual-memoization.md
rules/nextjs-server-client-boundary.md
rules/react19-actions-composition.md
```

Cada archivo de regla contiene:
- Explicacion breve de por que importa
- Ejemplo incorrecto con explicacion
- Ejemplo correcto con explicacion
- Contexto adicional y referencias

## Documento compilado completo

Para la guia completa con todas las reglas expandidas: `AGENTS.md`