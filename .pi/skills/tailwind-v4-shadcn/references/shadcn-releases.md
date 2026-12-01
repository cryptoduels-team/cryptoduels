# shadcn/ui — catálogo de releases 4.11 → 4.21

> Movido desde `SKILL.md` (split por límite de tamaño del gate `check-staged-token-size`). Contenido íntegro.
> Verified: 2026-11-18. Fuente canónica: [changelog shadcn/ui](https://github.com/shadcn-ui/ui/releases).

## Novedades shadcn 4.20–4.21 (Sep 2026)

- **4.21.0** (Sep 4 2026) — cn package consolidation:
  - Instala `cn@^0.2.4` y genera `export { cn } from "cn"` en `lib/utils` al inicializar ([#11758](https://github.com/shadcn-ui/ui/pull/11758))
  - Components del registry importan `cn` desde el paquete `cn` (no más `tailwind-merge`+`clsx` en `lib/utils`)
  - Internamente usa `twMerge` desde `cn` en vez de `tailwind-merge` ([#11758](https://github.com/shadcn-ui/ui/pull/11758))
  - **Impacto CryptoDuels:** si se inicializa shadcn, `lib/utils.ts` cambiara a `export { cn } from "cn"`. `cn` es un thin-wrapper de `tailwind-merge`+`clsx`. No cambia la API (sigue siendo `cn(...)`), si cambia la dependencia.

- **4.20.1** (Sep 2 2026) — fix: preserve leading comments cuando se corre `npx shadcn migrate cn` ([#11742](https://github.com/shadcn-ui/ui/pull/11742))

- **4.20.0** (Sep 2 2026) — BREAKING: `npx shadcn migrate cn` rompe comentarios y formateo (fixed en 4.20.1). Este comando reemplaza `clsx`+`tailwind-merge`+`cnfast` por `cn` package en proyectos Tailwind v4 ([#11728](https://github.com/shadcn-ui/ui/pull/11728)). **Siempre usar 4.20.1+ para migrate.**

## Novedades shadcn 4.11–4.19

- **4.19.1** (Aug 31 2026): patch metadata-only — web oficial shadcn/ui añadida al package metadata ([#11713](https://github.com/shadcn-ui/ui/pull/11713))
- **`@shadcn/react@0.3.1`** (Aug 31 2026): patch — `data-pending-scroll` en root/viewport de MessageScroller hasta aplicar `defaultScrollPosition` (`"end"`/`"last-anchor"`), evita el flash SSR del inicio del thread en reload ([#11720](https://github.com/shadcn-ui/ui/pull/11720))
- **4.19.0**: Private GitHub registries support, Questionnaire component (multi-step forms, keyboard nav) ([#11307](https://github.com/shadcn-ui/ui/pull/11307))
- **`@shadcn/react@0.3.0`**: Questionnaire component para forms multi-paso con validación, navegación keyboard y step indicators
- **4.16.0**: `addRegistryItems` acepta config explicita (sin `components.json`), `getRegistriesConfig` + registries en package.json ([#11307](https://github.com/shadcn-ui/ui/pull/11307), [#11304](https://github.com/shadcn-ui/ui/pull/11304))
- **4.15.0**: Public API `addRegistryItems` para instalar registry items programaticamente sin CLI ([#11276](https://github.com/shadcn-ui/ui/pull/11276))
- **4.14.1**: Base UI Toast support ([#11266](https://github.com/shadcn-ui/ui/pull/11266))
- **4.14.0**: Icon migration support ([#11241](https://github.com/shadcn-ui/ui/pull/11241))
- **4.13.1**: Security patches (credential leakage, path traversal, flag injection) + React Aria support ([#11196](https://github.com/shadcn-ui/ui/pull/11196), [#11191](https://github.com/shadcn-ui/ui/pull/11191), [#11195](https://github.com/shadcn-ui/ui/pull/11195), [#11208](https://github.com/shadcn-ui/ui/pull/11208))
- **4.13.0**: base-ui default, MessageScroller fixes (scrollAnchor)
- **4.12.0**: `scroll-fade` y `shimmer` utilities
- **4.11.1**: `node-fetch` → native fetch, preserve dependency specifiers
- **4.11.0**: search command improvements
- **4.10.0**: GitHub registries support
- **4.9.0**: `npx shadcn eject`

> Ver [changelog shadcn/ui](https://github.com/shadcn-ui/ui/releases) para detalles.
