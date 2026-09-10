# shadcn/ui Novedades 2026

## CLI Changelog Completo

### 4.21.0 (2026-09-07) — Minor + Breaking
- cn package consolidation — `lib/utils` genera export desde paquete `cn`
- Registry components importan `cn` desde paquete `cn` en vez de `@/lib/utils`

### 4.20.1 (2026-09-04) — Patch
- `shadcn migrate cn` preserva leading comments

### 4.20.0 (2026-09-03) — Minor
- `npx shadcn migrate cn` — migracion automatica de clsx+tailwind-merge al paquete `cn`

### 4.19.1 (2026-08-31) — Patch
- Metadata-only: añade sitio web oficial a metadata del paquete

### 4.19.0 (2026-08-21) — Minor
- Private GitHub registries via GH CLI / GH_TOKEN
- `npx shadcn migrate base-color` — migracion automatica de base color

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
- Preset system, `--base` ahora obligatorio en init

## Recursos

- Repositorio: https://github.com/shadcn/ui
- Changelog: https://github.com/shadcn/ui/releases
- Create: https://ui.shadcn.com
- Themes: https://www.shadcnblocks.com