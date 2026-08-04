---
name: qa-visual
description: Visual QA testing — agent-browser smoke checks + Playwright visual regression (toHaveScreenshot, toMatchAriaSnapshot) for critical UI paths
version: 2.1.0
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
---

> Verificado: 2026-08-04. agent-browser 0.33.0 (npm). Playwright 1.62.1 (proyecto). `toHaveScreenshot` built-in desde v1.27. WebP snapshots (`.webp`) por defecto lossless quality 100. A partir de v1.57: `page.accessibility` eliminado — usar `@axe-core/playwright` o `agent-browser a11y`. v1.60: `page.locator().toMatchAriaSnapshot()` (shortcut a `page.ariaSnapshot()`), `ariaSnapshot()` agrega bounding boxes, `Reporter.preprocess()` para skip/excluir tests programaticamente. v1.61: `page.localStorage`/`page.sessionStorage` (WebStorage API), `browserContext.credentials` (WebAuthn passkeys), `apiResponse.securityDetails()`/`serverAddr()`, video modes (`on-all-retries`, `retain-on-first-failure`). v1.62: `locator.waitForFunction()` (wait until element function returns truthy), AbortSignal cancel operations, isolated retries (`retryStrategy: 'isolated'`), WebP lossy/lossless, Playwright MCP bundleado (`npx playwright mcp`) — screencast API con `start()`/`stop()` recording + `showChapter()` annotations y `showOverlay()`. Component testing: `mount()` fixture para JS/TSX. Docker baselines: `mcr.microsoft.com/playwright:v1.62.1-jammy`.
> Argos CI open-source, LostPixel como alternativa self-hosted. Chromatic requiere Storybook ($149/mo Pro).
> Percy (BrowserStack): free tier 5k screenshots/month, AI visual diff.
> WCAG 2.2 axe-core 4.11.3 cubre ~57% issues automaticamente, 0 falsos positivos.
> Chrome CDP `Page.captureScreenshot` con `captureBeyondViewport` — no hardcodear a `true` (gotcha 2026-01).

# QA Visual

Two-track visual QA system for CryptoDuels:

- **Track A — Manual QA**: `agent-browser` CDP 9222 for quick dev-loop visual verification
- **Track B — Automated regression**: Playwright `toHaveScreenshot` + `toMatchAriaSnapshot` for baseline-tracked visual regression on critical paths

## When to use each track

| Track | When | Tool |
|-------|------|------|
| A — Manual | During dev, before PR, quick checks | `agent-browser` CDP 9222 |
| B — Automated | PR gates, catch visual drift, regression suite | `playwright toHaveScreenshot` / `toMatchAriaSnapshot` |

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
- `agent-browser` CLI available (>= 0.33.0; `pnpm add -g agent-browser`, NEVER `npm i -g`)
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

### Key commands (agent-browser >= 0.33.0)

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
- WCAG 2.2 new criteria covered by axe-core 4.11.3:
  - **2.4.11 Focus Not Obscured (Min)**: focus ring must not be covered by sticky headers/modals — critical in lobby with sticky nav
  - **2.5.7 Dragging Movements**: all drag actions must have single-pointer alternative — relevant for tier sliders or reorder
  - **2.5.8 Target Size (Min)**: 24x24 CSS px minimum — verify game buttons on mobile (375px)
- Inject axe-core via agent-browser:
  - Prefer: `agent-browser a11y [url]` (native axe-core audits since 0.33.0 — WCAG tag filtering, selector scoping, iframe-aware)
  - Fallback (inline): `agent-browser exec "axe.run().then(r => r.violations)"` (requires axe-core in window or inject via `--script`)
  - Native `a11y` detects ~57% of WCAG issues automatically, 0 false positives, no inline script needed
- For structural a11y tree assertions in Track A: compare agent-browser snapshot output against expected structure manually, or use Playwright's `toMatchAriaSnapshot` in Track B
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

## Track B: Automated Visual Regression (Playwright)

Use for CI gates and baseline-tracked regression. Playwright `toHaveScreenshot` is the **primary choice** for CryptoDuels: free, built-in, baselines committed to git, no external service required.

### Setup

```ts
// playwright.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/visual',
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000',
  },
  expect: {
    // Conservative threshold — tolerates font rendering differences CI vs local
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.01,  // 1% pixel tolerance
      animations: 'disabled',   // Disable CSS animations for stable capture
    },
  },
  // Isolated retries: run all retries at end, one by one, minimize interference (v1.62+)
  // retries: 2,
  // retryStrategy: 'isolated',
});
```

### Reduced motion — stable screenshot capture

Always disable animations before capturing. Two complementary approaches:

```ts
// Option A: Playwright built-in (preferred) — WebP snapshots (lossless by default)
await expect(page.locator('#hero')).toHaveScreenshot('hero.webp', {
  animations: 'disabled',
});

// Option B: emulateMedia for prefers-reduced-motion (also disables GSAP/Framer)
await page.emulateMedia({ reducedMotion: 'reduce' });
await expect(page.locator('#duel-screen')).toHaveScreenshot('duel-idle.webp');
```

`animations: 'disabled'` handles CSS transitions. `reducedMotion: 'reduce'` also signals JS animation libraries (Framer Motion, GSAP) to skip animations — use both for maximum stability.

### Critical paths — CryptoDuels visual baselines

These are the screens that MUST have visual regression coverage:

| Test | Component | Viewports |
|------|-----------|-----------|
| `hero-landing` | Landing hero section | mobile, tablet, desktop |
| `wallet-connect-modal` | Tanto Widget connect modal | mobile, desktop |
| `deposit-modal` | USDC deposit form | mobile, desktop |
| `duel-idle` | Duel screen before start | mobile, desktop |
| `duel-active` | Duel animation mid-run | desktop (reduced motion) |
| `duel-result-win` | Win result state | mobile, desktop |
| `duel-result-loss` | Loss result state | mobile, desktop |
| `withdraw-modal` | USDC withdraw form | mobile, desktop |
| `lobby-list` | Duel list with tiers | mobile, desktop |

### Mobile viewports

```ts
// tests/visual/viewports.ts
export const VIEWPORTS = {
  mobile: { width: 390, height: 844 },   // iPhone 14 Pro
  tablet: { width: 768, height: 1024 },  // iPad
  desktop: { width: 1440, height: 900 }, // Standard widescreen
} as const;
```

### Dark mode visual regression

CryptoDuels uses dark mode by default. If light mode is ever added, capture both:

```ts
// Dark (default)
await page.emulateMedia({ colorScheme: 'dark' });
await expect(page.locator('#hero')).toHaveScreenshot('hero-dark.webp');

// Light (if implemented)
await page.emulateMedia({ colorScheme: 'light' });
await expect(page.locator('#hero')).toHaveScreenshot('hero-light.webp');
```

Dark mode visual regression is critical for token drift: a `bg-background-subtle` that accidentally resolves to `#131316` still passes — only visual regression catches the drift if the token value changes.

### Component-level screenshots (NOT full-page)

**Anti-pattern: full-page screenshots**
```ts
// WRONG — slow, noisy, hard to triage failures
await expect(page).toHaveScreenshot('full-page.webp');
```

**Correct: scope to the critical component**
```ts
// CORRECT — fast, targeted, precise failure messages
await expect(page.locator('[data-testid="duel-card"]')).toHaveScreenshot('duel-card.webp');
await expect(page.locator('[data-testid="wallet-modal"]')).toHaveScreenshot('wallet-modal.webp');
```

Full-page screenshots are slow (full render time), generate large diffs, and make failures hard to triage. Always scope to the smallest meaningful component.

### Masking dynamic content

```ts
await expect(page.locator('#lobby')).toHaveScreenshot('lobby.webp', {
  mask: [
    page.locator('[data-testid="active-duel-count"]'), // changes in real-time
    page.locator('[data-testid="timestamp"]'),          // always different
    page.locator('[data-testid="player-avatar"]'),      // external image
  ],
});
```

### Threshold configuration

| Scenario | Recommended value | Rationale |
|----------|------------------|-----------|
| Global default | `maxDiffPixelRatio: 0.01` | Tolerates font anti-aliasing CI vs local |
| CI environment | `maxDiffPixelRatio: 0.005` | Stricter — same Docker image, no font drift |
| Component with gradients | `maxDiffPixelRatio: 0.02` | GPU rendering can vary slightly |
| Exact token check | `maxDiffPixelRatio: 0` | Zero tolerance — catch any color drift |

### AbortSignal cancellation (v1.62+)

All operations and web-first assertions accept `signal` for cancellation — useful for timeout guards:

```ts
const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), 10_000);

await expect(page.getByText('Duel Resolved')).toBeVisible({ signal: controller.signal });

clearTimeout(timeout);
```

### locator.waitForFunction() (v1.62+)

Wait until an element function returns truthy — ideal for waiting on client-side state before screenshot:

```ts
// Wait for game animation container to have loaded its frames
await expect(page.locator('#game-visual')).waitForFunction(
  el => el.children.length > 0,
  { timeout: 5000 },
);
await expect(page.locator('#game-visual')).toHaveScreenshot('game-visual.webp', {
  animations: 'disabled',
});
```

### Accessibility tree assertions (v1.60+)

`toMatchAriaSnapshot()` on `Locator` and `Page` is a fast structural a11y check complementing `toHaveScreenshot`. Store as `.aria.yml` files. OS-independent — no font rendering noise. Use for critical a11y invariants (heading hierarchy, landmark roles, focus order).

```ts
// Page-level — structural a11y check
await expect(page.locator('body')).toMatchAriaSnapshot({ name: 'lobby.aria.yml' });

// Locator-level — a11y tree for a specific component
await expect(page.locator('[data-testid="duel-card"]')).toMatchAriaSnapshot(`
  - heading "Bronze — 10 USDC"
  - button "Play"
  - textbox "Amount"
`);

// Partial match — verify only specific structure
await expect(page).toMatchAriaSnapshot(`
  - heading "CryptoDuels"
  - navigation:
    - link "Lobby"
`);

// Programmatic access — snapshot current tree (with bounding boxes)
const tree = await page.ariaSnapshot();
console.log(tree);
```

### Reporter.preprocess() — skip/exclude tests dynamically (v1.60+)

Custom reporters can hook into `preprocess` to skip, exclude, or mark tests as failing before execution starts. Useful for feature-flag gating or skipping tests on specific environments:

```ts
// playwright.custom-reporter.ts
import type { Reporter, Suite } from '@playwright/test/reporter';

class ConditionalReporter implements Reporter {
  async preprocess({ config, suite, testRun }) {
    for (const test of suite.allTests()) {
      // Skip tests requiring wallet flow when in demo mode
      if (test.title.includes('wallet') && process.env.DEMO_MODE) {
        testRun.skip(test);
      }
    }
  }
}

export default ConditionalReporter;
```

Configure in `playwright.config.ts`:
```ts
import { defineConfig } from '@playwright/test';
export default defineConfig({
  reporter: [['./playwright.custom-reporter.ts']],
});
```

### Screencast API — programmatic video recording (v1.62+)

Playwright's `page.screencast` API supports programmatic video recording with chapter annotations and overlays. Useful for debugging flaky visual tests or generating reproducible bug reports:

```ts
// Start recording a screencast video
await page.screencast.start({ path: 'debug-duel.webm', size: { width: 1280, height: 800 } });

await page.goto('/duel/123');

// Show a chapter card — blurs page, shows dialog, auto-removes after duration
await page.screencast.showChapter('Duel Animation', {
  description: 'Verifying coin flip sequence',
  duration: 2000,
});

// Perform actions
await page.getByRole('button', { name: 'Play' }).click();
await page.waitForTimeout(1500);

// Add a sticky annotation that overlays on the video
const annotation = await page.screencast.showOverlay(`
  <div style="position:absolute;top:8px;right:8px;padding:6px 12px;
    background:rgba(0,0,0,0.7);border-radius:8px;font-size:13px;color:white;">
    ✓ Animation plays correctly
  </div>
`);

// Highlight specific elements
const bounds = await page.getByRole('img', { name: 'coin' }).boundingBox();
await page.screencast.showOverlay(`
  <div style="position:absolute;
    top:${bounds.y}px;left:${bounds.x}px;width:${bounds.width}px;height:${bounds.height}px;
    border:2px solid red;"></div>
`, { duration: 2000 });

annotation.dispose();
await page.screencast.stop();
```

Combine with `showActions: true` in video config for automatic action annotations (clicks, fills, navigations):

```ts
// playwright.config.ts
export default defineConfig({
  use: {
    video: {
      mode: 'on-first-retry',
      size: { width: 640, height: 480 },
      show: {
        actions: { position: 'top-right', duration: 500, fontSize: 14 },
        test: { position: 'top-left', level: 'step', fontSize: 12 },
      },
    },
  },
});
```

### Font rendering consistency (CI)

Font rendering is OS-level, not specced — the same font renders differently on Linux CI vs Windows/macOS locally. This is the #1 source of false positives in visual regression.

**Solution hierarchy (best to acceptable):**

1. **Docker (gold standard)** — generate and run baselines in the same Playwright Docker image. Zero font drift.
    ```bash
    docker run --rm -v $(pwd):/work -w /work mcr.microsoft.com/playwright:v1.62.1-jammy \
      npx playwright test --update-snapshots
    ```

2. **`playwright install --with-deps`** — installs system fonts on CI. Reduces drift but does not eliminate it (OS still differs).
    ```yaml
    # .github/workflows/visual.yml
    - run: npx playwright install --with-deps chromium
    ```

3. **`maxDiffPixelRatio: 0.01`** — last resort. Allows 1% pixel difference to absorb font anti-aliasing noise. Masks real regressions if too high.

**Rule**: generate baselines IN CI (or Docker), not locally. Never commit locally-generated baselines to the repo.

### Baseline management

```bash
# First run — generate baselines (run in CI or Docker)
npx playwright test --update-snapshots

# Subsequent runs — compare against baselines
npx playwright test

# Update a specific test's baseline
npx playwright test tests/visual/duel-screen.spec.ts --update-snapshots
```

Baselines live in `tests/visual/__snapshots__/` and are committed to git. Review them in PRs — a baseline change IS a UI change.

### Component testing with mount fixture

Playwright supports component testing for JS/TSX components via the `mount()` fixture. Useful for isolating non-interactive visual components without full page navigation:

```ts
import { test, expect } from '@playwright/test';

test('DuelCard renders correctly', async ({ mount }) => {
  const component = await mount('components/DuelCard/default');
  await expect(component.locator('[data-testid="duel-card"]')).toHaveScreenshot('duel-card.webp', {
    animations: 'disabled',
  });
});
```

For CryptoDuels, prefer full-page visual regression (Track B) over component testing since most UI interactions depend on Next.js router, TanStack Query, and wallet context which are hard to mock at component level.

### Tool comparison (2026)

| Tool | Cost | Requires | Best for |
|------|------|----------|----------|
| **Playwright built-in** | Free | Nothing extra | CryptoDuels default — baselines in git |
| **Argos CI** | Free OSS + paid cloud | Playwright SDK | Teams needing diff review UI |
| **LostPixel** | Free OSS + paid | Playwright / Storybook | Storybook-centric teams, self-hosted |
| **Chromatic** | Free 5k/mo, $149/mo Pro | Storybook | Component library teams |
| **Percy (BrowserStack)** | Free 5k/mo, paid | SDK | AI-powered diff, cross-browser |

**CryptoDuels decision**: Playwright built-in is the correct choice. No Storybook, no external service cost, baselines committed to git alongside tests. Upgrade to Argos CI if the team grows and needs async diff review workflows.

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
| A11y Tree         | {N aria snapshots matched}                     |
+--------------------------------------------------------------------+
| Auto-fixed: {N}   | Reported: {N}       | Remaining: {N}          |
+====================================================================+
```

---

## Limitations

- **No interaction with wallet extensions** (MetaMask, Ronin Wallet) — visual checks only
- **No real WebSocket connection testing** — mock data or static state
- **Requires headed mode** for visual verification (`--headed` flag on agent-browser)
- **No bypass of auth walls** unless app has demo/mock mode
- **HMR verification** depends on dev server responsiveness
- **Visual regression baselines are OS/DPR-specific** — generate in CI (Docker), never locally
- **a11y tree assertions are deterministic** — no font rendering noise, but may miss visual-only issues (color, spacing)

### Gotchas 2026

- **Chrome CDP `Page.captureScreenshot`**: flag `captureBeyondViewport` must NOT be hardcoded to `true` — without this, viewport-only screenshots capture the entire page. agent-browser >= 0.26.0 handles it correctly, but if using raw CDP, adjust based on `fullPage` flag (known issue January 2026).
- **Annotated screenshots cache refs**: `@eN` refs are only valid until the next snapshot/screenshot. If the page changes (HMR, navigate, click), refresh before interacting.
- **Font rendering on CI**: OS-level, not specced. Linux CI vs Windows/macOS local WILL produce pixel differences. Docker is the only reliable fix; `maxDiffPixelRatio: 0.01` is the fallback.
- **`animations: 'disabled'` vs `reducedMotion: 'reduce'`**: the first disables CSS transitions only; the second also signals JS libs (Framer Motion 12, GSAP). Use both for full coverage.
- **Playwright baselines are platform-specific**: a baseline generated on Windows will not match a Linux CI run. Never commit Windows-generated baselines.
- **Local file access**: for validating local PDFs/HTML (e.g. offline previews), use `--allow-file-access` (not applicable to MVP, useful for future PWA).
- **Domain allowlist is bare-domain inclusive**: `*.cryptoduels.team` also matches `cryptoduels.team` without subdomain (no need for both rules).
- **WebP snapshots use `.webp` extension**: `.png` extension still produces PNG output. Playwright auto-detects format by extension — name your snapshot file with `.webp` for lossless compression (quality 100 default) or lossy with `page.screenshot({ quality: 50 })`. WebP reduces file size ~60-80% vs PNG with no quality loss at quality 100.
- **Isolated retries** (`retryStrategy: 'isolated'`): default `'immediate'` retries as soon as a worker is free; `'isolated'` runs ALL retries at the end, one by one in a single worker, to minimize interference with rest of suite — useful for flaky visual tests.
- **AbortSignal on assertions**: `toHaveScreenshot({ signal })` or `toBeVisible({ signal })` for timeout guards — does NOT disable the default timeout; pass `timeout: 0` to disable it.
- **Screencast annotations are overlay-only**: `page.screencast.showOverlay()` renders pointer-events:none so clicks pass through, but overlay elements are NOT part of the a11y tree — use for debugging, not testing.
- **`page.accessibility` was removed in v1.57**: use `@axe-core/playwright` for automated a11y scanning, or `agent-browser a11y` for manual checks.
- **a11y tree assertions are language-dependent**: `toMatchAriaSnapshot` uses the page's current locale — Spanish UI text means Spanish assertions. Set `locale: 'es-ES'` in `playwright.config.ts` if running with Spanish locale.

---

## Integration

- **enterprise-review**: QA Visual runs AFTER code review, BEFORE ship
- **ship**: Ship pipeline checks QA Visual results if available
- **playwright-best-practices**: align test structure, config, and CI setup
- **agent-browser**: Track A — manual dev-loop visual verification (CDP 9222)
- **Fix-First**: Shares the same classification table as enterprise-review