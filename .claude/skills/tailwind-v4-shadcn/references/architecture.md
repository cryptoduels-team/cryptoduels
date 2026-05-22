# Tailwind v4 + shadcn/ui Theming Architecture

## The Four-Step Pattern

Tailwind v4 requires a specific architecture for CSS variable-based theming. This pattern is **mandatory** - skipping or modifying steps will break your theme.

### Step 1: Define CSS Variables at Root Level

Two valid patterns exist. Choose one and be consistent.

**Pattern A: Full `hsl()` at root** (simpler, wrap is done once)
```css
:root {
  --background: hsl(0 0% 100%);
  --foreground: hsl(222.2 84% 4.9%);
}

.dark {
  --background: hsl(222.2 84% 4.9%);
  --foreground: hsl(210 40% 98%);
}
```

**Pattern B: Raw HSL values at root** (shadcn/ui default)
```css
:root {
  --background: 0 0% 100%;
  --foreground: 222.2 84% 4.9%;
}

.dark {
  --background: 222.2 84% 4.9%;
  --foreground: 210 40% 98%;
}
```

**Critical Rules:**
- Define at root level (NOT inside `@layer base`)
- Use `.dark` for dark mode overrides (NOT `.dark { @theme { } }`)
- Never put `:root` or `.dark` inside `@layer base`

### Step 2: Map Variables to Tailwind Utilities

```css
/* Pattern A: variables already contain hsl(), use @theme inline */
@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
}

/* Pattern B: raw values, wrap with hsl() at @theme level */
@theme {
  --color-background: hsl(var(--background));
  --color-foreground: hsl(var(--foreground));
}
```

**Why This Is Required:**
- Tailwind v4 doesn't read `tailwind.config.ts` for colors
- `@theme` / `@theme inline` generates utility classes (`bg-background`, `text-foreground`)
- Without this, utilities like `bg-primary` won't exist

**`@theme` vs `@theme inline`:**
- `@theme inline`: Inlines the resolved value into utilities at build time. Works well with Pattern A where values are static.
- `@theme` (without inline): Preserves CSS variable references in output. Required for Pattern B where `hsl(var(...))` must remain dynamic.

### Step 3: Apply Base Styles

```css
@layer base {
  body {
    background-color: var(--background);  /* NO hsl() wrapper here */
    color: var(--foreground);
  }
}
```

**Critical Rules:**
- ✅ Reference variables directly: `var(--background)`
- ❌ Never double-wrap: `hsl(var(--background))` (already has hsl)

### Step 4: Result - Automatic Dark Mode

With this architecture:
- `<div className="bg-background text-foreground">` works automatically
- No `dark:` variants needed in components
- Theme switches via `.dark` class on `<html>`
- Single source of truth for all colors

---

## Why This Architecture Works

### Color Variable Flow

```
CSS Variable Definition → @theme inline Mapping → Tailwind Utility Class
--background           → --color-background     → bg-background
(with hsl() wrapper)     (references variable)    (generated class)
```

### Dark Mode Switching

```
ThemeProvider toggles `.dark` class on <html>
  ↓
CSS variables update automatically (.dark overrides)
  ↓
Tailwind utilities reference updated variables
  ↓
UI updates without re-render
```

---

## Common Mistakes

### ❌ Mistake 1: Variables Inside @layer base

```css
/* WRONG */
@layer base {
  :root {
    --background: hsl(0 0% 100%);
  }
}
```

**Why It Fails:** Tailwind v4 strips CSS outside `@theme`/`@layer`, but `:root` must be at root level to persist.

### ❌ Mistake 2: Using .dark { @theme { } }

```css
/* WRONG */
@theme {
  --color-primary: hsl(0 0% 0%);
}

.dark {
  @theme {
    --color-primary: hsl(0 0% 100%);
  }
}
```

**Why It Fails:** Tailwind v4 doesn't support nested `@theme` directives.

### Mistake 3: Double hsl() Wrapping

```css
/* WRONG when using Pattern A (values already contain hsl()) */
@layer base {
  body {
    background-color: hsl(var(--background));
    /* Results in hsl(hsl(...)) */
  }
}
```

**Why It Fails:** If `--background` already contains `hsl()`, wrapping again creates `hsl(hsl(...))`.

**Note:** If using Pattern B (raw values like `0 0% 100%`), then `hsl(var(--background))` IS correct in base styles. The rule is: never apply `hsl()` twice.

### Mistake 4: Config-Based Colors

```typescript
// WRONG (tailwind.config.ts)
export default {
  theme: {
    extend: {
      colors: {
        primary: 'hsl(var(--primary))'
      }
    }
  }
}
```

**Why It Fails:** Tailwind v4 completely ignores `theme.extend.colors` in config files.

---

## Best Practices

### 1. Semantic Color Names

Use semantic names, not color values:
```css
--primary      /* ✅ Semantic */
--blue-500     /* ❌ Not semantic */
```

### 2. Foreground Pairing

Every background color needs a foreground:
```css
--primary: hsl(...);
--primary-foreground: hsl(...);
```

### 3. WCAG Contrast Ratios

Ensure proper contrast:
- Normal text: 4.5:1 minimum
- Large text: 3:1 minimum
- UI components: 3:1 minimum

### 4. Chart Colors

Charts need separate variables (don't use hsl wrapper in components):
```css
:root {
  --chart-1: hsl(12 76% 61%);
}

@theme inline {
  --color-chart-1: var(--chart-1);
}
```

Use in components:
```tsx
<div style={{ backgroundColor: 'var(--chart-1)' }} />
```

---

## shadcn CLI v4 (Mar 2026) — Referencia Operativa {#shadcn-cli-v4}

shadcn CLI v4 es un gestor de estado del proyecto, no solo un instalador.

### Flags de inspección (antes de tocar disco)

```bash
pnpm dlx shadcn@latest add button --dry-run   # simula sin escribir nada
pnpm dlx shadcn@latest add button --diff      # compara registry vs local
pnpm dlx shadcn@latest add button --view      # muestra el payload crudo
```

### registry:base — design system en un payload

```bash
# Instala componentes + CSS vars + fonts + deps de una vez
pnpm dlx shadcn@latest add @myorg/design-system
```

`registry:base` permite que un registry externo distribuya un design system completo. Alternativa al `pnpm add` + copy-paste de tokens.

### Fonts first-class

```bash
pnpm dlx shadcn@latest add @myorg/font-geist  # registry:font type
```

### Comandos útiles

```bash
pnpm dlx shadcn@latest docs button      # links + snippets del registry
pnpm dlx shadcn@latest search @registry/item  # buscar en registry externo
pnpm dlx shadcn@latest apply my-preset  # aplicar preset CSS sobre proyecto
```

### Package imports (May 2026)

El CLI reescribe imports usando `package.json#imports` además de `tsconfig.paths`. Útil en monorepos donde el shared UI package usa exports propios:

```json
// package.json
{
  "imports": {
    "#ui/*": "./src/components/ui/*"
  }
}
```

```tsx
// El CLI genera imports como:
import { Button } from '#ui/button'  // en vez de @/components/ui/button
```

### Target aliases (May 2026)

En `registry.json`, `files[].target` acepta aliases:

```json
{
  "files": [
    { "path": "prompt-input.tsx", "target": "$ui/ai/prompt-input.tsx" }
  ]
}
```

`$ui` mapea al dir `ui/` configurado en `components.json`.

### Multi-registry (May 2026)

```bash
pnpm dlx shadcn@latest build  # lee registry.json → genera public/r/
```

Varios `registry.json` se pueden componer sin mantener un único archivo grande.

---

## Official Documentation

- shadcn/ui Tailwind v4 Guide: https://ui.shadcn.com/docs/tailwind-v4
- shadcn/ui Changelog: https://ui.shadcn.com/docs/changelog
- shadcn CLI v4: https://ui.shadcn.com/docs/changelog/2026-03-cli-v4
- shadcn May 2026 (package imports): https://ui.shadcn.com/docs/changelog/2026-05-package-imports-target-aliases
- Tailwind v4 Docs: https://tailwindcss.com/docs
- shadcn/ui Theming: https://ui.shadcn.com/docs/theming
