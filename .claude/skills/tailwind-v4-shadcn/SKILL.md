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

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/architecture.md` — load only when making decisions about the overall Tailwind v4 + shadcn architecture
> - `references/common-gotchas.md` — load only when debugging a specific error or unexpected behavior (errors 1-10)
> - `references/turbopack-tree-shaking.md` — load only when troubleshooting Turbopack CSS tree-shaking issues
> - `references/anti-patterns.md` — load only when reviewing code for hardcoded colors, shadow conflicts, class ordering, or cn() usage
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Tailwind v4 + shadcn/ui Production Stack

Versions: tailwindcss@4.x (tested 4.0.6, 4.1.18, 4.2.2, 4.2.4) | Production-tested: WordPress Auditor, CryptoDuels (4.2.4)
Adapter: `@tailwindcss/postcss` ships on its own cadence — CryptoDuels confirmed `@tailwindcss/postcss@^4.3.0` against `tailwindcss@4.2.4` pinned (PR #395, May 15 2026). Engine pin preserved per CLAUDE.md.
Bundler: `@tailwindcss/vite` (Vite), `@tailwindcss/postcss` (Next.js), o `@tailwindcss/webpack` (webpack, nuevo en 4.2)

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
pnpm add tailwindcss @tailwindcss/postcss
pnpm add -D tw-animate-css
pnpm dlx shadcn@latest init
rm tailwind.config.ts
```

```javascript
// postcss.config.mjs
export default { plugins: { "@tailwindcss/postcss": {} } };
```

**components.json (ambos):** `"tailwind": { "config": "", "css": "src/index.css", "baseColor": "slate", "cssVariables": true }` — `config` vacío es obligatorio en v4.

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
2. Envolver app:
```typescript
import { ThemeProvider } from '@/components/theme-provider'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme">
    <App />
  </ThemeProvider>
)
```
3. Agregar toggle: `pnpm dlx shadcn@latest add dropdown-menu` (ver `reference/dark-mode.md`)

---

## Reglas Criticas

**SIEMPRE:**
1. Consistencia en formato de color: hsl() completo en :root O valores raw con hsl() en @theme
2. Usar `@theme` (o `@theme inline`) para mapear TODAS las variables CSS a utilidades
3. `"tailwind.config": ""` en components.json
4. Eliminar `tailwind.config.ts` si existe
5. Usar `@tailwindcss/vite` (Vite) o `@tailwindcss/postcss` (Next.js)
6. Tokens semanticos (`bg-primary`, `text-muted-foreground`, `border-border`) en vez de escalas raw (`bg-gray-100`, `text-gray-500`, `border-slate-200`)
7. `@keyframes` para `--animate-*`: dentro de `@theme` = incluidos solo si se usa la clase; fuera de `@theme` = siempre incluidos

**NUNCA:**
1. Poner `:root`/`.dark` dentro de `@layer base` (problemas de cascade)
2. Usar `.dark { @theme { } }` (v4 no soporta @theme anidado)
3. Double-wrap: si :root ya usa hsl(), NO envolver de nuevo con hsl(var(...))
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

> **tw-animate-css v1.4.0** (latest stable, Feb 2026) — Añade export prefijado: `import "tw-animate-css/prefix"` para proyectos que requieren aislamiento CSS. **v2.0.0 aún no publicado** (anunciado con breaking changes + migration script). Cambio clave ya activo: usar `animation-duration-*` en vez de `duration-*` para animaciones (aunque `duration-*` sigue funcionando por compatibilidad).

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
| Responsive no aplica (dev) | Turbopack route group bug | Usar clases generadas por otros archivos |
| `py-[clamp(...)]` = 0px | Turbopack no genera arbitrary CSS functions | Usar `style={{ paddingBlock: 'clamp(...)' }}` |
| Custom CSS vars vacias en `:root` | Property-level tree-shaking | Mapear via `@theme` o usar literales en style prop |
| `.class-name` eliminada de globals.css | Turbopack strips non-element selectors | Style prop con constante tipada |
| `@utility` no genera estilos | JIT no escanea componentes page-specific | Style prop o mover clase a componente compartido |
| Media query custom desaparece | Attribute/class selectors stripped | `<style dangerouslySetInnerHTML>` inline |
| Recursion depth error (v4.2.x) | `@tailwindcss/postcss` + Turbopack | Pinear 4.0.7, usar `@tailwindcss/webpack`, o esperar fix ([#19726](https://github.com/tailwindlabs/tailwindcss/issues/19726) — sigue "needs reproduction" en 4.2.4) |
| `@plugin` resuelve browser entry en vez de JS | `@tailwindcss/vite` < 4.2.4 | Actualizar a 4.2.4 ([#19949](https://github.com/tailwindlabs/tailwindcss/pull/19949)) |
| Vite alias no resuelve en `@import`/`@plugin` | `@tailwindcss/vite` < 4.2.4 | Actualizar a 4.2.4 ([#19947](https://github.com/tailwindlabs/tailwindcss/pull/19947)) |
| CSS "one revision behind" en hot reload | Path relativo `from` en Turbopack rompe dedup | Actualizar a `@tailwindcss/postcss` latest (fix en PR #17554) |
| `postcss.config.ts` no reconocido | Turbopack < Next.js 16.2 | Actualizar a Next.js 16.2+ (soportado desde Mar 2026) |
| Fatal panic + `nul` en project root (Windows) | Turbopack + `@tailwindcss/postcss` + Next.js 16 ([#90860](https://github.com/vercel/next.js/issues/90860)) | `next dev --webpack` como workaround |

### 9. Turbopack + Route Groups: Responsive Classes Missing (Dev Only)

Responsive classes (`sm:`, `lg:`) not generated in route groups like `(marketing)/` in Turbopack dev. Use classes referenced outside the route group. For `clamp()` values: `style={{ paddingBlock: 'clamp(...)' }}` bypasses Tailwind. Full workarounds and equivalency table: [references/common-gotchas.md](references/common-gotchas.md#9).

### 10. Turbopack CSS Tree-Shaking (Dev Only)

Turbopack strips `.class-name` selectors, `:root` vars not in `@theme`, `@utility` page-specific, `@media [data-attr]`. Fix: design tokens as TypeScript constants + `style` prop; `<style dangerouslySetInnerHTML>` for media queries. Full matrix: [references/turbopack-tree-shaking.md](references/turbopack-tree-shaking.md)

---

## Novedades v4

### v4.1 (2025)

text-shadow, mask, colored drop-shadow, overflow-wrap, fallbacks Safari. Bug conocido: v4.1.18 `RangeError: Invalid code point` con Turbopack ([#88443](https://github.com/vercel/next.js/discussions/88443)) — fix: 4.2.1+.

### v4.2 (Feb 2026) → v4.2.4 (Apr 21 2026, latest)

- **`@tailwindcss/webpack`** — plugin nativo para webpack (alternativa a `@tailwindcss/postcss` para Next.js)
- Nuevas paletas: `mauve`, `olive`, `mist`, `taupe`
- Logical property utilities: `pbs-*`/`pbe-*`, `mbs-*`/`mbe-*`, `inline-*`/`block-*`, `inset-bs-*`/`inset-be-*`
- `font-features-*` utility para `font-feature-settings` (e.g. `font-features-[liga,calt]`, `font-features-tabular-nums`)
- `aspect-*` permite multiples de `.25`
- **Deprecaciones**: `start-*` y `end-*` reemplazados por `inset-s-*`/`inset-e-*`
- v4.2.2 (Mar 18): Soporte Vite 8, fix crash con prototype properties (`row-constructor`), fix canonicalization de `@property`, mejoras de performance del Oxide scanner
- v4.2.3 (Apr 20): Canonicalizacion `tracking-*` prefiere utilities no negativas
- v4.2.4 (Apr 21): Fix resolucion de Vite aliases en `@import`/`@plugin` ([#19947](https://github.com/tailwindlabs/tailwindcss/pull/19947)), `@plugin` ahora resuelve JS entries en vez de browser CSS entries ([#19949](https://github.com/tailwindlabs/tailwindcss/pull/19949)). **CryptoDuels alineo a 4.2.4 en commit 4d6fcb9 (resolve #204).**
- **Bug conocido v4.2.x**: `CssSyntaxError: Exceeded maximum recursion depth while resolving tailwindcss/utilities` con Turbopack ([#19726](https://github.com/tailwindlabs/tailwindcss/issues/19726)). Aun "needs reproduction" en v4.2.4. Workaround: usar `@tailwindcss/webpack` directo

### v4.3 (May 8 2026) → engine 4.3.x, `@tailwindcss/postcss` 4.3.0

- **Scrollbar utilities**: `scrollbar-auto`, `scrollbar-thin`, `scrollbar-none` (CSS `scrollbar-width`). `scrollbar-thumb-*`/`scrollbar-track-*` para colores con modificadores de opacidad (`scrollbar-thumb-slate-900/60`). Gutter: `scrollbar-gutter-auto`, `scrollbar-gutter-stable` (previene layout shift). ([docs](https://tailwindcss.com/blog/tailwindcss-v4-3))
- **`@container-size`**: container queries que responden a altura además de ancho
- **`zoom-*` / `tab-*`**: controlan CSS `zoom` y ancho de tab characters (útil para `<pre>` con tabs)
- **`@variant` apilado**: dos formas válidas — nested `@variant hover { @variant dark { ... } }` Y colon-joined `@variant hover:focus { ... }` (ambas producen CSS equivalente)
- **Default values para utilities funcionales**: utilities que funcionan con o sin valor — `@utility foo { ... }` + `@utility foo-* { ... }` en el mismo bloque
- **Webpack plugin mejorado**: `@tailwindcss/webpack` ahora 2x+ más rápido (3.8x recompilación) — alternativa válida a `@tailwindcss/postcss` para Next.js cuando Turbopack causa problemas
- **Bug Windows + Turbopack**: Tailwind v4 + `@tailwindcss/postcss` + Next.js 16 en Windows crea literal `nul` en project root y panic fatal ([#90860](https://github.com/vercel/next.js/issues/90860)). Workaround: `next dev --webpack`

### OKLCH Color Space

v4 usa OKLCH (perceptualmente uniforme). Chrome 111+, Firefox 113+, Safari 15.4+. Fallbacks sRGB automaticos.

```css
@theme {
  --color-brand: oklch(0.7 0.15 250);  /* preferido */
  --color-brand: hsl(240 80% 60%);     /* legacy, funciona */
}
```

### Namespace reset (override completo)

```css
@theme { --color-*: initial; --color-white: #fff; --color-brand: oklch(0.7 0.15 250); }
```
CryptoDuels: NO para paleta base (rompe shadcn/ui). Solo si paleta completamente propia.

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
- **Estilos renombrados**: `default`/`new-york` legacy → ahora **nova, vega, maia, lyra, mira**. Proyectos existentes no se rompen pero los nuevos ya no usan `new-york`
- **Rhea** (Mar 2026): nuevo estilo compacto — versión más densa de Luma (menor spacing, controles más pequeños, más densidad de información). Disponible en `shadcn/create` para Radix y Base UI. Usa sus propias variables de tamaño en vez de modificar `--spacing` (que sería un multiplicador global)

#### shadcn/ui CLI v4 (Mar 2026) + Apr–May 2026

CLI ya no es solo instalador — es gestor de estado del proyecto. Nuevos flags y comandos clave:
- `--dry-run / --diff / --view`: preview de cambios antes de escribir a disco
- `registry:base`: design system completo en un payload (componentes + CSS vars + fonts + deps)
- Fonts son tipo first-class de registry (`registry:font`)
- `shadcn docs [component]`, `shadcn search @registry/item`, `shadcn apply` (presets)
- **Package imports**: CLI reescribe imports via `package.json#imports` además de `tsconfig.paths` — útil en monorepos
- **Target aliases**: `files[].target` instala bajo dirs configurados (e.g. `ui/ai/`)
- **Multi-registry**: `shadcn build` compone múltiples `registry.json` → `public/r/`
- **shadcn preset**: centraliza tokens y variantes como CSS preset reutilizable
- CryptoDuels: patrón actual (`:root` + `@theme inline`) cumple. No migrar a preset por moda

Ver detalles operativos en [references/architecture.md](references/architecture.md#shadcn-cli-v4).

---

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
Skill v4.7.0 | 2026-05-29 | tailwindcss@4.2.4 (engine pinned) | @tailwindcss/postcss@^4.3.0 (adapter)
Changelog: v4.7.0 scrollbar-gutter-* utilities; @variant colon-joined syntax (hover:focus); default values para utilities funcionales; shadcn Rhea style (compact Luma); tw-animate-css v1.4.0 stable + prefix export, v2.0.0 aún no publicado | v4.6.0 shadcn CLI v4 (Mar 2026): --dry-run/--diff/--view, registry:base, fonts, #imports target aliases, multi-registry; estilos nova/vega/maia/lyra/mira; namespace reset pattern; font-features-* tabular-nums | v4.5.0 Tailwind v4.3 (May 8): scrollbar-auto/thin/none, @container-size, zoom-*, tab-*, stacked @variant, webpack 2x+; adapter 4.3.0 backward-compatible (CryptoDuels PR #395); Windows panic #90860 | v4.4.0 4.2.2→4.2.4 (commit 4d6fcb9), v4.2.3/4 fixes, shadcn/ui Apr 2026, @theme vs @theme inline (#18560) | v4.3.0 4.2.1→4.2.2, tw-animate-css v2.0.0 anunciado, Sileo vs sonner | v4.2.0 v4.1, v4.2 recursion bug, deprecations | v4.0.0-v2.0.0 errores Turbopack, OKLCH, migración, release inicial
