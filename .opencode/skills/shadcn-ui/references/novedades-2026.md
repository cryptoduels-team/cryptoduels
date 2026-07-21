# shadcn/ui Novedades 2026

## shadcn@4.13.1 — Jul 17 2026 (patch)
- **Security: Drop custom registry headers on cross-origin redirects** (#11196) — previene fuga de credenciales en redirects.
- **Security: Validate file paths for registry items** (#11191) — previene path traversal en items sin target explicito.
- **Security: Prevent flag injection from registry-supplied dependency strings** (#11195) — previene inyeccion de flags npm/yarn.
- **React Aria support added** (#11208) — tercera opcion de primitivas (Radix, Base UI, React Aria). 111 commits.

## shadcn@4.13.0 — Jul 3 2026 (BREAKING)
**`base-ui is now default`** — previously Radix UI was the default primitive. All new `npx shadcn init` projects without `--base` flag now get base-ui.

## shadcn@4.12.0 — Jun 26 2026
- `scroll-fade` and `shimmer` CSS utilities
- Added to the built-in animation utilities

## @shadcn/react@0.2.1 — Jul 8 2026
- Fix MessageScroller autoScroll around anchored turns: anchor hold hands off to follow-output when streamed reply fills viewport
- Fix MessageScroller abandoning newly appended scrollAnchor placement when autoScroll is enabled
- Fix MessageScroller firing "ResizeObserver loop completed with undelivered notifications" — coalesces into rAF

## @shadcn/react@0.2.0 — Jun 30 2026
- Initial release of `@shadcn/react` — MessageScroller component for AI/streaming chat UIs

## shadcn@4.11.1 — Jun 26 2026
- Replaced `node-fetch` with native `fetch` (shrink dep footprint)
- Preserve existing dependency specifiers in package.json when running `shadcn add`

## shadcn@4.10.0 — Jun 2026
- **GitHub Registries**: install components from public/private GitHub repositories (not just the default registry)
- `include` and `validate` commands in registry.json
- Configurable registry discovery

## shadcn@4.9.0+ / 4.8.1 — May 2026
- `scroll-fade` utility (scroll-aware fade gradient)
- Shimmer CSS animation utility
- Rhea style (compact Luma — tighter spacing, denser surfaces)
- Style palette: Vega, Nova, Maia, Lyra, Mira, Rhea, Luma, Sera

## shadcn@4.8.x — May 2026
- `shadcn eject`: inline `shadcn/tailwind.css` into global CSS, remove package dependency (irreversible)
- `shadcn info`: show framework, version, CSS vars, installed components, docs links
- `shadcn docs <component>`: docs, code, examples from CLI directly

## shadcn@4.7.0 — May 2026
- **Package imports** support: use `package.json#imports` as alternative to `tsconfig.json` paths
- **Target aliases** in registry items: install to custom subdirectory (`ui/ai/prompt-input.tsx` → `@ui/ai/prompt-input.tsx`)
- Package imports example:
  ```json
  {
    "imports": { "#components/*": "./src/components/*.tsx" },
    "aliases": { "components": "#components", "ui": "#components/ui" }
  }
  ```

## shadcn@4.6.0 — Apr 2026
- **Preset commands**: `npx shadcn preset decode|resolve|url|open <code>`
- Preset info in `npx shadcn info`
- Presets encode: colors, fonts, radius, icon library in a single string

## shadcn@4.5.0 — Apr 2026
- `--pointer` option to `init`: enables `cursor: pointer` on buttons

## shadcn@4.4.0 — Apr 2026
- `apply --only theme|font|theme,font`: subset preset application
- Fix `chartColor` in presets
- `create` deprecated → alias of `init`

## shadcn@4.3.0 — Apr 2026
- **Sera** style: typography-first, uppercase headings, underline controls

## shadcn@4.2.0 — Apr 2026
- `shadcn apply`: apply preset to existing project (one command for colors + fonts + theme)

## shadcn@4.1.2 — Mar 2026
- **Luma** style: macOS Tahoe-inspired
- HTTP content negotiation: `Accept: application/vnd.shadcn.v1+json` for custom registries
- `init` only runs template post-init hooks for newly created projects (fix idempotency)

## shadcn@4.0 — 2026
- Full v4 rewrite
- Tailwind CSS v4 support (CSS-first config, `@theme inline`)
- React 19 support
- Base UI support (Radix or Base UI primitives)
- New-york style default
- `data-slot` attribute on all primitives for CSS targeting
- ForwardRef removed from v4 components
- Frameworks: Next.js, Vite, Laravel, React Router, Astro, TanStack Start