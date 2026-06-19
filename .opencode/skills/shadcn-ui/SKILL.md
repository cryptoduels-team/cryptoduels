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

Beautifully designed, accessible, and customizable components built with Radix UI or Base UI and Tailwind CSS. Compatible with React 19 y Tailwind CSS v4. CLI v4.11.0 (Jun 2026): GitHub registries, `shadcn eject`, Rhea style, preset commands, registry include/validate, expanded registry types.

> Verificado: 2026-06-17 (ventana 2026-06-01 → 2026-06-17).

## Core Principles

shadcn/ui is **not a component library**—it's a collection of reusable components that you copy into your project. This gives you:
- **Full ownership**: Components live in your codebase, not node_modules
- **Complete customization**: Modify styling, behavior, and structure freely, including choosing between Radix UI or Base UI primitives
- **No version lock-in**: Update components selectively at your own pace
- **Zero runtime overhead**: No library bundle, just the code you need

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
npx shadcn diff

# Aplicar preset a proyecto existente (Apr 2026)
npx shadcn@latest apply --preset <preset-string>
npx shadcn@latest apply --preset <preset-string> --only theme       # solo theme
npx shadcn@latest apply --preset <preset-string> --only font        # solo fonts
npx shadcn@latest apply --preset <preset-string> --only theme,font  # combinado
```

The CLI:
- Downloads component source code (adapts to your config: Radix vs Base UI)
- Installs required dependencies
- Places files in `components/ui/`
- Updates `components.json` config

**CLI v4 new commands** (March 2026):
- `npx shadcn info` — shows framework, version, CSS vars, installed components, docs links. Useful for AI agent context.
- `npx shadcn docs <component>` — get docs, code, and examples for any component from CLI.
- `npx shadcn add --dry-run <component>` — preview what will be added without writing files.
- `npx shadcn add --diff <component>` — review payload diff before applying.

**Preset commands** (Apr 2026):
- `npx shadcn preset decode <code>` — decode a preset code to see all design parameters.
- `npx shadcn preset resolve` — resolve the preset matching your current project config.
- `npx shadcn preset url <code>` — print the shareable create URL.
- `npx shadcn preset open <code>` — open the preset on shadcn/create in browser.

**shadcn eject** (May 2026):
- `npx shadcn eject` — inline `shadcn/tailwind.css` into global CSS and remove the `shadcn` package dependency. Irreversible. Useful when you want zero runtime CSS dependency.
- `npx shadcn eject -c <dir>` — monorepo: run from specific workspace directory.

**shadcn search** — fuzzy search across configured registries:
- `npx shadcn search <registries...> [query]` — search with optional namespace filter.
- `npx shadcn list @namespace` — list all items in a namespace.
- `npx shadcn view <component>` — inspect component metadata as JSON.

### Package Imports & Target Aliases (`shadcn@4.7.0`, May 2026)

El CLI ahora soporta `package.json#imports` como alternativa a `tsconfig.json` `compilerOptions.paths`. Útil en monorepos donde los archivos de la app usan package imports y los componentes compartidos vienen de workspace packages.

**`package.json`:**
```json
{
  "imports": {
    "#components/*": "./src/components/*.tsx",
    "#lib/*":        "./src/lib/*.ts",
    "#hooks/*":      "./src/hooks/*.ts"
  }
}
```

**`components.json` con alias `#`:**
```json
{
  "aliases": {
    "components": "#components",
    "ui":         "#components/ui",
    "lib":        "#lib",
    "hooks":      "#hooks",
    "utils":      "#lib/utils"
  }
}
```

**Target aliases en registry items** — instalar en subdirectorio configurado (`ui/ai/`):
```json
{
  "files": [
    {
      "path":   "registry/default/ai/prompt-input.tsx",
      "type":   "registry:ui",
      "target": "@ui/ai/prompt-input.tsx"
    }
  ]
}
```

## Project Setup

### Initial Configuration

For **new projects**, use `init` to scaffold a full project (style, fonts, component library):

```bash
npx shadcn@latest init
# Frameworks soportados: Next.js, Vite, Laravel, React Router, Astro, TanStack Start
```

Para **aplicar un preset** (colores, fuentes, radio, icon library en un solo string):

```bash
npx shadcn@latest init --preset <preset-string>
```

> **Nota:** `create` esta deprecado en CLI v4 y es alias de `init`.

This creates `components.json` with your configuration:
- **style**: default, new-york (classic) OR visual styles: Vega, Nova, Maia, Lyra, Mira, **Rhea** (May 2026, compact Luma — tighter spacing, denser surfaces para interfaces de producto), **Luma** (Mar 2026, macOS Tahoe-inspired), **Sera** (Apr 2026, typography-first con uppercase headings y underline controls)
- **baseColor**: slate, gray, zinc, neutral, stone, mauve, olive, mist, taupe
- **cssVariables**: true/false for CSS variable usage
- **tailwind config**: paths to Tailwind files (v3) or CSS file (v4)
- **aliases**: import path shortcuts
- **rsc**: Use React Server Components (yes/no)
- **rtl**: Enable RTL support (optional)

> **Tailwind v4 config:** When using Tailwind CSS v4, `components.json` omits the `tailwind.config` path since configuration is CSS-first. The CLI auto-detects your Tailwind version and adjusts the generated component code accordingly (e.g., using `oklch` colors and `@theme inline` instead of `tailwind.config.ts` theme extensions).

### Required Dependencies

shadcn/ui components require:
- **React** (18+ / 19)
- **Tailwind CSS** (3.x or 4.x — v4 uses CSS-first configuration)
- **Primitives**: Radix UI OR Base UI (depending on your choice during init)
- **class-variance-authority** (for variant styling)
- **clsx** and **tailwind-merge** (for class composition)
- **`tw-animate-css`** (sustituye al deprecado `tailwindcss-animate`; instalado por defecto en proyectos nuevos Tailwind v4)

> **Tailwind v4 note:** With Tailwind CSS v4, there is no `tailwind.config.ts` file. Configuration is done via CSS using `@theme` inline in your stylesheet. The CLI detects your Tailwind version automatically and generates components accordingly.

## Component Architecture

### File Structure
```
src/
├── components/
│   ├── ui/              # shadcn components
│   │   ├── button.tsx
│   │   ├── card.tsx
│   │   └── dialog.tsx
│   └── [custom]/        # your composed components
│       └── user-card.tsx
├── lib/
│   └── utils.ts         # cn() utility
└── app/
    └── page.tsx
```

### The `cn()` Utility

All shadcn components use the `cn()` helper for class merging:

```typescript
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
```

This allows you to:
- Override default styles without conflicts
- Conditionally apply classes
- Merge Tailwind classes intelligently

## Customization Best Practices

### 1. Theme Customization

**Tailwind CSS v3** — Edit your `tailwind.config.ts` and CSS variables in `app/globals.css`:

```css
@layer base {
  :root {
    --background: 0 0% 100%;
    --foreground: 222.2 84% 4.9%;
    --primary: 221.2 83.2% 53.3%;
    /* ... more variables */
  }

  .dark {
    --background: 222.2 84% 4.9%;
    --foreground: 210 40% 98%;
    /* ... dark mode overrides */
  }
}
```

**Tailwind CSS v4** — Use `@theme` inline in your CSS file (no `tailwind.config.ts` needed):

```css
@import "tailwindcss";

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  /* ... map CSS variables to Tailwind tokens */
}

@layer base {
  :root {
    --background: oklch(1 0 0);
    --foreground: oklch(0.145 0 0);
    --primary: oklch(0.205 0.064 270.94);
    /* ... */
  }
  .dark {
    --background: oklch(0.145 0 0);
    --foreground: oklch(0.985 0 0);
    /* ... */
  }
}
```

> In Tailwind v4, `@theme inline` replaces the `extend.colors` block from `tailwind.config.ts`. CSS variables can use `oklch` color format for wider gamut support.

### 2. Component Variants

Use `class-variance-authority` (cva) for variant logic:

```typescript
import { cva } from "class-variance-authority"

const buttonVariants = cva(
  "inline-flex items-center justify-center rounded-md",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground",
        outline: "border border-input",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)
```

### 3. Extending Components

Create wrapper components in `components/` (not `components/ui/`):

```typescript
// components/custom-button.tsx
import { Button } from "@/components/ui/button"
import { Loader2 } from "lucide-react"

export function LoadingButton({ 
  loading, 
  children, 
  ...props 
}: ButtonProps & { loading?: boolean }) {
  return (
    <Button disabled={loading} {...props}>
      {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
      {children}
    </Button>
  )
}
```

## Blocks and Complex Components

shadcn/ui provides complete UI blocks (authentication forms, dashboards, etc.):

1. **List available blocks**: Use `list_blocks` with optional category filter
2. **Get block source**: Use `get_block` with the block name
3. **Install blocks**: Many blocks include multiple component files

Blocks are organized by category:
- **calendar**: Calendar interfaces
- **dashboard**: Dashboard layouts
- **login**: Authentication flows
- **sidebar**: Navigation sidebars
- **products**: E-commerce components

## Radix UI vs Base UI (2026)

shadcn/ui soporta ambas primitivas desde enero 2026. Elegir durante `init --base radix|base-ui`.

| Criterio | Radix UI | Base UI |
|---|---|---|
| Madurez | Battle-tested, 130M+ descargas/mes | v1.0 stable (Dic 2025) |
| Mantenimiento | Más lento post-adquisición WorkOS | Activo — MUI-backed, full-time |
| Cobertura | ~28 componentes | Más amplia (multi-select, combobox, autocomplete) |
| API de composición | `asChild` | Render prop `render={...}` |
| Bundle | Por paquete `@radix-ui/react-*` o unificado `radix-ui` | Un solo paquete `@base-ui-components/react`, tree-shakable |
| Mejor para | Proyectos existentes, Tailwind stacks | Proyectos nuevos, sistemas de diseño complejos |

**Diferencias clave Radix → Base UI:**
- `asChild` → `render` prop: más explícito, evita bugs de Slot
- Base UI usa `@floating-ui/react` para popovers (en vez del sistema interno de Radix)
- `checked` estricto en checkbox: requiere boolean; nuevo param `indeterminate`
- `Select.Content` + `Select.Viewport` → `Select.Content` + `Select.Popup` (no mapean 1:1)
- Bonus Base UI: `<Select multiple>`, Combobox no-dialog, Autocomplete

**Veredicto para CryptoDuels**: seguir con Radix UI (ya integrado). Base UI solo si se necesita multi-select o autocomplete que Radix no ofrece.

## Accessibility

All shadcn/ui components are built on accessible primitives (Radix UI or Base UI, depending on your project configuration), ensuring:
- **Keyboard navigation**: Full keyboard support out of the box
- **Screen reader support**: Proper ARIA attributes
- **Focus management**: Logical focus flow
- **Disabled states**: Proper disabled and aria-disabled handling

When customizing, maintain accessibility:
- Keep ARIA attributes
- Preserve keyboard handlers
- Test with screen readers
- Maintain focus indicators

## Common Patterns

### Form Building
```typescript
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

// Use with react-hook-form for validation
import { useForm } from "react-hook-form"
```

### Dialog/Modal Patterns
```typescript
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
```

### Data Display
```typescript
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
```

## Troubleshooting

### Import Errors
- Check `components.json` for correct alias configuration
- Verify `tsconfig.json` includes the `@` path alias:
  ```json
  {
    "compilerOptions": {
      "paths": {
        "@/*": ["./src/*"]
      }
    }
  }
  ```

### Style Conflicts
- Ensure Tailwind CSS is properly configured
- Check that `globals.css` is imported in your root layout
- Verify CSS variable names match between components and theme

### Missing Dependencies
- Run component installation via CLI to auto-install deps
- Manually check `package.json` for required Radix UI packages
- Use `get_component_metadata` to see dependency lists

### Version Compatibility
- CLI v4.0+ supports React 18/19, Tailwind CSS v3/v4, Next.js 13+ (App Router recommended)
- Frameworks: Next.js, Vite, Laravel, React Router, Astro, TanStack Start
- Primitives: Radix UI or Base UI (choose during `init`)
- `new-york` style uses unified `radix-ui` package (Feb 2026)

### Deprecaciones (Tailwind v4 / CLI v4)
- **`toast` component → `sonner`**: `npx shadcn@latest add toast` ahora imprime advertencia. shadcn recomienda `sonner`, pero **CryptoDuels usa Sileo** (`sileo` npm) para toasts — ver skill `sileo-toast-notifications`. NO instalar `sonner`.
- **`default` style deprecado**: nuevos proyectos usan `new-york` por defecto. `default` sigue funcionando para proyectos existentes.
- **`forwardRef` removidos**: en componentes Tailwind v4, `forwardRef` fue eliminado y los tipos ajustados.
- **`data-slot` attribute**: todos los primitivos tienen ahora un atributo `data-slot` para targeting CSS selectivo (ej: `[data-slot="button"]`). Útil en `globals.css` para estilos globales sin clases dinámicas.

## Anti-patron: Radix Accordion hydration mismatch (React 19)

Radix Accordion → Collapsible usa `useLayoutEffect` para medir `getBoundingClientRect()` y setear `--radix-collapsible-content-height/width` via `style`. En SSR `useLayoutEffect` es no-op → server emite style minificado (`prop:value`), browser normaliza con espacios (`prop: value`) → React 19 detecta attribute mismatch.

**`suppressHydrationWarning` NO ayuda**: en React 19 solo suprime diffs de **texto**, no de atributos (`style`, `className`).

**Fix enterprise**: renderizar el Accordion client-only via `next/dynamic({ ssr: false })` en un wrapper `'use client'`. FAQ/accordions son below-the-fold → zero impacto SEO. Patron usado por Vercel, Linear, Stripe.

**Alternativa CSS-only**: mover animaciones y estados visuales a selectores CSS `[data-slot][data-state]` en `globals.css` en vez de clases Tailwind dinamicas — reduce superficie de diffs de className.

> **Nota:** Todos los primitivos shadcn/ui (CLI v4+) emiten `data-slot="<nombre>"` (ej: `data-slot="dialog-content"`). Usarlo en CSS global es el patron recomendado para overrides de estilo sin tocar el componente.

### Global component overrides via data-slot (patrón BEM adoptado de HeroUI)

Para overrides globales de componentes shadcn sin necesidad de `className` prop threading por cada uso:

```css
/* En globals.css — override global de todos los Button primary */
@layer components {
  [data-slot="button"][data-variant="primary"] {
    @apply bg-accent hover:bg-accent-hover active:scale-[0.97];
  }
  /* Dialog sin fondo blur por defecto */
  [data-slot="dialog-overlay"] {
    @apply backdrop-blur-sm;
  }
}
```

Ventaja: targeting CSS preciso sin acoplamiento a clases Tailwind internas del componente. Si shadcn actualiza sus clases internas, el override sobrevive. Combinable con ARIA: `[data-slot="button"][aria-disabled="true"]`.

## Validation and Quality

Before committing components:
1. **Type check**: Run `tsc --noEmit` to verify TypeScript
2. **Lint**: Run your linter to catch style issues
3. **Test accessibility**: Use tools like axe DevTools
4. **Visual QA**: Test in light and dark modes
5. **Responsive check**: Verify behavior at different breakpoints

## Novedades 2026

Ver detalles completos en [`references/novedades-2026.md`](references/novedades-2026.md). Cargar al configurar proyectos nuevos o migrar.

Resumen de cambios clave:
- **GitHub Registries (`shadcn@4.10.0`, Jun 2026)**: cualquier repositorio público de GitHub puede ser un registry. Añadir `registry.json` en la raíz y usar `npx shadcn@latest add owner/repo/item`. Soporta `list`, `search`, `view` con GitHub sources. No necesita `shadcn build` ni servidor de registry.
- **Registry Include & Validate (May 2026)**: composer grandes registries desde múltiples `registry.json` con `include`. `shadcn registry validate` para validar antes de publicar. `loadRegistry` resuelve includes localmente.
- **shadcn eject (May 2026)**: inlinar `shadcn/tailwind.css` en CSS global y eliminar dependencia del paquete `shadcn`. Irreversible. Útil para eliminar dependencias CSS externas. `npx shadcn eject -c <dir>` para monorepos.
- **Rhea style (May 2026)**: Luma compacto — menor spacing, superficies más densas, controles más pequeños. Pensado para interfaces de producto donde el espacio importa. Mantiene la base redondeada de Luma.
- **Preset commands (Apr 2026)**: `preset decode`, `preset resolve`, `preset url`, `preset open` para inspeccionar, compartir y abrir presets sin decodificar manualmente.
- **Package imports + target aliases (`shadcn@4.7.0`, May 2026)**: CLI soporta `package.json#imports` para alias privados `#...` como alternativa a `tsconfig.json` paths. Target aliases en `files[].target` de registry items para instalar en subdirectorios configurados (`@ui/ai/prompt-input.tsx`). Funciona en monorepos con workspace exports
- **`shadcn apply` (Apr 2026)**: nuevo comando para aplicar preset a proyecto existente sin re-init. Soporta `--only theme`, `--only font`, `--only theme,font` (partial preset apply). Mantiene `base` y `rtl` actuales aunque el preset URL traiga otros valores
- **Sera style (Apr 2026)**: typography-first, basado en print design, con underline controls y uppercase headings
- **Luma style (Mar 2026)**: rounded geometry, soft elevation, breathable layouts (inspired macOS Tahoe sin glass). Disponible en `shadcn/create` para Radix y Base UI
- **CLI v4 (Mar 2026)**: nuevos comandos `info`, `docs`, flags `--dry-run/--diff/--view`, presets portables, `shadcn/skills` para AI agents, fonts como registry type, flag `--monorepo`, `init --template <next|vite|...>`, `init --base <radix|base-ui>`
- **Blocks for Radix and Base UI (Feb 2026)**: todos los blocks (login, signup, sidebar, dashboard) ahora vienen en variantes Radix y Base UI. `npx shadcn add` resuelve la variante automáticamente según `components.json`
- **`radix-ui` package unificado (Feb 2026)**: `new-york` style migra de `@radix-ui/react-*` → `radix-ui`. Script automático: `npx shadcn@latest migrate radix`
- **Base UI support (Jan 2026)**: alternativa a Radix UI. Sin `asChild` (usa render prop `render`). Elegir durante `init --base radix|base-ui`. Para activar Base UI en proyecto existente: cambiar `style: "new-york"` → `style: "base-vega"` en `components.json` o instalar `@base-ui-components/react`
- **`tw-animate-css`** sustituye al deprecado `tailwindcss-animate`. Proyectos nuevos Tailwind v4 lo instalan por defecto
- **Visual Styles**: `default`, `new-york`, Vega, Nova, Maia, Lyra, Mira, **Rhea**, **Luma**, **Sera**
- **Registry types**: `registry:ui`, `registry:block`, `registry:hook`, `registry:lib`, `registry:theme`, `registry:style`, `registry:base`, `registry:font`, `registry:item`
- **Programmatic API (`shadcn/registry`)**: `getRegistryItems`, `resolveRegistryItems`, `searchRegistries`, `getRegistries`, `loadRegistry`, `loadRegistryItem`, schemas Zod para validación. Útil para tooling custom y routes dinámicas.
- **Deprecaciones**: `toast` → Sileo (CryptoDuels) / sonner (otros). `forwardRef` removido. `data-slot` attribute en todos los primitivos. `default` style → `new-york` en proyectos nuevos. `tailwindcss-animate` → `tw-animate-css`
- **MCP Server (Aug 2025)**: instalar componentes + leer docs desde el chat
- **Dark Mode Next.js**: `next-themes` + `<ThemeProvider attribute="class">`
