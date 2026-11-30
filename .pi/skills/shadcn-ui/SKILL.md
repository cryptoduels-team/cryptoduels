---
name: shadcn-ui
description: >-
  shadcn/ui component catalog, installation, customization, theming, and Radix/Base UI/React Aria integration.
  Use when installing components, customizing themes, building with shadcn blocks, or choosing
  between Radix UI, Base UI, or React Aria primitives.
trigger: "cuando instales componentes shadcn/ui, personalices temas, o elijas entre Radix/Base UI/Aria"
scope: frontend
auto_invoke:
  - "instalar componentes shadcn/ui"
  - "personalizar tema/colores"
  - "construir con shadcn blocks"
  - "elegir primitivos Radix/Base UI/Aria"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# shadcn/ui Component Integration

shadcn/ui is **not a component library** — it's a collection of reusable components you copy into your project. Full ownership, zero runtime overhead, no version lock-in.

> Actualizado 2026-11-16: shadcn CLI **4.23.0** (2026-10-27) [verified] https://github.com/shadcn-ui/ui/releases. 4.22.0 migro `shadcn/schema` y `@shadcn/registry/schema` a Zod 4: usar los tipos exportados (`RegistryItem`, `RegistryItemFile`, `Config`) en vez de `z.infer` sobre los schemas [verified] PR #12298. 4.21.4 elimino `ts-morph` de `@shadcn/registry` (todos los transformers reescritos) [verified] mismo enlace. 4.23.0 migro el MCP server a MCP TypeScript SDK v2: `shadcn/mcp` exporta `McpServer` y se usa `server.registerTool(...)` [verified] PR #12296. 4.22.1: `shadcn add --all` y el picker filtran bloques por estilo del proyecto [verified] PR #12360.

> Verificado: 2026-11-30 (ventana 2026-10-01 → 2026-11-30).
> CLI: **shadcn@4.23.0** — `dist-tags.latest` de npm, publicado 2026-10-27 [verified] https://registry.npmjs.org/shadcn.
> **Estilos y bases (2026, desde 4.23.0):** los estilos están namespaced `<base>-<estilo>` (`radix-*`, `base-*`, `aria-*`) sobre ocho estilos (`vega`, `nova`, `maia`, `lyra`, `mira`, `luma`, `sera`, `rhea`). `new-york` es el estilo legacy = Radix. Ya **no existe la clave `base`** en `components.json` [verified] https://ui.shadcn.com/schema.json + https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default.
> **Catálogo 2026-10:** `Trace` y `Code Block` (para base, radix y aria, en los ocho estilos) y **AI Elements** — 21 patrones de interfaz agéntica, sin paquete que instalar [verified] https://ui.shadcn.com/docs/changelog.
> `tw-animate-css`: **1.4.0** es la última en npm (verificado esta ejecución) [verified] https://registry.npmjs.org/tw-animate-css. CryptoDuels instala `^1.2.0`.
> React: **@shadcn/react@0.3.1** (0.3.0: Questionnaire primitive; 0.3.1: MessageScroller patch).
> **@shadcn/helpers@0.2.0** — human-in-the-loop mocking para AI SDK.
> **@shadcn/registry@0.2.1** — paquete independiente (`@shadcn/registry`), actualiza undici a 7.30.1 [verified] https://github.com/shadcn-ui/ui/releases.

## Component Installation

> **`pnpm dlx`, nunca `npx`** (invariante del repo). Los docs oficiales muestran la pestaña pnpm con la misma forma: `pnpm dlx shadcn@latest <cmd>` [verified] https://ui.shadcn.com/docs/cli.

```bash
# Add a single component
pnpm dlx shadcn@latest add [component-name]

# Add multiple components
pnpm dlx shadcn@latest add button card dialog

# Add all components (with overwrite for updates)
pnpm dlx shadcn@latest add --all --overwrite

# Inspect before applying (CLI v4)
pnpm dlx shadcn@latest add button --dry-run   # list affected files
pnpm dlx shadcn@latest add button --diff      # show diffs vs local
pnpm dlx shadcn@latest add button --view      # inspect full payload

# Check for component updates
pnpm dlx shadcn@latest diff

# Aplicar preset a proyecto existente
pnpm dlx shadcn@latest apply --preset <preset-string> [--only theme|font]
```

**CLI v4 commands:**
- `pnpm dlx shadcn@latest info [--json]` — framework, version, CSS vars, installed components
- `pnpm dlx shadcn@latest docs <component>` — docs, code, examples from CLI
- `pnpm dlx shadcn@latest add --dry-run|--diff [path]|--view [path]` — preview before writing
- `pnpm dlx shadcn@latest eject` — inline `shadcn/tailwind.css` into global CSS (irreversible)
- `pnpm dlx shadcn@latest search <registries...> -q <query>` — fuzzy search across registries (`list` es alias)
- `pnpm dlx shadcn@latest view <items...>` — inspect component metadata as JSON
- `pnpm dlx shadcn@latest build [registry]` — genera el JSON del registry en `public/r`

**Preset commands:**
- `pnpm dlx shadcn@latest preset decode <code>` — decode preset parameters
- `pnpm dlx shadcn@latest preset resolve` — resolve preset matching current config
- `pnpm dlx shadcn@latest preset url <code>` — shareable create URL
- `pnpm dlx shadcn@latest preset open <code>` — open preset on shadcn/create

> `init` añade `@import "shadcn/tailwind.css"` al CSS global: ahí viven las utilidades compartidas de Tailwind v4 (variantes `data-open:`, `data-closed:`, animaciones de accordion). `eject` lo inlinea y elimina la dependencia `shadcn` [verified] https://ui.shadcn.com/docs/cli#eject. CryptoDuels **no** importa `shadcn/tailwind.css` (`app/globals.css` importa `tw-animate-css`): los componentes instalados no dependen de esas utilidades.

## Project Setup

```bash
pnpm dlx shadcn@latest init
pnpm dlx shadcn@latest init --preset <preset-string> -b radix
# create es alias de init
```

This creates `components.json`:
- **style**: desde 4.23.0 el estilo codifica la base como prefijo — `<base>-<estilo>` con `base ∈ {radix, base, aria}` y `estilo ∈ {vega, nova, maia, lyra, mira, luma, sera, rhea}` (ocho estilos). Valores legacy: `default` y `new-york` (= Radix). **No existe una clave `base` separada**: `-b/--base <base>` solo se pasa a `init` [verified] https://ui.shadcn.com/schema.json · https://ui.shadcn.com/docs/cli#init
  - **Default en proyectos nuevos: Base UI** (2026-07-02, CLI 4.13.0). Radix no está deprecado: `pnpm dlx shadcn@latest init -b radix` lo deja como default [verified] https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default
- **baseColor**: slate, gray, zinc, neutral, stone, mauve, olive, mist, taupe
- **cssVariables**: true/false
- **aliases**: import path shortcuts
- **rsc**: yes/no
- **iconLibrary**: `lucide`, `tabler`, `hugeicons`, `phosphor`, `remixicon`, `radix` (lo escribe `migrate icons`)

> **`apps/web/components.json` real (CryptoDuels):** `style: "new-york"` (legacy → Radix + `radix-ui`), `baseColor: "zinc"`, `cssVariables: true`, `rsc: true`, `tailwind.css: "app/globals.css"`, y **aliases no-default**: `ui`/`components` → `@/shared/ui`, `utils`/`lib` → `@/shared/lib`, `hooks` → `@/shared/hooks`. Al añadir un componente, el CLI escribe en `apps/web/src/shared/ui/`; `cn` se importa desde `@/shared/lib/cn` (el helper real es `cn.ts`, no `lib/utils.ts`). Sin `iconLibrary` declarado: los iconos se sustituyen a mano por `@phosphor-icons/react`.

> **Tailwind v4 config:** `components.json` omits `tailwind.config` path. CLI auto-detects Tailwind version and generates components with `@theme inline` + `oklch` colors.

### Required Dependencies

- **React** (19+)
- **Tailwind CSS** (4.x — CSS-first via `@theme inline`)
  - **Pin CryptoDuels: `tailwindcss` 4.2.4 + `@tailwindcss/postcss` ^4.3.5** (desalineo conocido e intencional). Upstream: 4.3.5 es latest (2026-11-06); **sin breaking 4.2.4→4.3.5**; 4.3.4 añadió `@tailwindcss/turbopack` (loader oficial para Next.js con Turbopack) [verified] https://github.com/tailwindlabs/tailwindcss/releases. Sin advisories publicados en el repo tailwindcss [verified] https://github.com/tailwindlabs/tailwindcss/security/advisories.
- **Primitives**: Radix UI, Base UI, or React Aria (three options since 4.13.1, chosen during `init` con `-b`)
  - **Radix = paquete unificado `radix-ui`** desde 2026-02-02: el estilo `new-york` importa `import { Dialog as DialogPrimitive } from "radix-ui"`, no `@radix-ui/react-*`. Migración: `pnpm dlx shadcn@latest migrate radix` [verified] https://ui.shadcn.com/docs/changelog/2026-02-radix-ui
- **class-variance-authority** (cva)
- **clsx** + **tailwind-merge**
- **`tw-animate-css`** (replaces deprecated `tailwindcss-animate`)
  - **1.4.0**: prefix via export separado (`tw-animate-css/prefix`). Ver `pnpm dlx shadcn@latest info` para verificar versión instalada.
- **`react-aria-components`** — necesario solo si se elige `-b aria`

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

> **shadcn@4.21.0 BREAKING — cn package consolidation:**
> Desde 4.21.0, `pnpm dlx shadcn@latest init` instala el paquete `cn` y genera `export { cn } from "cn"` en `lib/utils` en vez de definir `cn` inline. Registry components ahora importan `cn` desde el paquete `cn` en vez de `@/lib/utils`. Fuente primaria: https://ui.shadcn.com/docs/changelog#september-2026---cn
>
> **Decisión pendiente en CryptoDuels:** `apps/web/src/shared/lib/cn.ts` define `cn()` inline con `clsx` + `tailwind-merge` (46 archivos importan `@/shared/lib/cn`). **Sigue funcionando** — `cn` es drop-in de `twMerge(clsx(...))`, misma API, así que nada cambia en el call site. Migrar es opcional:
> - **Migrar:** `pnpm dlx shadcn@latest migrate cn` (desde `apps/web`). Reescribe imports, sustituye composiciones `twMerge(clsx(...))` y **elimina `clsx`/`tailwind-merge` cuando ya nadie los referencia**. Acepta path o glob para migrar por partes: `pnpm dlx shadcn@latest migrate cn "src/**/*.{ts,tsx}"` — en modo scoped instala `cn` pero conserva las deps viejas. **No existe `--dry-run`** en `migrate` (flags reales: `-c`, `-l`, `-y`, `-f`, `-t`): verificar con `git diff` o en una rama [verified] https://ui.shadcn.com/docs/cli#migrate-cn
> - **No migrar:** mantener `cn.ts` inline. Sin warnings, sin deprecation.
> - **Zonas afectadas si se migra:** `apps/web/src/shared/lib/cn.ts` + los 46 imports. Impacto bajo — refactor de import path, no de lógica.
> - **Recomendación:** postergar al próximo ciclo de mantenimiento de dependencias. `cn` en npm está en 0.5.2 [verified] https://registry.npmjs.org/cn.
>
> Fuente: [#11758](https://github.com/shadcn-ui/ui/pull/11758), [release 4.21.0](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.0)

## Customization

### Theme — Tailwind v4 `@theme inline`

> **Dónde vive en CryptoDuels:** los tokens no están en `globals.css` sino en `apps/web/app/tokens/base.css` (`:root`, valores hex fuente-de-verdad) y `apps/web/app/tokens/theme.css` (`@theme inline` → `--color-*`). `app/globals.css` los importa **después** de `tailwindcss` y `tw-animate-css`. Los componentes solo consumen tokens (`bg-accent`, `text-text-muted`): cero hex literals en `.tsx`. Si un componente shadcn trae colores hardcodeados, se traducen a token antes de commitear.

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

**Veredicto CryptoDuels:** seguir con Radix UI. Ya integrado y **anclado por el estilo legacy**: `apps/web/components.json` tiene `"style": "new-york"`, que el CLI resuelve como Radix + paquete unificado `radix-ui` (`^1.8.1` en `apps/web/package.json`; los componentes hacen `import { Dialog as DialogPrimitive } from 'radix-ui'`). Base UI solo si se necesita multi-select/autocomplete que Radix no ofrece.

> **Nota breaking:** Si se crea un proyecto nuevo con `pnpm dlx shadcn@latest init` sin `-b radix`, se generará con Base UI (`style: base-nova`). Siempre `-b radix` explícito en proyectos nuevos.

## React Aria (third primitive, 4.13.1)

shadcn@4.13.1 añadía **React Aria** como tercera opcion de primitivas, además de Radix UI y Base UI. PR #11208 (111 commits, merge 2026-07-17).

| Criterio | Radix UI | Base UI | React Aria |
|---|---|---|---|
| Origen | WorkOS (React) | MUI (React) | Adobe (React/Vue/Svelte) |
| Bundle | `@radix-ui/react-*` | `@base-ui-components/react` | `react-aria-components` |
| Estilos | JS-driven | JS-driven | CSS-first + generated |
| API | `asChild` / props | `render={...}` / props | Componentes React directos |
| Multi-idioma | Sí (dirección) | Sí | Sí (i18n nativo) |
| Formulas | No | No | Sí (NumberField, ComboBox...) |
| CryptoDuels uso | Default — ya integrado | Segunda opcion | Tercera opcion — util para formularios complejos con validacion i18n |

**Migración React → Aria:**
- `import { Button } from "@/components/ui/button"` → `import { Button } from 'react-aria-components'`
- Estilos Tailwind via `react-aria-components` CSS (no CSS generated por JS)
- `cn()` no necesario en componentes Aria — usa `className` nativo
- `react-aria-components` exporta componentes listos para usar con styling por defecto

**Uso en CryptoDuels:** Radix UI como default. React Aria util para formularios complejos con validacion i18n (NumberField, ComboBox, Date Picker). No reemplaza Radix en componentes que ya existen.

> **Nota:** Init con Aria: `pnpm dlx shadcn@latest init -b aria` (genera `style: aria-nova`).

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

- **`toast` → `sonner`**: `pnpm dlx shadcn@latest add toast` imprime advertencia. **CryptoDuels usa Sileo** — NO instalar `sonner`.
- **`default` style deprecado**: nuevos proyectos usan `new-york`.
- **`forwardRef` removidos** en componentes Tailwind v4.
- **`node-fetch` reemplazado** por `fetch` nativo (CLI 4.11.1).

## Seguridad (4.13.1 patch)

shadcn@4.13.1 (2026-07-17) incluye tres patches de seguridad en el CLI registry:

- **#11196**: Drop custom registry headers on cross-origin redirects — previene fuga de credenciales cuando el registry hace redirect a un dominio distinto. Impacto: si un registry compromised redirige, las headers de auth (cookies, bearer tokens) NO se envian al destino redirect.
- **#11191**: Validate file paths for registry items without explicit target — previene path traversal (CVE-style). Impacto: registry malicioso que devuelve `../../../etc/passwd` como ruta de archivo NO puede escribir fuera del directorio del project.
- **#11195**: Prevent flag injection from registry-supplied dependency strings — previene inyeccion de flags npm/yarn al instalar dependencias. Impacto: registry malicioso que devuelve `"--follow-link"` o `"--install-strategy=shallow"` como dependency version NO se ejecutara como flag del package manager.

**Recomendacion CryptoDuels:** mantener CLI actualizado a 4.13.1+. Verificar `pnpm dlx shadcn@latest info` antes de instalar cualquier componente de registries personalizados.

**Registries privados de GitHub (2026-08):** el CLI intenta acceso anónimo primero y solo usa credenciales si el repo no es público; los archivos privados se leen via GitHub Contents API fijados al commit SHA resuelto, y el token de `GH_TOKEN` solo se envía a `api.github.com` (las credenciales de `gh` las lee `gh`, nunca el proceso de shadcn). Para CI, PAT fine-grained con scope al repo y permiso `Contents: Read-only` — nunca un token con scope de organización [verified] https://ui.shadcn.com/docs/changelog#august-2026---private-github-registries.

## Anti-patrones CryptoDuels

### Radix Accordion hydration mismatch (React 19)

`suppressHydrationWarning` NO funciona para diffs de atributos en React 19. Fix: `next/dynamic({ ssr: false })` en wrapper `'use client'`. FAQ/accordions son below-the-fold → zero SEO impact.

### `@theme inline` no `@theme`

CryptoDuels usa Tailwind v4 con `@theme inline` (no `@theme`), que expone variables CSS directamente en el CSS bundle sin necesidad de `extend` en config.

## Novedades 4.14–4.16

### shadcn@4.16.2 (2026-08-06) — Patch

- **#11370**: Mejora `searchRegistries` con `titles` + fuzzy matching — las busquedas ahora buscan en los titulos de los items del registry ademas de los nombres y descripciones, con tolerancia a fallos ortograficos. Mejora significativa en discoverabilidad.
- **#11365**: `searchRegistries` respeta `filter` del registry config para aplicar filtros server-side antes de devolver resultados.

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.16.2)

### @shadcn/react@0.3.0 (2026-08-05) — Major

- **Questionnaire primitive**: nuevo primitivo multi-step para flujos de preguntas encadenadas.
  - Preguntas con validacion por paso, respuestas libre (freeform), y navegacion por teclado completa.
  - Soporte para `next`, `previous`, `submit`, progresion condicional segun respuestas anteriores.
  - Accesibilidad: ARIA flow, focus trap entre steps, `data-slot="questionnaire-*"`.
  - API: `Questionnaire`, `Question`, `Answer`, `QuestionnaireStep`, `QuestionnaireFooter`.
  - Import: `import { Questionnaire, Question, Answer } from "@shadcn/react"`

**Veredicto CryptoDuels:** NO prioridad actual. CryptoDuels no tiene flujos tipo survey/fomulario multi-paso que requieran Questionnaire. Los formularios existentes (login, deposit, withdraw) son de un solo paso o usan flujos separados (pages/routes distinctos). Reevaluar si se implementa onboarding multi-paso, flow de referral con varias questions, o admin wizard de configuracion de juego. Por ahora, mantener el `@shadcn/react` actualizado pero sin instalar el componente — sigue siendo un package de primitivas React, no de componentes UI copiados.

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/%40shadcn%2Freact%400.3.0)

### @shadcn/react@0.3.1 (2026-08-31) — Patch

- **MessageScroller**: marca `data-pending-scroll` en root/viewport hasta aplicar `defaultScrollPosition` (`"end"` o `"last-anchor"`), evitando que un transcript renderizado en servidor parpadee al inicio del hilo al recargar. Un solo parche funcional — **no aplica a CryptoDuels** (sin transcripts SSR); relevante solo si se adopta MessageScroller con chat/transcript server-rendered. [PR #11720](https://github.com/shadcn-ui/ui/pull/11720) · [🔗GitHub release](https://github.com/shadcn-ui/ui/releases/tag/%40shadcn%2Freact%400.3.1)

### shadcn@4.16.1 (2026-07-31) — Patch

- **#11322**: Fix `shadcn build` que fallaba con `ENOENT` cuando registry item names contienen path segments (ej. `extension/foo`) — crea directorios nested antes de escribir.
- **#11352**: Forward search params a registries para search dinamico server-side.

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.16.1)

### shadcn@4.16.0 (2026-07-27) — Minor

- **#11307**: `addRegistryItems` acepta registry configuration explicita sin necesidad de `components.json`.
- **#11304**: `getRegistriesConfig` + soporte de `registries` en `package.json`.

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.16.0)

### shadcn@4.15.0 (2026-07-25) — Minor

- **#11276**: Public API `addRegistryItems` para instalar registry items programaticamente sin invocar CLI.
  ```typescript
  import { addRegistryItems } from "@shadcn/cli"
  await addRegistryItems(items, { cwd: process.cwd() })
  ```

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.15.0)

### shadcn@4.14.1 (2026-07-23) — Patch

- **#11266**: Add Base UI Toast support — toast de Base UI como alternativa a Sonner.

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.14.1)

### shadcn@4.14.0 (2026-07-22) — Minor

- **#11241**: Icon migration support — migracion automatica de iconos entre librerias (Lucide → Phosphor, etc.) via `pnpm dlx shadcn@latest migrate icons`. Comando real y flags: `--from <lib> --to <lib> --yes`; librerias soportadas `lucide`, `tabler`, `hugeicons`, `phosphor`, `remixicon`, `radix` [verified] https://ui.shadcn.com/docs/cli#migrate-icons

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.14.0)

> **CryptoDuels nota:** CryptoDuels usa `@phosphor-icons/react` (Light). Icon migration util si se integra otra libreria (ej. lucide-react) y hay iconos duplicados.

### shadcn@4.18.0 (2026-08-13) — Minor + Breaking

- **#11502**: Breaking — **registries now read from `package.json` in-memory** instead of relying on persisted `components.json`. Schema de `components.json` cambia: `registries` ya no se persisten alli. Los registries se resuelven de `package.json` antes de leer `components.json`.
- **#11501**: Merge registries from `package.json` and `components.json` — permite configurar registries en `package.json` junto al registry de cn.composite (defecto). Se fusionan ambos.
- **#11500**: `search`, `view`, `init` leen registries de `package.json` en memoria — no dependen de `components.json` persisted.
- **#11504, #9248**: Skip unreadable dirs (EACCES fix) — previene crash cuando hay directorios sin permisos.

Breaking change migration — move registries from `components.json` to `package.json`:

```json
// ANTES (components.json) — registries aqui ya no se leen
{
  "registries": {
    "cryptoduels": {
      "path": "https://shadcn.cryptoduels.com",
      "name": "CryptoDuels UI",
      "type": "registry"
    }
  }
}

// DESPUES (package.json) — registries aqui SI se leen (4.18.0+)
{
  "registry": {
    "url": "https://registry.npmjs.org",
    "ssl": true
  },
  "cnpmRegistry": null,
  "cnpmSyncUrl": null,
  "registries": {
    "cryptoduels": {
      "url": "https://shadcn.cryptoduels.com",
      "name": "CryptoDuels UI"
    }
  }
}
```

> **CryptoDuels nota:** Si CryptoDuels usa registries personalizados (ej. `@cryptoduels/ui`), migrar la seccion `registries` de `components.json` a `package.json` al hacer upgrade a 4.18.0+. Si NO usa registries custom, no hay impacto. Verificar con `pnpm dlx shadcn@latest info`.

Fuentes: [🔗4.18.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.18.0), [🔗PR #11502](https://github.com/shadcn-ui/ui/pull/11502), [🔗PR #11501](https://github.com/shadcn-ui/ui/pull/11501), [🔗PR #11500](https://github.com/shadcn-ui/ui/pull/11500), [🔗PR #11504](https://github.com/shadcn-ui/ui/pull/11504), [🔗#9248](https://github.com/shadcn-ui/ui/issues/9248)

### shadcn@4.17.0 (2026-08-11) — Minor

- **#10453**: SOCKS4/SOCKS5 proxy support via `ALL_PROXY` env var. Util para entornos corporativos con proxy.

Fuente: [🔗GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.17.0), [🔗PR #10453](https://github.com/shadcn-ui/ui/pull/10453)

### shadcn@4.19.0 (2026-08-21) — Minor + Patch

- **Private GitHub registries** — soporte para registries privados de GitHub via GH CLI / `GH_TOKEN`. Permite instalar componentes de registries que requieren autenticacion con scopes de GitHub.
  - Auth: `gh auth login` + `GH_TOKEN` en env, o interactivamente.
  - El CLI detecta automaticamente si un registry necesita auth y lo maneja.
  - **CryptoDuels nota:** si en el futuro se crea un registry privado de componentes internos (ej. componentes de compliance/legal que no sean publicos), este feature lo hara posible sin workarounds. Por ahora, los registries de CryptoDuels son publicos → sin impacto inmediato.

- **`pnpm dlx shadcn@latest migrate base-color`** — migracion automatica de base color en `components.json` + `@theme inline` vars. Transforma todas las referencias de colores del esquema anterior al nuevo (slate → zinc, neutral → stone, etc.) de forma coherente en CSS vars, `components.json`, y todos los componentes instalados.
  - Flags reales: `--from <color>`, `--to <color>`, `--yes` — **no `--dry-run`** [verified] https://ui.shadcn.com/docs/cli#migrate-base-color
  - **CryptoDuels nota:** NO aplicar de momento. El tema actual de CryptoDuels esta customizado y una migracion automatica de base color podria romper las paletas personalizadas. Solo considerar si se decide cambiar completamente el base color del project (ej. de zinc → stone) de forma manual planificada.

Fuentes: [🔗GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.19.0)

### shadcn@4.19.1 (2026-08-31) — Patch

- **[metadata-only]** Añade el sitio web oficial de shadcn/ui a los metadata del paquete (PR #11713). Sin cambio funcional en el CLI — todas las features siguen siendo las de 4.19.0. Upgrade seguro, sin acción requerida. Fuente: [🔗GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.19.1)

### @shadcn/helpers@0.2.0 — Human-in-the-Loop AI SDK Mocking

- **`@shadcn/helpers@0.2.0`** introduce mocking human-in-the-loop para AI SDK. Permite interceptar y mockear interacciones de usuario en flujos que involucran IA generativa.
- **CryptoDuels nota:** NO aplicable actualmente. CryptoDuels no usa AI SDK para generacion de contenido. Reevaluar si se integra algun feature de IA generativa (ej. generacion automatica de nombres de duelos, sugerencias de bet).

Fuente: [🔗GitHub release](https://github.com/shadcn-ui/ui/releases/tag/%40shadcn%2Fhelpers%400.2.0)

## Migraciones (`migrate`) — el comando que reemplaza a los scripts ad-hoc

| Migración | Qué hace | CryptoDuels |
|---|---|---|
| `cn` | `clsx` + `tailwind-merge` + `cnfast` → paquete `cn`; acepta path/glob | OPCIONAL — ver §`cn()` Utility |
| `icons` | Cambia de librería de iconos (`lucide`, `tabler`, `hugeicons`, `phosphor`, `remixicon`, `radix`) y actualiza `iconLibrary` | N/A — ya usa `@phosphor-icons/react` |
| `radix` | `@radix-ui/react-*` → paquete unificado `radix-ui` | HECHO — `radix-ui@^1.8.1` |
| `base-color` | Cambia `baseColor` + tokens del tema | NO — el tema está customizado (tokens `@theme` propios) |
| `rtl` | Propiedades físicas → lógicas (`ml-4` → `ms-4`) | N/A — solo `es-ES`/`en` |

Todos: `pnpm dlx shadcn@latest migrate <nombre> [path|glob]`, flags `-y`, `-f/--from`, `-t/--to`, `-l/--list`. Ninguno tiene `--dry-run` [verified] https://ui.shadcn.com/docs/cli#migrate.

## typeset — estilos para HTML/markdown renderizado (Jul 2026)

- **`shadcn/typeset` es un fichero CSS que tú posees**, no un paquete instalable ni una escala de tokens `@theme`. Estiliza todo lo que hay dentro de un contenedor `typeset` (headings, párrafos, listas, tablas) [verified] https://ui.shadcn.com/docs/typeset.
- **Tres controles** por preset: `--typeset-size`, `--typeset-leading`, `--typeset-flow`. Tamaños de heading, indentación de listas y márgenes derivan de esos tres ("rhythm").
- Se usa copiando `typeset.css` junto al CSS principal e importándolo **después** de Tailwind: `@import "tailwindcss"; @import "./typeset.css";`, y envolviendo el contenido en `<div className="typeset typeset-docs">`. Los colores, fuentes y radius salen de los tokens del tema; funciona con streaming.
- **CryptoDuels nota:** NO aplicable hoy — `apps/web` no renderiza markdown (sin `react-markdown`/MDX en `src/` ni `app/`). Relevante solo si aparecen páginas legales/blog renderizadas desde markdown con tipografía propia; en ese caso `typeset.css` sustituye a mano una escala `@theme` inventada.

### shadcn@4.20.0 (2026-09-02) — Minor

- **`pnpm dlx shadcn@latest migrate cn`** ([#11728](https://github.com/shadcn-ui/ui/pull/11728)): herramienta de migración automática que reemplaza `clsx`, `tailwind-merge`, y `cnfast` en proyectos Tailwind v4 por el paquete `cn`. **Sin `--dry-run`**: los flags son `-c`, `-l`, `-y`, `-f`, `-t` [verified] https://ui.shadcn.com/docs/cli#migrate-cn.
  - **CryptoDuels nota:** Solo aplica si se decide migrar. No es automático. Acepta path/glob para migrar por partes. Verificar que `cn.ts` y los imports de `cn` se actualizan correctamente.

Fuente: [release 4.20.0](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.20.0), [#11728](https://github.com/shadcn-ui/ui/pull/11728)

### shadcn@4.20.1 (2026-09-04) — Patch

- **`shadcn migrate cn` preserva leading comments** al ejecutar la migración. Antes, los comments al inicio de archivos se perdían durante la sustitución.

Fuente: [release 4.20.1](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.20.1)

### shadcn@4.21.0 (2026-09-04) — Minor + Breaking

- **cn package consolidation** ([#11758](https://github.com/shadcn-ui/ui/pull/11758)): `pnpm dlx shadcn@latest init` ahora instala paquete `cn` y genera `export { cn } from "cn"` en `lib/utils`. Registry components importan `cn` desde el paquete `cn` en vez de `@/lib/utils`. `twMerge` se usa internamente desde `cn` en vez de `tailwind-merge` directamente.
  - **CryptoDuels:** Ver "Decisión pendiente en CryptoDuels" arriba en la sección `cn()` Utility.

Fuente: [release 4.21.0](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.0), [#11758](https://github.com/shadcn-ui/ui/pull/11758)

### shadcn@4.21.5 (2026-10-14) — Patch

- **#12189**: `ts-morph` eliminado completamente del CLI. Se removía como dependencia ya no necesaria. Menor bundle size, menos dependencias transitivas.

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.5), [#12189](https://github.com/shadcn-ui/ui/pull/12189)

### shadcn@4.21.4 (2026-10-07) — Patch

- **#12142**: `cosmiconfig` reemplazado por alternativa más ligera para configuración del CLI. Mejora de dependencias.

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.4), [#12142](https://github.com/shadcn-ui/ui/pull/12142)

### shadcn@4.21.3 (2026-10-06) — Patch

- **#12148**: Fix Windows `ERR_REQUIRE_CYCLE_MODULE`. Previene crash en Windows cuando el CLI detecta módulos circulares.

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.3), [#12148](https://github.com/shadcn-ui/ui/pull/12148)

### @shadcn/registry@0.2.0 — Nuevo paquete independiente

- Nuevo paquete `@shadcn/registry` desacoplado del CLI principal. Permite consultar registries programáticamente sin instalar el CLI completo.
- **CryptoDuels nota:** Bajo impacto — no se importa `@shadcn/registry` directamente en el proyecto. Útil si en el futuro se necesitan consultas de registry desde scripts o CI.

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.1), [#12141](https://github.com/shadcn-ui/ui/pull/12141)

### shadcn@4.22.0 (2026-10-16) — BREAKING (Zod 4)

- **shadcn/schema** y **@shadcn/registry/schema** ahora exportan **Zod 4** schemas. Breaking: Zod 3 → Zod 4 API changes (`z.string().uuid()` → `z.uuid()`, `z.string().email()` → `z.email()`, etc.).
- **Impacto CryptoDuels:** Bajo. No se importa `shadcn/schema` ni `@shadcn/registry` directamente en el proyecto.
- **Mitigacion:** Si en el futuro se usa `@shadcn/registry` programáticamente, usar los tipos exportados del paquete y actualizar importaciones de Zod 3 → Zod 4.

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.22.0)

### shadcn@4.22.1 (2026-10-18) — Patch

- Post-4.22.0 patch. Upgrade seguro desde 4.22.0+.

Fuente: [npm registry](https://registry.npmjs.org/shadcn)

## Catálogo 2026-10 — Trace, Code Block y AI Elements

- **`Trace`** — lista de líneas (icono + título + descripción/status opcional) para los pasos de un agente: reasoning, tool calls, sources, planes, subagentes. Estados `running`/`error`/`pending` con shimmer, líneas anidables y expandibles. `pnpm dlx shadcn@latest add trace`.
- **`Code Block`** — código, salida de terminal, logs y diffs con header, números de línea, wrap, y tamaño compacto para dentro de un `Trace`. `pnpm dlx shadcn@latest add code-block`.
- Ambos salen **para las tres bases (base, radix, aria) en los ocho estilos**, así que no rompen la elección Radix de CryptoDuels [verified] https://ui.shadcn.com/docs/changelog#october-2026---trace-code-block-and-ai-elements.
- **AI Elements** — 21 patrones de interfaz agéntica (Chat, Prompt Input, Reasoning, Tool, Plan, Subagent…) compuestos a partir de estos primitivos. **No hay paquete que instalar**: cada patrón se copia y el código es tuyo; reemplaza a AI SDK Elements. Cada página existe también en Markdown (`.md`) para apuntar al agente a ella.
- **CryptoDuels nota:** NO aplicable — `apps/web` no tiene superficie agéntica/chat; el único uso de IA en el repo no es una interfaz de chat. Relevante solo si aparece un asistente in-app (p.ej. explicar una derrota del duelo). No instalar `trace`/`code-block` "por si acaso": son componentes copiados que hay que mantener.

## Novedades 2026

Ver [`references/novedades-2026.md`](references/novedades-2026.md) para detalles completos.
