---
name: qa-visual
description: Visual QA testing — agent-browser smoke checks + agent-browser diff visual regression for critical UI paths + Vitest browser component baselines
version: 3.1.0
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
    - "agent-browser diff"
  priority: 70
cross-references:
  - enterprise-review
  - ship
  - agent-browser
  - agent-browser-verify
  - playwright-best-practices
  - vitest-worker-testing
---

> Verificado: 2026-05-29. agent-browser 0.26.0+ (pnpm global). CDP 9222 — NUNCA Playwright ni ventanas nuevas.
> `agent-browser diff` (v0.26+): pixel diff nativo, diff entre URLs, umbral configurable (-t 0–1).
> AI visual testing 2026: Applitools Eyes 10.22 (IA perceptual; Storybook addon + Figma plugin, enero 2026), SSIM/pixelmatch (libre), Argos CI (open-source, PR-nativo). agent-browser usa pixelmatch internamente.
> Vitest 4.0+ Browser Mode estable: `toMatchScreenshot()` para baselines de componentes (en-stack, NO adoptado aún en CryptoDuels).
> WCAG 2.2 axe-core 4.11.3 cubre ~57% issues automáticamente, 0 falsos positivos.
> Chrome CDP `Page.captureScreenshot` con `captureBeyondViewport` — no hardcodear a `true` (gotcha 2026-01).

# QA Visual

Two-track visual QA system for CryptoDuels:

- **Track A — Manual QA**: `agent-browser` CDP 9222 for quick dev-loop visual verification
- **Track B — Automated regression**: `agent-browser diff` for baseline-tracked visual regression on critical paths

CryptoDuels es 100% AI-driven — el riesgo de regresión visual por cambios generados automáticamente es elevado. Visual regression no es opcional.

## When to use each track

| Track | When | Tool |
|-------|------|------|
| A — Manual | During dev, before PR, quick checks | `agent-browser` CDP 9222 |
| B — Automated | PR gates, catch visual drift, regression suite | `agent-browser diff` |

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
- `agent-browser` CLI available (>= 0.26.0; `pnpm add -g agent-browser`, NEVER `npm i -g`)
- Chrome running on CDP 9222 (user preference, see `feedback_use_agent_browser`)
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
6. Detect framework (Next.js 16.2, React 19)
7. Note: record baseline state for comparison

### Key commands (agent-browser >= 0.26.0)

| Command | Use |
|---------|-----|
| `agent-browser snapshot` | Compact a11y tree with `@eN` refs |
| `agent-browser snapshot -C` | Include cursor-interactive (divs with onclick) |
| `agent-browser screenshot --annotate` | Screenshot + cached refs for clicks |
| `agent-browser diff screenshot --baseline b.png` | Pixel diff vs baseline |
| `agent-browser diff screenshot --baseline b.png -o d.png` | Pixel diff, save diff image |
| `agent-browser diff screenshot --baseline b.png -t 0.2` | Adjust color threshold (0–1) |
| `agent-browser diff url https://v1 https://v2 --screenshot` | Side-by-side diff between two URLs |
| `agent-browser doctor` | One-shot diagnostic (env, Chrome, daemons, providers) |
| `agent-browser dashboard` | Embedded dashboard (port 4848 by default) |
| `agent-browser tab new --label lobby` | Tab with memorable label (interchangeable with `t1`, `t2`) |
| `agent-browser --content-boundaries` | Output delimiters (prompt injection defense) |
| `agent-browser --allowed-domains *.cryptoduels.team` | Domain allowlist (CryptoDuels mainnet/testnet) |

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
- WCAG 2.2 new criteria covered by axe-core 4.11.3:
  - **2.4.11 Focus Not Obscured (Min)**: focus ring must not be covered by sticky headers/modals — critical in lobby with sticky nav
  - **2.5.7 Dragging Movements**: all drag actions must have single-pointer alternative — relevant for tier sliders or reorder
  - **2.5.8 Target Size (Min)**: 24x24 CSS px minimum — verify game buttons on mobile (375px)
- Inject axe-core via agent-browser:
  - `agent-browser exec "axe.run().then(r => r.violations)"` (requires axe-core in window or inject via `--script`)
  - axe detects ~57% of WCAG issues automatically, 0 false positives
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
| CSS tokens | Zero hex literals (`bg-[#131316]`); all via tokens (`bg-background-subtle`) |

---

## Track B: Automated Visual Regression (agent-browser diff)

`agent-browser diff` is the **primary choice** for CryptoDuels: free, built-in, no external service, no Playwright dependency. Baselines are PNG files committed to git alongside other test artifacts.

### Commands

```bash
# Capture baseline (first run)
agent-browser screenshot --output tests/visual/baselines/lobby-desktop.png

# Diff against baseline (subsequent runs)
agent-browser diff screenshot --baseline tests/visual/baselines/lobby-desktop.png

# Diff and save the diff image for review
agent-browser diff screenshot --baseline tests/visual/baselines/lobby-desktop.png \
  --output tests/visual/diffs/lobby-desktop-diff.png

# Adjust threshold (0 = exact match, 1 = allow any difference; default ~0.1)
agent-browser diff screenshot --baseline tests/visual/baselines/lobby-desktop.png -t 0.05

# Diff between two live URLs (e.g. staging vs prod)
agent-browser diff url https://staging.cryptoduels.team https://cryptoduels.team --screenshot
```

### Disable animations before capture

Always disable animations for stable, reproducible baselines:

```bash
# Inject CSS to freeze all animations and transitions before screenshot
agent-browser exec "document.documentElement.style.setProperty('--motion-duration','0ms')"
agent-browser exec "const s=document.createElement('style');s.textContent='*,*::before,*::after{animation-duration:0s!important;transition-duration:0s!important}';document.head.appendChild(s)"
agent-browser screenshot --output tests/visual/baselines/hero-desktop.png
```

For Framer Motion 12 and GSAP: both respect `prefers-reduced-motion`. Inject it via CDP if needed:

```bash
agent-browser exec "window.matchMedia = (q) => ({matches: q.includes('reduced'), media: q, onchange: null, addListener:()=>{}, removeListener:()=>{}, addEventListener:()=>{}, removeEventListener:()=>{}, dispatchEvent:()=>false})"
```

### Mask dynamic content

For elements that change every run (timestamps, counters, avatars), cover them before capture:

```bash
# Hide dynamic elements via CSS injection before screenshot
agent-browser exec "[...document.querySelectorAll('[data-testid=\"active-duel-count\"],[data-testid=\"timestamp\"]')].forEach(el=>el.style.visibility='hidden')"
agent-browser screenshot --output tests/visual/baselines/lobby-masked.png
```

### Critical paths — CryptoDuels visual baselines

| Baseline file | Screen | Viewports |
|---------------|--------|-----------|
| `hero-landing-{vp}.png` | Landing hero section | mobile, tablet, desktop |
| `wallet-connect-modal-{vp}.png` | Tanto Widget connect modal | mobile, desktop |
| `deposit-modal-{vp}.png` | USDC deposit form | mobile, desktop |
| `duel-idle-{vp}.png` | Duel screen before start | mobile, desktop |
| `duel-result-win-{vp}.png` | Win result state | mobile, desktop |
| `duel-result-loss-{vp}.png` | Loss result state | mobile, desktop |
| `lobby-list-{vp}.png` | Duel list with tiers | mobile, desktop |

### Viewport capture workflow

agent-browser does not have a built-in viewport resize flag — use `agent-browser exec` to resize before capture:

```bash
# Mobile (390x844 — iPhone 14 Pro)
agent-browser exec "window.resizeTo(390, 844)"
agent-browser screenshot --output tests/visual/baselines/hero-landing-mobile.png

# Desktop (1440x900)
agent-browser exec "window.resizeTo(1440, 900)"
agent-browser screenshot --output tests/visual/baselines/hero-landing-desktop.png
```

### Threshold guide

| Scenario | Recommended `-t` | Rationale |
|----------|-----------------|-----------|
| Default | `0.1` | agent-browser default; tolerates minor anti-aliasing |
| Token drift detection | `0.0` | Zero tolerance — catch any color change |
| Components with gradients | `0.15` | GPU rendering variance |
| CI vs local (font drift) | `0.2` | Font rendering differs between OS; prefer Docker |

### Baseline management

```bash
# Commit baselines to git
git add tests/visual/baselines/
git commit -m "chore(visual): update baseline snapshots after UI change"

# Review diffs in PR — a baseline change IS a UI change
```

Baselines live in `tests/visual/baselines/` and are committed to git. **Generate baselines in CI (or Docker), never locally.** Windows-generated PNGs will differ from Linux CI renders.

### 2026 landscape — AI perceptual diffing

Pixel diff tools (agent-browser, pixelmatch) generate false positives from font anti-aliasing and GPU rendering. AI/perceptual approaches (Applitools Visual AI, SSIM, Drizz Vision AI) understand semantic regions and ignore rendering noise. For CryptoDuels at current scale, `agent-browser diff` with a calibrated threshold is sufficient. Upgrade to Applitools if false-positive rate makes PRs untrustworthy.

| Tool | Approach | Antialiasing | Storybook | Cost | Fit CryptoDuels |
|------|----------|-------------|-----------|------|----------------|
| agent-browser diff | pixelmatch | threshold `-t` | No | Free | Primary (Track B) |
| Vitest `toMatchScreenshot` | pixelmatch | `allowedMismatchedPixelRatio` | No | Free | In-stack option (Track C) |
| Argos CI | pixelmatch + cloud UI | Medium | Sí | Freemium | PR diff UI si se adopta CI |
| Chromatic | pixel-perfect cloud | Anti-flakiness AI | Sí | Pago | Exceso para escala actual |
| Applitools Eyes 10.22 | Visual AI (IA perceptual) | Automático | Addon v1.2026 | Pago (~$699/mes) | Upgrade si tasa falsos positivos > 5% |

---

## Track C: Vitest Browser Mode — Component Baselines (opción en-stack)

> **Estado**: NO adoptado aún en CryptoDuels. Requiere instalar `@vitest/browser-playwright`. Presentado como opción complementaria in-stack para baselines de componentes shadcn/ui.

### Cuándo añadir Track C

- Los componentes personalizados (Sileo toast, Tanto Widget modal, Tier badge) derivan visualmente sin que Track B lo detecte a nivel de página.
- Se quiere baseline a nivel de componente antes de integrar en páginas completas.
- Track B genera demasiado ruido por contenido dinámico del lobby.

### Setup (cuando se decida adoptar)

```bash
pnpm add -D @vitest/browser @vitest/browser-playwright
```

```ts
// vitest.config.ts (sección browser)
browser: {
  enabled: true,
  provider: 'playwright',
  name: 'chromium',
  expect: {
    toMatchScreenshot: {
      comparatorName: 'pixelmatch',
      comparatorOptions: {
        threshold: 0.2,           // diferencia de color 0–1
        allowedMismatchedPixelRatio: 0.01, // 1% píxeles distintos OK
      },
    },
  },
},
```

### Uso

```ts
import { expect, test } from 'vitest'
import { render } from '@vitest/browser/context'
import { TierBadge } from '@/duel/tier/tier-badge'

test('TierBadge Gold visual baseline', async () => {
  const { getByTestId } = render(<TierBadge tier="gold" />)
  await expect.element(getByTestId('tier-badge')).toMatchScreenshot('tier-badge-gold')
})
```

- Primera ejecución: genera PNG de referencia junto al test (commitearlo).
- Ejecuciones siguientes: compara contra referencia; falla si diff > threshold.
- Actualizar baselines: `vitest --update-snapshots` (solo cuando el cambio sea intencional).
- Los PNGs incluyen plataforma en el nombre (`tier-badge-gold-chromium-linux.png`) — generar en CI/Docker, no en Windows local.

### Regla de complementariedad

Track C es para componentes aislados. Track B sigue siendo obligatorio para flujos completos (landing, lobby, duel, wallet). No son excluyentes.

---

## Phase 5: Health Score

Calculate weighted score:

| Category | Weight | Scoring |
|----------|--------|---------|
| Console Errors | 15% | 100 = clean, -20 per error, -5 per warning |
| Broken Links | 10% | 100 = all work, -25 per broken |
| Visual Integrity | 10% | 100 = pixel-perfect, -10 per layout issue |
| Functionality | 20% | 100 = all interactions work, -15 per failure |
| UX Flow | 15% | 100 = intuitive nav, -10 per confusing path |
| Performance | 10% | 100 = instant, -5 per slow load (>2s) |
| Content | 5% | 100 = no typos/wrong text, -10 per issue |
| Accessibility | 15% | 100 = full a11y, -10 per violation |

### Score Interpretation

| Score | Status | Action |
|-------|--------|--------|
| 90-100 | EXCELLENT | Ship-ready |
| 75-89 | GOOD | Minor fixes recommended |
| 50-74 | NEEDS WORK | Fix before shipping |
| <50 | BLOCKED | Critical issues must be resolved |

---

## Phase 6: Fix Loop (Standard + Exhaustive only)

For each issue found:

1. **Locate** — Identify the source file and line
2. **Classify** — Use Fix-First table from `enterprise-review`:
   - AUTO-FIX: apply silently
   - ASK: report to user
3. **Fix** — Apply the fix
4. **Verify** — Wait for HMR, re-check in browser
5. **Loop** — Next issue until all AUTO-FIX items resolved

---

## Phase 7: Report

### Quick Tier Report

```
QA Visual: Quick Smoke — {URL}
Score: {N}/100 ({STATUS})
Console: {N errors, N warnings}
Pages checked: {list}
Issues: {count} ({count} auto-fixed)
```

### Standard/Exhaustive Report

```
+====================================================================+
|                      QA VISUAL REPORT                               |
+====================================================================+
| URL: {url}          | Tier: {tier}        | Date: {date}           |
| Score: {N}/100      | Status: {STATUS}    | Duration: {time}       |
+--------------------------------------------------------------------+
| Category          | Score | Issues                                  |
|-------------------|-------|-----------------------------------------|
| Console           | {N}   | {summary}                               |
| Links             | {N}   | {summary}                               |
| Visual            | {N}   | {summary}                               |
| Functionality     | {N}   | {summary}                               |
| UX                | {N}   | {summary}                               |
| Performance       | {N}   | {summary}                               |
| Content           | {N}   | {summary}                               |
| Accessibility     | {N}   | {summary}                               |
+--------------------------------------------------------------------+
| Web3 Checks       | {PASS/WARN}                                    |
| Visual Regression | {N baselines / N diffs detected}               |
+--------------------------------------------------------------------+
| Auto-fixed: {N}   | Reported: {N}       | Remaining: {N}          |
+====================================================================+
```

---

## Limitations

- **No interaction with wallet extensions** (MetaMask, Ronin Wallet) — visual checks only
- **No real WebSocket connection testing** — mock data or static state
- **Requires headed mode** for visual verification (Chrome on CDP 9222 must be running)
- **No bypass of auth walls** unless app has demo/mock mode
- **HMR verification** depends on dev server responsiveness
- **Visual regression baselines are OS/DPR-specific** — generate in CI (Docker), never locally on Windows

### Gotchas 2026

- **agent-browser diff threshold**: default ~0.1; set to `0.0` for strict token drift detection, `0.15–0.2` for gradient components or cross-OS CI.
- **Chrome CDP `Page.captureScreenshot`**: flag `captureBeyondViewport` must NOT be hardcoded to `true` — agent-browser >= 0.26.0 handles it correctly, but if using raw CDP, adjust based on `fullPage` flag (known issue January 2026).
- **Annotated screenshots cache refs**: `@eN` refs are only valid until the next snapshot/screenshot. If the page changes (HMR, navigate, click), refresh before interacting.
- **Font rendering on CI**: OS-level, not specced. Linux CI vs Windows local WILL produce pixel differences. Docker is the only reliable fix; `-t 0.2` is the fallback.
- **`--annotate` over WSS**: was slow due to sequential CDP round-trips; fixed in v0.26+ via element query batching.
- **Framer Motion 12 + GSAP**: neither respects `animations: 'disabled'` (CSS-only flag). Must inject `prefers-reduced-motion` via CDP or use the CSS `animation-duration: 0s` override.
- **Domain allowlist is bare-domain inclusive**: `*.cryptoduels.team` also matches `cryptoduels.team` without subdomain.
- **`window.resizeTo` in headless mode**: may be ignored by Chrome. If viewport resize fails, use `agent-browser exec` with `document.documentElement.style.width` CSS override as fallback.

---

## Integration

- **enterprise-review**: QA Visual runs AFTER code review, BEFORE ship
- **ship**: Ship pipeline checks QA Visual results if available
- **playwright-best-practices**: general Playwright reference (not used for visual regression in this project)
- **agent-browser**: Track A — manual dev-loop visual verification (CDP 9222)
- **Fix-First**: Shares the same classification table as enterprise-review
