# shadcn/ui — Novedades 2026

Full details for CLI v4, new primitives, and ecosystem updates. Load when setting up new projects or migrating.

> Verificado: 2026-05-22.

## Package Imports & Target Aliases (`shadcn@4.7.0`, May 2026)

Nueva integración entre CLI y el sistema de módulos de Node.js. Elimina la dependencia exclusiva de `tsconfig.json` paths, útil especialmente en monorepos.

### Package Imports (`package.json#imports`)

El CLI ahora entiende el campo `imports` de `package.json` para:
- Instalar componentes usando alias privados `#...`
- Reescribir imports en tiempo de `add`
- Resolver registros de terceros

```json
{
  "imports": {
    "#components/*": "./src/components/*.tsx",
    "#lib/*":        "./src/lib/*.ts",
    "#hooks/*":      "./src/hooks/*.ts"
  }
}
```

Configurar en `components.json`:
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

Funciona en monorepos donde app-local usa package imports y UI compartida viene de workspace exports.

### Target Aliases en Registry Items

Los items del registry pueden usar aliases `@ui/...` en `files[].target` para instalar en subdirectorios configurados del usuario:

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

Esto instala `prompt-input.tsx` bajo el directorio `ui/ai/` configurado en el proyecto, no en `components/ui/` por defecto.

---

## Component Composition & Sistema Field (Apr 2026)

### Composition Trees

shadcn/ui documenta ahora las jerarquías oficiales de subcomponentes para facilitar la composición correcta (orientado especialmente a agentes de IA).

**Card — nuevo `CardAction`:**
```
Card
├── CardHeader
│   ├── CardTitle
│   ├── CardDescription
│   └── CardAction        ← botón, badge, menú inline dentro del header
├── CardContent
└── CardFooter
```

**Dialog / Sheet:**
```
Dialog
├── DialogTrigger
└── DialogContent
    ├── DialogHeader
    │   ├── DialogTitle       ← obligatorio (sr-only si es visual pero debe estar en DOM)
    │   └── DialogDescription
    ├── {children}
    └── DialogFooter
```

### Sistema Field (form composition)

Nuevo conjunto de primitivos para formularios accesibles. Regla estricta: **nunca usar `div space-y-*` o `grid gap-*` para layout de forms**.

```
FieldSet
├── FieldLegend
├── FieldDescription
└── FieldGroup
    └── Field
        ├── FieldLabel
        ├── Input / Textarea / Switch / Select / ...
        ├── FieldDescription
        └── FieldError          ← acepta Standard Schema issues (Zod, Valibot, ArkType)
```

```typescript
import {
  Field, FieldDescription, FieldError,
  FieldGroup, FieldLabel, FieldSet, FieldLegend,
} from "@/components/ui/field"

// Orientación
<Field orientation="horizontal">...</Field>   // label + control en fila
<Field orientation="responsive">...</Field>   // auto según container @container/field-group

// Standard Schema integration
<FieldError issues={zodResult.issues} />       // lista de errores de cualquier schema validator
```

Documentación completa: `ui.shadcn.com/docs/components/radix/field` y `ui.shadcn.com/docs/forms/`.

---

## `shadcn apply` (Apr 2026) — Aplicar presets a proyecto existente

`apply` es el complemento de `init` para reconfigurar un proyecto sin re-inicializarlo. Reinstala los componentes existentes y actualiza theme, colores, CSS variables, fonts e icons.

```bash
# Apply completo (theme + fonts + componentes)
npx shadcn@latest apply --preset b2D0vQ7G4

# Solo theme
npx shadcn@latest apply --preset b2D0vQ7G4 --only theme

# Solo fonts
npx shadcn@latest apply --preset b2D0vQ7G4 --only font

# Combinado
npx shadcn@latest apply --preset b2D0vQ7G4 --only theme,font
```

Notas clave:
- `apply` mantiene los settings actuales de `base` y `rtl` aunque el preset URL traiga otros valores. Esto evita romper proyectos que ya migraron primitivas.
- `--only` actualmente soporta `theme` y `font` (futuras versiones añadirán otros parts).
- Útil para CryptoDuels al evaluar nuevos themes (Luma, Sera) sin tocar componentes ya customizados.

---

## Sera style (Apr 2026)

Nuevo style typography-first basado en print design. Características:
- Uppercase headings
- Underline controls (en vez de borders/shadows)
- Construido sobre principios de diseño tipográfico clásico

Probar en `shadcn/create` (web) antes de aplicar.

---

## Luma style (Mar 2026)

Inspirado en macOS Tahoe (sin glass). Diseño "calmo":
- Rounded geometry (radio mayor que default)
- Soft elevation (sombras suaves, no flat)
- Breathable layouts (más spacing entre elementos)

Preset Luma incluye: `style: luma`, `baseColor: olive`, `theme: lime`, `chartColor: sky`, `iconLibrary: hugeicons`, `font: geist`. Disponible para Radix y Base UI.

> Para CryptoDuels NO recomendado adoptar Luma/Sera tal cual: el proyecto usa shadcn customizado (no defaults genéricos) con `@phosphor-icons/react` y tokens propios. Estos styles sirven como referencia visual o para mostrar variantes.

---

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
- **`asChild` → `render` prop**: Base UI usa render props (`render={...}`) en vez de `asChild` para composicion — mas explicito, evita bugs de Slot. Eliminar `asChild` globalmente al migrar
- **Floating UI**: Base UI usa `@floating-ui/react` para posicionamiento de popovers (en vez del sistema interno de Radix). Custom popovers deben importar de `@floating-ui/react`
- **`checked` estricto**: Requiere boolean. Nuevo parametro `indeterminate` para seleccion parcial
- **Paquete unificado**: `@base-ui-components/react` es un solo paquete (como el nuevo `radix-ui` unificado)
- **`Select` rework**: `<Select.Content>` + `<Select.Viewport>` no mapean 1:1 — mas cercano a `Select.Content → Select.Popup`. Reorganizar donde se ponen los estilos
- **Bonus**: `<Select multiple>`, Combobox no-dialog y Autocomplete (no existen en Radix)

**Activar Base UI en proyecto existente:**
- Editar `components.json`: `"style": "new-york"` → `"style": "base-vega"`
- O instalar dep directa: `pnpm add @base-ui-components/react`

**Estrategia de migracion Radix → Base UI (4 fases):**
1. **Independent components**: Atomicos sin dependencias internas (Button, Badge)
2. **Composite components**: Con dependencias internas (Dialog, Dropdown)
3. **Native extensions**: Componentes que extienden APIs de Radix directamente
4. **Global regression testing**: Style deviations e interaction issues residuales

NO "big bang" global. Migracion componente-a-componente.

---

## RTL Support (Jan 2026)

Soporte first-class para layouts RTL (arabe, hebreo, persa). El CLI transforma clases en install-time. Habilitar con `rtl: true` en `components.json`.

---

## Visual Styles

Estilos visuales disponibles ademas de `default` y `new-york`:
- **Vega, Nova, Maia, Lyra, Mira** (existentes)
- **Luma** (Mar 2026) — macOS Tahoe sin glass
- **Sera** (Apr 2026) — typography-first / print design

---

## `shadcn preset` Commands (Apr 2026)

Nuevos subcomandos para trabajar con preset codes desde el CLI. Facilita inspeccionar, compartir y pasar presets a agentes de IA sin decodificar manualmente.

```bash
# Decodificar un preset code (muestra style, baseColor, theme, font, iconLibrary...)
npx shadcn@latest preset decode b5owWMfJ8l

# Abrir el preset en el browser (shadcn/create)
npx shadcn@latest preset open b5owWMfJ8l

# Resolver el preset que coincide con la config actual del proyecto
npx shadcn@latest preset resolve
```

`preset decode` devuelve el preset completo + URL compartible (`https://ui.shadcn.com/create?preset=<code>`). Útil para capturar el estado exacto de un diseño y distribuirlo al equipo o a un agente.

---

## Registry namespaced y `shadcn build` (CLI v4)

### Namespaced registries

Instalar componentes de registries de terceros usando sintaxis `@namespace`:

```bash
# Instalar desde registry namespaced
npx shadcn@latest add @acme/button
npx shadcn@latest add @motion-primitives/animated-background

# URL directa (sin namespace)
npx shadcn@latest add https://motion-primitives.com/r/animated-background.json
```

La resolución del namespace se configura en `components.json` o en la sección `registries` del proyecto.

### Composable registries (`shadcn build`)

Registry authors pueden organizar un registry grande en múltiples archivos `registry.json` y componerlos con `shadcn build`. El output es un registry unificado listo para publicar.

```bash
npx shadcn@latest build   # compone registries parciales → registry.json final
```

Útil para equipos que mantienen design systems distribuidos en varios repositorios.

---

## MCP Server (Aug 2025 → actualizado 2026)

shadcn/ui publica un MCP server oficial. Permite a agentes de IA instalar componentes, leer docs y gestionar el registry directamente desde el chat.

### Configuración en Claude Code (`.mcp.json`)

```json
{
  "mcpServers": {
    "shadcn": {
      "command": "npx",
      "args": ["-y", "shadcn", "mcp"]
    }
  }
}
```

Tras añadir, reiniciar Claude Code y ejecutar `/mcp` para verificar la conexión. Si aparece **Connected**, está listo.

### Multi-registry y autenticación privada

El MCP server soporta múltiples registries configurados en `components.json`. Para registries privados, métodos de autenticación soportados: basic auth, bearer token, API key query param, custom headers.

### `shadcn/skills` (CLI v4)

URL: `ui.shadcn.com/docs/skills`. Capa de contexto para coding agents — cubre primitivos Radix/Base UI, APIs, patrones de componentes y workflows de registry. El CLI sabe qué flags pasar y cuándo invocar cada comando. Reduce errores de agentes al generar código que coincide con el design system.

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
- **`tailwindcss-animate` → `tw-animate-css`**: deprecado en favor de `tw-animate-css`. Proyectos nuevos Tailwind v4 lo instalan por defecto. Migrar manualmente: `pnpm remove tailwindcss-animate && pnpm add tw-animate-css` y actualizar imports en tu CSS.
- **CLI flags deprecados**: `--base-color`, `--src-dir`, `--no-base-style` (usar presets en su lugar).
- **`create` deprecado**: alias de `init` en CLI v4.
