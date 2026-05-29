---
name: vercel-composition-patterns
description:
  Patrones de composicion React que escalan. Usar al refactorizar componentes
  con proliferacion de boolean props, construir librerias de componentes
  flexibles, o disenar APIs reutilizables. Se activa en tareas con compound
  components, render props, context providers, arquitectura de componentes,
  o caching con 'use cache'. Incluye React 19 APIs y React Compiler.
license: MIT
metadata:
  author: vercel (adaptado para CryptoDuels)
  version: '2.3.0'
  react: '19.2.6'
  nextjs: '16.2.6'
  react-compiler: 'babel-plugin-react-compiler 1.0'
  tailwind: '4.2.4'
  ui: 'shadcn/ui'
  last-verified: '2026-05-29'
scope: frontend
auto_invoke:
  - "Use when relevant: Patrones de composicion React que escalan"
---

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
- React 19.2.6 + React Compiler activo (`babel-plugin-react-compiler 1.0`, estable)
- Next.js 16.2.6 (App Router, Server Components por defecto, Turbopack por defecto)
- Tailwind CSS v4.2.4 + shadcn/ui customizado
- NO usar `useMemo`/`useCallback` manualmente — el compiler optimiza
- `use()` en vez de `useContext()`, ref como prop regular (sin `forwardRef`)
- Server Components por defecto, `'use client'` solo cuando necesario
- `'use cache'` (Cache Components estable en Next.js 16) para caching opt-in
- `proxy.ts` reemplaza `middleware.ts` en Next.js 16 (middleware.ts deprecated)

## Cuando aplicar

Referir estas guias cuando:

- Refactorizando componentes con muchos boolean props
- Construyendo componentes reutilizables dentro de un dominio
- Disenando APIs de componentes flexibles (compound pattern)
- Revisando arquitectura de componentes
- Trabajando con compound components o context providers
- Componiendo Server Components y Client Components en Next.js 16
- Usando `'use cache'` para cachear componentes o funciones async
- Protegiendo modulos server-only contra importacion accidental en el cliente

## Categorias de reglas por prioridad

| Prioridad | Categoria | Impacto | Prefijo |
| --------- | ----------------------- | ------- | --------------- |
| 1 | Arquitectura de componentes | ALTO | `architecture-` |
| 2 | Gestion de estado | MEDIO | `state-` |
| 3 | Patrones de implementacion | MEDIO | `patterns-` |
| 4 | APIs de React 19 | ALTO | `react19-` |
| 5 | React Compiler | ALTO | `compiler-` |
| 6 | Server/Client composition | ALTO | `nextjs-` |
| 7 | Caching con `use cache` | ALTO | `nextjs-` |

## Referencia rapida

### 1. Arquitectura de componentes (ALTO)

- `architecture-avoid-boolean-props` — No agregar boolean props para personalizar
  comportamiento; usar composicion
- `architecture-compound-components` — Estructurar componentes complejos con
  contexto compartido. **Gotcha Next.js 16**: namespace exports (`export const
  Dialog = { Root, Trigger }`) rompen SSR — usar named exports siempre.

### 2. Gestion de estado (MEDIO)

- `state-decouple-implementation` — El provider es el unico que sabe como se
  gestiona el estado
- `state-context-interface` — Definir interfaz generica con state, actions, meta
  para inyeccion de dependencias
- `state-lift-state` — Mover estado a componentes provider para acceso entre
  siblings

### 3. Patrones de implementacion (MEDIO)

- `patterns-explicit-variants` — Crear variantes explicitas en vez de modos
  boolean
- `patterns-children-over-render-props` — Usar children para composicion en vez
  de props renderX

### 4. APIs de React 19 (ALTO)

- `react19-no-forwardref` — No usar `forwardRef`; usar `use()` en vez de
  `useContext()`. `use()` puede llamarse condicionalmente (inside `if`/loops).
  Syntax simplificada de Provider: `<Ctx value={...}>` sin `.Provider`.
  Tambien cubre `<Activity>` y `<ViewTransition>` (React 19.2, estable en
  Next.js 16): `<Activity mode="visible|hidden">` mantiene estado oculto sin
  desmontar; `<ViewTransition>` para animaciones de navegacion nativas.
- `react19-actions-composition` — Componer mutaciones con Actions
  (`<form action>`, `useActionState`, `useOptimistic`). Server Functions
  como props, sin endpoints manuales.
- **Promise hoisting** *(patron clave 2026)*: fetch en Server Component,
  pasar Promise SIN await al Client Component, desempaquetar con `use()` +
  `<Suspense>`. Promesas desde Server Component son estables entre re-renders;
  las creadas en Client Component se recrean en cada render. Ver detalles en
  `rules/react19-no-forwardref.md`.

### 5. React Compiler (ALTO)

- `compiler-no-manual-memoization` — NO usar `useMemo`/`useCallback`/`React.memo`
  manualmente. El React Compiler (babel-plugin-react-compiler) memoriza
  automaticamente. Usar `"use no memo"` como escape hatch temporal.

### 6. Server/Client composition (ALTO)

- `nextjs-server-client-boundary` — Server Components por defecto, `'use client'`
  solo para interactividad. Pasar Server Components como children de Client
  Components para composicion optima. Usar `server-only` package para guardar
  modulos sensibles. "Push clients down" — marcar solo componentes interactivos
  especificos, no secciones enteras.

### 7. Caching con `use cache` (ALTO) — Next.js 16 estable

- `nextjs-use-cache-composition` — `'use cache'` como directiva opt-in para
  cachear componentes/funciones async. Patterns clave:
  - `children`/slots se pasan a traves del cache (pass-through) sin afectar la cache key
  - Leer `cookies()`/`headers()` FUERA del scope cacheado y pasar como args
  - `cacheLife('hours'|'days'|'max')` para controlar TTL
  - `cacheTag('tag')` + `updateTag('tag')` en Server Actions para invalidacion
  - `React.cache` tiene scope aislado dentro de `use cache` — no compartir valores
  - **Reemplaza** `unstable_cache`. Habilitar con `cacheComponents: true` en `next.config.ts`
  - **`'use cache: remote'`** — variante para deploys multi-instancia (Railway/Vercel);
    externaliza la cache a Redis/KV via `cacheHandlers` en `next.config.ts`
  - **Edge Runtime**: `'use cache'` requiere Node.js runtime — NO funciona en Edge.
    Alternativa en Edge: `fetch()` con `cache` + `next.revalidate`

## Aplicacion en dominios CryptoDuels

Estos patrones se aplican directamente a los dominios del proyecto:

| Dominio | Ejemplo de composicion |
| ------- | ---------------------- |
| `games/` | Compound GameBoard con GameBoard.Header, GameBoard.Arena, GameBoard.Controls |
| `duels/` | DuelCard como Server Component, DuelActions como Client Component |
| `wallet/` | DepositForm con useActionState (pending + error), WalletProvider con state/actions/meta |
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
rules/react19-no-forwardref.md          ← cubre Activity + ViewTransition + Promise hoisting
rules/nextjs-use-cache-composition.md   ← use cache: remote + Edge Runtime limit (v2.3.0)
```

Cada archivo de regla contiene:
- Explicacion breve de por que importa
- Ejemplo incorrecto con explicacion
- Ejemplo correcto con explicacion
- Contexto adicional y referencias

## Documento compilado completo

Para la guia completa con todas las reglas expandidas: `AGENTS.md`
