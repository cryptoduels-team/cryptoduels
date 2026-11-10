---
name: tailwind-v4-shadcn
description: |
  Set up Tailwind v4 with shadcn/ui using @theme inline pattern and CSS variable architecture. Four-step pattern: CSS variables, Tailwind mapping, base styles, automatic dark mode. Prevents 10 documented errors including Turbopack CSS tree-shaking.

  Use when initializing React projects with Tailwind v4, or fixing colors not working, tw-animate-css errors, @theme inline dark mode conflicts, @apply breaking, v3 migration issues, Turbopack CSS stripping, custom CSS variables disappearing, style prop design tokens.
trigger: "cuando configures Tailwind v4, CSS variables, dark mode, o fixes de @theme inline"
scope: frontend
auto_invoke:
  - "inicializar Tailwind v4 + shadcn"
  - "arreglar colores/dark mode"
  - "migrar de Tailwind v3 a v4"
  - "resolver errores Turbopack CSS"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Actualizado 2026-11-10: `tailwindcss` **4.3.5** es el latest (2026-11-07); proyecto en 4.2.4 [verified] https://registry.npmjs.org/tailwindcss. 4.3.4 fija regresion de canonicalizacion de variantes que causaba compilation time 8s→17min [verified] https://github.com/tailwindlabs/tailwindcss/pull/20663. 4.3.5 fija: crash de color-mix() con un solo color, hang de `@tailwindcss/oxide-wasm32-wasi` en Node 24, regresion de variante [verified] https://github.com/tailwindlabs/tailwindcss/pull/20658 https://github.com/tailwindlabs/tailwindcss/pull/20667 https://github.com/tailwindlabs/tailwindcss/pull/20663. `start-*`/`end-*` deprecadas → `inset-s-*`/`inset-e-*` [verified] https://tailwindcss.com/blog/tailwindcss-v4-3. 4.3: `@container-size`, `scrollbar-*`, `zoom-*`, `tab-*`, `@variant` apilado, `--default(...)` en `--value(...)`, `@tailwindcss/turbopack` [verified] mismo enlace. Paletas nuevas en 4.2: `mauve`, `olive`, `mist`, `taupe` [verified] mismo enlace. shadcn/ui **4.23.0** [verified] https://github.com/shadcn-ui/ui/releases.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront. Only load when needed:
> - `references/architecture.md` — architecture decisions
> - `references/common-gotchas.md` — debugging errors 1-10
> - `references/turbopack-tree-shaking.md` — Turbopack CSS tree-shaking
> - `references/anti-patterns.md` — hardcoded colors, shadow conflicts, class ordering, cn()

# Tailwind v4 + shadcn/ui Production Stack

Versions: tailwindcss@4.x (tested 4.0.6…4.3.5) | tailwindcss@**4.3.5** latest (Nov 7 2026)
Adapter: `@tailwindcss/postcss@^4.3.x`. Bundler: `@tailwindcss/vite` (Vite, **`module`** export only since v4.1.14), `@tailwindcss/postcss` (Next.js), `@tailwindcss/webpack` (webpack, 2x+ faster 4.3).
shadcn/ui: `shadcn@4.23.0` · `@shadcn/react@0.3.1` (Questionnaire). **base-ui now default** (was Radix UI). React Aria support added in 4.13.1 ([#11208](https://github.com/shadcn-ui/ui/pull/11208)). 4.23.0 / @shadcn/react 0.3.1 (Nov 2026): latest stable ([npm](https://registry.npmjs.org/@shadcn%2Freact)). Verificado 2026-11-10.

> **CryptoDuels version mismatch (CRITICAL):** `tailwindcss` pinned a `4.2.4` en `apps/web/package.json` pero `@tailwindcss/postcss` usa `^4.3.x`. Deben alinearse — `tailwindcss` debe bump a `4.3.5` (pinned) para que el engine oxide sea consistente. El postcss adapter 4.3.x puede fallar si el core package es 4.2.x. Fix: `pnpm add tailwindcss@4.3.5` (pinned, no caret).

> **CryptoDuels shadcn cn package (4.23.0):** shadcn@4.23.0 mantiene `cn` package independiente y genera `export { cn } from "cn"` en `lib/utils` al inicializar. Los components del registry importan `cn` desde el paquete `cn` (no más `tailwind-merge`+`clsx` combinados). CryptoDuels debe `pnpm add cn@^0.2.4` y actualizar `lib/utils.ts` con el nuevo pattern.

---

## Quick Start

```bash
# Next.js
npm install tailwindcss @tailwindcss/postcss
npm install -D tw-animate-css
npx shadcn@latest init
rm tailwind.config.ts
```

```json
// components.json
{ "tailwind": { "config": "", "css": "src/index.css", "baseColor": "slate", "cssVariables": true } }
```

```js
// postcss.config.mjs
const config = { plugins: { "@tailwindcss/postcss": {} } };
export default config;
```

> **Vite**: usar `@tailwindcss/vite` en `vite.config.ts`. Ver `references/architecture.md`.

---

## Arquitectura de 4 Pasos (OBLIGATORIO)

1. **CSS vars en `:root`** — dos patrones (hsl() completo en :root O valores raw). NUNCA dentro de `@layer base`.
2. **`@theme inline`** mapea vars → utilidades. Patron B (raw values) usa `@theme` sin `inline` porque `hsl(var(...))` necesita preservarse.
3. **`@layer base`** — estilos base con `var(--background)` directo.
4. **Dark mode automatico** — `.dark` override en `:root`. Sin `dark:` variants necesarias.

> **Detalle**: `references/architecture.md` — patrones A/B, diagramas de flujo, mistakes comunes.

```tsx
<div className="bg-background text-foreground">
  {/* Auto-switch con .dark class en <html> */}
</div>
```

---

## Reglas Criticas

**SIEMPRE:**
1. Consistencia: hsl() completo en :root O valores raw + hsl() en @theme
2. `@theme` mapea TODAS las vars CSS a utilidades
3. `"tailwind.config": ""` en components.json
4. Eliminar `tailwind.config.ts`
5. `@tailwindcss/postcss` en Next.js, `@tailwindcss/vite` en Vite
6. Tokens semanticos (`bg-primary`) en vez de escalas raw (`bg-gray-100`)

**NUNCA:**
1. `:root`/`.dark` dentro de `@layer base`
2. `.dark { @theme { } }` — v4 no soporta @theme anidado
3. Double-wrap: hsl(hsl(var(...)))
4. `tailwind.config.ts` para tema
5. `@apply` con @layer base/components — usar `@utility`
6. `dark:` variants para colores semanticos
7. Escalas raw (`gray-*`) para colores con token semantico

---

## Errores Comunes y Soluciones

### 1. tw-animate-css → `tw-animate-css`

shadcn deprecó `tailwindcss-animate`.

```css
@import "tailwindcss";
@import "tw-animate-css";
```

> Última release **1.4.0** (2025-09-24) — verificado 2026-08-31 contra [npm](https://registry.npmjs.org/tw-animate-css) y [GitHub releases](https://github.com/Wombosvideo/tw-animate-css/releases). No existe v2.0.0 publicada.
> **v1.3.0**: introduce `animation-duration-*` como la forma recomendada; `duration-*` sigue soportado por compatibilidad con tailwindcss-animate. Breaking: `zoom-in-*`/`zoom-out-*` ahora aceptan `1/2` en vez de `[1/2]` ([v1.3.0](https://github.com/Wombosvideo/tw-animate-css/releases/tag/v1.3.0)).
> **v1.4.0 (BREAKING para usuarios de `prefix`)**: el soporte de prefix se mueve a export separado — `import "tw-animate-css"` (sin prefix) o `import "tw-animate-css/prefix"` ([v1.4.0](https://github.com/Wombosvideo/tw-animate-css/releases/tag/v1.4.0)). v1.3.8 está roto para `--spacing`: saltarlo. CryptoDuels usa `^1.2.0` sin prefix → sin cambio de código.

### 2. `bg-primary` no funciona → falta `@theme inline`

```css
@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-primary: var(--primary);
}
```

### 3. `@theme inline` rompe multi-tema

- `@theme { --color-X: var(--Y); }` → CSS var global, overridable en dark/multi-tema
- `@theme inline { --color-X: var(--Y); }` → valor inline, mutar la SOURCE
- CryptoDuels: `@theme inline` (toggle simple) — [discussion #18560](https://github.com/tailwindlabs/tailwindcss/discussions/18560)

### 4. `@apply` con @layer base → usar `@utility`

v4 no hijackea `@layer` nativo. Ver [references/common-gotchas.md](references/common-gotchas.md).

### 5. `py-[clamp(...)]` = 0px → Turbopack no genera arbitrary CSS functions

Usar `style={{ paddingBlock: 'clamp(...)' }}`.

### 6. Custom CSS vars vacias → Tree-shaking de Turbopack

Mapear via `@theme` o usar style prop.

---

## Referencia Rapida

| Sintoma | Fix |
|---------|-----|
| `bg-primary` no funciona | Agregar `@theme inline` |
| Colores blanco/negro | Usar `var(--color)` no `hsl(var(--color))` |
| Dark mode no cambia | ThemeProvider + `.dark` en `<html>` |
| Build falla | Eliminar `tailwind.config.ts` |
| Errores animacion | Instalar `tw-animate-css` |
| `py-[clamp(...)]` = 0px | Style prop con constante tipada |
| CSS vars vacias en `:root` | Mapear via `@theme` |
| `.class-name` eliminada | Style prop; Turbopack strips non-element selectors |
| Recursion depth (v4.2.x) | Mitigado en 4.3.x |
| Fatal panic + `nul` en Windows | `next dev --webpack` ([#90860](https://github.com/vercel/next.js/issues/90860)) |

Tabla completa 16 entradas: [references/common-gotchas.md](references/common-gotchas.md)

### Turbopack CSS Tree-Shaking (Dev Only)

Turbopack strips `.class-name` selectors, `:root` vars not in `@theme`. Fix: TS constants + `style` prop. [references/turbopack-tree-shaking.md](references/turbopack-tree-shaking.md)

---

## Novedades v4

### v4.1 (2025)

text-shadow, mask, colored drop-shadow. Bug: v4.1.18 `RangeError` con Turbopack ([#88443](https://github.com/vercel/next.js/discussions/88443)) — fix: 4.2.1+.

#### v4.1.x Deprecaciones (CRITICO)

- **`break-words`** → **`wrap-break-word`** (deprecated `break-words` en v4.1.15, [v4.1.15 release](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.1.15))
- **`sr-only`**: deprecated `clip` → **`clip-path`** (v4.1.13, [v4.1.13 release](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.1.13))
- **`@tailwindcss/vite`**: discard `default` export → usar **`module`** export (v4.1.14, [v4.1.14 release](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.1.14))

#### v4.3.x Mejoras

- **CSS nesting** soportado sin Lightning CSS (v4.3.3, [CSS nesting PR](https://github.com/tailwindlabs/tailwindcss/pull/20124))
- **Hex canonicalization** case-insensitive `bg-[#fff]` → `bg-white` (v4.3.3, [PR #20298](https://github.com/tailwindlabs/tailwindcss/pull/20298))
- **`@utility` con parámetros `--value()` / `--modifier()`** (v4.3, **breaking**): toda `@utility` funcional (que acepte valores custom como `tw-rotate-[45deg]`) debe declarar `--value(…)` y/o `--modifier(…)` en el cuerpo. Sin esto, el parser de Oxide rechaza el `@utility` ([PR #20005](https://github.com/tailwindlabs/tailwindcss/pull/20005)). Ejemplo:
  ```css
  /* v4.2 — OK, sin aceptar valores custom */
  @utility tw-rotate {
    --tw-rotate: 45deg;
    transform: rotate(var(--tw-rotate));
  }
  /* v4.3+ — REQUIRED si acepta valores custom */
  @utility tw-rotate {
    --value(--val, <length>);
    --tw-rotate: var(--val);
    transform: rotate(var(--tw-rotate));
  }
  ```
  CryptoDuels: rara vez se necesita `@utility` custom con parámetros (los tokens semanticos + `@theme` cubren el 99% de casos).

### v4.2 → v4.2.4 (Feb–Apr 2026)

- `@tailwindcss/webpack` — 2x+ más rápido
- Nuevas paletas: `mauve`, `olive`, `mist`, `taupe`
- Logical properties: `pbs-*`, `mbs-*`, `inline-*`, `inset-bs-*`
- `font-features-*`, `aspect-*` multiples, `start-*`/`end-*` → `inset-s-*`/`inset-e-*`
- v4.2.4: Vite alias fix ([#19947](https://github.com/tailwindlabs/tailwindcss/pull/19947))
- **Bug v4.2.x**: recursion depth error con Turbopack ([#19726](https://github.com/tailwindlabs/tailwindcss/issues/19726)) — mitigado en 4.3.x

> CryptoDuels: 4.3.1 en PR #395 (May 15 2026).

### v4.3 (May 8 2026)

- **`scrollbar-*`**: `scrollbar-thin`, `scrollbar-thumb-*`, `scrollbar-track-*`, `scrollbar-auto`, `scrollbar-none` — estiliza la scrollbar nativa ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`@container-size`**: container queries que responden a la altura del contenedor (contain: size) ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`zoom-*`**: atajo de `transform: scale()` ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`tab-*`**: controla `tab-size` ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`@variant` apilado**: `@variant hover:focus { ... }` compila a ambas variantes separadas, no anidadas ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`--default()` dentro de `--value()`**: fallbacks dentro de utilidades custom ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **Variant `in-[...]` e `in-data-*`**: selecciona por contexto del ancestro ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`@tailwindcss/turbopack`**: loader oficial para Next.js (integrado) vs `@tailwindcss/vite` para Vite (solo `module` export desde v4.1.14)
- **Paletas nuevas**: `mauve`, `olive`, `mist`, `taupe` ([blog v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`@tailwindcss/webpack`** 2x+ más rápido (`#19726` mitigado)

### v4.3.1 (June 12 2026)

- **`--silent`** `@tailwindcss/cli`: output silent (sin logs stdout/stderr) ([#20293](https://github.com/tailwindlabs/tailwindcss/pull/20293))
- **Espaciado simplificado**: `m-0` → `0`, `m-1` → `var(--spacing)`
- **`@apply` con CSS mixins** (#19427), **`not-*`** container negation (#20059)
- **`drop-shadow-*`** con `calc()` (#20080)
- **`@source`** globs con symlinks, **Rspack** compat

### v4.3.2 (July 2026) ✅

- Bug fixes menores (engine oxide) — sin breaking/no-break changes. Compatible con `@tailwindcss/postcss@^4.3.x`. CryptoDuels puede bump a 4.3.2 sin cambios de codigo.

### v4.3.3 (July 16 2026) ✅

- **`--watch --poll`** `@tailwindcss/cli`: funcional cuando filesystem events son no confiables ([#20297](https://github.com/tailwindlabs/tailwindcss/pull/20297))
- **Canonicalizacion hex**: match case-insensitive `bg-[#fff]` → `bg-white` ([#20298](https://github.com/tailwindlabs/tailwindcss/pull/20298))
- **Firefox `iframe:focus-visible`**: no override de outline nativo ([#20292](https://github.com/tailwindlabs/tailwindcss/pull/20292))
- **`@tailwindcss/postcss` rebuild** cuando preprocessor (Sass) cambia CSS sin cambiar archivo en disco ([#20310](https://github.com/tailwindlabs/tailwindcss/pull/20310))
- **`--spacing(0)`** optimizado a `0px` vs `0` (necesario en `calc()`) ([#20319](https://github.com/tailwindlabs/tailwindcss/pull/20319))
- **CJK fonts en Windows**: fonts explicitos en vez de `system-ui` ([#20318](https://github.com/tailwindlabs/tailwindcss/pull/20318))
- **CSS nesting** soportado sin Lightning CSS ([#20124](https://github.com/tailwindlabs/tailwindcss/pull/20124))
- **`@tailwindcss/vite`**: no full page reload en scanned files processed by Vite ([#20336](https://github.com/tailwindlabs/tailwindcss/pull/20336))
- **achromatic OKLCH**: no hue shift al mezclar en polar color space ([#20314](https://github.com/tailwindlabs/tailwindcss/pull/20314))
- Bugfixes menores: `theme('colors.foo')` resolver, `@parcel/watcher`加载, `@source` nested dirs, `@upgrade` ignore subdirs. Compatible con `@tailwindcss/postcss@^4.3.x`.

### v4.3.4 (Oct 2026) ✅

- **Variant canonicalization fix**: regresion de compilacion de variantes (8s → 17min para projects grandes) [verificado] https://github.com/tailwindlabs/tailwindcss/pull/20663. Compatible con `@tailwindcss/postcss@^4.3.x`.

### v4.3.5 (Nov 7 2026) ✅

- **`color-mix()` crash**: crash cuando se usa un solo color [verificado] https://github.com/tailwindlabs/tailwindcss/pull/20658. Compatible con `@tailwindcss/postcss@^4.3.x`.
- **WASM hang en Node 24**: `@tailwindcss/oxide-wasm32-wasi` se colgaba en Node 24 [verificado] https://github.com/tailwindlabs/tailwindcss/pull/20667. Compatible con `@tailwindcss/postcss@^4.3.x`.
- **Variant canonicalization**: misma regresion de 4.3.4 (ya fix en 4.3.4, este es confirmacion de fix) [verificado] https://github.com/tailwindlabs/tailwindcss/pull/20663. Compatible con `@tailwindcss/postcss@^4.3.x`.

---

### OKLCH Color Space

v4 usa OKLCH (perceptualmente uniforme). Fallbacks sRGB automaticos.

```css
@theme { --color-brand: oklch(0.7 0.15 250); }
```

### Built-in (sin plugin)

Container Queries (`@container`, `@md:`, `@lg:`) y Line Clamp (`line-clamp-3`) son built-in.

### Plugins v4

```css
@import "tailwindcss";
@plugin "@tailwindcss/typography";
@plugin "@tailwindcss/forms";
```

---

## shadcn/ui — base-ui Default (CRITICO)

**shadcn@4.13.0** (July 3 2026) cambia el framework base de **Radix UI** a **base-ui**.

### Impacto

- `@shadcn/react` se separa como paquete standalone (`@shadcn/react@0.2.1`)
- base-ui tiene **different CSS class names** y **different props API** vs Radix
- `shadcn@latest init` ahora usa base-ui por defecto
- Radix UI sigue disponible: `shadcn init --radix` para forzar Radix

### CryptoDuels — Decision

- Si el proyecto YA usa shadcn con Radix: mantener Radix con `shadcn init --radix`
- Si el proyecto se inicializa nuevo: base-ui es mas ligero y moderno
- React Aria disponible desde 4.13.1: `shadcn init --react-aria` (alternativa a base-ui/Radix)
- **NUNCA mezclar** Radix/base-ui/React Aria components en el mismo tree — class name collisions

### Migracion Radix → base-ui

```bash
# Ver diff antes de aplicar
npx shadcn diff
# Migrar componentes uno por uno
npx shadcn add button --overwrite
npx shadcn add dialog --overwrite
# Verificar compatibilidad con Tailwind v4 @theme inline
```

### Novedades shadcn 4.20–4.21 (Sep 2026)

- **4.21.0** (Sep 4 2026) — cn package consolidation:
  - Instala `cn@^0.2.4` y genera `export { cn } from "cn"` en `lib/utils` al inicializar ([#11758](https://github.com/shadcn-ui/ui/pull/11758))
  - Components del registry importan `cn` desde el paquete `cn` (no más `tailwind-merge`+`clsx` en `lib/utils`)
  - Internamente usa `twMerge` desde `cn` en vez de `tailwind-merge` ([#11758](https://github.com/shadcn-ui/ui/pull/11758))
  - **Impacto CryptoDuels:** si se inicializa shadcn, `lib/utils.ts` cambiara a `export { cn } from "cn"`. `cn` es un thin-wrapper de `tailwind-merge`+`clsx`. No cambia la API (sigue siendo `cn(...)`), si cambia la dependencia.

- **4.20.1** (Sep 2 2026) — fix: preserve leading comments cuando se corre `npx shadcn migrate cn` ([#11742](https://github.com/shadcn-ui/ui/pull/11742))

- **4.20.0** (Sep 2 2026) — BREAKING: `npx shadcn migrate cn` rompe comentarios y formateo (fixed en 4.20.1). Este comando reemplaza `clsx`+`tailwind-merge`+`cnfast` por `cn` package en proyectos Tailwind v4 ([#11728](https://github.com/shadcn-ui/ui/pull/11728)). **Siempre usar 4.20.1+ para migrate.**

### Novedades shadcn 4.11–4.19

- **4.19.1** (Aug 31 2026): patch metadata-only — web oficial shadcn/ui añadida al package metadata ([#11713](https://github.com/shadcn-ui/ui/pull/11713))
- **`@shadcn/react@0.3.1`** (Aug 31 2026): patch — `data-pending-scroll` en root/viewport de MessageScroller hasta aplicar `defaultScrollPosition` (`"end"`/`"last-anchor"`), evita el flash SSR del inicio del thread en reload ([#11720](https://github.com/shadcn-ui/ui/pull/11720))
- **4.19.0**: Private GitHub registries support, Questionnaire component (multi-step forms, keyboard nav) ([#11307](https://github.com/shadcn-ui/ui/pull/11307))
- **`@shadcn/react@0.3.0`**: Questionnaire component para forms multi-paso con validación, navegación keyboard y step indicators
- **4.16.0**: `addRegistryItems` acepta config explicita (sin `components.json`), `getRegistriesConfig` + registries en package.json ([#11307](https://github.com/shadcn-ui/ui/pull/11307), [#11304](https://github.com/shadcn-ui/ui/pull/11304))
- **4.15.0**: Public API `addRegistryItems` para instalar registry items programaticamente sin CLI ([#11276](https://github.com/shadcn-ui/ui/pull/11276))
- **4.14.1**: Base UI Toast support ([#11266](https://github.com/shadcn-ui/ui/pull/11266))
- **4.14.0**: Icon migration support ([#11241](https://github.com/shadcn-ui/ui/pull/11241))
- **4.13.1**: Security patches (credential leakage, path traversal, flag injection) + React Aria support ([#11196](https://github.com/shadcn-ui/ui/pull/11196), [#11191](https://github.com/shadcn-ui/ui/pull/11191), [#11195](https://github.com/shadcn-ui/ui/pull/11195), [#11208](https://github.com/shadcn-ui/ui/pull/11208))
- **4.13.0**: base-ui default, MessageScroller fixes (scrollAnchor)
- **4.12.0**: `scroll-fade` y `shimmer` utilities
- **4.11.1**: `node-fetch` → native fetch, preserve dependency specifiers
- **4.11.0**: search command improvements
- **4.10.0**: GitHub registries support
- **4.9.0**: `npx shadcn eject`

> Ver [changelog shadcn/ui](https://github.com/shadcn-ui/ui/releases) para detalles.

---

## Migracion v3 a v4

Cambios: eliminar `tailwind.config.ts`, `tailwindcss-animate` → `tw-animate-css`, `require()` → `@plugin`, `line-clamp-*` built-in, `ring` 1px default.

> `@tailwindcss/upgrade` falla frecuentemente — preferir migracion manual ([#16642](https://github.com/tailwindlabs/tailwindcss/discussions/16642)).

PostCSS: `@tailwindcss/postcss` requerido en Next.js (no legacy).

---

## CSS Animations via Data Attributes (HeroUI pattern)

```css
[data-entering] { @apply animate-in zoom-in-90 fade-in-0 duration-200; }
[data-exiting]  { @apply animate-out zoom-out-95 fade-out-0 duration-150; }
[aria-pressed="true"] { @apply ring-1 ring-accent/30; }
```

### data-game-animation — Exempt Gameplay from prefers-reduced-motion Kill

```css
@media (prefers-reduced-motion: reduce) {
  [data-game-animation] * {
    animation-duration: revert !important;
    transition-duration: revert !important;
  }
}
```

Wrap game animation OUTSIDE AnimatePresence. Ver `framer-motion-game-animations` skill §9.

---

## Selective CSS Imports (performance)

```css
@import "tailwindcss";
@import "./tokens/base.css" layer(base);
@import "./tokens/theme.css" layer(theme);
```

Turbopack tree-shakes CSS no importado por rutas activas.

---

## Anti-Patterns

Ver [references/anti-patterns.md](references/anti-patterns.md) para catalog completo:
- **NO hardcoded colors**: `bg-[#131316]` → `bg-background-subtle` (rompe dark mode)
- **NO `bg-white`**: usar `bg-background` → auto-responds to theme
- **NO dual shadow**: last wins
- **Class ordering**: layout → sizing → spacing → alignment → visual
- **cn() rule**: solo cuando classes son condicionales. Static = `className` directo.

```tsx
// GOOD — conditional
<div className={cn("p-4", isActive && "bg-accent")} />
// GOOD — static
<div className="p-4 rounded-lg border" />
// BAD — unnecessary cn()
<div className={cn("p-4 rounded-lg border")} />
```

---

Skill v4.15.0 | 2026-11-10 | tailwindcss@4.3.5 (engine pinned) | @tailwindcss/postcss@^4.3.x (adapter) | shadcn@4.23.0 | @shadcn/react@0.3.1 | tw-animate-css@1.4.0 (latest)
Changelog: v4.15.0 Nov 10: tailwindcss bumped a 4.3.5 (4.3.4 fix variant regression PR#20663, 4.3.5 fix color-mix crash PR#20658 + WASM hang on Node 24 PR#20667 + variant canonicalization PR#20663; shadcn bumped a 4.23.0 latest stable); @tailwindcss/vite CJS removed in 4.3 but irrelevant with Turbopack loader (verified from npm release); scrollbar-* y zoom-* utilities now documented in v4.3 section with full param detail; start-*/end-* deprecation confirmed; PROJECT 4.2.4-pin vs 4.3.5 mismatch warning survives (same advice applies) | v4.14.0 Sep 4: shadcn 4.21.0 (cn package consolidation — installs cn@^0.2.4, lib/utils → export { cn } from "cn", registry imports cn from package; #11758) + 4.20.1 fix (preserve comments in migrate cn, #11742) + 4.20.0 migrate cn command documented (#11728); Tailwind 4.3.3 unchanged | v4.13.0 Aug 31: shadcn 4.19.1 (metadata-only patch, #11713) + @shadcn/react 0.3.1 (MessageScroller data-pending-scroll SSR-flash fix, #11720) — sin breaking, sin cambios de código; tw-animate-css claims corregidas vs fuentes primarias (npm registry + Wombosvideo/tw-animate-css releases): no existe release 2.0.0 — `animation-duration-*` shippeado en v1.3.0 con `duration-*` aún soportado, BREAKING real en v1.4.0 (prefix → export `tw-animate-css/prefix`); Tailwind 4.3.3 latest unchanged (no releases after 2026-08-26); PROJECT 4.2.4-pin vs 4.3.3 CRITICAL mismatch warning survives | v4.12.0 Aug 26: PROJECT version mismatch warning (4.2.4 pinned vs postcss ^4.3.3 — CRITICAL), @utility with --value()/--modifier() v4.3 breaking documented, shadcn 4.19.0 (Questionnaire + private registries), tw-animate-css 1.4.0; v4.3.3 CSS nesting; v4.3.1 v4.3.2 v4.3.3 consolidadas | v4.10.0 shadcn 4.16.0 (Jul 27): addRegistryItems explicit config, getRegistriesConfig, package.json registries; 4.15.0 programmatic addRegistryItems API; 4.14.1 Base UI Toast; 4.14.0 icon migration; 4.13.1 security patches + React Aria support. Tailwind 4.3.3 unchanged. | v4.9.0 Tailwind 4.3.3 (Jul 16): --watch --poll, hex canonicalization case-insensitive, Firefox iframe fix, postcss Sass rebuild, --spacing(0)→0px, CJK fonts on Windows, CSS nesting without Lightning CSS, no-vite-full-reload; shadcn 4.13.0 base-ui default — CRITICAL breaking change, @shadcn/react split. | v4.8.0 Tailwind 4.3.2 (Jul 2026) — engine bug fixes, no breaking changes | v4.7.0 Tailwind 4.3.1 (Jun 12): --silent flag, spacing simplification, @apply+mixins, not-* container negation, @source symlink fixes, Rspack compat; shadcn CLI v4 (Mar): --template, --base, --preset, --pointer, --diff; preset system (Apr): apply, decode, resolve, url, Partial Preset Apply; shadcn Component Composition docs; shadcn styles Nova/Sera/Rhea | v4.6.0 Tailwind v4.3 (May 8): scrollbar-auto/thin/none, @container-size, zoom-*, tab-*, stacked @variant, webpack 2x+ faster; adapter 4.3.0 backward-compatible; Windows fatal panic #90860 documented | v4.5.0 Version bump 4.2.2→4.2.4 (CryptoDuels real, commit 4d6fcb9 #204), v4.2.3 canonicalization, v4.2.4 fixes, shadcn/ui Apr 2026 presets, @theme vs @theme inline formal | v4.4.0 Version bump 4.2.1→4.2.2, v4.2.2 fixes, #19726 confirmado, tw-animate-css v2.0.0 breaking, shadcn/ui new-york default, Sileo vs sonner | v4.3.0 v4.1 features, v4.2 recursion bug, deprecation start-*/end-*, shadcn updates | v4.2.0 @tailwindcss/webpack, v4.2 features, v4.1.18 Turbopack bug, tree-shaking matrix → references/ | v4.1.0 Error #10 Turbopack | v4.0.0 errores #6-8, OKLCH, migracion | v3.0.0 release inicial
