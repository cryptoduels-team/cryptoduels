# Patrones de composicion React

**Version 2.9.0**
Vercel Engineering (adaptado para CryptoDuels)
Verificado: 2026-11-16

> **Nota:**
> Este documento es principalmente para agentes y LLMs al mantener,
> generar, o refactorizar codebases React usando composicion. Optimizado
> para automatizacion y consistencia en workflows asistidos por IA.

---

## Contexto CryptoDuels

- **Arquitectura domain-first**: componentes en `duels/`, `games/`, `wallet/`,
  `lobby/`, `auth/` -- NO en carpetas genericas `components/`
- **React 19.3.1** + **React Compiler** activo (`babel-plugin-react-compiler` 1.0)
- **Next.js 16.4.5** (App Router, Server Components por defecto)
- **Tailwind CSS v4.2.4** + **shadcn/ui** customizado
- NO `useMemo`/`useCallback` manual -- el compiler optimiza
- `useContext()` incondicional, `use()` condicional; ref como prop regular

---

## Tabla de contenidos

1. [Arquitectura de componentes](#1-arquitectura-de-componentes) -- **ALTO**
   - 1.1 Evitar proliferacion de boolean props
   - 1.2 Usar compound components
2. [Gestion de estado](#2-gestion-de-estado) -- **MEDIO**
   - 2.1 Desacoplar gestion de estado del UI
   - 2.2 Definir interfaces genericas de contexto
   - 2.3 Elevar estado a componentes provider
3. [Patrones de implementacion](#3-patrones-de-implementacion) -- **MEDIO**
   - 3.1 Crear variantes explicitas
   - 3.2 Preferir children sobre render props
4. [APIs de React 19](#4-apis-de-react-19) -- **ALTO**
   - 4.1 Cambios de API en React 19
   - 4.2 Composicion con Actions, useActionState y useOptimistic
   - 4.3 Activity stable
   - 4.4 useEffectEvent
   - 4.5 cacheSignal
5. [React Compiler](#5-react-compiler) -- **ALTO**
   - 5.1 No memoizacion manual
6. [Composicion Server/Client](#6-composicion-serverclient) -- **ALTO**
   - 6.1 Boundaries en Next.js 16

---

Ver los archivos de reglas individuales en `rules/` para ejemplos completos
con codigo incorrecto/correcto y explicaciones detalladas.

El contenido completo con todos los ejemplos de codigo esta distribuido en:
- `rules/architecture-avoid-boolean-props.md`
- `rules/architecture-compound-components.md`
- `rules/state-decouple-implementation.md`
- `rules/state-context-interface.md`
- `rules/state-lift-state.md`
- `rules/patterns-explicit-variants.md`
- `rules/patterns-children-over-render-props.md`
- `rules/react19-no-forwardref.md`
- `rules/react19-actions-composition.md` (NUEVO 2.1.0)
- `rules/compiler-no-manual-memoization.md`
- `rules/nextjs-server-client-boundary.md`

---

## Resumen de reglas

### 1. Arquitectura de componentes (ALTO)

**1.1 Evitar proliferacion de boolean props** -- CRITICO
No agregar boolean props para personalizar comportamiento. Cada boolean
duplica estados posibles. Usar composicion: variantes explicitas que
componen las piezas que necesitan.

**1.2 Usar compound components** -- ALTO
Estructurar componentes complejos con contexto compartido. Cada
subcomponente accede al estado via contexto, no props. Exportar como
objeto namespace: `Composer.Frame`, `Composer.Input`, `Composer.Submit`.

### 2. Gestion de estado (MEDIO)

**2.1 Desacoplar gestion de estado del UI** -- MEDIO
El provider es el unico que sabe como se gestiona el estado. Los
componentes UI consumen la interfaz de contexto -- no saben si el estado
viene de useState, Zustand, o sync con servidor.

**2.2 Definir interfaces genericas de contexto** -- ALTO
Interfaz generica con `state`, `actions`, y `meta`. Contrato que cualquier
provider puede implementar. Habilita inyeccion de dependencias.

**2.3 Elevar estado a componentes provider** -- ALTO
Mover estado a providers dedicados. Permite que siblings accedan y
modifiquen estado sin prop drilling. El boundary del provider importa,
no el nesting visual.

### 3. Patrones de implementacion (MEDIO)

**3.1 Crear variantes explicitas** -- MEDIO
`<ThreadComposer />` en vez de `<Composer isThread />`. Codigo
auto-documentado, sin condicionales ocultos.

**3.2 Preferir children sobre render props** -- MEDIO
Usar `children` para composicion. Render props solo cuando el padre
necesita proveer datos al hijo.

### 4. APIs de React 19 (ALTO)

**4.1 Cambios de API** -- ALTO
- `ref` es prop regular (sin `forwardRef`); `<Fragment ref>` (Fragment Refs, 19.3) para grupos de nodos sin padre unico
- Contexto: `useContext()` para lectura incondicional; `use()` solo para lectura condicional (19.3 anade warning DEV si `use` se usa mal en un condicional)

**4.2 Composicion con Actions** -- ALTO
Las Actions son la primitiva de composicion para mutaciones:
- `<form action={fn}>` para submission async sin onSubmit manual
- `useActionState(reducer, initial)` reemplaza el triple `useState(data) + useState(pending) + useState(error)`
- `useOptimistic(state, reducer)` muestra resultado antes del round-trip (dentro de `startTransition` o Action)
- Server Functions (`"use server"`) se pasan como props sin endpoint
- Encajan con compound components — el provider expone la action, los subcomponentes la consumen via context
- **CryptoDuels**: DepositForm/WithdrawForm en `wallet/`, JoinDuel optimistic en `lobby/`, SIWE en `auth/`
- **Gotcha**: mutaciones on-chain NO caben en Server Action — la Action orquesta la llamada al worker

**4.3 Activity y ViewTransition** -- ALTO
- `<Activity mode="visible|hidden">` estable para Suspense prioritization de sibling branches
- `<ViewTransition>` **estable desde 19.3.0** (ya no experimental) para animaciones de navegacion nativas; solo anima dentro de un Transition, y `addTransitionType()` mapea animaciones por causa
- Solo anima updates dentro de `startTransition`, reveal de `<Suspense>` o `useDeferredValue`
- **CryptoDuels**: transiciones de navegacion; las animaciones de resultado de partida siguen en `motion` 14.8.0
- source: https://react.dev/blog/2026/09/09/react-19-3

**4.3b browser()** -- MEDIO
- `use(browser())` (react-dom 19.3) opta un componente fuera del SSR: suspende en servidor, no en cliente
- Sustituye `useState(mounted)` + `useEffect` y `typeof window !== 'undefined'` en render
- source: https://react.dev/blog/2026/09/09/react-19-3

**4.4 useEffectEvent** -- ALTO *(React 19.2+)*
- `useEffectEvent` separa handlers de UI del scope closure de `useEffect`
- Usar para callbacks pasados a efectos: WS `onmessage`, event listeners, timeouts
- Evita re-creacion del efecto en cada render al cambiar las refs del handler
- **CryptoDuels**: `useWebSocket` envuelve `onMessage` con `useEffectEvent` para acceder a props sin invalidar deps del `useEffect`

**4.5 cacheSignal** -- ALTO
- `cacheSignal()` devuelve `AbortSignal` que se aborta al desmontar el RSC
- Usar con `cache()` para fetch cancellation en Server Components
- **CryptoDuels**: `createCancellableCache()` envuelve `cache()` + `cacheSignal()` para cancelacion automatica de fetches on-chain al navegar fuera del component

### 5. React Compiler (ALTO)

**5.1 No memoizacion manual** -- ALTO
Con `babel-plugin-react-compiler` activo:
- NO usar `useMemo`/`useCallback`/`React.memo`
- El compiler inserta memoizacion automatica en build time
- Escape hatch: `"use no memo"` (temporal)
- Seguir Rules of React: no mutar estado, no efectos en render
- Compiler-powered lint rules ahora ship en `eslint-plugin-react-hooks`
  recommended preset (catch render loops, expensive effects, unsafe refs)

### 6. Composicion Server/Client (ALTO)

**6.1 Boundaries en Next.js 16** -- ALTO
- Server Components por defecto, `'use client'` solo para interactividad
- Pasar Server Components como `children` de Client Components
- Context providers necesitan `'use client'` (API de cliente)
- Cada dominio (games/, wallet/, lobby/) decide sus propios boundaries
- shadcn/ui son Client Components (usan Radix/DOM)

**6.2 Context en RSC (19.3+)** -- ALTO
- Un Server Component puede importar y renderizar `<Ctx value={...}>` desde un modulo `'use client'`, sin wrapper Provider que solo reenvia la prop
- Los Server Components renderizan Context pero no lo crean: `createContext` vive en el modulo cliente
- Mantener el wrapper solo si aporta estado propio, efectos o composicion de varios contextos
- source: https://react.dev/blog/2026/09/09/react-19-3

---

## Aplicacion en dominios CryptoDuels

| Dominio | Ejemplo |
| ------- | ------- |
| games/ | Compound GameBoard con GameBoard.Header, GameBoard.Arena, GameBoard.Controls |
| duels/ | DuelCard (Server) + DuelActions (Client) |
| wallet/ | DepositForm con useActionState (USDC approve+deposit pending), WalletProvider con state/actions/meta |
| lobby/ | LobbyLayout compone Server Components (lista) + Client Components (filtros); useOptimistic para join |
| auth/ | SIWE form con useActionState (nonce → sign → verify) |

---

## Referencias

1. [react.dev](https://react.dev)
2. [React context](https://react.dev/learn/passing-data-deeply-with-context)
3. [React use()](https://react.dev/reference/react/use)
4. [React Compiler v1.0](https://react.dev/blog/2025/10/07/react-compiler-1)
5. [React Compiler introduction](https://react.dev/learn/react-compiler/introduction)
6. [React 19 Actions](https://react.dev/blog/2024/12/05/react-19#actions)
7. [useActionState](https://react.dev/reference/react/useActionState)
8. [useOptimistic](https://react.dev/reference/react/useOptimistic)
9. [Server Functions](https://react.dev/reference/rsc/server-functions)
10. [Next.js Server Components](https://nextjs.org/docs/app/building-your-application/rendering/server-components)
11. [Next.js Composition Patterns](https://nextjs.org/docs/app/building-your-application/rendering/composition-patterns)
12. [Vercel Academy: Compound Components with shadcn/ui](https://vercel.com/academy/shadcn-ui/compound-components-and-advanced-composition)
13. [Vercel: What's new in React 19](https://vercel.com/blog/whats-new-in-react-19)
14. [React 19.3](https://react.dev/blog/2026/09/09/react-19-3)
