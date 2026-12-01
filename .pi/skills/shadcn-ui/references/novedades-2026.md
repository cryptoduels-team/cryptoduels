# shadcn/ui Novedades 2026

Verificado 2026-11-16. Fuente primaria de todas las entradas: https://ui.shadcn.com/docs/changelog
y `dist-tags.latest` de npm (https://registry.npmjs.org/shadcn → **4.23.0**).

## Changelog del sitio (docs/changelog)

### Octubre 2026 — Trace, Code Block y AI Elements
- `Trace`: pasos de un agente como líneas (icono, título, descripción/status). Estados running/error/pending, líneas anidables, expandibles o con link.
- `Code Block`: código, terminal, logs, diffs; header con acciones, números de línea, wrap, tamaño compacto.
- Ambos para las tres bases (base, radix, aria) en los ocho estilos.
- **AI Elements**: 21 patrones de interfaz agéntica, sin paquete — se copian. Reemplaza a AI SDK Elements. Cada página disponible en `.md` para apuntar a un agente.
- https://ui.shadcn.com/docs/changelog#october-2026---trace-code-block-and-ai-elements

### Septiembre 2026 — paquete `cn`
- Todos los componentes del registry importan `cn` desde el paquete `cn` (no `@/lib/utils`).
- `init` instala `cn` y genera `lib/utils.ts` de una línea (`export { cn } from "cn"`).
- Cada item del registry que usa `cn` lo declara como dependencia → `add` lo instala también en proyectos antiguos.
- Migración (no rompe nada si no se ejecuta): `pnpm dlx shadcn@latest migrate cn`.
- https://ui.shadcn.com/docs/changelog#september-2026---cn · paquete: https://registry.npmjs.org/cn (0.5.2)

### Agosto 2026 — Registries privados de GitHub
- Acceso anónimo primero; credenciales solo si el repo no es público.
- Archivos privados via GitHub Contents API, fijados al commit SHA resuelto.
- Token `GH_TOKEN` solo va a `api.github.com`; las credenciales de `gh` las lee `gh`, nunca el proceso de shadcn.
- CI sin `gh`: `GH_TOKEN`/`GITHUB_TOKEN` con PAT fine-grained, `Contents: Read-only`.
- https://ui.shadcn.com/docs/changelog#august-2026---private-github-registries

### Agosto 2026 — Questionnaire / Human in the Loop
- `@shadcn/react@0.3.x`: primitive `Questionnaire` (multi-step). `@shadcn/helpers`: mock de flujos human-in-the-loop para AI SDK. No aplica a CryptoDuels.

### Julio 2026 — Base UI como default
- Fecha del anuncio: 2026-07-02 (CLI 4.13.0). `init` genera Base UI por defecto; Radix sigue soportado y no se depreca.
- Nuevos proyectos con Radix: `pnpm dlx shadcn@latest init -b radix`.
- Base UI 1.6.0; proyectos en shadcn/create eligen Base UI 2:1 sobre Radix.
- https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default

### Julio 2026 — shadcn/typeset
- Un fichero CSS que posees, no un paquete. Contenedor `typeset` + preset (`.typeset-docs`).
- Tres controles: `--typeset-size`, `--typeset-leading`, `--typeset-flow`. El resto deriva.
- https://ui.shadcn.com/docs/typeset

### Marzo 2026 — shadcn/cli v4
- `info`, `docs`, `view`, `search`/`list`, `build`, `eject`, `migrate`, `apply`, `preset`, `diff`.
- https://ui.shadcn.com/docs/changelog/2026-03-cli-v4

### Febrero 2026 — paquete unificado `radix-ui`
- El estilo `new-york` importa de `radix-ui` en vez de `@radix-ui/react-*`. Migración: `pnpm dlx shadcn@latest migrate radix`.
- https://ui.shadcn.com/docs/changelog/2026-02-radix-ui

## Esquema `components.json` (4.23.0)

Claves reales segun https://ui.shadcn.com/schema.json:
`style`, `tailwind`, `rsc`, `tsx`, `iconLibrary`, `aliases`, `menuColor`, `menuAccent`, `rtl`, `registries`.
**No hay clave `base`**: la base va en `style` como prefijo (`radix-nova`, `base-vega`, `aria-luma`…). Los estilos son
`vega`, `nova`, `maia`, `lyra`, `mira`, `luma`, `sera`, `rhea`; `default` y `new-york` son legacy (Radix).

## CLI Changelog Completo

### 4.23.0 (2026-10-27)
- MCP server migrado a MCP TypeScript SDK v2 (`shadcn/mcp` exporta `McpServer`, `server.registerTool(...)`)

### 4.22.1 (2026-10-18)
- `add --all` y el picker filtran bloques por estilo del proyecto

### 4.22.0 (2026-10-16) — BREAKING
- `shadcn/schema` y `@shadcn/registry/schema` pasan a Zod 4

### 4.21.5 (2026-10-14)
- `ts-morph` eliminado del CLI

### 4.21.4 (2026-10-07)
- `cosmiconfig` reemplazado por alternativa mas ligera

### 4.21.3 (2026-10-06)
- Fix Windows `ERR_REQUIRE_CYCLE_MODULE`

### 4.21.0 (2026-09-04) — Minor + Breaking
- cn package consolidation — `lib/utils` genera export desde paquete `cn`
- Registry components importan `cn` desde paquete `cn` en vez de `@/lib/utils`

### 4.20.1 (2026-09-03) — Patch
- `shadcn migrate cn` preserva leading comments

### 4.20.0 (2026-09-02) — Minor
- `shadcn migrate cn` — migracion automatica de clsx+tailwind-merge al paquete `cn`

### 4.19.1 (2026-08-31) — Patch
- Metadata-only: añade sitio web oficial a metadata del paquete

### 4.19.0 (2026-08-21) — Minor
- Private GitHub registries via GH CLI / GH_TOKEN
- `pnpm dlx shadcn@latest migrate base-color` — migracion automatica de base color

### 4.18.0 (2026-08-13) — Minor + Breaking
- Registries now read from `package.json` in-memory (antes `components.json`)
- Merge registries from `package.json` y `components.json`
- Skip unreadable dirs (EACCES fix)

### 4.17.0 (2026-08-11) — Minor
- SOCKS4/SOCKS5 proxy support via `ALL_PROXY`

### 4.16.1 (2026-07-31) — Patch
- `shadcn build` ENOENT fix para path segments
- Search params forwarded to registries

### 4.16.0 (2026-07-27) — Minor
- `addRegistryItems` config explicita sin `components.json`
- `getRegistriesConfig` + `registries` en `package.json`

### 4.15.0 (2026-07-25) — Minor
- Public `addRegistryItems()` programmatic API

### 4.14.1 (2026-07-23) — Patch
- Base UI Toast support

### 4.14.0 (2026-07-22) — Minor
- Icon migration support

### 4.13.1 (2026-07-17) — Patch
- Security: header leak on cross-origin redirect (#11196)
- Security: path traversal validation (#11191)
- Security: flag injection prevention (#11195)
- React Aria como tercera opcion de primitivas (#11208)

### 4.13.0 (2026-07-03) — Major Break
- base-ui pasa a ser default primitivo (antes Radix UI)
- Base UI pasa a ser la base por defecto; `-b/--base <base>` elige base (base|radix|aria). Base UI 1.6.0

## Recursos

- Repositorio: https://github.com/shadcn/ui
- Changelog: https://github.com/shadcn/ui/releases
- Create: https://ui.shadcn.com
- Docs: https://ui.shadcn.com/docs · CLI: https://ui.shadcn.com/docs/cli
- Changelog por fecha: https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default · /2026-02-radix-ui · /2026-07-typeset
- Themes: https://www.shadcnblocks.com