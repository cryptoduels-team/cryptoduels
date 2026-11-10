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

> Actualizado 2026-11-10: shadcn CLI **4.23.0** (2026-10-27) [verified] https://github.com/shadcn-ui/ui/releases. 4.22.0 migro `shadcn/schema` y `@shadcn/registry/schema` a Zod 4: usar los tipos exportados (`RegistryItem`, `RegistryItemFile`, `Config`) en vez de `z.infer` sobre los schemas [verified] PR #12298. 4.21.4 elimino `ts-morph` de `@shadcn/registry` (todos los transformers reescritos) [verified] mismo enlace. 4.23.0 migro el MCP server a MCP TypeScript SDK v2: `shadcn/mcp` exporta `McpServer` y se usa `server.registerTool(...)` [verified] PR #12296. 4.22.1: `shadcn add --all` y el picker filtran bloques por estilo del proyecto [verified] PR #12360.

> Verificado: 2026-11-10 (ventana 2026-09-07 → 2026-10-20).
> CLI: **shadcn@4.22.1** (4.22.0: Zod 4 breaking; 4.21.x: see below; 4.21.0: `cn` package consolidation).
> React: **@shadcn/react@0.3.1** (0.3.0: Questionnaire primitive; 0.3.1: MessageScroller patch).
> **@shadcn/helpers@0.2.0** — human-in-the-loop mocking para AI SDK.
> **@shadcn/registry@0.2.1** — paquete independiente (`@shadcn/registry`), actualiza undici a 7.30.1 [verified] https://github.com/shadcn-ui/ui/releases.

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
- **base**: `radix`, `base-ui`, or `aria` — **4.13.0 BREAKING: base-ui was default**; **4.13.1: React Aria as third primitive**
- **baseColor**: slate, gray, zinc, neutral, stone, mauve, olive, mist, taupe
- **cssVariables**: true/false
- **aliases**: import path shortcuts
- **rsc**: yes/no

> **Tailwind v4 config:** `components.json` omits `tailwind.config` path. CLI auto-detects Tailwind version and generates components with `@theme inline` + `oklch` colors.

### Required Dependencies

- **React** (19+)
- **Tailwind CSS** (4.x — CSS-first via `@theme inline`)
- **Primitives**: Radix UI, Base UI, or React Aria (three options since 4.13.1, chosen during `init`)
- **class-variance-authority** (cva)
- **clsx** + **tailwind-merge**
- **`tw-animate-css`** (replaces deprecated `tailwindcss-animate`)
  - **1.4.0**: prefix via export separado (`tw-animate-css/prefix`). Ver `npx shadcn info` para verificar versión instalada.
- **`react-aria-components`** — necesario solo si se elige `--base aria`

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
> Desde 4.21.0, `npx shadcn init` instala el paquete `cn` y genera `export { cn } from "cn"` en `lib/utils` en vez de definir `cn` inline. Registry components ahora importan `cn` desde el paquete `cn` en vez de `@/lib/utils`.
>
> **Decisión pendiente en CryptoDuels:** El `lib/utils.ts` existente (con `cn()` definido inline usando `clsx` + `tailwind-merge`) **sigue funcionando** — no hay deprecation. La canonical path ahora es el paquete `cn`, pero el patrón inline es válido. Migrar es opcional:
> - **Migrar:** `npx shadcn migrate cn --dry-run` → verificar impacto → `npx shadcn migrate cn`. Elimina dependencias `clsx` y `tailwind-merge` directas, las consolidando en el paquete `cn`. Verificar con `npx shadcn diff` después.
> - **No migrar:** Mantener `lib/utils.ts` con `cn()` inline. Funciona, sin warnings. Las nuevas components instaladas con `npx shadcn add` seguirán importando desde `@/lib/utils`.
> - **Zonas afectadas si se migra:** `apps/web/src/lib/utils.ts`, cualquier archivo que importe `cn` desde `@/lib/utils` (componentes UI shadcn). Impacto bajo — es un refactor de import path, no de lógica.
> - **Recomendación:** Postergar hasta el próximo ciclo de mantenimiento de dependencias. No es urgente.
>
> Fuente: [#11758](https://github.com/shadcn-ui/ui/pull/11758), [release 4.21.0](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.0)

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

**Uso en CryptoDuels:** Radix UI como default (`--base radix`). React Aria util para formularios complejos con validacion i18n (NumberField, ComboBox, Date Picker). No reemplaza Radix en componentes que ya existen.

> **Nota:** Init con Aria: `npx shadcn@latest init --base aria`.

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

## Seguridad (4.13.1 patch)

shadcn@4.13.1 (2026-07-17) incluye tres patches de seguridad en el CLI registry:

- **#11196**: Drop custom registry headers on cross-origin redirects — previene fuga de credenciales cuando el registry hace redirect a un dominio distinto. Impacto: si un registry compromised redirige, las headers de auth (cookies, bearer tokens) NO se envian al destino redirect.
- **#11191**: Validate file paths for registry items without explicit target — previene path traversal (CVE-style). Impacto: registry malicioso que devuelve `../../../etc/passwd` como ruta de archivo NO puede escribir fuera del directorio del project.
- **#11195**: Prevent flag injection from registry-supplied dependency strings — previene inyeccion de flags npm/yarn al instalar dependencias. Impacto: registry malicioso que devuelve `"--follow-link"` o `"--install-strategy=shallow"` como dependency version NO se ejecutara como flag del package manager.

**Recomendacion CryptoDuels:** mantener CLI actualizado a 4.13.1+. Verificar `npx shadcn info` antes de instalar cualquier componente de registries personalizados.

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

- **#11241**: Icon migration support — migracion automatica de iconos entre librerias (Lucide → Phosphor, etc.) via `npx shadcn icons ...`.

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

> **CryptoDuels nota:** Si CryptoDuels usa registries personalizados (ej. `@cryptoduels/ui`), migrar la seccion `registries` de `components.json` a `package.json` al hacer upgrade a 4.18.0+. Si NO usa registries custom, no hay impacto. Verificar con `npx shadcn info`.

Fuentes: [🔗4.18.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.18.0), [🔗PR #11502](https://github.com/shadcn-ui/ui/pull/11502), [🔗PR #11501](https://github.com/shadcn-ui/ui/pull/11501), [🔗PR #11500](https://github.com/shadcn-ui/ui/pull/11500), [🔗PR #11504](https://github.com/shadcn-ui/ui/pull/11504), [🔗#9248](https://github.com/shadcn-ui/ui/issues/9248)

### shadcn@4.17.0 (2026-08-11) — Minor

- **#10453**: SOCKS4/SOCKS5 proxy support via `ALL_PROXY` env var. Util para entornos corporativos con proxy.

Fuente: [🔗GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.17.0), [🔗PR #10453](https://github.com/shadcn-ui/ui/pull/10453)

### shadcn@4.19.0 (2026-08-21) — Minor + Patch

- **Private GitHub registries** — soporte para registries privados de GitHub via GH CLI / `GH_TOKEN`. Permite instalar componentes de registries que requieren autenticacion con scopes de GitHub.
  - Auth: `gh auth login` + `GH_TOKEN` en env, o interactivamente.
  - El CLI detecta automaticamente si un registry necesita auth y lo maneja.
  - **CryptoDuels nota:** si en el futuro se crea un registry privado de componentes internos (ej. componentes de compliance/legal que no sean publicos), este feature lo hara posible sin workarounds. Por ahora, los registries de CryptoDuels son publicos → sin impacto inmediato.

- **`npx shadcn migrate base-color`** — migracion automatica de base color en `components.json` + `@theme inline` vars. Transforma todas las referencias de colores del esquema anterior al nuevo (slate → zinc, neutral → stone, etc.) de forma coherente en CSS vars, `components.json`, y todos los componentes instalados.
  - Safe: hace dry-run por defecto con `--dry-run`.
  - **CryptoDuels nota:** NO aplicar de momento. El tema actual de CryptoDuels esta customizado y una migracion automatica de base color podria romper las paletas personalizadas. Solo considerar si se decide cambiar completamente el base color del project (ej. de zinc → stone) de forma manual planificada.

Fuentes: [🔗GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.19.0)

### shadcn@4.19.1 (2026-08-31) — Patch

- **[metadata-only]** Añade el sitio web oficial de shadcn/ui a los metadata del paquete (PR #11713). Sin cambio funcional en el CLI — todas las features siguen siendo las de 4.19.0. Upgrade seguro, sin acción requerida. Fuente: [🔗GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.19.1)

### @shadcn/helpers@0.2.0 — Human-in-the-Loop AI SDK Mocking

- **`@shadcn/helpers@0.2.0`** introduce mocking human-in-the-loop para AI SDK. Permite interceptar y mockear interacciones de usuario en flujos que involucran IA generativa.
- **CryptoDuels nota:** NO aplicable actualmente. CryptoDuels no usa AI SDK para generacion de contenido. Reevaluar si se integra algun feature de IA generativa (ej. generacion automatica de nombres de duelos, sugerencias de bet).

Fuente: [🔗GitHub release](https://github.com/shadcn-ui/ui/releases/tag/%40shadcn%2Fhelpers%400.2.0)

## typeset — Systematic Typography (Jul 2026)

- **typeset** es un sistema de tipografia sistematica para Tailwind v4 usando CSS variables. Introducido ~Jul 2026.
- Define escalas tipograficas (font sizes, line heights, letter spacing) como tokens reutilizables via `@theme`.
- Mapea semanticamente: display → heading → body → caption a escalas predefinidas.
- Integra con shadcn/ui para que los componentes hereden tipografia coherente automaticamente.
- Uso: `import "tailwindcss/typeset"` o config explicita en `@theme inline` con `--font-*` variables escaladas.
- **CryptoDuels nota:** CryptoDuels usa Tailwind v4 con `@theme inline` para CSS variables. typeset podria estandarizar las escalas tipograficas actuales (h1-h6 → text-xl, text-lg, etc.). Valor: mejor consistencia tipografica entre componentes shadcn y UI custom. NO urgente — mejorar de forma incremental en la proxima vez que se trabajen tipografias.

Fuente: [🔗typeset en Tailwind CSS docs](https://tailwindcss.com/docs/typography), [🔗shadcn typography integration](https://github.com/shadcn-ui/ui)

### shadcn@4.20.0 (2026-09-03) — Minor

- **`npx shadcn migrate cn`** ([#11728](https://github.com/shadcn-ui/ui/pull/11728)): herramienta de migración automática que reemplaza `clsx`, `tailwind-merge`, y `cnfast` en proyectos Tailwind v4 por el paquete `cn`. Safe: `--dry-run` por defecto.
  - **CryptoDuels nota:** Solo aplica si se decide migrar. No es automático. Usar `--dry-run` primero. Verificar que `lib/utils.ts` y todos los imports de `cn` se actualizan correctamente.

Fuente: [release 4.20.0](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.20.0), [#11728](https://github.com/shadcn-ui/ui/pull/11728)

### shadcn@4.20.1 (2026-09-04) — Patch

- **`shadcn migrate cn` preserva leading comments** al ejecutar la migración. Antes, los comments al inicio de archivos se perdían durante la sustitución.

Fuente: [release 4.20.1](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.20.1)

### shadcn@4.21.0 (2026-09-07) — Minor + Breaking

- **cn package consolidation** ([#11758](https://github.com/shadcn-ui/ui/pull/11758)): `npx shadcn init` ahora instala paquete `cn` y genera `export { cn } from "cn"` en `lib/utils`. Registry components importan `cn` desde el paquete `cn` en vez de `@/lib/utils`. `twMerge` se usa internamente desde `cn` en vez de `tailwind-merge` directamente.
  - **CryptoDuels:** Ver "Decisión pendiente en CryptoDuels" arriba en la sección `cn()` Utility.

Fuente: [release 4.21.0](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.0), [#11758](https://github.com/shadcn-ui/ui/pull/11758)

### shadcn@4.21.5 (2026-09-??) — Patch

- **#12189**: `ts-morph` eliminado completamente del CLI. Se removía como dependencia ya no necesaria. Menor bundle size, menos dependencias transitivas.

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.5), [#12189](https://github.com/shadcn-ui/ui/pull/12189)

### shadcn@4.21.4 (2026-09-??) — Patch

- **#12142**: `cosmiconfig` reemplazado por alternativa más ligera para configuración del CLI. Mejora de dependencias.

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.4), [#12142](https://github.com/shadcn-ui/ui/pull/12142)

### shadcn@4.21.3 (2026-09-??) — Patch

- **#12148**: Fix Windows `ERR_REQUIRE_CYCLE_MODULE`. Previene crash en Windows cuando el CLI detecta módulos circulares.

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.3), [#12148](https://github.com/shadcn-ui/ui/pull/12148)

### @shadcn/registry@0.2.0 — Nuevo paquete independiente

- Nuevo paquete `@shadcn/registry` desacoplado del CLI principal. Permite consultar registries programáticamente sin instalar el CLI completo.
- **CryptoDuels nota:** Bajo impacto — no se importa `@shadcn/registry` directamente en el proyecto. Útil si en el futuro se necesitan consultas de registry desde scripts o CI.

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.1), [#12141](https://github.com/shadcn-ui/ui/pull/12141)

### shadcn@4.22.0 (2026-10-??) — BREAKING (Zod 4)

- **shadcn/schema** y **@shadcn/registry/schema** ahora exportan **Zod 4** schemas. Breaking: Zod 3 → Zod 4 API changes (`z.string().uuid()` → `z.uuid()`, `z.string().email()` → `z.email()`, etc.).
- **Impacto CryptoDuels:** Bajo. No se importa `shadcn/schema` ni `@shadcn/registry` directamente en el proyecto.
- **Mitigacion:** Si en el futuro se usa `@shadcn/registry` programáticamente, usar los tipos exportados del paquete y actualizar importaciones de Zod 3 → Zod 4.

Fuente: [GitHub release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.22.0)

### shadcn@4.22.1 (2026-10-??) — Patch

- Post-4.22.0 patch. Upgrade seguro desde 4.22.0+.

Fuente: [npm registry](https://registry.npmjs.org/shadcn)

## Novedades 2026

Ver [`references/novedades-2026.md`](references/novedades-2026.md) para detalles completos.
