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

Beautifully designed, accessible, and customizable components built with Radix UI or Base UI and Tailwind CSS. Compatible with React 19 and Tailwind CSS v4. CLI v4.0+ (March 2026).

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
```

The CLI:
- Downloads component source code (adapts to your config: Radix vs Base UI)
- Installs required dependencies
- Places files in `components/ui/`
- Updates `components.json` config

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
- **style**: default, new-york (classic) OR visual styles: Vega, Nova, Maia, Lyra, Mira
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

### CLI v4 (Mar 2026) — Update Principal

El CLI ya no es solo un instalador; es una herramienta completa de gestion de proyecto. Cambios clave:

**Nuevos comandos:**
```bash
npx shadcn@latest info          # config del proyecto, componentes instalados, links a docs
npx shadcn@latest docs combobox # docs + ejemplos de un componente directo en terminal
```

**Flags de inspeccion (add):**
```bash
npx shadcn@latest add button --dry-run   # archivos afectados sin escribir
npx shadcn@latest add button --diff      # diff contra version local
npx shadcn@latest add button --diff button.tsx  # diff de archivo especifico
npx shadcn@latest add button --view      # payload completo del registry
```

**Presets:** Colores, fuentes, radio e icon library empaquetados en un solo string portable. Construir presets en `shadcn/create`, previsualizar en vivo, y aplicar con `init --preset <string>`.

```bash
# Aplicar preset por codigo corto
npx shadcn@latest init --preset a2r6bw --force

# Aplicar preset nombrado
npx shadcn@latest init --preset radix-nova --force
npx shadcn@latest init --reinstall  # actualizar componentes existentes al nuevo preset

# Aplicar preset por URL completa
npx shadcn@latest init --preset "https://ui.shadcn.com/init?base=radix&style=nova&theme=blue&..." --force
```

**`shadcn/skills`:** Capa de contexto para coding agents (IA). Cubre primitives Radix/Base UI, APIs, patterns de componentes y workflows de registry. Ayuda a agentes a usar el CLI correctamente.

**Fonts como registry type:** Fuentes son first-class — instalar y configurar igual que componentes.

**Nuevos base colors:** mauve, olive, mist, taupe (ademas de los existentes).

**Init templates y primitivas:**
```bash
npx shadcn@latest init --template next    # scaffold completo (Next.js, Vite, Laravel, React Router, Astro, TanStack Start)
npx shadcn@latest init --base radix       # elegir Radix o Base UI como primitiva
```
Dark mode incluido por defecto para Next.js y Vite.

**Monorepo:** Flag `--monorepo` con soporte para Vite, TanStack Start y React Router.

**Deprecaciones:** `create` ahora es alias de `init`. Flags `--base-color`, `--src-dir`, `--no-base-style` deprecados.

**Registry enhancements:** Tipo `registry:base` permite distribuir un design system completo (componentes, deps, CSS vars, fonts, config) como un solo payload. Tipo `registry:font` para fuentes como first-class items.

```json
// registry:base — design system completo
{
  "$schema": "https://ui.shadcn.com/schema/registry-item.json",
  "name": "my-design-system",
  "type": "registry:base",
  "extends": "none",
  "config": { "style": "my-design-system", "iconLibrary": "lucide", "tailwind": { "baseColor": "slate" } },
  "dependencies": ["tailwind-merge", "clsx", "tw-animate-css", "lucide-react"],
  "registryDependencies": ["utils", "font-geist"],
  "cssVars": { "light": { "background": "oklch(1 0 0)" }, "dark": { "background": "oklch(0.141 0.005 285.823)" } }
}

// registry:font — fuente custom
{
  "$schema": "https://ui.shadcn.com/schema/registry-item.json",
  "name": "font-inter",
  "type": "registry:font",
  "font": { "family": "'Inter Variable', sans-serif", "provider": "google", "import": "Inter", "variable": "--font-sans", "subsets": ["latin"] }
}
```

### Unified `radix-ui` Package (Feb 2026)

El estilo `new-york` ahora usa el paquete unificado `radix-ui` en vez de paquetes individuales `@radix-ui/react-*`.

```diff
- import * as DialogPrimitive from "@radix-ui/react-dialog"
+ import { Dialog as DialogPrimitive } from "radix-ui"
```

Migracion automatica:
```bash
npx shadcn@latest migrate radix
npx shadcn@latest migrate radix "src/components/ui/**"
```

Tras migrar, eliminar paquetes `@radix-ui/react-*` del package.json.

### Blocks para Radix y Base UI (Feb 2026)

Todos los blocks (login, signup, sidebar, dashboard) disponibles en variantes Radix y Base UI.

### Base UI Support (Jan 2026)

Documentacion completa para todos los componentes con Base UI. Todos los ejemplos y blocks disponibles en variantes Radix y Base UI. Se elige durante `init`.

**Diferencias clave Radix → Base UI:**
- **No `asChild`**: Base UI usa render props en vez de `asChild` para composicion — mas explicito, evita bugs de Slot
- **Floating UI**: Base UI usa `@floating-ui/react` para posicionamiento de popovers (en vez del sistema interno de Radix)
- **`checked` estricto**: Requiere boolean. Nuevo parametro `indeterminate` para seleccion parcial
- **Paquete unificado**: Base UI es un solo paquete (como el nuevo `radix-ui` unificado)

**Estrategia de migracion Radix → Base UI:**
- Migracion gradual componente-a-componente, NO "big bang"
- Empezar por componentes atomicos sin dependencias (Button, Badge)
- Luego componentes compuestos (Dialog, Dropdown)
- Eliminar `asChild` globalmente al migrar cada componente

### RTL Support (Jan 2026)

Soporte first-class para layouts RTL (arabe, hebreo, persa). El CLI transforma clases en install-time — si no usas RTL, trabajas con clases familiares (`ml-4`, `left-2`). Habilitar con `rtl: true` en `components.json`.

### Visual Styles

Nuevos estilos visuales ademas de `default` y `new-york`: Vega, Nova, Maia, Lyra, Mira.

### MCP Server (Aug 2025)

shadcn/ui publica un MCP server oficial. Permite a agentes de IA instalar componentes, leer docs y gestionar el registry directamente desde el chat sin salir al terminal.

### Ecosistema de Registries Comunitarios

El directorio oficial en `ui.shadcn.com/docs/directory` lista registries verificados:

- **Motion Primitives** — 150+ componentes animados con React + Framer Motion
- **Kibo UI** — componentes compuestos y accesibles para shadcn
- **Eldora UI** — componentes con Tailwind CSS y Framer Motion

Instalar desde un registry de terceros:
```bash
npx shadcn@latest add https://motion-primitives.com/r/animated-background.json
```

### Dark Mode en Next.js

Usar `next-themes`: envolver root layout con `<ThemeProvider attribute="class">`. Los componentes shadcn adaptan colores via CSS variables al cambiar la clase `.dark` en `<html>`. Recomendado `suppressHydrationWarning` en `<html>`.
