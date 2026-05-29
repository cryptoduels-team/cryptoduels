# Rule mapping — react-doctor ↔ vercel-react-best-practices

Mapping rule-by-rule entre las reglas activas de `react-doctor@0.2.11` (CryptoDuels: Next.js 16 + React 19.2 + TanStack Query + React Compiler) y las reglas documentadas en `.claude/skills/vercel-react-best-practices/rules/`.

> **Namespace confirmed (0.2.11)**: react-doctor expone las reglas del compilador bajo el prefijo `react-hooks-js/*` en sus propios findings. El peer dep `eslint-plugin-react-hooks@^7` (confirmado v7 en 2026) usa namespace `react-hooks/*` en ESLint, pero react-doctor remapea y emite los findings como `react-hooks-js/*` en la salida CLI. Al suprimir con `// react-doctor-disable-next-line`, usar siempre el namespace `react-hooks-js/*` que aparece en el output del CLI.

**Cómo usar este archivo**: cuando react-doctor flagea una violación, busca la rule key en la columna izquierda. Si tiene equivalente en vercel-react-best-practices (columna derecha), lee ese archivo para la explicación detallada y código antes/después. Si no tiene equivalente, la regla es exclusiva de react-doctor — la documentación corta está en el output del propio `--explain`.

## State & Effects

| react-doctor | vercel-react-best-practices | Notas |
|--------------|------------------------------|-------|
| `effect-needs-cleanup` (error) | implícito en `advanced-event-handler-refs` | El SKILL.md de vercel muestra `return () => clearInterval(id)` como ejemplo canónico |
| `no-derived-state-effect` | `rerender-derived-state-no-effect` | Mapping exacto |
| `no-mirror-prop-effect` | `rerender-derived-state` (parcial) | react-doctor más específico (mirror = useState que duplica prop) |
| `no-fetch-in-effect` | `client-swr-dedup` | vercel orientado a TanStack Query/SWR |
| `no-cascading-set-state` | — | Sin equivalente. 3+ setState en un effect → `useReducer` |
| `no-effect-chain` | — | Múltiples effects encadenados por estado intermedio |
| `no-effect-event-handler` | `rerender-move-effect-to-event` | Mapping exacto |
| `no-event-trigger-state` | `rerender-move-effect-to-event` (parcial) | "useEffect simulando handler" |
| `no-effect-event-in-deps` (error) | — | useEffectEvent NO debe ir en deps array |
| `no-prop-callback-in-effect` | — | Lift state via callback anti-pattern → Provider |
| `no-derived-useState` | `rerender-derived-state` | Estado derivable de props sin almacenar |
| `no-direct-state-mutation` | — | `state.foo = x` o `array.push()` sobre useState |
| `no-set-state-in-render` | — | Solo unconditional top-level setState |
| `prefer-useReducer` | — | Sin equivalente directo (state-machine-patterns lo cubre tangencial) |
| `prefer-use-effect-event` | `advanced-use-latest` | React 19.2: `useEffectEvent` reemplaza `useLatest` |
| `prefer-use-sync-external-store` | — | Para integrar stores externos (zustand, redux) |
| `no-mutable-in-deps` (error) | `rerender-dependencies` | Mapping cercano |
| `rerender-lazy-state-init` | `rerender-lazy-state-init` | ✓ |
| `rerender-functional-setstate` | `rerender-functional-setstate` | ✓ |
| `rerender-dependencies` (error) | `rerender-dependencies` | ✓ |
| `rerender-state-only-in-handlers` | `rerender-use-ref-transient-values` (parcial) | useState→useRef si nunca rendered |
| `rerender-defer-reads-hook` | `rerender-defer-reads` | ✓ |
| `advanced-event-handler-refs` | `advanced-event-handler-refs` | ✓ exacto |

## Components & Architecture

| react-doctor | vercel-react-best-practices | Notas |
|--------------|------------------------------|-------|
| `no-nested-component-definition` (error) | `rerender-no-inline-components` | ✓ |
| `no-render-in-render` | `rerender-no-inline-components` (parcial) | Inline render functions vs nested components |
| `no-giant-component` | — | Heurística por LoC/JSX nesting |
| `no-many-boolean-props` | — | Discoverable a través de `vercel-composition-patterns` |
| `no-react19-deprecated-apis` | — | `useContext` → `use()`, `forwardRef` → ref prop |
| `no-render-prop-children` | — | Render-prop pattern flag |
| `no-legacy-class-lifecycles` (error) | — | Componentes class con `componentDidMount`, etc. |
| `no-legacy-context-api` (error) | — | `getChildContext` deprecated |
| `no-default-props` | — | `Component.defaultProps = {}` removed in React 19 |
| `no-react-dom-deprecated-apis` | — | `ReactDOM.render`, `findDOMNode` (since React 18) |
| `react-compiler-destructure-method` | — | Destructure `const { push } = useRouter()` para mejor memoización |
| `no-array-index-as-key` | — | Anti-pattern conocido |
| `no-polymorphic-children` | — | `Children.map`, `cloneElement` |
| `no-uncontrolled-input` | — | `<input value={…}>` sin `onChange`/`readOnly` |
| `no-prevent-default` | — | Heurística específica |

## Memo / React Compiler

| react-doctor | vercel-react-best-practices | Notas |
|--------------|------------------------------|-------|
| `no-usememo-simple-expression` | `rerender-simple-expression-in-memo` | Mapping exacto |
| `rerender-memo-with-default-value` | `rerender-memo-with-default-value` | ✓ |
| `rerender-memo-before-early-return` | — | Hooks rules adicional |
| `rerender-derived-state-from-hook` | — | Específico de hooks custom |
| `no-flush-sync` | — | `flushSync` rara vez necesario |

## Async / Server / Performance

| react-doctor | vercel-react-best-practices | Notas |
|--------------|------------------------------|-------|
| `async-parallel` | `async-parallel` | ✓ exacto (CRITICAL) |
| `async-defer-await` | `async-defer-await` | ✓ |
| `async-await-in-loop` | `async-defer-await` (parcial) | await secuencial en loop |
| `server-sequential-independent-await` | `async-parallel` (server context) | El usual sospechoso |
| `server-auth-actions` (error) | `server-auth-actions` | ✓ |
| `server-after-nonblocking` | `server-after-nonblocking` | ✓ |
| `server-no-mutable-module-state` (error) | `server-no-shared-module-state` | ✓ |
| `server-cache-with-object-literal` | `server-cache-react` (parcial) | `cache(() => fetch(url))` con objeto literal |
| `server-hoist-static-io` | `server-hoist-static-io` | ✓ |
| `server-dedup-props` | `server-dedup-props` | ✓ |
| `server-fetch-without-revalidate` | — | Next.js 16 `cacheLife` / `revalidateTag` |
| `client-passive-event-listeners` | `client-passive-event-listeners` | ✓ |
| `client-localstorage-no-version` | `client-localstorage-schema` | ✓ |

## Rendering

| react-doctor | vercel-react-best-practices | Notas |
|--------------|------------------------------|-------|
| `rendering-hoist-jsx` | `rendering-hoist-jsx` | ✓ |
| `rendering-hydration-mismatch-time` | `rendering-hydration-suppress-warning` | ✓ |
| `rendering-hydration-no-flicker` | `rendering-hydration-no-flicker` | ✓ |
| `rendering-script-defer-async` | `rendering-script-defer-async` | ✓ |
| `rendering-usetransition-loading` | `rendering-usetransition-loading` | ✓ |
| `rendering-animate-svg-wrapper` | `rendering-animate-svg-wrapper` | ✓ |
| `rendering-conditional-render` | `rendering-conditional-render` | ✓ |
| `rendering-svg-precision` | `rendering-svg-precision` | ✓ |

## JS perf

Todas con mapping ✓ exacto a vercel-react-best-practices `js-*`:

`js-flatmap-filter`, `js-combine-iterations`, `js-tosorted-immutable`, `js-hoist-regexp`, `js-cache-property-access`, `js-length-check-first`, `js-min-max-loop`, `js-set-map-lookups`, `js-batch-dom-css`, `js-index-maps`, `js-cache-storage`, `js-early-exit`.

Adicionales en react-doctor sin equivalente: `js-hoist-intl` (Intl.DateTimeFormat / NumberFormat hoisting).

## Bundle

| react-doctor | vercel-react-best-practices | Notas |
|--------------|------------------------------|-------|
| `no-barrel-import` | `bundle-barrel-imports` | ✓ |
| `no-dynamic-import-path` | `bundle-analyzable-paths` | ✓ |
| `prefer-dynamic-import` | `bundle-dynamic-imports` | ✓ |
| `no-undeferred-third-party` | `bundle-defer-third-party` | ✓ |
| `no-full-lodash-import` | `bundle-conditional` (parcial) | `import _ from 'lodash'` flag |
| `no-moment` | — | Use date-fns / Temporal |
| `use-lazy-motion` | — | Framer Motion `LazyMotion` import strategy |

## Animations / CSS

Mayoría sin equivalente en vercel skill:

- `no-layout-property-animation` (error) — animar `width`/`height` en lugar de `transform`
- `no-transition-all` — `transition: all` mata performance
- `no-global-css-variable-animation` (error) — animar CSS variables global causa style recalc
- `no-large-animated-blur`, `no-scale-from-zero`, `no-permanent-will-change`, `no-inline-bounce-easing`, `no-document-start-view-transition`, `no-z-index-9999`

## Design system (todas warn, sin equivalente en vercel skill)

`design-no-bold-heading`, `design-no-redundant-padding-axes`, `design-no-redundant-size-axes`, `design-no-space-on-flex-children`, `design-no-em-dash-in-jsx-text`, `design-no-three-period-ellipsis`, `design-no-default-tailwind-palette`, `design-no-vague-button-label`, `no-pure-black-background`, `no-gradient-text`, `no-dark-mode-glow`, `no-justified-text`, `no-tiny-text`, `no-wide-letter-spacing`, `no-gray-on-colored-background`, `no-side-tab-border`, `no-inline-exhaustive-style`, `no-disabled-zoom` (error), `no-outline-none`, `no-long-transition-duration`, `no-layout-transition-inline`.

Solapamiento parcial con `taste-skill`, `apple-experience`, `soft-skill` (sin formalizar como reglas).

## Security

| react-doctor | vercel-react-best-practices | Notas |
|--------------|------------------------------|-------|
| `no-eval` (error) | — | Cubierto por `security-hardening-app` |
| `no-secrets-in-client-code` | — | Cubierto por `secrets-management` |

## Naming / convention

| react-doctor | vercel-react-best-practices | Notas |
|--------------|------------------------------|-------|
| `no-generic-handler-names` | — | `handleClick` / `handleChange` muy genéricos |

## Next.js (16 rules — todas activas porque CryptoDuels detected as Next.js)

| react-doctor | next-best-practices skill | Notas |
|--------------|---------------------------|-------|
| `nextjs-no-img-element` | — | `<img>` → `next/image` |
| `nextjs-async-client-component` (error) | (parcial en SKILL.md) | Client components NO pueden ser async |
| `nextjs-no-a-element` | — | `<a>` interno → `next/link` |
| `nextjs-no-use-search-params-without-suspense` | next-best-practices SKILL.md:377-381 | ✓ DOCUMENTADO |
| `nextjs-no-client-fetch-for-server-data` | — | useEffect+fetch para data → server fetch |
| `nextjs-missing-metadata` | (parcial en SKILL.md) | `export const metadata` faltante |
| `nextjs-no-client-side-redirect` | — | `router.push()` en useEffect → `redirect()` |
| `nextjs-no-redirect-in-try-catch` | — | redirect() es throw, romper try/catch necesita unstable_rethrow |
| `nextjs-image-missing-sizes` | — | `<Image fill>` requiere `sizes` |
| `nextjs-no-native-script` | — | `<script>` → `next/script` |
| `nextjs-inline-script-missing-id` | — | inline script + nonce + id |
| `nextjs-no-font-link` | — | usar `next/font` |
| `nextjs-no-css-link` | — | usar import CSS no `<link>` |
| `nextjs-no-polyfill-script` | — | Next.js ya inyecta polyfills |
| `nextjs-no-head-import` (error) | — | `next/head` (Pages Router) → metadata API (App Router) |
| `nextjs-no-side-effect-in-get-handler` (error) | — | side effects en GET handler de route |

## TanStack Query (6 rules — activas porque hasTanStackQuery)

| react-doctor | tanstack-query skill | Notas |
|--------------|----------------------|-------|
| `query-stable-query-client` | (parcial) | QueryClient debe ser estable, no recrear |
| `query-no-rest-destructuring` | — | `const { data, ...rest } = useQuery(...)` |
| `query-no-void-query-fn` | — | queryFn debe retornar valor (no void) |
| `query-no-query-in-effect` | — | useEffect+useQuery anti-pattern |
| `query-mutation-missing-invalidation` | (parcial) | useMutation onSuccess debe invalidar |
| `query-no-usequery-for-mutation` | — | useQuery con queryFn que muta = bug |

## React Compiler (reglas de eslint-plugin-react-hooks v7)

Plugin namespace en react-doctor CLI findings: `react-hooks-js/*`
Plugin namespace en ESLint directo: `react-hooks/*`

Reglas confirmadas en v7 (2026-05-29):

| react-hooks-js/* (CLI) | Severidad v7 | Descripción |
|------------------------|--------------|-------------|
| `set-state-in-render` | error | setState incondicional durante el render (causa loop) |
| `immutability` | error | Mutaciones in-place de props/state (`push`, `sort`, `splice`, asignaciones directas) |
| `refs` | error | Leer/escribir `ref.current` durante el render |
| `purity` | error | Funciones impuras en render (`Math.random()`, `Date.now()`, etc.) |
| `hooks` / `rules-of-hooks` | error | Reglas fundamentales de Hooks |
| `set-state-in-effect` | error | `setState` síncrono dentro de un effect (fuerza re-render extra) |
| `globals` | error | Mutaciones de variables globales desde render/hooks |
| `error-boundaries` | error | try/catch envolviendo JSX o hook calls (los error boundaries no pueden interceptar errores en render de esta forma) |
| `preserve-manual-memoization` | error | El compilador no puede preservar la memoización manual existente — revisar dependencias |
| `unsupported-syntax` | warn | Sintaxis no soportada por el React Compiler |
| `static-components` | error | Componente recreado en cada render (debería ser estático) |
| `use-memo` | error | Uso incorrecto de useMemo |
| `void-use-memo` | — | useMemo sin valor de retorno |
| `incompatible-library` | warn | Librería incompatible con el compilador |
| `config` | error | Configuración incorrecta del compilador |
| `gating` | error | Feature flag / gating incorrecto del compilador |
| `todo` | — | Rule placeholder — no adoptar en config |

**Gotcha confirmado (v7.0.1, ene 2026)**: `preserve-manual-memoization` tiene un bug conocido (#35577) — falla falso-positivo con optional chaining (`obj?.id`) en arrays de dependencias porque infiere `obj` en lugar de `obj?.id`. Workaround: refactorizar `[obj?.id]` → `[id]` donde `const { id } = obj ?? {}`.

Todas alineadas con `vercel-composition-patterns/rules/compiler-no-manual-memoization.md`.

## Nuevas reglas v0.1.3–v0.2.1 (añadidas al mapping)

### State & Effects (nuevas en v0.2.0)

| react-doctor | vercel-react-best-practices | Notas |
|--------------|------------------------------|-------|
| `no-direct-state-mutation` (warn) | — | Asignaciones en-place y métodos mutantes (`push`, `pop`, `splice`, etc.) sobre valores `useState` |
| `no-set-state-in-render` (warn) | — | `setState` incondicional en top-level render (causa loop) |
| `no-uncontrolled-input` (warn) | — | `<input value={…}>` sin `onChange`/`readOnly`, o mezcla `value`/`defaultValue` |

### You Might Not Need An Effect (v0.1.5)

`eslint-plugin-react-you-might-not-need-an-effect` integrado — detecta patrones donde un `useEffect` puede eliminarse con estado derivado, manejadores de evento, o `useSyncExternalStore`. Mapping parcial con `rerender-derived-state-no-effect` en vercel-react-best-practices.

### Design system (añadidas en v0.2.0, ya en tabla anterior)

Las 8 reglas `design-*` documentadas en la sección "Design system" arriba son todas nuevas en v0.2.0. Todas `warn`, Tier 4.

## Tabla resumen (v0.2.11)

| Categoría | react-doctor rules | Mapped 1:1 | Sin equivalente |
|-----------|---------------------|-------------|------------------|
| State & Effects | 25 (+3) | 14 | 11 |
| Components / Architecture | 14 | 4 | 10 |
| Memo / Compiler | 5 | 2 | 3 |
| Async / Server | 13 | 8 | 5 |
| Rendering | 8 | 8 | 0 |
| JS perf | 13 | 12 | 1 |
| Bundle | 7 | 4 | 3 |
| Animations / CSS | 8 | 0 | 8 |
| Design system | 21 | 0 | 21 |
| Security | 2 | 0 | 2 |
| Naming | 1 | 0 | 1 |
| Next.js | 16 | 1 | 15 |
| TanStack Query | 6 | 0 | 6 |
| React Compiler (react-hooks-js) | 17 (+1 `gating`) | 1 (concepto general) | — |
| **TOTAL** | **~163** | **54 (~33%)** | **~86** |

**Conclusión**: ~33% de las reglas tienen equivalente directo en `vercel-react-best-practices`. El otro 67% son exclusivas de react-doctor (design-system, Next.js, animations, React Compiler hooks-js). Las dos herramientas siguen siendo **complementarias, no redundantes**.
