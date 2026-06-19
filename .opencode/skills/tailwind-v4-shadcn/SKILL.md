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

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront. Only load when needed:
> - `references/architecture.md` — architecture decisions
> - `references/common-gotchas.md` — debugging errors 1-10
> - `references/turbopack-tree-shaking.md` — Turbopack CSS tree-shaking issues
> - `references/anti-patterns.md` — hardcoded colors, shadow conflicts, class ordering, cn()

# Tailwind v4 + shadcn/ui Production Stack

Versions: tailwindcss@4.x (tested 4.0.6, 4.1.18, 4.2.2, 4.2.4, 4.3.1) | Production-tested: WordPress Auditor, CryptoDuels (4.3.1)
Adapter: `@tailwindcss/postcss@^4.3.x` compatible with engine 4.3.x. Engine pin preserved per CLAUDE.md.
Bundler: `@tailwindcss/vite` (Vite), `@tailwindcss/postcss` (Next.js), `@tailwindcss/webpack` (webpack, 2x+ faster in 4.3)

---

## Quick Start

### Vite

```bash
pnpm add tailwindcss @tailwindcss/vite
pnpm add -D @types/node tw-animate-css
pnpm dlx shadcn@latest init
rm tailwind.config.ts  # v4 no usa este archivo
```

```typescript
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } }
})
```

### Next.js

```bash
npm install tailwindcss @tailwindcss/postcss
npm install -D tw-animate-css
npx shadcn@latest init
rm tailwind.config.ts
```

```javascript
// postcss.config.mjs
const config = { plugins: { "@tailwindcss/postcss": {} } };
export default config;
```

### components.json (ambos)

### components.json (ambos)

```json
{
  "tailwind": {
    "config": "",
    "css": "src/index.css",
    "baseColor": "slate",
    "cssVariables": true
  }
}
```

---

## Arquitectura de 4 Pasos (OBLIGATORIO)

### Paso 1: Variables CSS en :root

Dos patrones validos. Elegir uno y ser consistente:

**Patron A: hsl() completo en :root** (recomendado para proyectos nuevos)
```css
:root {
  --background: hsl(0 0% 100%);
  --foreground: hsl(222.2 84% 4.9%);
  --primary: hsl(221.2 83.2% 53.3%);
}
.dark {
  --background: hsl(222.2 84% 4.9%);
  --foreground: hsl(210 40% 98%);
}
```

**Patron B: Valores raw HSL** (default de shadcn/ui, hsl() se aplica en @theme)
```css
:root {
  --background: 0 0% 100%;
  --foreground: 222.2 84% 4.9%;
  --primary: 221.2 83.2% 53.3%;
}
.dark {
  --background: 222.2 84% 4.9%;
  --foreground: 210 40% 98%;
}
```

**Critico**: Definir en root level, NUNCA dentro de `@layer base`.

### Paso 2: Mapear variables a utilidades Tailwind

```css
/* Patron A (hsl completo en root): */
@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-primary: var(--primary);
}

/* Patron B (valores raw en root): */
@theme {
  --color-background: hsl(var(--background));
  --color-foreground: hsl(var(--foreground));
  --color-primary: hsl(var(--primary));
}
```

Patron B usa `@theme` (sin `inline`) porque `hsl()` crea una llamada a funcion que necesita preservarse como referencia CSS, no inlinearse como valor estatico.

### Paso 3: Estilos base

```css
@layer base {
  body {
    background-color: var(--background);  /* SIN hsl() wrapper aqui */
    color: var(--foreground);
  }
}
```

### Paso 4: Dark mode automatico

```tsx
<div className="bg-background text-foreground">
  {/* Sin variantes dark: necesarias - cambia automaticamente */}
</div>
```

---

## Dark Mode Setup

1. Crear ThemeProvider (ver `templates/theme-provider.tsx`)
2. Envolver app con `<ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme">`
3. Agregar toggle: `pnpm dlx shadcn@latest add dropdown-menu`

---

## Reglas Criticas

**SIEMPRE:**
1. Consistencia en formato de color: hsl() completo en :root O valores raw con hsl() en @theme
2. Usar `@theme` (o `@theme inline`) para mapear TODAS las variables CSS a utilidades
3. `"tailwind.config": ""` en components.json
4. Eliminar `tailwind.config.ts` si existe
5. Usar `@tailwindcss/vite` (Vite) o `@tailwindcss/postcss` (Next.js)
6. Tokens semanticos (`bg-primary`, `text-muted-foreground`, `border-border`) en vez de escalas raw (`bg-gray-100`, `text-gray-500`, `border-slate-200`)

**NUNCA:**
1. Poner `:root`/`.dark` dentro de `@layer base` (problemas de cascade)
2. Usar `.dark { @theme { } }` (v4 no soporta @theme anidado)
3. Double-wrap: si :root ya usa hsl(), NO envolver con hsl(var(...))
4. Usar `tailwind.config.ts` para tema (v4 lo ignora)
5. Usar `@apply` con clases de `@layer base/components` -- usar `@utility` en su lugar ([ref](https://github.com/tailwindlabs/tailwindcss/discussions/17082))
6. Usar `dark:` variants para colores semanticos (auto-manejado via CSS variables)
7. Envolver estilos en `@layer base` sin entender CSS layer ordering ([ref](https://github.com/tailwindlabs/tailwindcss/discussions/16002))
8. Usar escalas raw (`gray-*`, `slate-*`, `zinc-*`) para colores que tienen token semantico definido en `@theme`. Rompe dark mode automatico y dificulta rebranding

---

## Errores Comunes y Soluciones

### 1. tw-animate-css Import Error

Error: "Cannot find module 'tailwindcss-animate'"
shadcn/ui depreco `tailwindcss-animate` para v4.

```css
/* En src/index.css: */
@import "tailwindcss";
@import "tw-animate-css";   /* pnpm add -D tw-animate-css */
/* NO usar tailwindcss-animate (solo v3) */
```

> **tw-animate-css v2.0.0** — Breaking changes anunciados (sin fecha confirmada). Tendrá migration script. Cambio clave ya activo: usar `animation-duration-*` en vez de `duration-*` para animaciones (aunque `duration-*` sigue funcionando por compatibilidad).

### 2. Colors Not Working

`bg-primary` no aplica estilos -- falta `@theme inline` mapping.

```css
@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-primary: var(--primary);
  /* mapear TODAS las variables CSS */
}
```

### 3. Dark Mode Not Switching

Verificar: (1) ThemeProvider envuelve la app, (2) clase `.dark` se toggle en `<html>`.

### 4. Duplicate @layer base

No agregar otro `@layer base` si shadcn init ya agrego uno. Un solo bloque.

### 5. Build Fails con tailwind.config.ts

`rm tailwind.config.ts` -- v4 configura en CSS via `@theme`.

### 6. @theme inline rompe Dark Mode en multi-tema

`@theme inline` inlinea valores en build time — no responde a cambios CSS en runtime. Usar `@theme` sin `inline` para multi-tema (data-theme="blue"|"green"). Para dark mode simple (toggle único), `@theme inline` es correcto. Full pattern con `@custom-variant dark`: [references/common-gotchas.md](references/common-gotchas.md#6).

**Decisión clave (`@theme` vs `@theme inline`, [discussion #18560](https://github.com/tailwindlabs/tailwindcss/discussions/18560))**:
- `@theme { --color-primary: var(--color-slate-900); }` → crea CSS var **global y overridable**. Para overrides en dark/multi-tema, mutar el TOKEN final (`--color-primary`).
- `@theme inline { --color-primary: var(--color-slate-900); }` → inlinea el valor; no expone CSS var global. Para overrides debes mutar la SOURCE (`--color-slate-900`), lo cual rompe otros tokens que tambien la usen.
- Regla: si necesitas multi-tema runtime → `@theme` (sin inline). Si solo quieres mapeo build-time → `@theme inline`. CryptoDuels usa `@theme inline` (toggle simple).

### 7. @apply con @layer base/components (Breaking Change v4)

v4 no hijackea `@layer` nativo — solo clases `@utility` disponibles para `@apply`. Fix: usar `@utility custom-button { @apply px-4 py-2; }` en vez de `@layer components { .custom-button {...} }`. Ejemplos completos: [references/common-gotchas.md](references/common-gotchas.md#7).

### 8. @layer base Styles no se aplican

v4 usa CSS layers nativos — orden de import importa. Recomendado: definir estilos en root level sin `@layer base`. Si se necesita, importar con `layer(base)` explícito. Ver: [references/common-gotchas.md](references/common-gotchas.md#8).

---

## Referencia Rapida

| Sintoma | Causa | Fix |
|---------|-------|-----|
| `bg-primary` no funciona | Falta `@theme inline` | Agregar bloque `@theme inline` |
| Colores blanco/negro | Double hsl() wrapping | Usar `var(--color)` no `hsl(var(--color))` |
| Dark mode no cambia | Falta ThemeProvider | Envolver app en `<ThemeProvider>` |
| Build falla | `tailwind.config.ts` existe | Eliminar archivo |
| Errores de animacion | Usando `tailwindcss-animate` | Instalar `tw-animate-css` |
| `py-[clamp(...)]` = 0px | Turbopack no genera arbitrary CSS functions | Usar `style={{ paddingBlock: 'clamp(...)' }}` |
| Custom CSS vars vacias en `:root` | Property-level tree-shaking | Mapear via `@theme` o usar literales en style prop |
| `.class-name` eliminada | Turbopack strips non-element selectors | Style prop con constante tipada |
| Recursion depth error (v4.2.x) | `@tailwindcss/postcss` + Turbopack | Mitigado en 4.3.x; usar webpack plugin ([#19726](https://github.com/tailwindlabs/tailwindcss/issues/19726)) |
| Fatal panic + `nul` en Windows | Turbopack + `@tailwindcss/postcss` + Next.js 16 ([#90860](https://github.com/vercel/next.js/issues/90860)) | `next dev --webpack` |

Para tabla completa (16 entradas): [references/common-gotchas.md](references/common-gotchas.md)

### 10. Turbopack CSS Tree-Shaking (Dev Only)

Turbopack strips `.class-name` selectors, `:root` vars not in `@theme`, `@utility` page-specific, `@media [data-attr]`. Fix: design tokens as TypeScript constants + `style` prop; `<style dangerouslySetInnerHTML>` for media queries. Full matrix: [references/turbopack-tree-shaking.md](references/turbopack-tree-shaking.md)

---

## Novedades v4

### v4.1 (2025)

text-shadow, mask, colored drop-shadow, overflow-wrap, fallbacks Safari. Bug conocido: v4.1.18 `RangeError: Invalid code point` con Turbopack ([#88443](https://github.com/vercel/next.js/discussions/88443)) — fix: 4.2.1+.

### v4.2 (Feb 2026) → v4.2.4 (Apr 21 2026)

- **`@tailwindcss/webpack`** — plugin nativo para webpack (alternativa a `@tailwindcss/postcss` para Next.js)
- Nuevas paletas: `mauve`, `olive`, `mist`, `taupe`
- Logical property utilities: `pbs-*`/`pbe-*`, `mbs-*`/`mbe-*`, `inline-*`/`block-*`, `inset-bs-*`/`inset-be-*`
- `font-features-*` utility para `font-feature-settings`
- `aspect-*` permite multiples de `.25`
- **Deprecaciones**: `start-*` y `end-*` reemplazados por `inset-s-*`/`inset-e-*`
- v4.2.2 (Mar 18): Soporte Vite 8, fix crash con prototype properties (`row-constructor`), fix canonicalization de `@property`, mejoras de performance del Oxide scanner
- v4.2.3 (Apr 20): Canonicalizacion `tracking-*` prefiere utilities no negativas
- v4.2.4 (Apr 21): Fix resolucion de Vite aliases en `@import`/`@plugin` ([#19947](https://github.com/tailwindlabs/tailwindcss/pull/19947)), `@plugin` ahora resuelve JS entries en vez de browser CSS entries ([#19949](https://github.com/tailwindlabs/tailwindcss/pull/19949)). **CryptoDuels alineo a 4.3.1 en PR #395 (May 15 2026).**
- **Bug conocido v4.2.x**: `CssSyntaxError: Exceeded maximum recursion depth while resolving tailwindcss/utilities` con Turbopack ([#19726](https://github.com/tailwindlabs/tailwindcss/issues/19726)). Aun "needs reproduction" en 4.2.4 — mitigado en 4.3.x con webpack plugin

### v4.3 (May 8 2026) → engine 4.3.x, `@tailwindcss/postcss` 4.3.x

- **Scrollbar utilities**: `scrollbar-auto`, `scrollbar-thin`, `scrollbar-none` (CSS `scrollbar-width`). `scrollbar-thumb-*`/`scrollbar-track-*` para colores ([docs](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`@container-size`**: container queries que responden a altura además de ancho
- **`zoom-*` / `tab-*`**: controlan CSS `zoom` y ancho de tab characters
- **`@variant` apilado**: stacked + compound variants directamente en CSS (`@variant hover { @variant dark { ... } }`, `@variant hover:focus`, `@variant hover, focus`)
- **Webpack plugin mejorado**: `@tailwindcss/webpack` ahora 2x+ más rápido (3.8x recompilación) — alternativa válida a `@tailwindcss/postcss` para Next.js cuando Turbopack causa problemas
- **`scrollbar-gutter-*`**: control de gutter para scrollbar
- **`--default(...)`** en `--value(...)` y `--modifier(...)` para `@utility` funcionales
- **Bug Windows + Turbopack**: Tailwind v4 + `@tailwindcss/postcss` + Next.js 16 en Windows crea literal `nul` en project root y panic fatal ([#90860](https://github.com/vercel/next.js/issues/90860)). Workaround: `next dev --webpack`

### v4.3.1 (June 12 2026)

- **Espaciado simplificado**: `m-0` → `0`, `m-1` → `var(--spacing)` (no `calc(var(--spacing) * N)`)
- **`@apply` con CSS mixins** (#19427), **`not-*`** niega `@container` con `style()` (#20059)
- **`drop-shadow-*`** con `calc()` (#20080)
- **Canonicalization**: no crash con plugin utilities que throw, preserva whitespace en `calc()`
- **`@source`** globs con symlinks preservados, git-ignored incluidos cuando explícitamente referenciados
- **`@tailwindcss/webpack`** en Rspack sin peer dep, **`@variant`** en `addBase`
- **`--watch`** recovery (#20137), **sourcemap warnings** corregidos (#20103), **`--silent`** en CLI (#20100), Twig candidates (#20198)

### OKLCH Color Space

v4 usa OKLCH (perceptualmente uniforme). Chrome 111+, Firefox 113+, Safari 15.4+. Fallbacks sRGB automaticos.

```css
@theme {
  --color-brand: oklch(0.7 0.15 250);  /* preferido */
  --color-brand: hsl(240 80% 60%);     /* legacy, funciona */
}
```

### Built-in (sin plugin)

Container Queries (`@container`, `@md:`, `@lg:`) y Line Clamp (`line-clamp-3`) son built-in. Remover plugins `@tailwindcss/container-queries` y `@tailwindcss/line-clamp`.

### Plugins v4

Usar directiva `@plugin` (NO `require()` ni `@import`):

```css
@import "tailwindcss";
@plugin "@tailwindcss/typography";  /* pnpm add -D @tailwindcss/typography */
@plugin "@tailwindcss/forms";       /* pnpm add -D @tailwindcss/forms */
```

---

## Migracion v3 a v4

Cambios clave:
- Eliminar `tailwind.config.ts` -- tema va en CSS con `@theme inline`
- Reemplazar `tailwindcss-animate` con `tw-animate-css`
- Plugins: `require()` a `@plugin`
- `line-clamp-*` ahora built-in
- `ring` ahora 1px (usar `ring-3` para match v3)

### Gotchas de migracion

**Tool automatica poco confiable**: `@tailwindcss/upgrade` falla frecuentemente con typography, theme extensions complejos, y plugins custom. Preferir migracion manual. ([GitHub #16642](https://github.com/tailwindlabs/tailwindcss/discussions/16642))

**Estilos default de elementos removidos**: Headings h1-h6 se renderizan al mismo tamano, listas pierden padding.

```css
/* Opcion 1: @tailwindcss/typography para paginas de contenido */
@plugin "@tailwindcss/typography";
/* <article className="prose dark:prose-invert"> */

/* Opcion 2: Estilos base custom */
@layer base {
  h1 { @apply text-4xl font-bold mb-4; }
  h2 { @apply text-3xl font-bold mb-3; }
  h3 { @apply text-2xl font-bold mb-2; }
  ul { @apply list-disc pl-6 mb-4; }
  ol { @apply list-decimal pl-6 mb-4; }
}
```

**PostCSS**: Usar `@tailwindcss/vite` para Vite (mas simple). `@tailwindcss/postcss` es requerido para Next.js -- no es opcion "legacy" en ese contexto. Error comun: usar `tailwindcss` directamente como plugin PostCSS en vez de `@tailwindcss/postcss`.

---

## Templates y Docs

Templates en `templates/`: index.css, components.json, vite.config.ts, theme-provider.tsx, utils.ts
Referencias en `references/`: architecture.md, dark-mode.md, common-gotchas.md, migration-guide.md, turbopack-tree-shaking.md

Docs oficiales:
- shadcn/ui Vite: https://ui.shadcn.com/docs/installation/vite
- shadcn/ui TW v4: https://ui.shadcn.com/docs/tailwind-v4
- Tailwind v4: https://tailwindcss.com/docs

### shadcn/ui Updates (2026)

- Todos los primitivos ahora tienen atributo `data-slot` para styling
- HSL colors convertidos a OKLCH (no-breaking)
- `toast` deprecado en favor de `sonner` — **CryptoDuels usa Sileo (`sileo` npm) en su lugar. NO instalar `sonner`.**
- `forwardRef` removido en componentes (React 19)
- CLI `shadcn@latest init` puede fallar validando TW si no encuentra config — usar `"tailwind.config": ""` en components.json
- Estilo por defecto cambiado de `default` a `new-york` en proyectos nuevos

#### shadcn CLI v4 (March 2026)

- **`--template`**: `shadcn init` soporta templates para Next.js, Vite, Laravel, React Router, Astro, TanStack Start
- **`--base`**: elegir Radix o Base UI como primitivos base (`--base radix` | `--base base`)
- **`--preset`**: usar preset de design system completo (`init --preset <code>`, `apply --preset <code>`)
- **`--pointer`**: pointer cursor nativo para interactivos — default true en CLI v4
- **`--diff`**: verificar actualizaciones de componentes del registry
- **`--reinstall` / `--no-reinstall`**: controlar si re-instalar componentes al cambiar preset
- **`shadcn info`**: estado completo del proyecto (framework, CSS vars, componentes, docs)
- **`shadcn docs [component]`**: fetch docs + code snippets del registry para un componente
- **`shadcn/skills`**: contexto para coding agents (Claude, Cursor, v0) sobre registry y CLI

#### shadcn Preset System (April 2026)

- **`shadcn apply --preset <code>`**: aplicar preset a proyecto existente sin empezar de cero
- **`shadcn apply --only theme` / `--only font`**: aplicar solo partes del preset
- **`shadcn preset decode <code>`**: decodificar un preset
- **`shadcn preset resolve`**: ver preset correspondiente a configuración actual
- **`shadcn preset url <code>`**: generar link compartible

#### shadcn Component Composition (April 2026)

- Secciones de composición en docs de todos los componentes — jerarquía correcta de wrapping/subcomponents

#### shadcn Styles (2026)

- **Nova**: default en proyectos nuevos (reemplaza `new-york`)
- **Sera** (April): tipografía-first, serif headings, square corners, uppercase tracking
- **Rhea** (May 2026): más compacto que Luma, menor spacing, mayor densidad — para interfaces de producto

#### shadcn/ui novedades Apr 2026

- **shadcn preset** — preset CSS reutilizable que centraliza tokens y variantes
- **Partial Preset Apply** — aplicar solo subset de un preset
- **Pointer Cursor** — default true en CLI v4
- **Sera** — nueva linea de bloques/templates oficiales
- **shadcn apply** — comando CLI para aplicar presets sobre proyecto existente
- CryptoDuels: evaluar shadcn preset solo si reduce duplicacion en `globals.css`. Hoy el patron de tokens semanticos en `globals.css` (definidos en `:root` + `@theme inline`) cumple — no migrar por moda

## CSS animations via data attributes (patrón HeroUI)

Vincular animaciones CSS a estados de datos/ARIA en vez de JS — cero runtime overhead, GPU-accelerated:

```css
[data-entering] { @apply animate-in zoom-in-90 fade-in-0 duration-200; }
[data-exiting]  { @apply animate-out zoom-out-95 fade-out-0 duration-150; }

button[data-pressed="true"] { transform: scale(0.97); transition: transform 100ms; }
[aria-pressed="true"] { @apply ring-1 ring-accent/30; border-color: var(--accent); }
```

Cuándo usar: transitions de estado (hover, pressed, entering, exiting). Para secuencias complejas o VRF coordination, seguir usando Framer Motion.

## data-game-animation — Exempt Gameplay from prefers-reduced-motion Kill

The global kill rule inside `@media (prefers-reduced-motion: reduce)` silences ALL CSS animations. Game animations (coin flip, dice roll) are essential gameplay, not decoration — they must play regardless of the OS setting. Use the `data-game-animation` attribute on the container div to exempt it via higher specificity:

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
  /* Game containers are EXEMPT — specificity [0,1,0] beats [0,0,0] */
  [data-game-animation] * {
    animation-duration: revert !important;
    transition-duration: revert !important;
  }
}
```

```tsx
// Wrap game animation OUTSIDE AnimatePresence
<div data-game-animation>
  <CoinFlipAnimation ... />
</div>
```

Anti-pattern: checking `window.matchMedia('(prefers-reduced-motion: reduce)')` in JS to skip game animations — this fires for Windows users with "Animation effects" OFF, making the game unplayable without any visible setting to fix. Check `document.documentElement.dataset.reduceMotion === 'true'` instead (explicit user opt-out). See `framer-motion-game-animations` skill §9 for full pattern.

---

## Selective CSS imports (patrón performance)

Si `globals.css` supera ~500 líneas, separar por layer para facilitar mantenimiento y tree-shaking:

```css
@import "tailwindcss";
@import "./tokens/base.css" layer(base);
@import "./tokens/theme.css" layer(theme);
@import "./tokens/components.css" layer(components);
```

Turbopack tree-shakes CSS no importado por rutas activas. Cada dominio puede tener su propio CSS con import condicional.

---

## Anti-Patterns

Key rules (full catalog with code examples in [references/anti-patterns.md](references/anti-patterns.md)):
- **NO hardcoded colors**: `bg-[#131316]` → `bg-background-subtle`. Hex/rgba breaks dark mode (broke CryptoDuels light mode)
- **NO `bg-white`**: use `bg-background`, `bg-card`, `bg-muted` — auto-responds to theme
- **NO dual shadow**: `shadow-[var(--x)]` + `[box-shadow:...]` on same element — only last wins
- **Class ordering**: layout → sizing → spacing → alignment → visual (`flex w-full p-3 gap-2 items-center bg-card`)
- **Use `cn()`**: never duplicate base classes in ternary branches

### cn() Usage Rule
- Use `cn()` ONLY when classes are conditional (dynamic). Wrapping static classes in `cn()` is unnecessary overhead.
```tsx
// GOOD — conditional
<div className={cn("p-4", isActive && "bg-accent")} />

// BAD — no conditions, cn() is useless
<div className={cn("p-4 rounded-lg border")} />

// GOOD — just use className directly
<div className="p-4 rounded-lg border" />
```

---

Skill v4.6.0 | 2026-06-17 | tailwindcss@4.3.1 (engine pinned) | @tailwindcss/postcss@^4.3.x (adapter)
Changelog: v4.6.0 Deep refresh: Tailwind 4.3.1 (June 12) — spacing simplification, @apply+mixins, not-* container negation, @source symlink fixes, Rspack compat; shadcn CLI v4 (March) — --template, --base, --preset, --pointer, --diff, shadcn info/docs, shadcn/skills; preset system (April) — apply, decode, resolve, url, Partial Preset Apply; shadcn Component Composition docs; shadcn styles Nova/Sera/Rhea | v4.5.0 Tailwind v4.3 (May 8): scrollbar-auto/thin/none, @container-size, zoom-*, tab-*, stacked @variant, webpack 2x+ faster; adapter 4.3.0 backward-compatible with engine 4.2.4 (CryptoDuels PR #395 May 15); Windows fatal panic #90860 documented | v4.4.0 Version bump 4.2.2→4.2.4 (CryptoDuels real, commit 4d6fcb9 #204), v4.2.3 tracking-* canonicalization, v4.2.4 fixes (Vite alias #19947, @plugin JS entries #19949), #19726 sigue "needs reproduction" en 4.2.4, shadcn/ui Apr 2026 (preset, Partial Preset Apply, Pointer Cursor, Sera, shadcn apply), @theme vs @theme inline pattern formal (discussion #18560) | v4.3.0 Version bump 4.2.1→4.2.2, v4.2.2 fixes (Vite 8, crash fixes, Oxide perf), #19726 confirmado aun abierto en 4.2.2, tw-animate-css v2.0.0 breaking changes anunciados, shadcn/ui estilo new-york default, nota Sileo vs sonner para CryptoDuels | v4.2.0 Added v4.1 features, v4.2 recursion bug, deprecation start-*/end-*, shadcn/ui updates | v4.1.0 @tailwindcss/webpack, v4.2 features, known v4.1.18 Turbopack bug, tree-shaking matrix → references/ | v4.0.0 Error #10 Turbopack | v3.0.0 errores #6-8, OKLCH, migracion | v2.0.0 release inicial
