# Novedades shadcn/ui 2026

## GitHub Registries (`shadcn@4.10.0`, Jun 2026)

Cualquier repositorio público de GitHub puede ser un registry. Añadir `registry.json` en la raíz y usar `npx shadcn@latest add owner/repo/item`. Soporta `list`, `search`, `view` con GitHub sources. No necesita `shadcn build` ni servidor de registry.

## Registry Include & Validate (May 2026)

Composer grandes registries desde múltiples `registry.json` con `include`. `shadcn registry validate` para validar antes de publicar. `loadRegistry` resuelve includes localmente.

## shadcn eject (May 2026)

Inlinar `shadcn/tailwind.css` en CSS global y eliminar dependencia del paquete `shadcn`. Irreversible. Útil para eliminar dependencias CSS externas. `npx shadcn eject -c <dir>` para monorepos.

## Rhea style (May 2026)

Luma compacto — menor spacing, superficies más densas, controles más pequeños. Pensado para interfaces de producto donde el espacio importa. Mantiene la base redondeada de Luma.

## Preset commands (Apr 2026)

`preset decode`, `preset resolve`, `preset url`, `preset open` para inspeccionar, compartir y abrir presets sin decodificar manualmente.

## Package imports + target aliases (`shadcn@4.7.0`, May 2026)

CLI soporta `package.json#imports` para alias privados `#...` como alternativa a `tsconfig.json` paths. Target aliases en `files[].target` de registry items para instalar en subdirectorios configurados (`@ui/ai/prompt-input.tsx`). Funciona en monorepos con workspace exports.

## `shadcn apply` (Apr 2026)

Nuevo comando para aplicar preset a proyecto existente sin re-init. Soporta `--only theme`, `--only font`, `--only theme,font` (partial preset apply). Mantiene `base` y `rtl` actuales aunque el preset URL traiga otros valores.

## Sera style (Apr 2026)

Typography-first, basado en print design, con underline controls y uppercase headings.

## Luma style (Mar 2026)

Rounded geometry, soft elevation, breathable layouts (inspired macOS Tahoe sin glass). Disponible en `shadcn/create` para Radix y Base UI.

## CLI v4 (Mar 2026)

Nuevos comandos `info`, `docs`, flags `--dry-run/--diff/--view`, presets portables, `shadcn/skills` para AI agents, fonts como registry type, flag `--monorepo`, `init --template <next|vite|...>`, `init --base <radix|base-ui>`.

## Blocks for Radix and Base UI (Feb 2026)

Todos los blocks (login, signup, sidebar, dashboard) ahora vienen en variantes Radix y Base UI. `npx shadcn add` resuelve la variante automáticamente según `components.json`.

## `radix-ui` package unificado (Feb 2026)

`new-york` style migra de `@radix-ui/react-*` → `radix-ui`. Script automático: `npx shadcn@latest migrate radix`.

## Base UI support (Jan 2026)

Alternativa a Radix UI. Sin `asChild` (usa render prop `render`). Elegir durante `init --base radix|base-ui`. Para activar Base UI en proyecto existente: cambiar `style: "new-york"` → `style: "base-vega"` en `components.json` o instalar `@base-ui-components/react`.

## `tw-animate-css`

Sustituye al deprecado `tailwindcss-animate`. Proyectos nuevos Tailwind v4 lo instalan por defecto.

## Visual Styles

`default`, `new-york`, Vega, Nova, Maia, Lyra, Mira, **Rhea**, **Luma**, **Sera**.

## Registry types

`registry:ui`, `registry:block`, `registry:hook`, `registry:lib`, `registry:theme`, `registry:style`, `registry:base`, `registry:font`, `registry:item`.

## Programmatic API (`shadcn/registry`)

`getRegistryItems`, `resolveRegistryItems`, `searchRegistries`, `getRegistries`, `loadRegistry`, `loadRegistryItem`, schemas Zod para validación. Útil para tooling custom y routes dinámicas.

## Deprecaciones

- `toast` → Sileo (CryptoDuels) / sonner (otros)
- `forwardRef` removido en componentes Tailwind v4
- `data-slot` attribute en todos los primitivos
- `default` style → `new-york` en proyectos nuevos
- `tailwindcss-animate` → `tw-animate-css`

## MCP Server (Aug 2025)

Instalar componentes + leer docs desde el chat.

## Dark Mode Next.js

`next-themes` + `<ThemeProvider attribute="class">`.
