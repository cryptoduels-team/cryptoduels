---
name: shadcn-ui
description: >-
  shadcn/ui component catalog, installation, customization, theming, and Radix/Base UI integration.
  Use when installing components, customizing themes, building with shadcn blocks, or choosing
  between Radix UI and Base UI primitives.
trigger: "cuando instales componentes shadcn/ui, personalices temas, o elijas entre Radix/Base UI"
scope: frontend
auto_invoke:
  - "instalar componentes shadcn/ui"
  - "personalizar tema/colores"
  - "construir con shadcn blocks"
  - "elegir primitivos Radix vs Base UI"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# shadcn/ui Component Integration

shadcn/ui is **not a component library** — it's a collection of reusable components you copy into your project. Full ownership, zero runtime overhead, no version lock-in.

> Verificado: 2026-07-16 (ventana 2026-07-01 → 2026-07-16).
> CLI: **shadcn@4.13.0** — **BREAKING: base-ui ahora default** (antes Radix UI).
> React: **@shadcn/react@0.2.1** (MessageScroller fixes).

## Component Installation

```bash
# Add a single component
npx shadcn@latest add [component-name]

# Add multiple components
npx shadcn@latest add button card dialog

# Add all components (with overwrite for updates)
npx shadcn@latest add --all --overwrite

# Inspect before applying (CLI v4)
npx shadcn@latest add button --dry-run   # list affected files
npx shadcn@latest add button --diff      # show diffs vs local
npx shadcn@latest add button --view      # inspect full payload

# Check for component updates
npx shadcn@latest diff

# Aplicar preset a proyecto existente
npx shadcn@latest apply --preset <preset-string> [--only theme|font|theme,font]
```

**CLI v4 commands:**
- `npx shadcn info` — framework, version, CSS vars, installed components
- `npx shadcn docs <component>` — docs, code, examples from CLI
- `npx shadcn add --dry-run|--diff <component>` — preview before writing
- `npx shadcn eject` — inline `shadcn/tailwind.css` into global CSS (irreversible)
- `npx shadcn search <registries...> [query]` — fuzzy search across registries
- `npx shadcn list @namespace` — list items in a namespace
- `npx shadcn view <component>` — inspect component metadata as JSON

**Preset commands:**
- `npx shadcn preset decode <code>` — decode preset parameters
- `npx shadcn preset resolve` — resolve preset matching current config
- `npx shadcn preset url <code>` — shareable create URL
- `npx shadcn preset open <code>` — open preset on shadcn/create

## Project Setup

```bash
npx shadcn@latest init
npx shadcn@latest init --preset <preset-string>
# create deprecated in CLI v4 — use init
```

This creates `components.json`:
- **style**: `new-york` (default), **Rhea** (compact, denser), **Luma** (macOS), **Sera** (typography-first)
- **base**: `radix` or `base-ui` — **BREAKING 4.13.0: base-ui is now default**
- **baseColor**: slate, gray, zinc, neutral, stone, mauve, olive, mist, taupe
- **cssVariables**: true/false
- **aliases**: import path shortcuts
- **rsc**: yes/no

> **Tailwind v4 config:** `components.json` omits `tailwind.config` path. CLI auto-detects Tailwind version and generates components with `@theme inline` + `oklch` colors.

### Required Dependencies

- **React** (19+)
- **Tailwind CSS** (4.x — CSS-first via `@theme inline`)
- **Primitives**: Radix UI or Base UI (chosen during `init`)
- **class-variance-authority** (cva)
- **clsx** + **tailwind-merge**
- **`tw-animate-css`** (replaces deprecated `tailwindcss-animate`)

## Component Architecture

```
src/
├── components/
│   ├── ui/              # shadcn components
│   └── [custom]/        # composed components
├── lib/
│   └── utils.ts         # cn() utility
```

### The `cn()` Utility

```typescript
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
```

## Customization

### Theme — Tailwind v4 `@theme inline`

```css
@import "tailwindcss";

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
}

@layer base {
  :root {
    --background: oklch(1 0 0);
    --foreground: oklch(0.145 0 0);
    --primary: oklch(0.205 0.064 270.94);
  }
  .dark {
    --background: oklch(0.145 0 0);
    --foreground: oklch(0.985 0 0);
  }
}
```

### Component Variants (CVA)

```typescript
import { cva } from "class-variance-authority"

const buttonVariants = cva(
  "inline-flex items-center justify-center rounded-md",
  {
    variants: {
      variant: { default: "bg-primary text-primary-foreground", outline: "border border-input" },
      size: { default: "h-10 px-4 py-2", sm: "h-9 rounded-md px-3" },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)
```

## base-ui vs Radix UI (BREAKING 4.13.0)

**shadcn@4.13.0 (Jul 3 2026): base-ui is now the default primitive.** Previously Radix UI was default.

| Criterio | Radix UI | Base UI |
|---|---|---|
| Madurez | 130M+ desc/mes, battle-tested | v1.0 stable (Dic 2025), MUI-backed |
| Mantenimiento | WorkOS, más lento | Activo, full-time |
| API | `asChild` | `render={...}` (más explícito) |
| Bundle | `@radix-ui/react-*` / `radix-ui` | `@base-ui-components/react` (unificado) |
| Extra | — | multi-select, Combobox, Autocomplete |

**Migración Radix → Base UI:**
- `asChild` → `render` prop
- `Select.Content` + `Select.Viewport` → `Select.Content` + `Select.Popup`
- `checked` estricto + nuevo `indeterminate` param
- Base UI usa `@floating-ui/react` para popovers

**Veredicto CryptoDuels:** seguir con Radix UI (`--base radix` en `init` o `components.json`). Ya integrado. Base UI solo si se necesita multi-select/autocomplete que Radix no ofrece.

> **Nota breaking:** Si se crea un proyecto nuevo con `npx shadcn@latest init` sin `--base radix`, se generará con base-ui. Siempre especificar `--base radix` explícitamente.

## Accessibility

Todos los componentes shadcn/ui usan primitivas accesibles (Radix UI o Base UI):
- Navegación por teclado completa
- ARIA attributes
- Focus management
- Estados disabled/aria-disabled

## data-slot Overrides (patrón BEM)

Todos los primitivos shadcn/ui (CLI v4+) emiten `data-slot="<nombre>"`:

```css
@layer components {
  [data-slot="button"][data-variant="primary"] {
    @apply bg-accent hover:bg-accent-hover active:scale-[0.97];
  }
  [data-slot="dialog-overlay"] {
    @apply backdrop-blur-sm;
  }
}
```

## Deprecaciones

- **`toast` → `sonner`**: `npx shadcn add toast` imprime advertencia. **CryptoDuels usa Sileo** — NO instalar `sonner`.
- **`default` style deprecado**: nuevos proyectos usan `new-york`.
- **`forwardRef` removidos** en componentes Tailwind v4.
- **`node-fetch` reemplazado** por `fetch` nativo (CLI 4.11.1).

## Anti-patrones CryptoDuels

### Radix Accordion hydration mismatch (React 19)

`suppressHydrationWarning` NO funciona para diffs de atributos en React 19. Fix: `next/dynamic({ ssr: false })` en wrapper `'use client'`. FAQ/accordions son below-the-fold → zero SEO impact.

### `@theme inline` no `@theme`

CryptoDuels usa Tailwind v4 con `@theme inline` (no `@theme`), que expone variables CSS directamente en el CSS bundle sin necesidad de `extend` en config.

## Novedades 2026

Ver [`references/novedades-2026.md`](references/novedades-2026.md) para detalles completos.
