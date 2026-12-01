---
name: redesign-existing-projects
description: Upgrades existing websites and apps to premium quality. Audits current design, identifies generic AI patterns, and applies high-end design standards. CryptoDuels-adapted — Web3 gaming UX-first, gradual blockchain onboarding, Core Web Vitals conversion focus, mobile-first progressive enhancement. Works with any CSS framework or vanilla CSS.
scope: frontend
auto_invoke:
  - "Use when relevant: Upgrades existing websites and apps to premium quality"
---

> Verificado: 2026-12-01. Next.js **16.4.5** (pin exacto del proyecto) — última LTS 16.4.6 (2026-11-09, solo backports: Tailwind 4.3.3 en create-next-app, compresión de route handlers, GC de Turbopack) ([release v16.4.6](https://github.com/vercel/next.js/releases/tag/v16.4.6)). El pin 16.4.5 ya cierra los **7 advisories moderados de noviembre** (`use cache` cross-tenant, cache leak por root params, cache poisoning de shells en Cache Components, cache disclosure con argumentos binarios, response injection self-hosted, SVG rejection bypass en image optimization, HttpOnly cookie en Edge) ([release v16.4.5](https://github.com/vercel/next.js/releases/tag/v16.4.5)); 16.4.6 no aporta seguridad. `next/image`: **`priority` DEPRECADO desde Next.js 16** → usar `preload`, o `loading="eager"` + `fetchPriority="high"` ([docs](https://nextjs.org/docs/app/api-reference/components/image)). `images.formats` sigue con default `['image/webp']`: **AVIF es opt-in, no viene activado**; `images.qualities` default `[75]`; `images.localPatterns` exige `search` si las imágenes locales llevan query string (todo en la [referencia de image](https://nextjs.org/docs/app/api-reference/components/image)).
>
> React 19.3.1 (proyecto) — última 19.3.1. Tailwind: `tailwindcss` 4.2.4 es el pin directo, pero `@tailwindcss/postcss` ^4.3.5 arrastra 4.3.5 en `pnpm-lock.yaml`, así que las utilidades 4.3.x sí existen en el compilador; última 4.3.5 (2026-11-06, fixes sin breaking 4.2→4.3) ([CHANGELOG](https://github.com/tailwindlabs/tailwindcss/blob/main/CHANGELOG.md)). tailwind-merge 3.7.0 (lockfile; el proyecto usa clsx + tailwind-merge, NO el paquete `cn`). motion ^14.8.0 (proyecto) — última **14.14.0** (2026-11-13) ([CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)). web-vitals última **6.2.3** (2026-10-05), la línea 6.x sigue vigente ([registry](https://registry.npmjs.org/web-vitals)). TanStack Query ^5.107.1 (proyecto) — última 5.108.0. zod 4.6.7 (proyecto) — última 4.6.7. shadcn CLI 4.23.0 solo actualiza el servidor MCP a SDK v2, sin impacto en componentes ni en el registry ([release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.23.0)); el `cn` package migration de 4.20/4.21 sigue disponible sin aplicar (nota abajo). **Base UI es el default de shadcn para proyectos nuevos desde jul 2026** (v1.0 lanzada feb 2026 por el equipo MUI; Radix y React Aria siguen disponibles) ([docs](https://ui.shadcn.com/docs/components)). Este repo está anclado a Radix (estilo legacy `new-york`): la migración **no está ordenada**, solo es anotable como horizonte; cualquier superficie shadcn nueva se instala con base Radix explícita (detalle en `shadcn-ui`). Novedades del catálogo: `Code Block` y `Trace` (marcados "New"), más `Button Group`, `Attachment`, `Marker`, `Kbd` ([docs](https://ui.shadcn.com/docs/components)). Tailwind: `@tailwindcss/turbopack` (4.3.4) es el loader oficial para Next.js en Turbopack — horizonte ligado al pin directo 4.2.4, que el repo decide; no lo exijas en un rediseño ([releases](https://github.com/tailwindlabs/tailwindcss/releases)).
>
> Google CWV thresholds sin cambios: LCP ≤2.5s / INP ≤200ms / CLS ≤0.1 al p75 — [web.dev/articles/vitals](https://web.dev/articles/vitals), dateModified 2024-10-31. CrUX publica desde sep/oct 2026 variantes **experimentales** con soft-navigation y prevé la inclusión oficial en **mayo 2027**: sirven para diagnosticar SPAs, no como gate ([release notes](https://developer.chrome.com/docs/crux/release-notes)). framer-motion → `motion/react` (Q2 2026). GSAP 3.15.1: `easeReverse` nuevo, `yoyoEase` deprecado ([release](https://github.com/greensock/GSAP/releases/tag/3.15.0)). Phosphor: exports sin sufijo `Icon` deprecados desde 2.1.8 → usar `*Icon` ([release](https://github.com/phosphor-icons/react/releases/tag/v2.1.8)).
>
> Las cifras de abandono/conversión citadas antes como datos de Google (24% menos abandono, ~7% por segundo de LCP) no tienen fuente primaria: quedan como heurística interna, nunca como dato citable. Igual con «60% del tráfico Web3 gaming es móvil» y con las «tendencias de diseño Web3 2026»: son criterio de producto, no evidencia. Lo normativo en este repo son `docs/adr/0022` (el jugador paga gas y VRF) y `docs/adr/0027` (wallets de firma propia en el MVP, keyless pospuesto) — ver más abajo.

# Redesign Skill

## Redesign vs Greenfield — Key Distinction

A greenfield project starts blank. A redesign starts with **constraints**: existing users with muscle memory, brand equity already earned, legacy code that works (even if ugly), and critical paths that generate revenue. Violating this contract destroys trust. The methodology must treat these constraints as first-class citizens, not blockers.

**The fundamental rule**: ship value continuously while making the experience progressively better. Never "pause, rebuild, launch."

---

## Web3 Gaming Redesign Context (CryptoDuels)

Users expect console-level polish, not crypto-starter UI. The competitive claim ("AAA studios are entering Web3, so the bar is higher") is a **product judgement, not a sourced fact** — keep it as the reason to hold a high bar, not as evidence in a review.

### UX Over Aesthetics

Web3 redesign in CryptoDuels prioritizes **progressive disclosure of blockchain complexity**. The binding constraints are the repo's own ADRs, not industry trend reports:

- **La UI funciona sin wallet.** El lobby y las pantallas de juego se renderizan y se pueden recorrer sin conexión; la wallet aparece solo cuando hay dinero implicado (`deposit → duel → withdraw`). Decisión de producto, alineada con `docs/adr/0027`.
- **El jugador paga gas y VRF, no la plataforma.** Esto es normativo: `docs/adr/0022` (gas y VRF desde la cuenta del jugador, con account abstraction para no firmar cada partida). Un rediseño del flujo de depósito no puede asumir gas patrocinado por el operador.
- **Wallets de firma propia en el MVP; keyless pospuesto.** `docs/adr/0027`: Waypoint está retirado y su reemplazo (Stash/Privy) no lo cubre `tanto-widget`, así que el MVP usa solo wallets con firma propia y el acceso keyless se retoma después con Privy directo. **No escribas «usa Stash/Waypoint para onboarding keyless»** como requisito de rediseño: contradice el ADR vigente.
- **Mobile-first**: toda decisión de rediseño pasa primero el viewport móvil (360×640 como mínimo), con `min-h-[100dvh]` y cero scroll horizontal. La cifra «60%+ del tráfico es móvil» no tiene fuente primaria: es un criterio de priorización del equipo, no un dato.

### Web3 Design Trends 2026

- **Minimalism over clutter**: Remove tokenomics tables, price tickers, and ROI calculators from primary UI. These belong in a separate data section, not the core game flow.
- **Gamification**: Every Web3 action (deposit, confirm tx, wait for VRF) must be gamified with progress indicators, micro-rewards, and engaging feedback.
- **Transparency without complexity**: Show on-chain verification status clearly but without exposing raw hashes or gas details to casual players.
- **Gameplay-first copy**: describe the duel and the prize, not the tokenomics. Las listas de «tendencias 2026» de esta sección son heurística de diseño, sin fuente primaria; no las cites en un PR.

### Core Web Vitals as Direct Conversion Factor

Core Web Vitals are not just a technical metric — they directly impact conversion in Web3 gaming:

- **Google's "good" thresholds (unchanged since the 2024-10-31 update): LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1.** These are the hard gate for every redesign PR. [Fuente: https://web.dev/articles/vitals]
- CWV compliance correlates with lower abandonment and better conversion. Internal project heuristic (directional, **not** a Google-published figure — no primary study backs the exact "24%" / "~7% per 1s" numbers previously cited here): slower pages measurably lose players mid-flow, and in a real-money duel the abandonment happens between `deposit` and `duel start`.
- PWAs enable dramatically faster repeat loads, offline fallback, push notifications, and installability. CryptoDuels already ships Serwist 9.5 (`apps/web`) — a redesign must not regress it. [Fuente: https://web.dev/articles/vitals — "The business impact of Core Web Vitals" section]
- INP (Interaction to Next Paint) is a Core Web Vital and Google ranking signal. Threshold: 200ms. Web3 UIs with heavy wallet interactions and blockchain reads are particularly vulnerable. [Fuente: https://web.dev/articles/vitals]
- **Soft navigations (CrUX, experimentales)**: desde sep/oct 2026 CrUX expone variantes de LCP/INP/CLS que cuentan las navegaciones soft de una SPA, con inclusión oficial prevista para **mayo 2027**. Hoy sirven para **diagnosticar** (¿la navegación lobby→duel se siente lenta aunque la métrica dura sea buena?) y nunca como gate de PR. [Fuente: https://developer.chrome.com/docs/crux/release-notes]

**Redesign implication**: Every visual upgrade must be weighed against performance impact. A beautiful animation that adds 50ms to INP is a net negative if it increases drop-off.

---

## Redesign Methodology (Incremental)

### Phase 0 — Audit First

Before touching any code, take full inventory of what exists:

1. **Component inventory**: list every UI component, its location, and its current state (shadcn default unmodified / partially customized / fully custom). See [CryptoDuels Audit Checklist](#cryptoduels-audit-checklist) below.
2. **Critical paths map**: identify the user flows that cannot break. For CryptoDuels: `connect → deposit → duel → withdraw`. These flows need E2E coverage **before** redesign starts (see `e2e-testing-patterns`).
3. **Impact × effort matrix**: score each area by visual impact (how much better it would look) and effort (how long to implement). Start top-left: high impact, low effort.
4. **Debt markers**: note every `h-screen`, `ring-1`, `transition: all`, `border-neutral-200`, hardcoded hex, and AI Slop signal (see checklist below).
5. **Performance baseline**: measure current Core Web Vitals against Google's good thresholds (LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1) before starting. Any redesign that degrades these is a net loss. Use `web-vitals` v6 (Soft Nav support) for accurate measurement. [Fuente: https://web.dev/articles/vitals]

### Phase 1 — Incremental Strategy (Feature-by-Feature)

**Never do a big-bang UI swap.** Instead, migrate surface by surface in dependency order:

```
wallet UI → games lobby → duel room → shared components
```

Each surface is a separate PR. Each PR must not touch the critical path without full E2E coverage passing. This follows the **Strangler Fig pattern**: new UI coexists with old UI during migration, gradually displacing it.

For CryptoDuels specifically: if a route or component needs a major rework, prefer a **parallel route** (`/v2/duel`) or a **feature flag** keyed on wallet address (allowlist), not a direct in-place rewrite of the production path.

**Web3-specific progressive enhancement**: ensure the redesigned game UI works with zero blockchain state. Wallet connection, USDC balance, and on-chain reads are enhancements layered on top, not prerequisites for the core interaction.

### Phase 2 — Rollout and Validation

Adapt ring-based deployment to the CryptoDuels context:

| Ring | Scope | Criteria to advance |
|------|-------|---------------------|
| **Ring 0** | Local dev + Saigon testnet | No broken E2E paths, visual diff approved |
| **Ring 1** | Mainnet, allowlisted wallets (internal) | No UI errors in logs, no support tickets |
| **Ring 2** | GA — all users | Stable 48h, critical path metrics unchanged |

Monitor rollout-specific signals, not just infra: `connect → deposit → duel → withdraw` completion rate must not degrade.

### Phase 3 — Rollback Plan

Every redesign PR must have a defined rollback:

- **Option A (preferred)**: feature flag. Toggle `feature.newSurfaceUI = false` to revert without a deploy. Tag the flag with owner and EOL date.
- **Option B**: route-level parallel system (`/v2/*` vs `/*`). Switch the route at Nginx/Vercel config level.
- **Option C**: git revert on a clean, squashed PR. Viable only for small, isolated changes.

Predefined stop conditions: if the `deposit` or `duel` completion rate drops > 5% after any redesign PR, roll back immediately without investigation delay.

### Phase 4 — Component Deprecation Timeline

When replacing a component:

1. Mark the old one `@deprecated` in a comment with a migration guide.
2. Set an EOL date (recommended: next quarterly refresh).
3. Keep old + new coexisting until 0 usages remain. Never hard-delete before that.
4. Track adoption: if the new component has < 5% adoption after 6 weeks, investigate docs/complexity before proceeding.

---

## CryptoDuels Audit Checklist

Run this checklist before starting any redesign surface. Each item maps to a debt signal specific to this codebase.

### Web3 UX Debt (CryptoDuels-specific)

- [ ] **Raw blockchain data exposed** — raw tx hashes, gas prices, and chain IDs visible in primary UI. Abstract these into friendly status indicators.
- [ ] **Wallet forzada antes de jugar** — el lobby debe ser navegable sin conectar wallet; la conexión solo se pide cuando hay dinero implicado (`docs/adr/0027`).
- [ ] **Flujo de depósito que asume gas patrocinado** — `docs/adr/0022`: el gas y el fee de VRF los paga el jugador desde su cuenta. Cualquier copy o UI que prometa «gas gratis» contradice el ADR vigente.
- [ ] **Keyless inventado** — no pidas «onboarding keyless con Stash/Waypoint» en un rediseño: `docs/adr/0027` retira Waypoint y pospone el acceso keyless (Stash/Privy) fuera del MVP, porque `tanto-widget` no lo cubre.
- [ ] **No offline/empty state handling** — blockchain reads fail silently or show nothing. Design fallback states for when RPC is slow or unavailable.
- [ ] **Mobile-first not verified** — the game UI, lobby, and wallet flows work on mobile without horizontal scroll or pinching.

### shadcn/ui Defaults (unmodified components)

- [ ] Button: default gray scale, no brand accent applied
- [ ] Input: default ring and border colors, no custom focus state
- [ ] Card: default `border + shadow + white/zinc background` without elevation token
- [ ] Dialog/Modal: default backdrop, no custom blur or surface
- [ ] Badge: generic pill shape, no custom variant
- [ ] Toast missing — shadcn `@4.16+` has Toast (Base UI); `scroll-fade` and `shimmer` utilities from `@4.12` for loading states
- [ ] Any component using `border-neutral-200` or `border-zinc-200` (Tailwind v4 equivalent: check for `border-neutral-*` without semantic token)
- [ ] Using shadcn with Base UI primitives but not checking React Aria alternatives for keyboard-navigated accessibility

**Fix**: replace with semantic tokens from `globals.css`. Cross-ref `taste-skill` for 4-surface dark elevation system.

#### shadcn `cn` package migration (available, not yet applied)

shadcn@4.20.0 (2026-09-02, [release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.20.0)) introduces `npx shadcn migrate cn` — replaces `clsx` + `tailwind-merge` with the `cn` package for Tailwind v4. shadcn@4.21.0 (2026-09-04, [release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.0)) generates `export { cn } from "cn"` in lib/utils. CryptoDuels currently uses `clsx` ^2.1.0 + `tailwind-merge` ^3.7.0 in `apps/web/`. This migration is optional and should be evaluated during a redesign surface if it reduces bundle size or simplifies the utility chain. Not a blocker — the current setup works fine with Tailwind 4.2.4.

### Package Delta (2026-11-17 refresh)

| Package | Project pin | Latest stable | Delta | Relevant for CryptoDuels |
|---------|-------------|---------------|-------|--------------------------|
| `next` | 16.4.5 | 16.4.6 (backports) | patch | 16.4.5 ya trae los 7 moderados de noviembre ([release](https://github.com/vercel/next.js/releases/tag/v16.4.5)); 16.4.6 solo backports ([release](https://github.com/vercel/next.js/releases/tag/v16.4.6)). No urgente. |
| `next/image` (prop) | — | — | deprecación | `priority` deprecado desde Next 16 → `preload` ([docs](https://nextjs.org/docs/app/api-reference/components/image)). Aplica a cualquier hero LCP que añada un rediseño. |
| `motion` (framer-motion) | ^14.8.0 | 14.14.0 | minor, sin breaking | 14.9.1 cierra dos bugs de `AnimatePresence` (`exit` no arranca si el hijo monta ya saliendo; `exit` atascado tras cambiar de card con `layoutId`) — relevantes para las transiciones de pantalla de duelo. 14.13.0: las capas animadas conservan la velocidad del spring, `mass: "auto"`. 14.14.0: fix de blink de hidratación en `LazyMotion`. ([CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)) |
| `@tanstack/react-query` | ^5.107.1 | 5.108.0 | minor, sin breaking | Sin breaking entre 5.107 y 5.108. |
| `tailwindcss` | 4.2.4 (directo) + 4.3.5 (lockfile vía `@tailwindcss/postcss ^4.3.5`) | 4.3.5 | pin mixto | 4.3.x añade `@container-size`, `scrollbar-*`, `scrollbar-gutter-*`, `zoom-*`, `tab-*` y vuelve a dar soporte a `@variant` compuesto/stacked; 4.3.4 añade `@tailwindcss/turbopack` (loader oficial para Next.js en Turbopack — horizonte ligado al pin, el repo decide) ([CHANGELOG](https://github.com/tailwindlabs/tailwindcss/blob/main/CHANGELOG.md)). Alinear el pin directo es un PR aparte, no un requisito del rediseño. |
| `tailwind-merge` | 3.7.0 | 3.7.0 | current | Lockfile matches latest |
| `react` | ^19.3.1 | 19.3.1 | same | Stable. React Compiler activo: sin `useMemo`/`useCallback`. |
| `gsap` | ^3.15.1 | 3.15.1 | same | Stable; solo scrolltelling de landing. |
| `@phosphor-icons/react` | ^2.1.0 (lock 2.1.10) | 2.1.10 | same | Usar el sufijo `*Icon`. |
| `shadcn` (CLI) | — | 4.23.0 | sin impacto UI | 4.23.0 solo sube el servidor MCP a SDK v2 ([release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.23.0)). El breaking de Zod 4 llegó en 4.22.1 ([release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.22.1)). |
| `zod` | 4.6.7 | 4.6.7 | current | Zod 4 en proyecto; el requisito de shadcn 4.22.1 queda cumplido. |

**Motion 13.4.x — Breaking/Notable changes**:
- **13.4.4**: scroll 44% smaller, useScroll 33% smaller, scroll callbacks 50% faster. **ScrollTimeline support removed for JS callbacks** (previously experimental, no migration needed if not already using it). [Source: https://motion.dev/changelog]
- **13.4.4**: `useDragControls` fix, drag `pointerend` fix, spring invalid values fix, **AnimatePresence children no longer stick during reentry** (fixes ghost rendering on fast unmount/remount). [Source: https://motion.dev/changelog]
- **13.4.3**: `<motion />` replays animations when Suspense reveals memoized content. [Source: https://motion.dev/changelog]
- **13.4.2**: Reorder fix; **unknown easing names no longer throw** (silent degradation). [Source: https://motion.dev/changelog]
- **13.4.1**: `animate` — CSS variable writes on SVGs now apply to the `style` attribute. [Source: https://motion.dev/changelog]
- **13.4.0**: **`AnimateView`** — View Transitions for React 19.3 on React's ViewTransition API. This is a new component bridging CSS View Transitions to React 19.3's transition API. Relevant for page transitions in redesign. [Source: https://motion.dev/changelog]

For CryptoDuels game animations (CoinFlip, Dice, HigherLower), the AnimatePresence fix and spring fixes are the most relevant. `AnimateView` may be useful for landing page → game page transitions.

**Motion 14.x → 14.14.0 (última; el proyecto está en ^14.8.0)**:
- **Breaking (14.0.0)**: **internal APIs removed** — código que toca internals privados de motion rompe. La superficie pública es estable. [Source: https://github.com/motiondivision/motion/blob/main/CHANGELOG.md]
- **14.9.1** — `AnimatePresence`: `exit` ya arranca cuando el hijo monta ya saliendo, y no se queda atascado tras cambiar de card con `layoutId`. Es el fix más relevante para transiciones de pantalla de duelo. [Source: https://github.com/motiondivision/motion/blob/main/CHANGELOG.md]
- **14.13.0** — `layout`: las capas animadas conservan la velocidad del spring; `mass: "auto"` para masa relativa al tamaño. [Source: https://github.com/motiondivision/motion/blob/main/CHANGELOG.md]
- **14.10.0** — gestos `press` (`count`, `hold`, `repeat`), prop `tap` en `motion`, `x`/`y` headless en `drag`, `Home`/`End` en `Reorder`. [Source: https://github.com/motiondivision/motion/blob/main/CHANGELOG.md]
- **14.14.0** — fix del blink de hidratación asíncrona en `LazyMotion`. [Source: https://github.com/motiondivision/motion/blob/main/CHANGELOG.md]
- **`animateLayout`** (14.1.0) es la entrada de **vanilla JS** para animaciones de layout; en React se sigue usando `layout`/`layoutId`. No lo describas como reemplazo de CSS view-transition en componentes React. [Source: https://github.com/motiondivision/motion/blob/main/CHANGELOG.md]

> **Adoption decision for CryptoDuels**: 14.8.0 → 14.14.0 es minor dentro de 14.x, sin breaking nuevo: los fixes de `AnimatePresence` (14.9.1) y de `whileHover`/`whileTap` atascados tras reordenar hermanos en Fast Refresh (14.1.0) son mejoras netas para el lobby y la pantalla de duelo. Sigue siendo un PR de dependencias aparte — no lo mezcles con un rediseño, y no bloquees el rediseño esperándolo.

**shadcn/ui 4.22.1 — Zod 4 breaking**:
- **Breaking**: Zod 4 is now required. Zod 4 has API changes from Zod 3. Zod 4 is stricter on some validations ([release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.22.1)).
- **Status for CryptoDuels**: project uses Zod 4.6.7 — Zod 4 migration already complete. No action needed. If a future shadcn update changes Zod 4 API expectations, audit shadcn form schemas then.

**Tailwind 4.3.5 — sin breaking desde 4.2**
- 4.3.5 (2026-11-06) es una tanda de fixes: canonicalization, `color-mix` sin método de interpolación, `@tailwindcss/oxide-wasm32-wasi`, tipos de `@tailwindcss/node`. 4.3.4 añadió `@tailwindcss/turbopack` y 4.3.0 `@container-size` / `scrollbar-*` / `scrollbar-gutter-*` / `zoom-*` / `tab-*`. Nada rompe el uso actual de `@theme`. [Source: https://github.com/tailwindlabs/tailwindcss/blob/main/CHANGELOG.md]
- **Action for CryptoDuels**: las utilidades 4.3.x ya están disponibles (el compilador del lockfile es 4.3.5), pero el pin directo sigue en 4.2.4. Alinearlo es opcional y no bloquea un rediseño.

### Motion Debt

- [ ] `transition: all` or `transition-all` Tailwind class — always a performance hazard (triggers layout recalculation on every property change)
- [ ] `duration-300` applied without `ease-in-out` or a semantic easing token
- [ ] CSS `@keyframes` defined inline in component instead of in `globals.css` motion tokens
- [ ] Animation using `top`, `left`, `width`, `height` instead of `transform`/`opacity`
- [ ] `framer-motion` import — should be `motion/react` (rebranded, see `apple-experience` Q2)
- [ ] GSAP landing timelines using `yoyoEase` — deprecated in GSAP 3.15.0 in favor of `easeReverse` (adaptive directional easing). CryptoDuels pins GSAP 3.15, so new landing motion must use `easeReverse`. [Fuente: https://github.com/greensock/GSAP/releases/tag/3.15.0]

**Fix**: migrate to semantic motion tokens. Cross-ref `taste-skill` Q2 for the motion token system. For landing scrolltelling, cross-ref `gsap-plugins` / `gsap-scrolltrigger` before touching GSAP timelines.

### Tailwind 4.x Debt

- [ ] `start-*` / `end-*` / `ms-*` / `me-*` / `ps-*` / `pe-*` utilities used without logical equivalent — deprecated since Tailwind v4.2.0 (PR [#19613](https://github.com/tailwindlabs/tailwindcss/pull/19613)). Replace with `inset-s-*` / `inset-e-*` / `inset-ss-*` / `inset-ee-*`, or `start-s-*` / `start-e-*` / `start-ss-*` / `start-ee-*` (RTL-aware logical properties).
- [ ] Using Tailwind pinned at `4.x` — verify against project version. v4.2.x is stable; newer v4.3.x utilities (scrollbar-*, zoom-*, tab-*, @container-size) may not be available if pinned lower.
- [ ] **CLS risk**: scrollbar-* controls are native in v4.2.x+ stable. Audit overflow containers for CLS impact. Scrollbars can cause CLS.
- [ ] Missing v4.2.0+ utilities (if pinned below 4.2.x): `inline-*|min-inline-*|max-inline-*`, `block-*|min-block-*|max-block-*`, logical properties (`inset-s-*|inset-e-*|inset-bs-*|inset-be-*`), `font-features-*`.
- [ ] Using `mauve`, `olive`, `mist`, `taupe` palettes without checking if they better match the brand — added v4.2.0 (PR [#19627](https://github.com/tailwindlabs/tailwindcss/pull/19627)).

**Fix**: audit for deprecated `start-*`/`end-*`/`ms-*`/`me-*` and replace with `inset-s-*`/`inset-e-*`; evaluate `scrollbar-*` for CLS mitigation; pin matches project version.

### Layout / Viewport Debt

- [ ] `h-screen` usage → replace with `min-h-[100dvh]` (iOS Safari viewport bug, AGENTS.md convention)
- [ ] Fixed pixel widths in cards or layouts
- [ ] Missing `max-width` container on wide screens
- [ ] Sidebar-first dashboard layout where alternatives exist
- [ ] **No mobile-first breakpoints** — layout doesn't degrade gracefully on narrow viewports (critical for Web3 gaming where mobile is primary)

### Performance Debt

- [ ] **No Core Web Vitals monitoring** — CryptoDuels ya tiene medidor real: `node apps/web/scripts/measure-web-vitals.mjs` (Chromium vía Playwright, LCP/CLS/TBT/INP y bytes por ruta, medianas de N pasadas; es medición, no gate). Corre antes y después de cada rediseño. [Fuente: https://web.dev/articles/vitals]
- [ ] Heavy image assets without lazy loading or `next/image` optimization
- [ ] **Landing hero sin AVIF ni `preload`** — en Next.js 16 el default de `images.formats` es **solo `['image/webp']`**: AVIF **no** viene activado y exige `formats: ['image/avif', 'image/webp']` en `next.config.mjs` (CryptoDuels hoy no tiene bloque `images`). Y la imagen LCP del hero se marca con **`preload`**, no con el `priority` deprecado. [Fuente: https://nextjs.org/docs/app/api-reference/components/image]
- [ ] Large bundle size from unused icon libraries or animation dependencies
- [ ] No service worker or PWA support for offline fallback and faster repeat visits. CryptoDuels already ships Serwist 9.5 (`apps/web`) — a redesign must not regress it.

### Color / Surface Debt

- [ ] Hardcoded hex literals in JSX or CSS (e.g., `bg-[#131316]`) — use tokens
- [ ] `bg-black` or `text-white` without semantic token
- [ ] Purple/blue AI gradient aesthetic
- [ ] Inconsistent gray family (mixing warm and cool grays)
- [ ] Glassmorphism via `backdrop-filter` only, without inner border/shadow — see `soft-skill` Q2 for Liquid Glass Apple iOS 26 approach

### Focus / Accessibility Debt

- [ ] `ring-1` focus indicator — **fails WCAG 1.4.11 Non-text Contrast** (requires `ring-2` minimum). Cross-ref `accessibility` Q2.
- [ ] Focus ring color not meeting 3:1 contrast against adjacent background
- [ ] Non-interactive elements in tab order, or interactive elements missing `role`/`aria-*`
- [ ] Touch targets < 24×24px (WCAG 2.2 SC 2.5.8) — **critical for mobile-first Web3 gaming**

**Fix**: use `ring-2` minimum across all shadcn focus styles. See `accessibility` Q2 for full shadcn WCAG 2.2 AA audit results (14 components need attention).

### Next.js 16.4.x Deprecations, Image & Security

- [ ] `experimental.useCache` → migrate to `cacheComponents` (stable). The `experimental.` prefix is gone.
- [ ] `dynamicIO` removed — static rendering is now the default; no `dynamic` flag needed.
- [ ] `edgeRuntime` removed — Edge runtime must be configured via `next.config` output `standalone` + `middleware.ts` only. No more `export const runtime = 'edge'`.
- [ ] `queryClient.prefetchQuery()` deprecated in favor of `queryClient.setQueryData()` / `queryClient.query()` for prefetching patterns. Prefer `queryClient.query()` to read existing cache without re-fetching.
- [ ] Turbopack `--turbo-cache` is now the default — no flag needed.
- [ ] React Compiler is stable — `reactCompiler` in `next.config` is permanent; no opt-in toggle.
- [ ] **`<Image priority>` en código nuevo del rediseño** — deprecado desde Next.js 16. Usa `preload` (hero LCP) o `loading="eager"` + `fetchPriority="high"` (solo desactivar lazy). `fetchPriority` por sí solo no desactiva el lazy loading. [Fuente: https://nextjs.org/docs/app/api-reference/components/image]
- [ ] **Calidad de imagen fuera de la allowlist** — `images.qualities` tiene default `[75]`; un `quality` fuera de la lista se coerciona al valor permitido más cercano y en dev avisa. [Fuente: https://nextjs.org/docs/app/api-reference/components/image]
- [ ] **Imágenes locales con query string** — necesitan `images.localPatterns[].search`; omitir `search` permite cualquier query string y el resto responde `400 Bad Request`. [Fuente: https://nextjs.org/docs/app/api-reference/components/image]
- [ ] **SECURITY**: el pin **16.4.5** cierra los 7 advisories moderados de noviembre (`use cache` cross-tenant vía `unstable_cache`, cache leak entre root params, cache poisoning de shells en Cache Components, disclosure con argumentos binarios, response injection en self-hosted, SVG rejection bypass en image optimization, HttpOnly cookie en Edge) ([release](https://github.com/vercel/next.js/releases/tag/v16.4.5)). 16.4.6 es solo backports ([release](https://github.com/vercel/next.js/releases/tag/v16.4.6)). No bajar de 16.4.5.

**Fix**: audit for removed `experimental.useCache` / `dynamicIO` / `edgeRuntime` patterns; migrate prefetching to `queryClient.query()`; use `preload` on the hero; confirm React Compiler is stable in config.

### Typography Debt

- [ ] Plus Jakarta Sans used as primary font — it is the new Inter-generic (AI Slop signal, Q2 2026). Replace with a font with character. See `soft-skill` Q2 for alternatives.
- [ ] Inter everywhere with no secondary face
- [ ] Title Case headers — use sentence case (AGENTS.md convention)
- [ ] Missing `tabular-nums` on USDC/score display (critical for duel amounts)

### AI Slop Signals

- [ ] Purple/blue gradient anywhere
- [ ] Plus Jakarta Sans as primary body font (as of Q2 2026, overused)
- [ ] 3-column equal-card feature row
- [ ] "Elevate", "Seamless", "Unleash", "Next-Gen" in copy
- [ ] Generic rocketship/shield metaphor icons
- [ ] `border-radius` same on every element

Cross-ref `soft-skill` Q2 for the full AI Slop Traps table.

---

## How This Works

When applied to an existing project, follow this sequence:

1. **Scan** — Read the codebase. Identify the framework, styling method (Tailwind, vanilla CSS, styled-components, etc.), and current design patterns. For CryptoDuels: identify Web3-specific UX debt (wallet forcing, blockchain data exposure, no progressive enhancement).
2. **Diagnose** — Run through the [CryptoDuels Audit Checklist](#cryptoduels-audit-checklist) and the full [Design Audit](#design-audit) below. List every signal and debt item.
3. **Prioritize** — Apply the impact × effort matrix from Phase 0. **Always prioritize UX debt over visual polish**: fix wallet forcing, missing error states, and broken critical paths before fixing colors.
4. **Fix** — Apply targeted upgrades working with the existing stack. Do not rewrite from scratch. Improve what's there. Follow the incremental strategy from Phase 1.
5. **Verify** — Run [verification-before-completion](#verification). For CryptoDuels: run `react-doctor` scan after editing React code, then verify Core Web Vitals haven't degraded, then E2E test critical paths.

## Design Audit

### Typography

Check for these problems and fix them:

- **Browser default fonts, Inter, or Plus Jakarta Sans everywhere.** Plus Jakarta Sans is the new Inter-generic as of Q2 2026 — it is an AI Slop signal. Replace with a font that has character. Good options: `Geist`, `Outfit`, `Cabinet Grotesk`, `Satoshi`. For editorial/creative projects, pair a serif header with a sans-serif body. Cross-ref `soft-skill` Q2 for the current overused font list.
- **Headlines lack presence.** Increase size for display text, tighten letter-spacing, reduce line-height. Headlines should feel heavy and intentional.
- **Body text too wide.** Limit paragraph width to roughly 65 characters. Increase line-height for readability.
- **Only Regular (400) and Bold (700) weights used.** Introduce Medium (500) and SemiBold (600) for more subtle hierarchy.
- **Numbers in proportional font.** Use a monospace font or enable tabular figures (`font-variant-numeric: tabular-nums`) for data-heavy interfaces.
- **Missing letter-spacing adjustments.** Use negative tracking for large headers, positive tracking for small caps or labels.
- **All-caps subheaders everywhere.** Try lowercase italics, sentence case, or small-caps instead.
- **Orphaned words.** Single words sitting alone on the last line. Fix with `text-wrap: balance` or `text-wrap: pretty`.

### Color and Surfaces

- **Pure `#000000` background.** Replace with off-black, dark charcoal, or tinted dark (`#0a0a0a`, `#121212`, or a dark navy). **Rule**: no hardcoded hex literals in CSS or JSX — use semantic CSS tokens from `@theme` inline.
- **Oversaturated accent colors.** Keep saturation below 80%. Desaturate accents so they blend with neutrals instead of screaming.
- **More than one accent color.** Pick one. Remove the rest. Consistency beats variety.
- **Mixing warm and cool grays.** Stick to one gray family. Tint all grays with a consistent hue (warm or cool, not both).
- **Purple/blue "AI gradient" aesthetic.** This is the most common AI design fingerprint. Replace with neutral bases and a single, considered accent.
- **Generic `box-shadow`.** Tint shadows to match the background hue. Use colored shadows (e.g., dark blue shadow on a blue background) instead of pure black at low opacity.
- **Flat design with zero texture.** Add subtle noise, grain, or micro-patterns to backgrounds. Pure flat vectors feel sterile.
- **Perfectly even gradients.** Break the uniformity with radial gradients, noise overlays, or mesh gradients instead of standard linear 45-degree fades.
- **Inconsistent lighting direction.** Audit all shadows to ensure they suggest a single, consistent light source.
- **Random dark sections in a light mode page (or vice versa).** A single dark-background section breaking an otherwise light page looks like a copy-paste accident. Either commit to a full dark mode or keep a consistent background tone throughout. If contrast is needed, use a slightly darker shade of the same palette — not a sudden jump to `#111` in the middle of a cream page.
- **Empty, flat sections with no visual depth.** Sections that are just text on a plain background feel unfinished. Add high-quality background imagery (blurred, overlaid, or masked), subtle patterns, or ambient gradients. Use reliable placeholder sources like `https://picsum.photos/seed/{name}/1920/1080` when real assets are not available. Experiment with background images behind hero sections, feature blocks, or CTAs — even a subtle full-width photo at low opacity adds presence.

### Layout

- **Everything centered and symmetrical.** Break symmetry with offset margins, mixed aspect ratios, or left-aligned headers over centered content.
- **Three equal card columns as feature row.** This is the most generic AI layout. Replace with a 2-column zig-zag, asymmetric grid, horizontal scroll, or masonry layout.
- **Using `height: 100vh` for full-screen sections.** Replace with `min-height: 100dvh` to prevent layout jumping on mobile browsers (iOS Safari viewport bug).
- **Complex flexbox percentage math.** Replace with CSS Grid for reliable multi-column structures.
- **No max-width container.** Add a container constraint (around 1200-1440px) with auto margins so content doesn't stretch edge-to-edge on wide screens.
- **Cards of equal height forced by flexbox.** Allow variable heights or use masonry when content varies in length.
- **Uniform border-radius on everything.** Vary the radius: tighter on inner elements, softer on containers.
- **No overlap or depth.** Elements sit flat next to each other. Use negative margins to create layering and visual depth.
- **Symmetrical vertical padding.** Top and bottom padding are always identical. Adjust optically — bottom padding often needs to be slightly larger.
- **Dashboard always has a left sidebar.** Try top navigation, a floating command menu, or a collapsible panel instead.
- **Missing whitespace.** Double the spacing. Let the design breathe. Dense layouts work for data dashboards, not for marketing pages.
- **Buttons not bottom-aligned in card groups.** When cards have different content lengths, CTAs end up at random heights. Pin buttons to the bottom of each card so they form a clean horizontal line regardless of content above.
- **Feature lists starting at different vertical positions.** In pricing tables or comparison cards, the list of features should start at the same Y position across all columns. Use consistent spacing above the list or fixed-height title/price blocks.
- **Inconsistent vertical rhythm in side-by-side elements.** When placing cards, columns, or panels next to each other, align shared elements (titles, descriptions, prices, buttons) across all items. Misaligned baselines make the layout look broken.
- **Mathematical alignment that looks optically wrong.** Centering by the math doesn't always look centered to the eye. Icons next to text, play buttons in circles, or text in buttons often need 1-2px optical adjustments to feel right.

### Interactivity and States

- **No hover states on buttons.** Add background shift, slight scale, or translate on hover.
- **No active/pressed feedback.** Add a subtle `scale(0.98)` or `translateY(1px)` on press to simulate a physical click. Critical on mobile where tactile feedback is essential for Web3 gaming UX.
- **Instant transitions with zero duration.** Add smooth transitions (200-300ms) to all interactive elements.
- **Missing or insufficient focus ring.** Ensure visible focus indicators for keyboard navigation. This is an accessibility requirement, not optional. **`ring-1` fails WCAG 1.4.11** — use `ring-2` minimum. Cross-ref `accessibility` Q2 for full shadcn/ui WCAG 2.2 AA findings.
- **No loading states.** Replace generic circular spinners with skeleton loaders that match the layout shape.
- **No empty states.** An empty dashboard showing nothing is a missed opportunity. Design a composed "getting started" view.
- **No error states.** Add clear, inline error messages for forms. Do not use `window.alert()`.
- **Dead links.** Buttons that link to `#`. Either link to real destinations or visually disable them.
- **No indication of current page in navigation.** Style the active nav link differently so users know where they are.
- **Scroll jumping.** Anchor clicks jump instantly. Add `scroll-behavior: smooth`.
- **Animations using `top`, `left`, `width`, `height`.** Switch to `transform` and `opacity` for GPU-accelerated, smooth animation.
- **`framer-motion` imports.** The library was rebranded to `motion/react` as of Q2 2026. Update import paths. Cross-ref `apple-experience` Q2.

### Content

- **Generic names like "John Doe" or "Jane Smith".** Use diverse, realistic-sounding names.
- **Fake round numbers like `99.99%`, `50%`, `$100.00`.** Use organic, messy data: `47.2%`, `$99.00`, `+1 (312) 847-1928`.
- **Placeholder company names like "Acme Corp", "Nexus", "SmartFlow".** Invent contextual, believable brand names.
- **AI copywriting cliches.** Never use "Elevate", "Seamless", "Unleash", "Next-Gen", "Game-changer", "Delve", "Tapestry", or "In the world of...". Write plain, specific language.
- **Exclamation marks in success messages.** Remove them. Be confident, not loud.
- **"Oops!" error messages.** Be direct: "Connection failed. Please try again."
- **Passive voice.** Use active voice: "We couldn't save your changes" instead of "Mistakes were made."
- **All blog post dates identical.** Randomize dates to appear real.
- **Same avatar image for multiple users.** Use unique assets for every distinct person.
- **Lorem Ipsum.** Never use placeholder latin text. Write real draft copy.
- **Title Case On Every Header.** Use sentence case instead.

### Component Patterns

- **Generic card look (border + shadow + white background).** Remove the border, or use only background color, or use only spacing. Cards should exist only when elevation communicates hierarchy.
- **Always one filled button + one ghost button.** Add text links or tertiary styles to reduce visual noise.
- **Pill-shaped "New" and "Beta" badges.** Try square badges, flags, or plain text labels.
- **Accordion FAQ sections.** Use a side-by-side list, searchable help, or inline progressive disclosure.
- **3-card carousel testimonials with dots.** Replace with a masonry wall, embedded social posts, or a single rotating quote.
- **Pricing table with 3 towers.** Highlight the recommended tier with color and emphasis, not just extra height.
- **Modals for everything.** Use inline editing, slide-over panels, or expandable sections instead of popups for simple actions.
- **Avatar circles exclusively.** Try squircles or rounded squares for a less generic look.
- **Light/dark toggle always a sun/moon switch.** Use a dropdown, system preference detection, or integrate it into settings.
- **Footer link farm with 4 columns.** Simplify. Focus on main navigational paths and legally required links.

### Iconography

- **Lucide or Feather icons exclusively.** These are the "default" AI icon choice. Use Phosphor, Heroicons, or a custom set for differentiation.
- **Deprecated Phosphor imports (CryptoDuels).** Un-suffixed exports (`import { Coins } from "@phosphor-icons/react"`) are deprecated since v2.1.8 — always use the `*Icon` form (`CoinsIcon`), Light weight per project convention. On the pinned 2.1.x line the un-suffixed names still resolve, but every redesigned file should already use the forward-compatible form. [Fuente: https://github.com/phosphor-icons/react/releases/tag/v2.1.8]
- **Rocketship for "Launch", shield for "Security".** Replace cliche metaphors with less obvious icons (bolt, fingerprint, spark, vault).
- **Inconsistent stroke widths across icons.** Audit all icons and standardize to one stroke weight.
- **Missing favicon.** Always include a branded favicon.
- **Stock "diverse team" photos.** Use real team photos, candid shots, or a consistent illustration style instead of uncanny stock imagery.

### Code Quality

- **Div soup.** Use semantic HTML: `<nav>`, `<main>`, `<article>`, `<aside>`, `<section>`.
- **Inline styles mixed with CSS classes.** Move all styling to the project's styling system.
- **Hardcoded pixel widths.** Use relative units (`%`, `rem`, `em`, `max-width`) for flexible layouts.
- **Missing alt text on images.** Describe image content for screen readers. Never leave `alt=""` or `alt="image"` on meaningful images.
- **Arbitrary z-index values like `9999`.** Establish a clean z-index scale in the theme/variables.
- **Commented-out dead code.** Remove all debug artifacts before shipping.
- **Import hallucinations.** Check that every import actually exists in `package.json` or the project dependencies.
- **Missing meta tags.** Add proper `<title>`, `description`, `og:image`, and social sharing meta tags.

### Strategic Omissions (What AI Typically Forgets)

- **INP not considered.** INP (Interaction to Next Paint) replaced FID as a Core Web Vital in March 2024 and is now a Google ranking signal. Threshold: 200ms. Heavy JS on click handlers, complex re-renders, and layout thrashing all hurt INP. Audit event listeners and avoid synchronous work on the main thread during user interactions.
- **No legal links.** Add privacy policy and terms of service links in the footer.
- **No "back" navigation.** Dead ends in user flows. Every page needs a way back.
- **No custom 404 page.** Design a helpful, branded "page not found" experience.
- **No form validation.** Add client-side validation for emails, required fields, and format checks.
- **No "skip to content" link.** Essential for keyboard users. Add a hidden skip-link.
- **No cookie consent.** If required by jurisdiction, add a compliant consent banner.
- **No PWA support.** In Web3 gaming, PWA enables fast repeat loading, offline fallback, and push notifications (CryptoDuels ships Serwist 9.5 — protect it). Faster, more stable pages reduce abandonment; the exact percentage is an internal heuristic, not a citable Google figure. [Fuente: https://web.dev/articles/vitals]
- **No AI-powered design automation.** Use AI for concept generation, layout optimization, and UX personalization — but always verify outputs against the audit checklist. AI can accelerate redesign but cannot replace the systematic audit approach. (Note: no primary source exists for "Web3 AI design tools 2026 industry survey" claims — treat as speculative.)

## Upgrade Techniques

When upgrading a project, pull from these high-impact techniques to replace generic patterns:

### Typography Upgrades
- **Variable font animation.** Interpolate weight or width on scroll or hover for text that feels alive.
- **Outlined-to-fill transitions.** Text starts as a stroke outline and fills with color on scroll entry or interaction.
- **Text mask reveals.** Large typography acting as a window to video or animated imagery behind it.

### Layout Upgrades
- **Broken grid / asymmetry.** Elements that deliberately ignore column structure — overlapping, bleeding off-screen, or offset with calculated randomness.
- **Whitespace maximization.** Aggressive use of negative space to force focus on a single element.
- **Parallax card stacks.** Sections that stick and physically stack over each other during scroll.
- **Split-screen scroll.** Two halves of the screen sliding in opposite directions.

### Motion Upgrades
- **Smooth scroll with inertia.** Decouple scrolling from browser defaults for a heavier, cinematic feel. If using Locomotive Scroll, note the major v5 rewrite (2024): it now uses a web component API (`<locomotive-scroll>`) rather than the v4 JS class instantiation (`new LocomotiveScroll(...)`). Check the version before copying examples.
- **Staggered entry.** Elements cascade in with slight delays, combining Y-axis translation with opacity fade. Never mount everything at once.
- **Spring physics.** Replace linear easing with spring-based motion for a natural, weighty feel on all interactive elements.
- **Adaptive directional easing (GSAP 3.15 `easeReverse`).** Define a different ease for the reverse playhead instead of the now-deprecated `yoyoEase` — scroll-driven reveals and pinned sections on the landing reverse with their own character, not a mirrored tween. CryptoDuels: landing only (`apps/web` GSAP 3.15); in-game motion stays on Framer Motion/`motion/react`. [Fuente: https://github.com/greensock/GSAP/releases/tag/3.15.0]
- **Scroll-driven reveals.** Content entering through expanding masks, wipes, or draw-on SVG paths tied to scroll progress.

### Surface Upgrades
- **True glassmorphism.** Go beyond `backdrop-filter: blur`. Add a 1px inner border and a subtle inner shadow to simulate edge refraction. For Apple iOS 26 Liquid Glass approach (multilayer specular refraction, dynamic tinting) — cross-ref `soft-skill` Q2.
- **Spotlight borders.** Card borders that illuminate dynamically under the cursor.
- **Grain and noise overlays.** A fixed, pointer-events-none overlay with subtle noise to break digital flatness.
- **Colored, tinted shadows.** Shadows that carry the hue of the background rather than using generic black.

## Fix Priority

Apply changes in this order for maximum visual impact with minimum risk:

1. **Font swap** — biggest instant improvement, lowest risk
2. **Color palette cleanup** — remove clashing or oversaturated colors
3. **Hover and active states** — makes the interface feel alive
4. **Layout and spacing** — proper grid, max-width, consistent padding
5. **Replace generic components** — swap cliche patterns for modern alternatives
6. **Add loading, empty, and error states** — makes it feel finished
7. **Polish typography scale and spacing** — the premium final touch

## References — "Premium done right" (2026)

Use these as benchmarks when calibrating "what does premium actually look like in this category". Don't copy — diagnose the patterns and apply the *principle*, not the surface.

- **Linear** (`linear.app`) — restraint as identity. One accent, one type family, surgical motion.
- **Vercel** (`vercel.com`) — geometric type, monochrome with single hue accent, generous negative space, hover micro-states everywhere.
- **Stripe** (`stripe.com`) — gradient meshes done with intent (not the AI-purple cliché), heavy customization of every "stock" pattern.
- **Arc / The Browser Company** (`arc.net`) — opinionated typography pairing, oversized display type with tight tracking, reveal-on-scroll without abuse.
- **Rauno** (`rauno.me`) — masterclass on micro-interactions, transitions, and physical feel of UI on a personal site.
- **Apple iOS 26 Liquid Glass** — multilayer specular refraction, dynamic surface tinting. Study the marketing pages. Cross-ref `soft-skill` Q2 for implementation patterns. Do not copy the aesthetic blindly — apply the principle (depth via material, not flat shadow).

When auditing, ask: *would this fit alongside Linear/Vercel, or does it fit alongside the average ChatGPT-generated landing?* If the answer is the second one, the audit checklist above tells you what to fix.

## Cross-References (2026-08-26 Update)

These skills are authoritative on their domains. When this skill says "cross-ref X", go there:

| Skill | Authority domain |
|-------|----------------|
| `taste-skill` | 4-surface dark elevation, motion token system semántico |
| `soft-skill` | AI Slop traps tabla, Plus Jakarta Sans, Liquid Glass Apple iOS 26 |
| `apple-experience` | `motion/react` rebrand (framer-motion), premium interaction patterns |
| `accessibility` | shadcn focus ring `ring-1` → `ring-2`, WCAG 2.2 AA full audit |
| `web-design-guidelines` | Layout grid, spacing scale, responsive breakpoints |
| `e2e-testing-patterns` | E2E coverage for critical paths before redesign PRs |
| `shadcn-ui` | shadcn/ui v4+ (base-ui default), registry config, icon migration |
| `core-web-vitals` | LCP/INP/CLS diagnóstico y optimización, thresholds Google, web.dev latest |
| `tanstack-query` | TanStack Query ^5.107.1 (latest 5.108.0) — `queryClient.query()` for prefetching, cache invalidation patterns |
| `gsap-scrolltrigger` / `gsap-plugins` | Landing scrolltelling only; GSAP 3.15 `easeReverse` (`yoyoEase` deprecado) |

## Rules

- Work with the existing tech stack. Do not migrate frameworks or styling libraries.
- Do not break existing functionality. Test after every change.
- Before importing any new library, check the project's dependency file first.
- If the project uses Tailwind, check the version. CryptoDuels: pin directo 4.2.4, compilador 4.3.5 vía `@tailwindcss/postcss` — las utilidades 4.3.x (`scrollbar-*`, `zoom-*`, `tab-*`, `@container-size`) están disponibles.
- **AGENTS.md manda sobre esta skill**: `min-h-[100dvh]` nunca `h-screen`, cero hex literales (solo tokens `@theme`), React Compiler activo (nada de `useMemo`/`useCallback`), botones con `whileHover` + `whileTap`, y `animate-pulse` prohibido en componentes de juego.
- If the project has no framework, use vanilla CSS.
- **Mobile-first priority**: every redesign decision must pass the mobile viewport test before desktop optimization.
- **Performance over pixels**: Core Web Vitals impact takes precedence over visual polish. Use Google's hard thresholds (LCP ≤ 2.5s / INP ≤ 200ms / CLS ≤ 0.1, [web.dev/articles/vitals](https://web.dev/articles/vitals)) as the gate; treat abandonment/conversion percentages as internal directional heuristics, never as citable figures.
- Keep changes reviewable and focused. Small, targeted improvements over big rewrites.
