---
name: qa-visual
description: Visual QA testing — agent-browser smoke checks + Playwright visual regression (toHaveScreenshot) for critical UI paths, with PPR/Cache Components awareness
version: 2.5.0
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

> Verificado: 2026-11-10. agent-browser 0.42.0 (latest stable, 2026-11 — fuente https://github.com/vercel-labs/agent-browser/releases/tag/v0.42.0). Playwright 1.64.1 (latest stable, 2026-10-14 — fuente https://github.com/microsoft/playwright/releases/tag/v1.64.1). 1.65.0-alpha disponible (experimental, NO usar en produccion). `toHaveScreenshot` built-in desde v1.27. A partir de v1.27: WebP snapshots — `.webp` extension automaticamente detectada. A partir de v1.57: `page.accessibility` eliminado — usar `@axe-core/playwright` o `agent-browser a11y`. v1.59: screencast API (`page.screencast()`) — video recording para debug de visual test failures en CI. v1.61: `browserContext.credentials` (WebAuthn passkeys), `page.localStorage`/`page.sessionStorage`, `apiResponse.securityDetails()`/`serverAddr()`, video modes (`on-all-retries`, `retain-on-first-failure`). v1.62: `locator.waitForFunction()` (wait until element function returns truthy), AbortSignal cancel operations, isolated retries (`retryStrategy: 'isolated'`), WebP screenshots (lossy/lossless), Playwright MCP + CLI bundleados (`npx playwright mcp` / `npx playwright cli`), clipboard isolation en headless, nuevo modelo de component testing con `fixtures.mount()`, `Reporter.preprocess()` (marcar tests como skipped desde reporter). v1.63: **test locks** (named locks previenen acceso concurrente a shared resources entre workers — util para CryptoDuels matchmaking queue/operator wallet), **`locator.visible()`** (reemplaza `:visible` CSS pseudo — mas estable para visual assertions), **aria + screen snapshots in traces** (`trace: { snapshots: { dom: true, aria: true, screen: true } }` — debug a11y en traces), **Perfetto reporter** (Trace Event Format para chrome://tracing/Perfetto UI), **`page.frameLocator()` sin selector** (busca cualquier frame en subtree), **`locator.ariaSnapshotJSON()`** (JSON en vez de YAML), **`page.on('dialogclosed')` event**, **typed API responses** (`request.get<User>('/api/users')`), **`--add-reporter` CLI** (append reporter sin reemplazar). Breaking: Ubuntu 20.04 ya no soportado, `@playwright/experimental-ct-*` EOL (usar `fixtures.mount()`). v1.64: **WebMCP** (`page.webmcp()`/`frame.webmcp()` — MCP tooling para programmatic interaction, `playwright-cli webmcp-list/webmcp-call` CLI, opt-out con `--no-webmcp`), **`testProject.default`** (project que corre por defecto — util para desktop-chromium-only visual suite mientras mobile queda en otro project), **videos con `style` CSS para point/highlight/title** (point=badge, highlight=rect, title=text overlay — usa CSS class in-video), **VP9 codec** (video recording en VP9 en vez de VP8 — ~30% compression improvement), **`fontSize` DEPRECADO en video options** — usar `style` CSS para overlays en vez de `fontSize` en video config, **cursor persiste en ultimo action point y sobrevive navegaciones** (action points de WebMCP persisten entre navigations del mismo test). Docker baselines: `mcr.microsoft.com/playwright:v1.64.1-jammy`.
> agent-browser 0.33.1+: default idle timeout 1h (`AGENT_BROWSER_IDLE_TIMEOUT_MS=0` para desactivar), tab recovery para Memory Saver-discarded tabs. 0.33.2+: stream quality configurable (`AGENT_BROWSER_STREAM_QUALITY`), latest-wins frame delivery, click latency fix. 0.34.0+: `--pin-tab` session-to-tab binding para sesiones compartidas, parallel sessions tab hijacking fix. 0.39.0: **Obscura engine** (experimental, `--engine obscura`), `--ca-cert`/`--use-system-ca` (custom CA certs), fix snapshot-scoped shadow-root/duplicacion (#2043), `--auto-connect` espera 30s en Chrome 144+ (#2026). 0.42.0: **Tool catalog renames** (navigate→open, evaluate→eval, type→insertText), **saved flows** (experimental record/replay), **Node 22+** / TypeScript 7 / eve ≥ 0.84.0 requerido.
> Argos CI open-source, LostPixel como alternativa self-hosted. Chromatic requiere Storybook ($149/mo Pro).
> Percy (BrowserStack): free tier 5k screenshots/month, AI visual diff.
> WCAG 2.2 axe-core 4.13.0 (bundleada en @axe-core/playwright ^4.13.0, 2026-08-11) automatiza solo una parte de los checks; el resto exige verificacion manual. No hay porcentaje de cobertura publicado para 4.13.0. Fuentes: https://github.com/dequelabs/axe-core-npm/releases/tag/v4.13.0, https://github.com/dequelabs/axe-core/releases/tag/v4.13.0.
> **agent-browser 0.42 breaking**: tool catalog renames via @agent-browser/eve (navigate→open, evaluate→eval, type→insertText, etc.); tool args can no longer set global flags; saved flows (record/replay smoke tests, experimental). Requires Node 22+, TypeScript 7, eve ≥ 0.84.0. → https://github.com/vercel-labs/agent-browser/releases/tag/v0.42.0
> Chrome CDP `Page.captureScreenshot` con `captureBeyondViewport` — no hardcodear a `true` (gotcha 2026-01).
> agent-browser 0.33.2: patch release, bug fixes for accessibility snapshot (button name detection with nested spans + aria-hidden SVG, #41985 in Playwright 1.62.1). Use 0.33.2 or later for best a11y tree accuracy.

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
- `agent-browser` CLI available (>= 0.42.0; latest 0.42.0; `npm install -g agent-browser`, NEVER `npm i -g` inside workspace)
- Chrome running on CDP 9222 (user preference, see `feedback_use_agent_browser`)
- **0.42+ requirements**: Node 22+ mínimo, TypeScript 7, `@agent-browser/eve` requiere eve ≥ 0.84.0. Ver [0.42.0 release](https://github.com/vercel-labs/agent-browser/releases/tag/v0.42.0).
- For Web3 checks: app must have mock/demo mode (wallet extensions cannot be automated)
- Optional: `agent-browser doctor` for one-shot env diagnostic

### Phase 1: Initialize

1. Confirm dev server URL with user (default: `http://localhost:3000`)
2. `agent-browser open {url}` (connects to existing Chrome on CDP 9222 — NEVER open new window or Playwright)
3. Verify page loads without crash
4. Optional: `agent-browser doctor` if first run of the day

### Phase 2: Orient

1. `agent-browser snapshot` — compact a11y tree with refs `@e1`, `@e2` (~200-400 tokens vs ~3-5k full DOM)
2. For icons/canvas/visual not capturable by a11y tree: `agent-browser screenshot --annotate` (caches refs for immediate interaction)
3. For interactive divs (onclick, cursor:pointer) not detected by standard a11y tree: `agent-browser snapshot -C/--cursor`
4. Check browser console for errors/warnings
5. Identify all navigable links/routes
6. Detect framework (Next.js 16.4.3 App Router, React 19.3.1)
7. Note: record baseline state for comparison
8. Optional: `agent-browser flow run <name>` (0.42+) — saved flows for replayable smoke tests (experimental). Grabar con `agent-browser flow record`.

### Key commands (agent-browser >= 0.33.2)

| Command | Use |
|---------|-----|
| `agent-browser snapshot` | Compact a11y tree with `@eN` refs |
| `agent-browser snapshot -C` | Include cursor-interactive (divs with onclick) |
| `agent-browser screenshot --annotate` | Screenshot + cached refs for clicks |
| `agent-browser doctor` | One-shot diagnostic (env, Chrome, daemons, providers) |
| `agent-browser dashboard` | Embedded dashboard (port 4848 by default) |
| `agent-browser tab new --label lobby` | Tab with memorable label (interchangeable with `t1`, `t2`) |
| `agent-browser --content-boundaries` | Output delimiters (prompt injection defense) |
| `agent-browser --allowed-domains *.cryptoduels.team` | Domain allowlist (CryptoDuels mainnet/testnet) |
| `agent-browser a11y [url]` | Native WCAG 2.2 accessibility audit with axe-core (since 0.33.0) |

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
- WCAG 2.2 new criteria covered by axe-core 4.13.0 (https://github.com/dequelabs/axe-core/releases/tag/v4.13.0):
  - **2.4.11 Focus Not Obscured (Min)**: focus ring must not be covered by sticky headers/modals — critical in lobby with sticky nav
  - **2.5.7 Dragging Movements**: all drag actions must have single-pointer alternative — relevant for tier sliders or reorder
  - **2.5.8 Target Size (Min)**: 24x24 CSS px minimum — verify game buttons on mobile (375px)
- Inject axe-core via agent-browser:
  - Prefer: `agent-browser a11y [url]` (native axe-core audits since 0.33.0 — WCAG tag filtering, selector scoping, iframe-aware)
  - Fallback (inline): `agent-browser exec "axe.run().then(r => r.violations)"` (requires axe-core in window or inject via `--script`)
  - Native `a11y` detecta automaticamente solo una parte de los WCAG issues (los que tienen rule automatica); el resto sigue requiriendo revision manual. No se cita un porcentaje: Deque no publica una cifra de cobertura para axe-core 4.13.0 (https://github.com/dequelabs/axe-core/releases/tag/v4.13.0). Sin inline script necesario.
- `agent-browser find` now matches implicit ARIA roles (`<h2>` → heading, `<ul>` → list) — mirrors Playwright's `getByRole` (>= 0.32.4)
- Normative references: WCAG 2.0/2.1/2.2 A/AA/AAA, Section 508, EN 301 549, RGAA, ADA

### Phase 4: Web3 Checks (CryptoDuels-specific)

Visual-only — cannot interact with real wallet extensions (MetaMask, Ronin Wallet). For Tanto Widget/Waypoint use mock/demo mode.

**Key screens to verify**

| Screen | Visual focus |
|--------|-------------|
| **Landing** (`/`) | Hero with GSAP ScrollTrigger no lag, clear CTAs, no scroll jank |
| **Lobby** (`/lobby`) | Duel list by tier, active counter, sticky nav does not obscure focus |
| **Duel screen** (`/duel/[id]`) | Game animation (coin flip, dice, etc), prize pool, tier visible |
| **Wallet flow** | "Conectar wallet" → tanto-widget modal renders, no layout shift |
| **Deposit/Withdraw** | USDC forms, exact approval (not unlimited), 2-step visible |

**Visual checks**

| Check | What to verify |
|-------|---------------|
| Wallet button | "Conectar wallet" visible and styled (no title case in Spanish) |
| USDC formatting | 6 decimals, format `1.000000 USDC` or `1.00 USDC` for display |
| Tier display | Tiers (Bronze/Silver/Gold/etc) render with correct entry fee |
| Prize pool | `2 * entryAmount - fee` calculated and visible before duel |
| Animations | Framer Motion 12 fires animations (not stuck), GSAP only on landing |
| Icons | Phosphor (Light) renders — NO Lucide, NO FontAwesome |
| Toasts | Sileo toast (spring + gooey SVG) — NO Sonner, NO react-hot-toast |
| Viewport | `min-h-[100dvh]` used (NO `h-screen`) — iOS Safari fix |
| Mobile gaming | 375px: tap targets >= 44px (Apple HIG) or >= 24px (WCAG 2.5.8 min) |
| Language | UI in Spanish RAE (no title case), identifiers in English |
| Terminology | "Duelo/Desafío/Cuota de entrada/Bote" — NEVER "apuesta/casino/gamble/wager" |
| RNS display | `.ron` names in lobby/duel screens (not truncated addresses when name exists) |
| CSS tokens | Zero hex literals; all via Tailwind v4 `@theme` tokens |
| PPR render | No partial-render artifacts from `use cache` — no skeleton loading visible on static pages |

---

## Reference material

El contenido de profundidad de este documento vive en [`references/track-b-automated-visual-regression-play.md`](references/track-b-automated-visual-regression-play.md): Track B: Automated Visual Regression (Playwright toHaveScreenshot, 1.64+ features), Phase 5: Health Score, Phase 6: Fix Loop (Standard + Exhaustive only), Phase 7: Report, Limitations, Integration.

**0.42 saved flows**: grabar/replay de smoke tests via `agent-browser flow record`/`run` (experimental). Ideal para regression suites de Track A. → [0.42.0 release](https://github.com/vercel-labs/agent-browser/releases/tag/v0.42.0).
