# qa-visual — reference material

## Track B: Automated Visual Regression (Playwright toHaveScreenshot)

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
| `hero-landing` | Landing hero section | mobile, tablet, desktop | `.webp` (lossless) |
| `wallet-connect-modal` | Tanto Widget connect modal | mobile, desktop | `.webp` (lossless) |
| `deposit-modal` | USDC deposit form | mobile, desktop | `.webp` (lossless) |
| `duel-idle` | Duel screen before start | mobile, desktop | `.webp` (lossless) |
| `duel-active` | Duel animation mid-run | desktop (reduced motion) | `.webp` (lossless) |
| `duel-result-win` | Win result state | mobile, desktop | `.webp` (lossless) |
| `duel-result-loss` | Loss result state | mobile, desktop | `.webp` (lossless) |
| `withdraw-modal` | USDC withdraw form | mobile, desktop | `.webp` (lossless) |
| `lobby-list` | Duel list with tiers | mobile, desktop | `.webp` (lossless) |

### PPR / Cache Components (Next.js 16.3+)

CryptoDuels usa Next.js 16 con PPR (Progressive Static Generation) y `use cache` (Cache Components). Esto introduce consideraciones especiales para visual regression:

**Problema**: PPR renderiza en fases. Las partes con `use cache` pueden tener un estado "partial render" visible brevemente mientras se resuelven datos de red. Capturar en ese estado produce snapshots inconsistentes.

**Solución**: Esperar hidratación completa antes de capturar:

```ts
// Esperar que todos los Suspense boundaries estén resueltos
await page.waitForSelector('[data-ppr-complete="true"]');

// O más genérico: esperar a que no haya pending boundaries
await expect(page.locator('details[open]')).not.toBeVisible(); // No loading indicators
await expect(page.locator('[data-testid="loading-skeleton"]')).not.toBeVisible({ timeout: 5000 });

// Capturar solo después
await expect(page.locator('#hero')).toHaveScreenshot('hero-ppr.webp', {
  animations: 'disabled',
});
```

**Regla**: Nunca capturar en el primer `page.goto()` sin espera adicional. PPR puede tener delays de hasta 2s para datos cache-variables.

**Baselines PPR**: Si un componente tiene `use cache` con datos dinámicos (tiempo de resolve variable), generar múltiples baselines:

```ts
// tests/visual/ppr-baselines.ts — diferentes condiciones de red
for (const speed of ['fast', 'slow'] as const) {
  test(`${component}-ppr-${speed}`, async ({ page }) => {
    // Network throttle simulates cache resolution time variance
    if (speed === 'slow') {
      await page.setOffline(false);
      await page.route('**/api/**', route => {
        setTimeout(() => route.continue(), 2000); // Simulate slow cache resolve
      });
    }
    await page.goto('/lobby');
    await expect(page.locator('#lobby-list')).toHaveScreenshot(
      `lobby-list-ppr-${speed}.webp`, { animations: 'disabled' }
    );
  });
}
```

**CacheTag stability**: Los componentes con `cacheTag` estable son más seguros para visual regression porque su contenido no cambia entre builds. Componentes sin `cacheTag` o con `cacheTag` variable deben tener `animations: 'disabled'` y `reducedMotion: 'reduce'` simultáneamente.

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

### Screencast / Video recording (v1.59+)

Record video during visual test runs for debugging CI failures — Playwright ships with screencast API:

```ts
// playwright.config.ts
export default defineConfig({
  use: {
    // Record video only on failure (cheapest) — or 'on-all-retries' for all tests
    video: 'retain-on-failure',
  },
});

// Programmatic screencast (full video stream)
const screencast = await page.screencast({
  width: 1280,
  height: 720,
  fmt: 'webm', // or 'gif' for quick preview
});
// Screencast stops automatically when page navigates or closes
```

For visual QA specifically, `video: 'retain-on-failure'` in config is usually sufficient — Playwright captures the full test run as MP4 and attaches it to the HTML report. Use programmatic `screencast()` only when you need real-time stream access (e.g., live monitoring during manual QA sessions).

### AbortSignal cancellation (v1.62+)

All operations and web-first assertions accept `signal` for cancellation — useful for timeout guards:

```ts
const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), 10_000);

await expect(page.getByText('Duel Resolved')).toBeVisible({ signal: controller.signal });

clearTimeout(timeout);
```

### Test locks — shared resource protection (v1.63+)

Named locks prevent concurrent access to shared resources across workers. Critical for CryptoDuels tests that depend on global state (matchmaking queue, operator wallet balance, USDC allowance):

```ts
test('lobby duels render after match', async ({ page }, testInfo) => {
  const lock = testInfo.projects[0].use.testLock; // named lock
  await lock.acquire('matchmaking-queue');

  await page.goto('/lobby');
  await expect(page.locator('[data-testid="duel-card"]')).toHaveCount(1);

  lock.release();
});
```

**When to use**: tests that share mutable state (matchmaking queue, operator nonce, Redis keys). Most visual regression tests do NOT need locks — only those touching live game state.

### testProject.default — default test project (v1.64+)

`testProject.default` defines a project that runs by default when `npx playwright test` is invoked without `--project`. Useful for separating desktop Chrome visual regression from mobile-emulated tests:

```ts
// playwright.config.ts
export default defineConfig({
  projects: [
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /visual.*\.spec\.ts/,
    },
    {
      name: 'mobile-safari',
      use: { ...devices['iPhone 14'] },
      testMatch: /visual-mobile.*\.spec\.ts/,
    },
    // desktop-chromium runs by default; mobile is opt-in
    testProject: { default: 'desktop-chromium' },
  ],
});
```

For CryptoDuels: `desktop-chromium` runs on every CI run; mobile can be triggered with `--project mobile-safari` or gated on specific PR labels.

### WebMCP — programmatic tool interaction (v1.64+)

Playwright 1.64 introduces WebMCP, a model context protocol layer for programmatic browser interaction. This opens new QA possibilities:

```ts
// Access WebMCP tools from page or frame
const tools = await page.webmcp().list(); // list available tools
const result = await page.webmcp().call('inspectElement', {
  selector: '[data-testid="duel-card"]',
  properties: ['text', 'styles', 'aria']
});
```

**CLI usage**: `npx playwright webmcp-list` (list tools) / `npx playwright webmcp-call <tool> <args>` (execute).

**Opt-out**: use `--no-webmcp` when launching browsers.

**Visual QA use case**: `inspectElement` can retrieve the computed styles, ARIA tree, and text content of any element for programmatic visual assertions without relying on screenshot diffs.

**Cursor persistence**: WebMCP action points persist across navigations within the same test — useful for tracking where the user last interacted and verifying visual state at that location after navigation.

### Video CSS style for highlights (v1.64+)

Playwright 1.64 adds a `style` option to video recording that renders CSS overlays (point/highlight/titles) directly in the video. **`fontSize` is DEPRECATED** — use `style` CSS instead:

```ts
// Old (deprecated): fontSize in video config
await page.setVideo({ 
  mode: 'retain-on-failure', 
  size: { width: 1280, height: 720 },
  // fontSize: 14,  // DEPRECATED
});

// New (v1.64+): style CSS for in-video overlays
await page.setVideo({
  mode: 'retain-on-failure',
  size: { width: 1280, height: 720 },
  style: `
    .point { background: red; border-radius: 50%; width: 20px; height: 20px; position: absolute; }
    .highlight { border: 2px solid red; position: absolute; }
    .title { background: rgba(0,0,0,0.7); color: white; padding: 4px 8px; position: absolute; }
  `,
});
```

**VP9 codec**: Video recordings now use VP9 instead of VP8 (~30% better compression). Videos retain MP4 container and `.webm` extension. No code change needed — VP9 is the default.

### locator.visible() (v1.63+)

Visible-only locator replaces the `:visible` CSS pseudo-class. More stable for visual assertions — elements that exist in DOM but are hidden (display:none, opacity:0, off-screen) are excluded:

```ts
// v1.62: CSS pseudo (less reliable)
await expect(page.locator('.modal-backdrop')).toHaveScreenshot('modal.webp');

// v1.63: visible-only locator (preferred for visual QA)
await expect(page.locator('.modal-backdrop').visible()).toHaveScreenshot('modal.webp');
```

### Aria + screen snapshots in traces (v1.63+)

Enable aria and screen snapshots in trace config for a11y debugging during visual QA failures:

```ts
// playwright.config.ts
export default defineConfig({
  use: {
    trace: {
      snapshots: { dom: true, aria: true, screen: true },
    },
  },
});
```

Aria snapshots show the accessibility tree at each step; screen snapshots show the visual state. Combined: debug why a visual diff occurred and whether it also broke a11y semantics. `locator.ariaSnapshotJSON()` returns JSON instead of YAML for programmatic analysis.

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

### Font rendering consistency (CI)

Font rendering is OS-level, not specced — the same font renders differently on Linux CI vs Windows/macOS locally. This is the #1 source of false positives in visual regression.

**Solution hierarchy (best to acceptable):**

1. **Docker (gold standard)** — generate and run baselines in the same Playwright Docker image. Zero font drift.
    ```bash
    docker run --rm -v $(pwd):/work -w /work mcr.microsoft.com/playwright:v1.64.1-jammy \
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
- **Clipboard isolation in headless** (v1.62+): clipboard is isolated from the OS in headless mode — tests using `navigator.clipboard` no longer read/overwrite the host machine's clipboard. No action needed, but be aware if copying clipboard-dependent code.
- **Component testing model** (v1.62+, EOL in 1.63): Playwright moved component testing to a stories/galleries model with `fixtures.mount()` — `@playwright/experimental-ct-*` packages are no longer updated. Not directly relevant to visual QA but worth knowing if CryptoDuels ever adopts Playwright component tests.
- **Test locks** (v1.63+): named locks are per-worker — they do NOT synchronize across test files in different workers. For cross-worker synchronization, use `test.describe.configure({ mode: 'serial' })` or Redis-based locks in the app itself.
- **Ubuntu 20.04 dropped** (v1.63): CI must run Ubuntu 22.04+. Docker baselines use `jammy` (22.04) — no action needed if already on modern CI.
- **`locator.visible()` scope** (v1.63+): visible-only locator checks `visibility` and `display` but NOT opacity=0 or off-screen position. For full "is this actually visible to the user" checks, combine with `toBeVisible()` assertion.
- **`fontSize` deprecated in video options** (v1.64+): use the new `style` CSS option for in-video overlays (point/highlight/title). The `fontSize` property in video config will be removed in a future release — migrate to CSS `.point`, `.highlight`, `.title` classes in the `style` option.
- **VP9 codec default** (v1.64+): video recording uses VP9 instead of VP8 for ~30% better compression. Videos still use MP4 container with `.webm` extension. No code change required — VP9 is automatic.
- **WebMCP** (v1.64+): programmatic browser interaction via MCP protocol. Opt-out with `--no-webmcp`. Action points persist across navigations within the same test. Use `page.webmcp().call()` or CLI `npx playwright webmcp-list/webmcp-call`.
- **`testProject.default`** (v1.64+): defines a default project for `npx playwright test` without `--project`. Useful for desktop-vs-mobile visual test separation.
- **Playwright 1.65** (alpha, experimental): ver [releases](https://github.com/microsoft/playwright/releases). NO usar en produccion ni tests de produccion. Para CryptoDuels mantener v1.64.x (latest stable 1.64.1).

---

## Integration

- **enterprise-review**: QA Visual runs AFTER code review, BEFORE ship
- **ship**: Ship pipeline checks QA Visual results if available
- **playwright-best-practices**: align test structure, config, and CI setup
- **agent-browser**: Track A — manual dev-loop visual verification (CDP 9222)
- **Fix-First**: Shares the same classification table as enterprise-review
