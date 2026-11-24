---
name: qa-visual
description: Visual QA testing — agent-browser smoke checks + Playwright visual regression (toHaveScreenshot) for critical UI paths, with PPR/Cache Components awareness
version: 2.7.0
verified: 2026-11-24
trigger: "cuando hagas QA visual, smoke testing, visual regression, o verificacion de UI antes de ship"
scope: frontend
auto_invoke:
  - "verificar UI antes de ship"
  - "smoke test de paginas"
  - "QA visual del frontend"
  - "visual regression"
  - "screenshot comparison"
  - "detectar drift visual"
allowed-tools: Bash, Read, Glob, Grep, Agent, TodoWrite
metadata:
  filePattern: null
  bashPattern:
    - "agent-browser"
    - "qa-visual"
    - "toHaveScreenshot"
    - "playwright"
  priority: 70
cross-references:
  - enterprise-review
  - ship
  - agent-browser
  - agent-browser-verify
  - playwright-best-practices
  - next-cache-components
---

> Verificado: 2026-11-24. Playwright **1.65.1** (2026-11-13 — https://github.com/microsoft/playwright/releases/tag/v1.65.1); el repo pinea `@playwright/test: 1.65.0` exacto (`apps/web/package.json`). agent-browser **0.44.0** (2026-11-23 — https://github.com/vercel-labs/agent-browser/releases/tag/v0.44.0); el 0.43.0 (2026-11-12) sigue vigente para la tabla de comandos. axe-core **4.14.1** (2026-11-16 — https://github.com/dequelabs/axe-core/releases/tag/v4.14.1); el wrapper `@axe-core/playwright` va por **4.14.0** (2026-10-15 — https://github.com/dequelabs/axe-core-npm/releases/tag/v4.14.0) y el motor que corre es el que resuelva el lockfile, no la version del wrapper.
>
> Solo lo que mueve el QA visual (el changelog completo vive en `playwright-best-practices`):
> - **axe-core 4.14.0**: `label-content-name-mismatch` pasa a estar activa por defecto (tag `wcag21a`, https://github.com/dequelabs/axe-core/blob/develop/doc/rule-descriptions.md) — el conteo de violaciones sube sin tocar la UI cuando el texto visible no es parte del nombre accesible calculado: botones de icono con `aria-label` distinto al texto, tipico en castellano. `target-size` recibe los tags EN 301 549 v4 (`EN-301-549v4`, `EN-9.2.5.8`). URL: https://github.com/dequelabs/axe-core/releases/tag/v4.14.0
> - **axe-core 4.14.1** (2026-11-16): corrige falsos positivos y mueve resultados en ambas direcciones — elementos `position: absolute`/`fixed` se apilan correctamente (`color-contrast`, `target-size`), `meta-viewport-scale` marca `user-scalable`/`maximum-scale` invalidos, `target-size` ignora el widget hijo unico. URL: https://github.com/dequelabs/axe-core/releases/tag/v4.14.1
> - **Playwright 1.65.0** (2026-11-05): sin cambios en `toHaveScreenshot`, pero afecta al QA visual por tres vias — las acciones esperan `not inert` (un dialogo que marca el fondo `inert` hace que el click dentro agote el timeout), el texto que el navegador no renderiza sale de los nombres accesibles y de `ariaSnapshot()`/`toMatchAriaSnapshot()`, y `test.skip/fixme/fail/slow` solo aceptan descripcion (un `test.skip(true)` deja de compilar). 1.65.1 solo trae bugfixes. URL: https://github.com/microsoft/playwright/releases/tag/v1.65.0
> - **agent-browser 0.44.0** (2026-11-23): breaking conductas en Track A — los refs `@eN` de un snapshot caducan al navegar (usarlos tras una navegacion falla con `no longer loaded` en vez de resolver contra el nuevo arbol), `fill` valida precondiciones antes de escribir, y los flags desconocidos se rechazan al instante (antes se ignoraban: si un comando empieza a fallar con unknown flag, la CLI cambio de version). Hardening de seguridad: allowlist vacia es fail-closed (sin allowlist no se permite nada, con `--allowed-domains` el comportamiento del skill no cambia), session locks owner-only, Host loopback y `Origin==Host` en WS. Menos relevante aqui: `webmcp invoke`, provider Ladybird, tabs en background. URL: https://github.com/vercel-labs/agent-browser/releases/tag/v0.44.0
> - **agent-browser 0.43.0** (2026-11-12): snapshot hints para controles con nombre accesible vacio o compartido (muestra icono, imagen, `data-testid`, `name`/`id` y el texto de la fila o item mas cercano), un comando sobre pestaña ya cerrada falla al instante con `Target closed` en vez de esperar el timeout, y las grabaciones con device scale emulado capturan a densidad completa. Ojo con la atribucion: los renames del tool catalog (navigate→open, evaluate→eval) son de **0.41.0**; **0.42.0** aporta saved flows y el minimo de Node 22. URLs: https://github.com/vercel-labs/agent-browser/releases/tag/v0.43.0, https://github.com/vercel-labs/agent-browser/releases/tag/v0.42.0, https://github.com/vercel-labs/agent-browser/releases/tag/v0.41.0
> - `page.accessibility` esta eliminado desde **1.57** — a11y automatizada va por `@axe-core/playwright` o `agent-browser a11y`. `toHaveScreenshot` es built-in desde **1.27** y `.webp` se autodetecta por extension desde esa misma version.
> - Baselines sin Docker: la jerarquia de estabilidad de fuentes (Docker → `playwright install --with-deps` → `maxDiffPixelRatio`) esta en [`references/track-b-automated-visual-regression-play.md`](references/track-b-automated-visual-regression-play.md). El repo hoy usa la opcion 2 en CI (`.github/workflows/e2e.yml`, job `visual-baselines`).
> - WCAG 2.2: axe-core automatiza solo una parte de los checks y Deque no publica un porcentaje de cobertura (no se cita ninguna cifra). Spec normativa cuando haga falta el criterio literal: https://www.w3.org/TR/WCAG22/

# QA Visual

Two-track visual QA system for CryptoDuels:

- **Track A — Manual QA**: `agent-browser` CDP 9222 for quick dev-loop visual verification
- **Track B — Automated regression**: Playwright `toHaveScreenshot` for baseline-tracked visual regression on critical paths

## When to use each track

| Track | When | Tool |
|-------|------|------|
| A — Manual | During dev, before PR, quick checks | `agent-browser` CDP 9222 |
| B — Automated | PR gates, catch visual drift, regression suite | `playwright toHaveScreenshot` |

---

## Snapshot budget (Track B) — que merece baseline y que no

El coste de un baseline no es generarlo: es cada ejecucion futura que lo compara. Un snapshot sobre
contenido no determinista no es cobertura, es un flaky con fecha. Criterio, en orden:

**Merece snapshot** — la superficie es determinista y su rotura es silenciosa:

1. Tokens `@theme` resueltos: un cambio de valor en el token no falla type-check ni lint, solo se ve.
2. Layout de una sola composicion: hero de landing, tarjeta de duelo, cabecera de lobby, formulario de deposito/retiro.
3. Estado de resultado de duelo (`win`/`loss`): es el momento en que el usuario decide si confia en el producto.
4. Targets tactiles criticos a 390px cuando el cambio afecta `padding`/`gap` del design system.

**NO merece snapshot** — pide algo que la herramienta no puede estabilizar:

| No capturar | Por que | Que usar en su lugar |
|---|---|---|
| Contadores en vivo (jugadores online, bote acumulado, countdown) | Cambian entre runs por definicion | `mask:` de Playwright o asercion de texto |
| Contenido de streaming PPR / boundaries con `use cache` sin `cacheTag` estable | La fase capturada varia con el timing de red | Esperar hidratacion + `mask:`, o no capturar |
| Animacion a media ejecucion (coin flip, dado girando, pong) | Framer Motion 14/GSAP no dan frames identicos | `reducedMotion: 'reduce'` + capturar el estado resuelto |
| Estados post-conexion de wallet (Tanto Widget modal, cuenta conectada) | Dependen del mock y de la sesion | `NEXT_PUBLIC_MOCK_MODE` + esperar el estado, o Track A manual |
| Pagina completa (`fullPage`) | Lenta, diff enorme, triage imposible | Scopear al componente (`locator(...)`) |
| Pantallas decorativas / marketing sin logica | Ruido de mantenimiento sin senal | Nada |

Presupuesto recomendado para CryptoDuels: **una decena de baselines como maximo**, un project
(`chromium`) comparando en cada run y el resto opt-in. Anadir un baseline exige justificar que fallo
silencioso detecta; si la respuesta es "se ve raro", la revision humana lo cubre mejor.

---

## Tiers (Track A — Manual)

| Tier | Scope | Duration | Trigger |
|------|-------|----------|---------|
| Quick | Smoke: page loads, console clean, key UI visible | 1-2 min | `/qa-visual quick` or auto after dev server |
| Standard | Quick + responsive + a11y + interactions | 5-10 min | `/qa-visual` (default) |
| Exhaustive | All pages + edge states + error states + full a11y | 15-20 min | `/qa-visual exhaustive` |

---

## Track A: Manual QA (agent-browser)

### Prerequisites

- Dev server running (do NOT auto-start — verify with user)
- `agent-browser` CLI available (latest stable 0.44.0; `npm install -g agent-browser`, NEVER `npm i -g` inside workspace). Verifica la instalada con `agent-browser --version` antes de usar comandos recientes — desde 0.44.0 los flags desconocidos fallan al instante, asi que un `unknown flag` es senal de CLI desfasada, no un error de sintaxis. Instalacion (incluido build desde fuente: Node.js 24+, pnpm 11+, Rust): https://agent-browser.dev/installation
- Chrome running on CDP 9222 (user preference, see `feedback_use_agent_browser`)
- Node 22+ en el host desde 0.42.0 — el repo ya corre Node 24, sin accion. Ver [0.42.0 release](https://github.com/vercel-labs/agent-browser/releases/tag/v0.42.0).
- For Web3 checks: app must have mock/demo mode (wallet extensions cannot be automated)
- Optional: `agent-browser doctor` for one-shot env diagnostic

### Phase 1: Initialize

1. Confirm dev server URL with user (default: `http://localhost:3000`)
2. `agent-browser open {url}` (connects to existing Chrome on CDP 9222 — NEVER open new window or Playwright)
3. Verify page loads without crash
4. Optional: `agent-browser doctor` if first run of the day

### Phase 2: Orient

1. `agent-browser snapshot` — compact a11y tree with refs `@e1`, `@e2` (~200-400 tokens vs ~3-5k full DOM)
2. For icons/canvas/visual not capturable by a11y tree: `agent-browser screenshot --annotate` (caches refs for immediate interaction). **Refs caducan al navegar**: desde 0.44.0 usar un `@eN` de un snapshot anterior a una navegacion falla con `no longer loaded` — re-snapshot (o `screenshot --annotate`) despues de cada navegacion antes de interactuar. https://github.com/vercel-labs/agent-browser/releases/tag/v0.44.0
3. For controls the tree collapses (nombre accesible vacio o compartido entre dos refs): en 0.43.0 el snapshot ya añade un hint con icono, `data-testid`, `name`/`id` y el texto de la fila mas cercana; si aun asi no distingues el control, `agent-browser snapshot -i` (solo interactivos) o `agent-browser find <texto|label|role> <accion>`
4. Check browser console for errors/warnings
5. Identify all navigable links/routes
6. Detect framework (Next.js 16.4.5 App Router, React 19.3.1)
7. Note: record baseline state for comparison
8. Optional: `agent-browser flow` (0.42+, saved flows, experimental) — record/replay de smoke tests. El release solo documenta la capacidad, no los subcomandos: empieza por `agent-browser flow --help`. → https://github.com/vercel-labs/agent-browser/releases/tag/v0.42.0

### Key commands (agent-browser >= 0.43.0; verificado con 0.44.0)

| Command | Use |
|---------|-----|
| `agent-browser snapshot` | Compact a11y tree with `@eN` refs |
| `agent-browser snapshot -i` | Interactive elements only (recommended; `-c` compact, `-d N` depth, `-s <sel>` scope) |
| `agent-browser screenshot --annotate` | Screenshot + cached refs for clicks |
| `agent-browser diff screenshot --baseline before.png` | Diff visual contra una captura previa (Track A, sin salir del loop) |
| `agent-browser diff snapshot` | Diff del arbol a11y contra el baseline guardado |
| `agent-browser doctor` | One-shot diagnostic (env, Chrome, daemons, providers) |
| `agent-browser dashboard` | Embedded dashboard (port 4848 by default) |
| `agent-browser tab new --label lobby` | Tab with memorable label (interchangeable with `t1`, `t2`) |
| `agent-browser --content-boundaries` | Output delimiters (prompt injection defense) |
| `agent-browser --allowed-domains *.cryptoduels.team` | Domain allowlist (CryptoDuels mainnet/testnet) |
| `agent-browser a11y [url]` | Native WCAG accessibility audit with axe-core (`--tags`, `--selector`, `--json`) |

`diff`/`a11y` documentados en https://agent-browser.dev/diffing y https://agent-browser.dev/commands; opciones de snapshot en https://agent-browser.dev/snapshots.

**Track A con diff (antes de PR, sin tocar baselines):** captura el estado conocido bueno, haz el cambio,
repite y compara. Reemplaza el ojo por una cifra; no sustituye a Track B porque el baseline es de tu
maquina y de esa sesion, no del CI.

```bash
agent-browser open http://localhost:3000/lobby
agent-browser screenshot /tmp/lobby-before.png
# ...cambio...
agent-browser diff screenshot --baseline /tmp/lobby-before.png --selector "#lobby-list" --threshold 0.1
```

### Phase 3: Explore (per page)

For each discovered page:

**Visual Check**
- Layout renders correctly (no overflow, no hidden content)
- Typography hierarchy clear (headings, body, mono for code/IDs)
- Dark mode renders correctly (if applicable)
- No broken images or missing assets

**Interactive Check**
- Buttons/links respond to clicks
- Forms accept input, show validation
- Modals/sheets open and close
- Navigation works between pages

**Console Check**
- No uncaught errors
- No React hydration mismatches
- No 404 resource loads
- Warnings categorized (critical vs informational)

**Responsive Check (Standard+)**
- Mobile (375px): layout stacks, nav collapses
- Tablet (768px): appropriate breakpoints
- Desktop (1280px): full layout
- Check `min-h-[100dvh]` usage (not `h-screen`)

**A11y Check (Standard+)**
- Semantic HTML (headings, nav, main, footer)
- ARIA roles on interactive elements
- Focus management (tab order, focus rings)
- Color contrast WCAG 2.2 AA: 4.5:1 normal text / 3:1 large text / 3:1 UI components and graphics
- Skip links present
- WCAG 2.2 new criteria — which ones actually run depends on the tag filter, and this is where most suites lie to themselves:
  - **2.4.11 Focus Not Obscured (Min)**: focus ring must not be covered by sticky headers/modals — critical in lobby with sticky nav
  - **2.5.7 Dragging Movements**: all drag actions must have single-pointer alternative — relevant for tier sliders or reorder
  - **2.5.8 Target Size (Min)**: 24x24 CSS px minimum — verify game buttons on mobile (375px). La regla `target-size` de axe-core lleva los tags `wcag22aa, wcag258, EN-301-549v4` y **ninguno** de los genericos `wcag2aa`/`wcag21aa`: si el `withTags()` de la spec no incluye `wcag22aa`, la regla no corre y el verde no significa nada (https://github.com/dequelabs/axe-core/blob/develop/doc/rule-descriptions.md). En `apps/web/e2e` las specs hoy usan `['wcag2a','wcag2aa','wcag21a','wcag21aa']`, asi que 2.5.8 no esta cubierta por esa via; al declarar cobertura WCAG 2.2 hay que añadir el tag.
- `label-content-name-mismatch` esta activa por defecto desde axe-core 4.14.0 (tag `wcag21a`, o sea dentro del filtro actual): falla cuando el texto visible no es parte del nombre accesible — el caso tipico es un boton cuyo `aria-label` no contiene el texto visible. https://github.com/dequelabs/axe-core/releases/tag/v4.14.0
- Inject axe-core via agent-browser:
  - Prefer: `agent-browser a11y [url]` (native axe-core audits; `--tags wcag2a,wcag22aa` para incluir 2.2, `--selector` para acotar, `--json` para parsear)
  - Fallback (inline): `agent-browser exec "axe.run().then(r => r.violations)"` (requires axe-core in window or inject via `--script`)
  - Native `a11y` detecta automaticamente solo una parte de los WCAG issues (los que tienen rule automatica); el resto sigue requiriendo revision manual. No se cita un porcentaje: Deque no publica una cifra de cobertura. Sin inline script necesario.
- `agent-browser find` matches implicit ARIA roles (`<h2>` → heading, `<ul>` → list) — mirrors Playwright's `getByRole`
- Normative references: WCAG 2.0/2.1/2.2 A/AA/AAA, Section 508, EN 301 549, RGAA, ADA

### Phase 4: Web3 Checks (CryptoDuels-specific)

Visual-only — cannot interact with real wallet extensions (MetaMask, Ronin Wallet). For Tanto Widget/Waypoint use mock/demo mode.

**Key screens to verify**

| Screen | Visual focus |
|--------|-------------|
| **Landing** (`/`) | Hero with GSAP ScrollTrigger no lag, clear CTAs, no scroll jank |
| **Lobby** (`/lobby`) | Duel list by tier, active counter, sticky nav does not obscure focus |
| **Duel screen** (`/duel/[id]`) | Game animation (coin flip, dice, etc), prize pool, tier visible |
| **Wallet flow** | "Conectar billetera" → tanto-widget modal renders, no layout shift |
| **Deposit/Withdraw** | USDC forms, exact approval (not unlimited), 2-step visible |

**Visual checks**

| Check | What to verify |
|-------|---------------|
| Wallet button | "Conectar billetera" visible and styled (no title case in Spanish; es el label real del CTA en lobby) |
| USDC formatting | 6 decimals, format `1.000000 USDC` or `1.00 USDC` for display |
| Tier display | Tiers (Bronze/Silver/Gold/etc) render with correct entry fee |
| Prize pool | `2 * entryAmount - fee` calculated and visible before duel |
| Animations | Framer Motion 14 (`motion` ^14.8.0 en `apps/web/package.json`) fires animations (not stuck), GSAP only on landing |
| Icons | Phosphor (Light) renders — NO Lucide, NO FontAwesome |
| Toasts | Sileo toast (spring + gooey SVG) — NO Sonner, NO react-hot-toast |
| Viewport | `min-h-[100dvh]` used (NO `h-screen`) — iOS Safari fix |
| Mobile gaming | 375px: tap targets >= 44px (Apple HIG) or >= 24px (WCAG 2.5.8 min) |
| Language | UI in Spanish RAE (no title case), identifiers in English |
| Terminology | "Duelo/Desafío/Cuota de entrada/Bote" — NEVER "apuesta/casino/gamble/wager" |
| RNS display | `.ron` names in lobby/duel screens (not truncated addresses when name exists) |
| CSS tokens | Zero hex literals; all via Tailwind v4 `@theme` tokens |
| PPR render | No partial-render artifacts from `use cache` — no skeleton loading visible on static pages |
| Dialogos `inert` | Playwright 1.65+ espera `not inert` antes de actuar: si el modal marca el fondo `inert` y el click cae dentro, agota el timeout en vez de fallar como "elemento no encontrado" (https://github.com/microsoft/playwright/releases/tag/v1.65.0) |

---

## Reference material

El contenido de profundidad de este documento vive en [`references/track-b-automated-visual-regression-play.md`](references/track-b-automated-visual-regression-play.md): Track B: Automated Visual Regression (Playwright toHaveScreenshot, 1.65+ features), Phase 5: Health Score, Phase 6: Fix Loop (Standard + Exhaustive only), Phase 7: Report, Limitations, Integration.

**Estado real en el repo (2026-11-17)**: existe un solo snapshot visual, `apps/web/e2e/landing-screenshot.spec.ts` (`landing-desktop.png`, `maxDiffPixels: 300`), y aun no hay `__screenshots__/` commiteado; `apps/web/playwright.config.ts` solo fija `expect.toHaveScreenshot = { animations: 'disabled' }`. No describas Track B como si estuviera completo: lo que hay es un primer baseline pendiente, y el job `visual-baselines` de `.github/workflows/e2e.yml` (solo en `schedule`) es quien lo genera — en CI, nunca en Windows.

**0.42 saved flows**: record/replay de smoke tests (experimental, grupo "Agents and integrations" del CLI). Ideal para regression suites de Track A. Los subcomandos no estan documentados en el release: consulta `agent-browser flow --help`. → [0.42.0 release](https://github.com/vercel-labs/agent-browser/releases/tag/v0.42.0).
