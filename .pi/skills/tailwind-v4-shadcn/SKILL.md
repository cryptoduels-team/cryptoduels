---
name: tailwind-v4-shadcn
description: |
  Set up Tailwind v4 with shadcn/ui using @theme inline pattern and CSS variable architecture. Four-step pattern: CSS variables, Tailwind mapping, base styles, automatic dark mode. Prevents 10 documented errors including Turbopack CSS tree-shaking.

  Use when initializing React projects with Tailwind v4, or fixing colors not working, tw-animate-css errors, @theme inline dark mode conflicts, @apply breaking, v3 migration issues, Turbopack CSS stripping, custom CSS variables disappearing, style prop design tokens.
trigger: "cuando configures Tailwind v4, CSS variables, dark mode, o fixes de @theme inline"
scope: frontend
verified: 2026-11-18
auto_invoke:
  - "inicializar Tailwind v4 + shadcn"
  - "arreglar colores/dark mode"
  - "migrar de Tailwind v3 a v4"
  - "resolver errores Turbopack CSS"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Actualizado 2026-11-18: `tailwindcss` **4.3.5** es el latest (publicado 2026-11-06T15:16Z); proyecto en 4.2.4 [verified] https://registry.npmjs.org/tailwindcss. 4.3.4 fija regresion de canonicalizacion de variantes que causaba compilation time 8s→17min [verified] https://github.com/tailwindlabs/tailwindcss/pull/20663. 4.3.5 fija: crash de color-mix() con un solo color, hang de `@tailwindcss/oxide-wasm32-wasi` en Node 24, regresion de variante [verified] https://github.com/tailwindlabs/tailwindcss/pull/20658 https://github.com/tailwindlabs/tailwindcss/pull/20667 https://github.com/tailwindlabs/tailwindcss/pull/20663. `start-*`/`end-*` deprecadas → `inset-s-*`/`inset-e-*` [verified] https://tailwindcss.com/blog/tailwindcss-v4-3. 4.3: `@container-size`, `scrollbar-*`, `zoom-*`, `tab-*`, `@variant` apilado, `--default(...)` en `--value(...)`, `@tailwindcss/turbopack` (loader oficial) [verified] mismo enlace, en npm desde 4.3.3 (latest 4.3.5) [verified] https://registry.npmjs.org/@tailwindcss%2Fturbopack. shadcn/ui **4.23.0** [verified] https://github.com/shadcn-ui/ui/releases.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront. Only load when needed:
> - `references/architecture.md` — architecture decisions
> - `references/common-gotchas.md` — debugging errors 1-10
> - `references/turbopack-tree-shaking.md` — Turbopack CSS tree-shaking
> - `references/anti-patterns.md` — hardcoded colors, shadow conflicts, class ordering, cn()
> - `references/utilities-by-version.md` — tabla utilities 4.2 vs 4.3 por pin
> - `references/shadcn-releases.md` — catálogo de releases shadcn 4.9 → 4.21

# Tailwind v4 + shadcn/ui Production Stack

Versions: tailwindcss@4.x (tested 4.0.6…4.3.5) | tailwindcss@**4.3.5** latest (Nov 7 2026)
Adapter: `@tailwindcss/postcss@^4.3.x`. Bundler: `@tailwindcss/vite` (Vite, **`module`** export only since v4.1.14), `@tailwindcss/postcss` (Next.js), `@tailwindcss/webpack` (v4.2, 2.17x más rápido que `@tailwindcss/postcss`: 932ms → 429ms), `@tailwindcss/turbopack` (loader nativo, npm desde 4.3.3). [fuente](https://tailwindcss.com/blog/tailwindcss-v4-3)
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
| `scrollbar-*`/`@container-size`/`tab-*` sin efecto | Requieren 4.3.x; el pin es 4.2.4 |
| Fatal panic + `nul` en Windows | `next dev --webpack` ([#90860](https://github.com/vercel/next.js/issues/90860)) |

Tabla completa 16 entradas: [references/common-gotchas.md](references/common-gotchas.md)

### Turbopack CSS Tree-Shaking (Dev Only)

Turbopack strips `.class-name` selectors, `:root` vars not in `@theme`. Fix: TS constants + `style` prop. [references/turbopack-tree-shaking.md](references/turbopack-tree-shaking.md)

---

## Novedades v4
Versiones y cambios por release (v4.0 → v4.3): ver `references/v4-changelog.md`.

### Utilities v4.2 / v4.3 — qué compila HOY

Proyecto pinneado en `tailwindcss@4.2.4`: `scrollbar-*`, `@container-size`, `zoom-*`, `tab-*` y `--default()`
requieren **4.3.x**. Sobre el pin 4.2.4 no rompen el build: **no emiten la clase** (fallo silencioso).
`zoom-*` es la propiedad CSS `zoom` (entra en layout/reflow), **no** `transform: scale()` — las animaciones
de duelo siguen en `transform`. Paletas `mauve`/`olive`/`mist`/`taupe` son **v4.2**. `@tailwindcss/webpack`
es de la v4.2 (2.17x: 932ms→429ms), no de la 4.3. `@tailwindcss/turbopack` existe desde 4.3.3.
`start-*`/`end-*` deprecadas → `inset-s-*`/`inset-e-*`.

Detalle: `references/utilities-by-version.md`.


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

- **4.21.0** (Sep 4 2026) — cn package consolidation: instala `cn@^0.2.4`, `lib/utils` → `export { cn } from "cn"`, registry importa `cn` del paquete ([#11758](https://github.com/shadcn-ui/ui/pull/11758)).
  **CryptoDuels:** el repo NO usa shadcn como dependencia — usa `clsx`+`tailwind-merge` en `apps/web/src/shared/lib/cn.ts`, así que el paquete `cn` es recomendación, no estado. La API `cn(...)` no cambia.
- **4.20.0/4.20.1** (Sep 2 2026) — `npx shadcn migrate cn` reemplaza `clsx`+`tailwind-merge`+`cnfast` por `cn` ([#11728](https://github.com/shadcn-ui/ui/pull/11728)); 4.20.0 rompe comentarios/formateo, fixed en 4.20.1 ([#11742](https://github.com/shadcn-ui/ui/pull/11742)). **Siempre 4.20.1+ para migrate.**

Catálogo completo 4.9 → 4.19: `references/shadcn-releases.md`.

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

Skill v4.16.0 | 2026-11-18 | tailwindcss@4.3.5 (engine pinned) | @tailwindcss/postcss@^4.3.x (adapter) | shadcn@4.23.0 | @shadcn/react@0.3.1 | tw-animate-css@1.4.0 (latest)
Changelog: v4.17.0 Nov 18: split por límite del gate `check-staged-token-size` (<20KB) — tabla "Utilities v4.2/v4.3" movida a references/utilities-by-version.md y catálogo de releases shadcn a references/shadcn-releases.md; el resumen de correcciones (fallo silencioso 4.3 sobre pin 4.2.4, `zoom-*` vs `transform`, `@tailwindcss/webpack` 4.2 2.17x, paletas v4.2, turbopack desde 4.3.3, `cn` como recomendación) se queda en SKILL.md | v4.16.0 Nov 18: sección "Utilities v4.2 / v4.3 — qué compila HOY" (tabla de disponibilidad por pin + `start-*`/`end-*` deprecadas + `zoom-*` vs `transform`); corregida fecha de publicacion de 4.3.5 (2026-11-06 UTC, registry) y atribucion de `@tailwindcss/webpack` a 4.2 con 2.17x (blog v4.3); `@tailwindcss/turbopack` existe desde 4.3.3 en npm; turbopack-tree-shaking.md marcado como observacion local sin doc upstream; rules.yaml + verified en frontmatter | v4.15.0 Nov 10: tailwindcss bumped a 4.3.5 (4.3.4 fix variant regression PR#20663, 4.3.5 fix color-mix crash PR#20658 + WASM hang on Node 24 PR#20667 + variant canonicalization PR#20663; shadcn bumped a 4.23.0 latest stable); @tailwindcss/vite CJS removed in 4.3 but irrelevant with Turbopack loader (verified from npm release); scrollbar-* y zoom-* utilities now documented in v4.3 section with full param detail; start-*/end-* deprecation confirmed; PROJECT 4.2.4-pin vs 4.3.5 mismatch warning survives (same advice applies) | v4.14.0 Sep 4: shadcn 4.21.0 (cn package consolidation — installs cn@^0.2.4, lib/utils → export { cn } from "cn", registry imports cn from package; #11758) + 4.20.1 fix (preserve comments in migrate cn, #11742) + 4.20.0 migrate cn command documented (#11728); Tailwind 4.3.3 unchanged | v4.13.0 Aug 31: shadcn 4.19.1 (metadata-only patch, #11713) + @shadcn/react 0.3.1 (MessageScroller data-pending-scroll SSR-flash fix, #11720) — sin breaking, sin cambios de código; tw-animate-css claims corregidas vs fuentes primarias (npm registry + Wombosvideo/tw-animate-css releases): no existe release 2.0.0 — `animation-duration-*` shippeado en v1.3.0 con `duration-*` aún soportado, BREAKING real en v1.4.0 (prefix → export `tw-animate-css/prefix`); Tailwind 4.3.3 latest unchanged (no releases after 2026-08-26); PROJECT 4.2.4-pin vs 4.3.3 CRITICAL mismatch warning survives | v4.12.0 Aug 26: PROJECT version mismatch warning (4.2.4 pinned vs postcss ^4.3.3 — CRITICAL), @utility with --value()/--modifier() v4.3 breaking documented, shadcn 4.19.0 (Questionnaire + private registries), tw-animate-css 1.4.0; v4.3.3 CSS nesting; v4.3.1 v4.3.2 v4.3.3 consolidadas | v4.10.0 shadcn 4.16.0 (Jul 27): addRegistryItems explicit config, getRegistriesConfig, package.json registries; 4.15.0 programmatic addRegistryItems API; 4.14.1 Base UI Toast; 4.14.0 icon migration; 4.13.1 security patches + React Aria support. Tailwind 4.3.3 unchanged. | v4.9.0 Tailwind 4.3.3 (Jul 16): --watch --poll, hex canonicalization case-insensitive, Firefox iframe fix, postcss Sass rebuild, --spacing(0)→0px, CJK fonts on Windows, CSS nesting without Lightning CSS, no-vite-full-reload; shadcn 4.13.0 base-ui default — CRITICAL breaking change, @shadcn/react split. | v4.8.0 Tailwind 4.3.2 (Jul 2026) — engine bug fixes, no breaking changes | v4.7.0 Tailwind 4.3.1 (Jun 12): --silent flag, spacing simplification, @apply+mixins, not-* container negation, @source symlink fixes, Rspack compat; shadcn CLI v4 (Mar): --template, --base, --preset, --pointer, --diff; preset system (Apr): apply, decode, resolve, url, Partial Preset Apply; shadcn Component Composition docs; shadcn styles Nova/Sera/Rhea | v4.6.0 Tailwind v4.3 (May 8): scrollbar-auto/thin/none, @container-size, zoom-*, tab-*, stacked @variant, webpack 2x+ faster; adapter 4.3.0 backward-compatible; Windows fatal panic #90860 documented | v4.5.0 Version bump 4.2.2→4.2.4 (CryptoDuels real, commit 4d6fcb9 #204), v4.2.3 canonicalization, v4.2.4 fixes, shadcn/ui Apr 2026 presets, @theme vs @theme inline formal | v4.4.0 Version bump 4.2.1→4.2.2, v4.2.2 fixes, #19726 confirmado, tw-animate-css v2.0.0 breaking, shadcn/ui new-york default, Sileo vs sonner | v4.3.0 v4.1 features, v4.2 recursion bug, deprecation start-*/end-*, shadcn updates | v4.2.0 @tailwindcss/webpack, v4.2 features, v4.1.18 Turbopack bug, tree-shaking matrix → references/ | v4.1.0 Error #10 Turbopack | v4.0.0 errores #6-8, OKLCH, migracion | v3.0.0 release inicial

## Tematizar por valor de token
`@container style(--token)` (Safari 18+) con guarda y fallback:
ver `references/token-value-theming.md`.
