# shadcn/ui — Novedades 2026

Full details for CLI v4, new primitives, and ecosystem updates. Load when setting up new projects or migrating.

## CLI v4 (Mar 2026) — Update Principal

El CLI ya no es solo un instalador; es una herramienta completa de gestion de proyecto.

### Nuevos comandos

```bash
npx shadcn@latest info          # config del proyecto, componentes instalados, links a docs
npx shadcn@latest docs combobox # docs + ejemplos de un componente directo en terminal
```

### Flags de inspeccion (add)

```bash
npx shadcn@latest add button --dry-run   # archivos afectados sin escribir
npx shadcn@latest add button --diff      # diff contra version local
npx shadcn@latest add button --diff button.tsx  # diff de archivo especifico
npx shadcn@latest add button --view      # payload completo del registry
```

### Presets

Colores, fuentes, radio e icon library empaquetados en un solo string portable.

```bash
npx shadcn@latest init --preset a2r6bw --force
npx shadcn@latest init --preset radix-nova --force
npx shadcn@latest init --reinstall  # actualizar componentes existentes al nuevo preset
npx shadcn@latest init --preset "https://ui.shadcn.com/init?base=radix&style=nova&theme=blue&..." --force
```

### Init templates y primitivas

```bash
npx shadcn@latest init --template next    # scaffold completo (Next.js, Vite, Laravel, React Router, Astro, TanStack Start)
npx shadcn@latest init --base radix       # elegir Radix o Base UI como primitiva
```

Dark mode incluido por defecto para Next.js y Vite.

### `shadcn/skills`

Capa de contexto para coding agents (IA). Cubre primitives Radix/Base UI, APIs, patterns de componentes y workflows de registry.

### Fonts como registry type

Fuentes son first-class — instalar y configurar igual que componentes.

### Nuevos base colors

mauve, olive, mist, taupe (ademas de los existentes).

### Monorepo

Flag `--monorepo` con soporte para Vite, TanStack Start y React Router.

### Deprecaciones

`create` ahora es alias de `init`. Flags `--base-color`, `--src-dir`, `--no-base-style` deprecados.

### Registry enhancements

Tipo `registry:base` permite distribuir un design system completo (componentes, deps, CSS vars, fonts, config) como un solo payload. Tipo `registry:font` para fuentes como first-class items.

```json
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
```

```json
{
  "$schema": "https://ui.shadcn.com/schema/registry-item.json",
  "name": "font-inter",
  "type": "registry:font",
  "font": { "family": "'Inter Variable', sans-serif", "provider": "google", "import": "Inter", "variable": "--font-sans", "subsets": ["latin"] }
}
```

---

## Unified `radix-ui` Package (Feb 2026)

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

---

## Base UI Support (Jan 2026)

Documentacion completa para todos los componentes con Base UI. Se elige durante `init`.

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

---

## RTL Support (Jan 2026)

Soporte first-class para layouts RTL (arabe, hebreo, persa). El CLI transforma clases en install-time. Habilitar con `rtl: true` en `components.json`.

---

## Visual Styles

Nuevos estilos visuales ademas de `default` y `new-york`: Vega, Nova, Maia, Lyra, Mira.

---

## MCP Server (Aug 2025)

shadcn/ui publica un MCP server oficial. Permite a agentes de IA instalar componentes, leer docs y gestionar el registry directamente desde el chat sin salir al terminal.

---

## Ecosistema de Registries Comunitarios

Directorio oficial en `ui.shadcn.com/docs/directory`:

- **Motion Primitives** — 150+ componentes animados con React + Framer Motion
- **Kibo UI** — componentes compuestos y accesibles para shadcn
- **Eldora UI** — componentes con Tailwind CSS y Framer Motion

Instalar desde un registry de terceros:
```bash
npx shadcn@latest add https://motion-primitives.com/r/animated-background.json
```

---

## Dark Mode en Next.js

Usar `next-themes`: envolver root layout con `<ThemeProvider attribute="class">`. Los componentes shadcn adaptan colores via CSS variables al cambiar la clase `.dark` en `<html>`. Recomendado `suppressHydrationWarning` en `<html>`.

---

## Deprecaciones (Tailwind v4 / CLI v4)

- **`toast` component → `sonner`**: `npx shadcn@latest add toast` ahora imprime advertencia. shadcn recomienda `sonner`, pero **CryptoDuels usa Sileo** (`sileo` npm) para toasts — ver skill `sileo-toast-notifications`. NO instalar `sonner`.
- **`default` style deprecado**: nuevos proyectos usan `new-york` por defecto. `default` sigue funcionando para proyectos existentes.
- **`forwardRef` removidos**: en componentes Tailwind v4, `forwardRef` fue eliminado y los tipos ajustados.
- **`data-slot` attribute**: todos los primitivos tienen ahora un atributo `data-slot` para targeting CSS selectivo (ej: `[data-slot="button"]`). Útil en `globals.css` para estilos globales sin clases dinámicas.
