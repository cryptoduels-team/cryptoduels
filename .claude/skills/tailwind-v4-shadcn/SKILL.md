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
> - `references/common-gotchas.md` — load only when debugging a specific error or unexpected behavior
> - `references/turbopack-tree-shaking.md` — load only when troubleshooting Turbopack CSS tree-shaking issues
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Tailwind v4 + shadcn/ui Production Stack

Versions: tailwindcss@4.x (tested 4.0.6, 4.1.18, 4.2.2) | Production-tested: WordPress Auditor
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

[GitHub #18560](https://github.com/tailwindlabs/tailwindcss/discussions/18560)

`@theme inline` inlinea VALORES en build time. Cuando dark mode cambia las variables CSS, las utilidades no se actualizan porque referenciaron valores hardcoded.

```css
/* Para multi-tema: usar @theme SIN inline */
@custom-variant dark (&:where([data-mode=dark], [data-mode=dark] *));

@theme {
  --color-text-primary: var(--color-slate-900);
  --color-bg-primary: var(--color-white);
}

@layer theme {
  [data-mode="dark"] {
    --color-text-primary: var(--color-white);
    --color-bg-primary: var(--color-slate-900);
  }
}
```

Usar `inline`: tema unico + dark mode toggle (shadcn default).
NO usar `inline`: multi-tema (data-theme="blue"|"green"|etc), switching dinamico.

> Adam Wathan: "It's more idiomatic in v4 for the actual generated CSS to reference your theme variables. I would personally only use inline when things don't work without it."

### 7. @apply con @layer base/components (Breaking Change v4)

[GitHub #17082](https://github.com/tailwindlabs/tailwindcss/discussions/17082)

v4 no "hijackea" `@layer` nativo. Solo clases definidas con `@utility` estan disponibles para `@apply`.

```css
/* v3 (funcionaba) */
@layer components { .custom-button { @apply px-4 py-2 bg-blue-500; } }

/* v4 (requerido) */
@utility custom-button { @apply px-4 py-2 bg-blue-500; }

/* O usar CSS nativo */
@layer base {
  .custom-button {
    padding: 1rem 0.5rem;
    background-color: theme(colors.blue.500);
  }
}
```

### 8. @layer base Styles no se aplican

[GitHub #16002](https://github.com/tailwindlabs/tailwindcss/discussions/16002) | [#18123](https://github.com/tailwindlabs/tailwindcss/discussions/18123)

v4 usa CSS layers nativos. Si no se importan en orden correcto, la precedencia se rompe.

**Opcion 1**: Definir layers explicitamente:
```css
@import "tailwindcss/theme.css" layer(theme);
@import "tailwindcss/base.css" layer(base);
@import "tailwindcss/components.css" layer(components);
@import "tailwindcss/utilities.css" layer(utilities);

@layer base { body { background-color: var(--background); } }
```

**Opcion 2 (recomendada)**: No usar `@layer base`, definir estilos en root level:
```css
@import "tailwindcss";

:root { --background: hsl(0 0% 100%); }
body { background-color: var(--background); }
```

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
| Recursion depth error (v4.2.x) | `@tailwindcss/postcss` + Turbopack | Pinear 4.0.7, usar `@tailwindcss/webpack`, o esperar fix ([#19726](https://github.com/tailwindlabs/tailwindcss/issues/19726) — abierto) |
| CSS "one revision behind" en hot reload | Path relativo `from` en Turbopack rompe dedup | Actualizar a `@tailwindcss/postcss` latest (fix en PR #17554) |
| `postcss.config.ts` no reconocido | Turbopack < Next.js 16.2 | Actualizar a Next.js 16.2+ (soportado desde Mar 2026) |

### 9. Turbopack + Route Groups: Responsive Classes Missing (Dev Only)

Turbopack (Next.js 16 dev) con Tailwind v4 JIT **no genera clases responsive** (`sm:`, `lg:`, `2xl:`) que solo se referencian dentro de route groups con parentesis como `(marketing)/`. Non-prefixed utilities del mismo archivo SI se generan. Production builds (webpack + `@tailwindcss/postcss`) NO estan afectados.

`@source`, `@source inline(...)`, y safelist files no funcionan — Turbopack los ignora.

**Workaround**: usar solo clases responsive que ya estan generadas por archivos fuera del route group.

```tsx
// MAL: sm:grid-cols-4 solo en (marketing)/page.tsx → NO generada en dev
<div className="grid grid-cols-2 sm:grid-cols-4">

// BIEN: lg:grid-cols-4 tambien en kpi-grid.tsx → SI generada
<div className="grid grid-cols-2 lg:grid-cols-4">
```

**Equivalencias comunes**: `sm:text-4xl` → `md:text-4xl`, `sm:grid-cols-4` → `lg:grid-cols-4`, `md:grid-cols-4` → `sm:grid-cols-2 lg:grid-cols-4`.

**Arbitrary values con CSS functions tampoco se generan** en Turbopack:

```tsx
// MAL: clamp() dentro de [] → clase NO generada, computa 0px
<section className="py-[clamp(4rem,6vw,7rem)]">

// BIEN: style prop bypasses Tailwind completamente
<section style={{ paddingBlock: 'clamp(4rem, 6vw, 7rem)' }}>
```

**Patron enterprise para fluid spacing** (Apple, Stripe, Linear): usar `style={{ paddingBlock }}` con `clamp()` para spacing vertical que escala con viewport. `paddingBlock` es shorthand CSS moderno para `padding-top` + `padding-bottom`.

### 10. Turbopack CSS Tree-Shaking (Dev Only)

Turbopack (Next.js 16 dev) + `@tailwindcss/postcss` aplica **tree-shaking agresivo** a globals.css. Production builds NO afectados.

**Resumen**: Turbopack elimina `.class-name` selectors, `@layer base { .class }`, `@utility` page-specific, `:root` vars no mapeadas en `@theme`, `@media` con `[data-attr]`, y `@source`/`@source inline(...)`. Sobreviven: `:root` vars en `@theme` graph, selectores de elemento (`body`), `.dark` via `@custom-variant`, React `style` prop, y `<style dangerouslySetInnerHTML>`.

**Critico**: Turbopack elimina **propiedades individuales** dentro de `:root` no mapeadas via `@theme` (property-level tree-shaking).

**Fix**: Design tokens como constante TypeScript (`satisfies Record<string, CSSProperties>`) + `style` prop para valores no en `@theme`. Para media queries: `<style dangerouslySetInnerHTML>` inline.

Matriz completa con ejemplos: ver [`references/turbopack-tree-shaking.md`](references/turbopack-tree-shaking.md)

---

## Novedades v4

### v4.1 (2025)

- **Text shadows**: `text-shadow-*` utilities (CSS `text-shadow`)
- **Masks**: `mask-*` utilities para imagenes y gradientes como mascaras
- **Colored drop shadows**: soporte de color en `drop-shadow-*`
- **`overflow-wrap`**: utilities para control fino de word wrapping
- **Browser compatibility**: fallbacks mejorados para Safari antiguo (colores, sombras que no renderizaban en v4.0)
- **Bug conocido**: v4.1.18 lanza `RangeError: Invalid code point` con Turbopack build ([#88443](https://github.com/vercel/next.js/discussions/88443)). Fix: usar 4.2.1 o downgrade a 4.0.7

### v4.2 (Feb 2026) → v4.2.2 (Mar 2026, latest)

- **`@tailwindcss/webpack`** — plugin nativo para webpack (alternativa a `@tailwindcss/postcss` para Next.js)
- Nuevas paletas: `mauve`, `olive`, `mist`, `taupe`
- Logical property utilities: `pbs-*`/`pbe-*`, `mbs-*`/`mbe-*`, `inline-*`/`block-*`, `inset-bs-*`/`inset-be-*`
- `font-features-*` utility para `font-feature-settings`
- `aspect-*` permite multiples de `.25`
- **Deprecaciones**: `start-*` y `end-*` reemplazados por `inset-s-*`/`inset-e-*`
- v4.2.2 (Mar 18): Soporte Vite 8, fix crash con prototype properties (`row-constructor`), fix canonicalization de `@property`, mejoras de performance del Oxide scanner
- **Bug conocido v4.2.x**: `CssSyntaxError: Exceeded maximum recursion depth while resolving tailwindcss/utilities` con Turbopack ([#19726](https://github.com/tailwindlabs/tailwindcss/issues/19726)). Afecta `@tailwindcss/postcss` + Next.js 16. **Aun abierto en v4.2.2.** Workaround: pinear a 4.0.7 o usar `@tailwindcss/webpack` directo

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

## Anti-Pattern: Hardcoded colors in components
NEVER use hex/rgba values in Tailwind className:
- `bg-[#131316]` → `bg-background-subtle`
- `text-[#71717a]` → `text-text-muted`
- `shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]` → `shadow-[var(--shadow-inner)]`

This broke CryptoDuels light mode — hardcoded dark colors don't respond to theme changes.
Always create a CSS variable token first, then use the Tailwind class.

---

## Anti-patron: bg-white hardcoded sin variante dark

**NO usar `bg-white` en componentes** — Descubierto en audit-full 2026-02-27.
`bg-white` no responde a dark mode. Detectado en 3+ archivos de dashboard/cards.
Fix: usar `bg-background` (fondo principal), `bg-card` (surfaces), o `bg-muted` (areas secundarias). Estos tokens cambian automaticamente con el tema via CSS variables.

---

## Anti-patron: Tailwind class ordering inconsistency

Clases deben seguir la convención layout-first: `flex` → sizing (`w-full`, `h-*`) → spacing (`gap-*`, `p-*`, `m-*`) → alignment (`items-*`, `justify-*`) → visual (`bg-*`, `text-*`, `border-*`, `rounded-*`).

```tsx
// MAL: orden aleatorio
<div className="flex items-center gap-2 w-full bg-card rounded-md p-3">
// BIEN: layout → sizing → spacing → alignment → visual
<div className="flex w-full p-3 gap-2 items-center bg-card rounded-md">
```

Detectado en 5+ archivos durante Batch 3+4 review. No afecta resultado visual pero dificulta lectura y diff.

---

## Anti-patron: Dual shadow conflict (shadow utility + arbitrary property)

Usar `shadow-[var(--x)]` (utilidad) Y `[box-shadow:...]` (propiedad arbitraria) en el mismo elemento. Solo la ultima declaracion en el CSS compiled gana — la primera queda como no-op.

```tsx
// MAL: dos declaraciones de shadow — solo la ultima aplica
<div className="shadow-[var(--shadow-card)] [box-shadow:0_2px_8px_rgba(0,0,0,0.3)]">
// BIEN: una sola declaracion
<div className="shadow-[var(--shadow-card)]">
```

Preferir siempre el token CSS variable sobre el valor hardcoded.

---

## Anti-patron: Ternary string concatenation en vez de cn()

Duplicar clases base en ambas ramas del ternario es propenso a errores y difícil de mantener.

```tsx
// MAL: clases base duplicadas en ambas ramas
<div className={active ? 'flex items-center gap-2 text-primary' : 'flex items-center gap-2 text-muted'}>
// BIEN: base una vez, solo la clase condicional varía
<div className={cn('flex items-center gap-2', active ? 'text-primary' : 'text-muted')}>
// O con && para un solo estado
<div className={cn('flex items-center gap-2', active && 'text-primary')}>
```

Requiere importar `cn` desde `@/lib/utils`. Descubierto en Batch 3+4 review.

---

Skill v4.3.0 | 2026-03-20 | tailwindcss@4.2.2
Changelog: v4.3.0 Version bump 4.2.1→4.2.2, v4.2.2 fixes (Vite 8, crash fixes, Oxide perf), #19726 confirmado aun abierto en 4.2.2, tw-animate-css v2.0.0 breaking changes anunciados, shadcn/ui estilo new-york default, nota Sileo vs sonner para CryptoDuels, 2 nuevas filas en tabla (CSS one-revision-behind fix, postcss.config.ts Next.js 16.2) | v4.2.0 Added v4.1 features (text-shadow, masks, drop-shadow color, overflow-wrap), v4.2 recursion bug #19726, deprecation start-*/end-*, shadcn/ui updates (data-slot, sonner, forwardRef removal), fixed v4.2 date typo | v4.1.0 Actualizado a 4.2.1, @tailwindcss/webpack, v4.2 features, known v4.1.18 Turbopack bug, tree-shaking matrix movida a references/ | v4.0.0 Error #10: Turbopack CSS tree-shaking | v3.1.0 Next.js/PostCSS | v3.0.0 errores #6-8, OKLCH, migracion | v2.0.0 release inicial
