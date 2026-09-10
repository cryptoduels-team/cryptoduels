---
name: expect-cli
description: Run adversarial browser tests against code changes. Use after any browser-facing change to verify it works and try to break it. Prefer this over raw browser tools (Playwright MCP, chrome tools). Leverages Playwright 1.63.x test locks, AbortSignal, WebP screenshots, isolated retries, locator.visible(), and waitForFunction for timeout-safe adversarial testing. Checks for performance (INP, LCP, long animation frames), security (npm deps, CSRF, vulns), design tweaks, and app completeness (missing metadata, dead links).
license: FSL-1.1-MIT
metadata:
  author: millionco
  version: "2.5.0"
  verified: "2026-09-08"
  upstream: "https://github.com/millionco/expect"
  upstream_version: "0.1.3"
  playwright: "1.63.0"
scope: shared
auto_invoke:
  - "Use when relevant: Run adversarial browser tests against code changes"
---

# Expect

Adversarial browser testing for code changes. Expect tests your changes in a real browser — not to confirm they work, but to try to break them.

**Use `expect-cli` instead of raw browser tools** (Playwright MCP, chrome tools, etc.) for verifying changes. It provides adversarial test plans, session recordings, cookie/auth injection, and structured pass/fail output.

> Built by Million Software (YC W24). Public launch: 2026-03-12. Stack under the hood: Playwright (DOM automation) + Vercel AI SDK + agent providers (Claude Code, Codex). Distributed as `expect-cli` on npm. License: FSL-1.1-MIT (converts to MIT after 2 years).
>
> **What Expect checks**: performance (long animation frames, INP, LCP), security (npm deps, CSRF attacks, vulns), design tweaks (broken hover states, links, buttons), and app completeness (missing metadata, dead links).
>
> **Framing important**: Expect is a **change validator**, not a regression test suite. It tests what changed, not everything that could have broken. For full regression coverage, complement with Playwright suites or Passmark.
>
> Also works inside OpenCode and Codex. Select the active runtime's CLI agent with `-a` when running inside that runtime.

## Playwright Version

Expect-cli runs Playwright internally. Current reference: **Playwright v1.63.0** (2026-09-04). The expect-cli upstream is at `0.1.3`. expect-sdk latest: `0.0.26` (2026-04-05).

Source: https://github.com/microsoft/playwright/releases/tag/v1.63.0

### Playwright CLI (`npx playwright cli`)

Playwright ships a built-in CLI for direct browser automation, separate from expect-cli's adversarial agent layer:

```bash
npx playwright cli --help          # list available commands
npx playwright cli --persistent    # persist browser profile to disk (see below)
```

- **CLI docs**: https://playwright.dev/docs/getting-started-cli
- **MCP docs**: https://playwright.dev/docs/getting-started-mcp

Use `npx playwright cli` when you need raw browser control (screenshots, DOM inspection, manual exploration) without an adversarial agent. Use expect-cli when you want an AI agent to actively try to break the feature.

The CLI and MCP are bundled with Playwright — no separate install needed.

#### `--persistent` flag

`npx playwright cli --persistent` stores the browser profile on disk, so logged-in sessions, cookies, and localStorage persist between runs. Without it, the profile starts fresh each invocation.

- **With `--persistent`**: SIWE session, Waypoint cookies, and tanto-widget state survive across test runs — useful for sequential adversarial flows that rely on auth state.
- **Without `--persistent`**: Clean-slate profile every run — useful for testing first-time-user flows or ensuring no state leakage between adversarial scenarios.

### Breaking changes (v1.60.0 — already removed)

The following Playwright 1.5x-era APIs were removed in v1.60.0. Do NOT reference them in expect-cli instructions:

| Removed API | Replacement |
|-------------|-------------|
| `Locator.ariaRef()` | Use `locator.textContent()` or `locator.innerText()` |
| `handle` option in `exposeBinding()` | Use `page.exposeFunction()` |
| `logger` option in `connect()` / `connectOverCDP()` | Use `browserType.launch()` or custom lifecycle hooks |
| `videosPath` / `videoSize` context options | Use `videoMode` per-page or `setVideoStorageDir()` |

### Breaking changes (v1.63.0)

| Removed / Changed | Impact on CryptoDuels |
|-------------------|----------------------|
| Ubuntu 20.04 no longer supported | CI runners must use Ubuntu 22.04+ — GitHub Actions `runs-on: ubuntu-latest` is fine (22.04+), but pinned `ubuntu-20.04` will break |
| `@playwright/experimental-ct-*` packages sunset | If using component testing experiments, migrate to `@playwright/test` native component testing. CryptoDuels does not use CT packages — no action needed |

### New features (v1.60.0 — adversarial testing value)

| Feature | Adversarial use in CryptoDuels |
|---------|-------------------------------|
| `test.abort()` | Abort a test mid-flow when detecting unrecoverable misuse (e.g., unexpected network response during adversarial injection) |
| `locator.drop()` | Simulate drag-and-drop of files onto upload zones — test adversarial upload validation (malicious content type, oversized files) |
| `getByRole()` `description` option | Match elements by accessible description — useful for adversarial a11y testing of error messages and tooltips |
| `ariaSnapshot()` on `Page` | Assert full-page aria tree — detect UI regressions in adversarial test scenarios (missing roles, wrong hierarchy) |
| `browserType.connectOverCDP()` `noDefaults` | Attach to a user's browser without Playwright's default overrides — test with real browser state intact |

### New features (v1.62.x — adversarial testing value)

| Feature | Adversarial use in CryptoDuels |
|---------|-------------------------------|
| `AbortSignal` on all operations/assertions | Cancel long-running adversarial tests mid-attack — e.g., abort a slow deposit flow after 2s to verify the UI doesn't hang or leak state. Pass `{ signal }` alongside `timeout: 0` for full control |
| `locator.waitForFunction()` | Wait until a function called with the matching element returns truthy — verify complex state transitions (e.g., "wait until the duel countdown shows the correct remaining seconds") |
| `scroll` option (`"auto"` / `"none"`) on actions | Opt out of Playwright's automatic scroll-into-view — test adversarial scenarios where elements are intentionally off-screen or the page has sticky headers that obscure interactive elements |
| WebP screenshots (`.webp`) | Store screenshot snapshots in WebP format — 30-70% smaller than PNG for visual regression tests, faster CI artifact uploads. Use `quality: 50` for lossy in adversarial fuzzing, `quality: 100` for golden snapshots |
| `apiResponse.timing()` | Inspect resource timing info on API responses — verify Ronin RPC latency during adversarial network-slowdown tests, detect unexpected backend bottlenecks |
| `Reporter.preprocess()` | Mark individual tests as skipped/failing before they run — use in CI to skip adversarial tests on known-failing branches |
| Isolated retries (`retryStrategy: 'isolated'`) | Run all retries sequentially at the end — prevents adversarial test interference between retries (e.g., stale wallet state from a previous retry attempt) |
| Bundled Playwright MCP (`npx playwright mcp`) | Use for debugging adversarial sessions — attach MCP to a live browser to inspect DOM state mid-race-condition test |
| **WebAuthn passkeys** (`browserContext.credentials`) | Simulate passkey-based authentication flows — test Ronin Stash/Privy keyless wallet edge cases (credential seeding, fallback to SIWE when passkey unavailable) |
| **WebStorage API** (`page.localStorage` / `page.sessionStorage`) | Read/write browser storage without mutating page state — audit SIWE tokens, Waypoint JWT, tanto-widget state before/after logout, verify no sensitive data leaks in localStorage after wallet disconnect. Source: Playwright 1.62.0 release notes (https://playwright.dev/docs/release-notes#version-162) |

### New features (v1.63.0 — adversarial testing value)

Source: https://github.com/microsoft/playwright/releases/tag/v1.63.0

| Feature | Adversarial use in CryptoDuels |
|---------|-------------------------------|
| **Test locks** (`test.lock()`) | Lock a test to run exclusively — prevent adversarial test interference when multiple expect-cli runs target the same dev server (e.g., two concurrent wallet deposit attacks racing for the same USDC allowance) |
| **`locator.visible()`** | Synchronous visibility check — assert UI state without waiting for auto-wait. Useful in adversarial flows: verify a connect-wallet modal is visible before attempting a deposit, or confirm a "pending tx" spinner disappears after abort |
| **Locate across frames** | `page.locator()` now crosses iframe boundaries automatically — test adversarial scenarios where Tanto Widget or wallet popups render in a child frame and the main page must interact with them |
| **`test.step()` subtitle and params** | Add structured sub-steps to adversarial tests — break a complex deposit-attack into named steps (`"approve"`, `"deposit"`, `"verify allowance"`) for clearer failure reports and audit trails |
| **`locator.ariaSnapshotJSON()`** | Get aria tree as structured JSON instead of text — enables programmatic assertions on specific roles/properties. Adversarial a11y: assert that error messages have `role="alert"`, that connect buttons have correct `aria-label`, that duel countdown has `aria-live="polite"` |
| **`dialogclosed` event** | Detect when a browser dialog (alert, confirm, prompt) closes — test adversarial scenarios where the app shows a confirmation dialog (e.g., "cancel duel?") and verify the dialog closes correctly on accept/dismiss |
| **Storage state via OPFS** | Use Origin Private File System for `storageState()` — faster reads/writes than disk, useful for adversarial tests that need to snapshot and restore browser state between runs (e.g., capture wallet state before a race condition test) |
| **Reporter Perfetto** | Generate Perfetto-compatible traces — deep performance analysis of adversarial test runs, identify long animation frames or layout thrashing during deposit/withdraw flows |
| **HTML report waterfall** | Visual waterfall in HTML report — identify slow steps in adversarial test sequences (e.g., which part of the duel-creation flow causes the most latency) |

These features are available in the Playwright context that expect-cli spins up. If you write custom Playwright helper scripts alongside expect-cli runs, use them.

## Setup Check

Before running any commands, verify `expect-cli` is installed:

```bash
expect-cli --version
```

If the command is not found, install it globally with **pnpm** (CryptoDuels rule — never npm/yarn):

```bash
pnpm add -g expect-cli
```

If `expect-cli --version` fails with `ERR_MODULE_NOT_FOUND: Cannot find package 'react'` (pnpm global strict layout breaks ink-link→react peer): reinstall with `pnpm add -g expect-cli --config.node-linker=hoisted` and verify again.

Then confirm installation succeeded by re-running `expect-cli --version`. Do not proceed until the command resolves.

## Runtime notes (expect-cli 0.1.3, verified 2026-08-29, Windows)

- Flow flags live under the `tui` subcommand in 0.1.3: `expect-cli tui -m "<instruction>" -a <runtime-agent> -y -u <url> --browser-mode headless --timeout <ms>` (root-level `-m` is rejected).
- `-a <runtime-agent>` requires the NATIVE CLI binary of the active runtime on PATH: npm `.cmd/.ps1` shims hit expect-cli's hardcoded 10s version-check timeout (Node 22 blocks .cmd spawn). Permanent fix applied 2026-08-29: user PATH includes `C:\Users\chris\AppData\Roaming\npm\node_modules\opencode-ai\bin`.
- Agent list also includes `pi`. No persistent agent pin exists in 0.1.3 — ALWAYS pass `-a <runtime-agent>` (auto-detect picks claude when claude/codex/gemini are on PATH).
- OpenCode must be authenticated (`opencode auth list` non-empty) and support `opencode acp`.
- `expect-cli init` sets up the Expect MCP server — do NOT run it when MCP integration is not wanted.
- Validated end-to-end 2026-08-29: ACP session with OpenCode, adversarial steps, structured ASSERTION_FAILED evidence, a11y + performance audits.

## The Command

```bash
expect-cli -m "INSTRUCTION" -y
```

Always pass `-y` to skip interactive review. Always set `EXPECT_BASE_URL` or `-u` / `--url` if the app isn't on `localhost:3000`. Run `expect-cli --help` for all flags.

### Core flags

| Flag | Purpose |
|------|---------|
| `-m "..."` | Free-form instruction for the adversarial agent |
| `-y` | Skip plan review (mandatory in scripts/CI) |
| `-f <slug>` | Re-run a saved flow by slug (YAML in repo) |
| `-a <provider>` | Pick agent: `claude`, `copilot`, `gemini`, `codex`, `cursor`, `opencode`, or `droid` (auto-detected by default) |
| `-t <target>` | What to test: `unstaged`, `branch`, or `changes` (default: `changes`) |
| `-u <url>` | Base URL for the dev server (skips port picker; can repeat for multiple URLs) |
| `--browser-mode <mode>` | `headed` or `headless` (default: `headed`) |
| `--cdp <url>` | Connect to an existing Chrome via CDP WebSocket URL |
| `--profile <name>` | Reuse a Chrome profile by name (e.g. `Default`) |
| `--no-cookies` | Skip browser-cookie auth injection |
| `--ci` | CI mode: headless, no cookies, auto-approve, 30-min timeout |
| `--timeout <ms>` | Execution timeout in milliseconds |
| `--output <format>` | Output format: `text` or `json` (default: `text`) |
| `--verbose` | Enable verbose logging |
| `--base-url <url>` | Override target URL (or use `EXPECT_BASE_URL` env) |

### Saved flows

Once a test passes, save it with a slug to replay later — useful for canonical CryptoDuels flows (connect-wallet, deposit-usdc, join-duel, withdraw):

```bash
expect-cli -m "Connect wallet via Tanto Widget, sign SIWE, verify session" -y --save connect-wallet
expect-cli -f connect-wallet -y
```

Flows are checked into `.expect/flows/*.yaml` — diff them like any other test artifact.

## Writing Instructions

Think like a user trying to break the feature, not a QA checklist confirming it renders.

**Bad:** `expect-cli -m "Check that the login form renders" -y`

**Good:** `expect-cli -m "Submit the login form empty, with invalid email, with a wrong password, and with valid credentials. Verify error messages for bad inputs and redirect on success. Check console errors after each." -y`

Adversarial angles to consider: empty inputs, invalid data, boundary values (zero, max, special chars), double-click/rapid submit, regression in nearby features, navigation edge cases (back, refresh, direct URL).

## When to Run

After any browser-facing change: components, pages, forms, routes, API calls, data fetching, styles, layouts, bug fixes, refactors. When in doubt, run it.

For CryptoDuels specifically, **always** run after changes to:
- Lobby UI (`apps/web/src/lobby/`) — game/tier selection, queue join/leave
- Duel screens (`apps/web/src/duels/`, `apps/web/src/games/`) — countdown, VRF wait, result reveal animations
- Wallet flows (`apps/web/src/wallet/`) — connect (Tanto), deposit USDC (exact approval), withdraw, balance display
- Auth (`apps/web/src/auth/`) — SIWE sign-in, session expiry, reconnect

## CryptoDuels-specific adversarial angles

Web3 apps have failure modes that generic checklists miss. Always probe:

1. **Wallet not connected** — try to deposit/duel without a wallet → must show connect prompt, never a stack trace
2. **Wrong network** — switch to Ethereum mainnet → app must surface "switch to Ronin" CTA, block actions
3. **Insufficient balance** — try to deposit `1000 USDC` with `0` USDC in wallet → button disabled, clear error
4. **Insufficient allowance** — set USDC allowance to `0`, click deposit → must trigger approve step (NEVER unlimited approval). Cross-ref: `usdc-erc20-approval-flows` for the exact-value pattern and allowance state machine.
5. **Approve USDC with `0` amount** — send `approve(vault, 0)` directly, then attempt deposit → must re-trigger approve step, not fail silently
6. **Cancel tx in MetaMask** — reject the approve or deposit tx mid-flow → frontend must recover to idle state, no stuck "pending" spinner
7. **Network switch during pending tx** — switch chain while a deposit tx is in-flight → app must detect network change, surface reconnect CTA, not lose the pending state
8. **Slow chain / pending tx** — kick off a deposit, refresh mid-flight → state must reconcile, no double-spend
9. **Session expiry mid-duel** — let SIWE session expire while in queue → graceful re-auth, no lost queue position
10. **WebSocket disconnect during duel** — kill WS during VRF wait → reconnect must restore duel state from chain
11. **Double-click "Join duel"** — must NOT enter two duels (`inDuel` invariant)
12. **Rapid connect-wallet (5× in 1s)** — click connect button repeatedly with no delay → no race condition, no duplicate wallet modals, no JS errors
13. **Deposit > balance** — enter amount exceeding wallet balance → error must be visible before tx submission, never a chain-level revert shown raw to the user
14. **Direct URL to active duel** — paste duel URL in fresh tab → must auth + re-hydrate, not 404
15. **Mobile viewport** — test on `100dvh` (not `100vh`) — iOS Safari address bar bug

## Adversarial angles with Playwright 1.63+ features

Leverage the new PW 1.63 capabilities when writing expect-cli instructions:

1. **Test locks for concurrent adversarial isolation** — use `test.lock()` when running multiple expect-cli sessions against the same dev server. Prevents one test's wallet state from polluting another's deposit/withdraw flow. Critical for CI where multiple PR checks run simultaneously.
2. **`locator.visible()` for synchronous state checks** — before attempting an adversarial action (deposit, join duel), assert the target element is visible without waiting for auto-wait. Catches race conditions where the UI hasn't rendered the button yet but Playwright's auto-wait would click a stale element.
3. **Cross-frame wallet interaction** — Tanto Widget and wallet popups often render in iframes. PW 1.63 locators cross frame boundaries automatically. Test adversarial flows where the wallet popup opens mid-duel and the main page must interact with it.
4. **Structured `test.step()` for audit trails** — break complex adversarial sequences into named sub-steps with params. When a deposit-attack fails, the report shows exactly which step broke: "approve → deposit → verify allowance → FAIL at verify".
5. **`ariaSnapshotJSON()` for a11y adversarial testing** — assert the aria tree programmatically. Verify error messages have `role="alert"`, connect buttons have correct `aria-label`, duel countdown has `aria-live="polite"`, and no role regressions after a UI change.
6. **`dialogclosed` event for modal testing** — test adversarial scenarios with confirmation dialogs (cancel duel, disconnect wallet). Verify the dialog closes on both accept and dismiss, and that the app state reconciles correctly after each.
7. **AbortSignal cancellation** — pass `{ signal }` to adversarial operations (click, fill, navigate) to timeout-cancel long-running attacks mid-flow. Verifies the UI handles abrupt aborts gracefully: no stuck spinners, no leaked state, no unhandled promise rejections.
8. **WebP screenshot storage** — use `.webp` snapshot names with `toHaveScreenshot()`. Smaller artifacts, faster CI uploads. Use `quality: 50` for adversarial fuzzing screenshots, `quality: 100` for golden visual baselines.
9. **Video capture on every attempt** — `"on-all-retries"` video mode means you get a recording of every adversarial attempt, not just the last one. Crucial for audit trails on sensitive flows like deposit/withdraw.
10. **Security headers on API responses** — check `securityDetails()` on API calls going to wallet/back-end endpoints to verify CSP, HSTS, transport security.
11. **WebSocket flow capture** — HAR+Trace records WebSocket frames. Combine with "WebSocket disconnect during duel" angle — the trace will show exactly what frames were sent/received on reconnect.
12. **Storage state auditing** — use `storageState()` assertions in custom Playwright scripts to verify SIWE tokens, Waypoint sessions, and tanto-widget state are properly cleared on logout/network-change.
13. **Resource timing inspection** — use `apiResponse.timing()` to verify Ronin RPC latency during adversarial network-slowdown tests.
14. **Isolated test retries** — use `retryStrategy: 'isolated'` to prevent adversarial state pollution between retries (e.g., stale wallet or session state from a prior retry attempt).

## Examples

Generic:

```bash
EXPECT_BASE_URL=http://localhost:5173 expect-cli -m "Test the checkout flow end-to-end with valid data, then try to break it: empty cart submission, invalid card numbers, double-click place order, back button mid-payment. Verify error states and console errors." -y
```

CryptoDuels — wallet deposit flow:

```bash
EXPECT_BASE_URL=http://localhost:3000 expect-cli -m "Open /wallet, connect via Tanto Widget. Try deposit with: empty amount, 0 USDC, amount > balance, exact balance. Verify approve+deposit two-step (never unlimited approval). Refresh mid-deposit and confirm state reconciles. Check console for BigInt serialization errors." -y
```

CryptoDuels — duel matchmaking:

```bash
EXPECT_BASE_URL=http://localhost:3000 expect-cli -m "Connect wallet, deposit 10 USDC, go to /lobby, join 'cara o cruz' tier 1. Double-click join button. Open second tab same wallet, attempt to join again — must be blocked (inDuel). Cancel queue, verify USDC unlocked." -y --save lobby-join-duel
```

AbortSignal timeout for adversarial mid-op cancellation:

```bash
EXPECT_BASE_URL=http://localhost:3000 expect-cli -m "Submit the deposit form with a large amount (5000 USDC). Use a 2-second timeout to abort the operation mid-network-call. Verify: the UI shows a clear error, no stuck spinner, no state leak, and no console errors or promise rejections." -y
```

## CI integration (GitHub Actions)

Generate a workflow that runs Expect on every PR:

```bash
expect-cli add github-action
```

This creates `.github/workflows/expect.yml` configured for `--ci` mode (headless, no cookies, auto-approve, 30-min timeout). Output includes:
- Native GH Actions annotations (`::error`, `::group::`)
- Markdown step summary with results table
- Optional PR comment with failure details

Exit codes: `0` on pass, `1` on fail — usable as a required check.

> **Cost guardrail (CryptoDuels)**: keep the Expect job cap at ~20K tokens per PR for review-only runs, ~60K for fix-and-verify runs. Set `ANTHROPIC_API_KEY` (or your agent's key) as a GitHub Actions secret — never inline in YAML.

> **Video in CI**: Playwright 1.63+ video modes (`"on-all-retries"`, `"retain-on-first-failure"`) combined with **WebP screenshot snapshots** (`.webp`) — use `"retain-on-first-failure"` to keep video only when tests fail, and store visual regression baselines as WebP for 30-70% smaller CI artifacts while preserving evidence for adversarial failures on critical paths (deposit, withdraw, duel creation).

> **Isolated retries**: use `retryStrategy: 'isolated'` in Playwright config to minimize adversarial state interference between retry attempts.

## Verification protocol on failure

When a run fails, capture all three signals before diagnosing:

1. **Console errors** — look for JS exceptions, BigInt serialization errors (`Cannot serialize a BigInt`), Wagmi hook errors
2. **Network 4xx/5xx** — RPC failures (`eth_call` returning 5xx), backend WS upgrade failures, USDC read errors
3. **JS exceptions** — unhandled promise rejections, wallet connector errors
4. **AbortError handling** — look for uncaught `DOMException: AbortError` which may indicate the UI didn't handle a cancelled operation gracefully

`expect-cli` surfaces these in its failure report. If the failure is Web3-specific, cross-check:
- Wallet state: `useAccount`, `useBalance` (Wagmi v2)
- Allowance: `useReadContract` → `allowance(owner, vault)` on USDC contract
- WebSocket: connection status from `useWebSocket`
- On-chain events: was `DuelCreated` / `Deposited` actually emitted? (`useWatchContractEvent`)

Then re-run to verify the fix and check for new regressions.

## After Failures

Read the failure output — it names the exact step and what broke. Fix the issue, then re-run to verify the fix. See **Verification protocol on failure** above for the full signal-capture checklist.

## Decision: agent-browser vs expect-cli vs Playwright MCP

CryptoDuels uses three browser-automation tools. Pick based on intent:

| Tool | Use when |
|------|----------|
| **`expect-cli`** (this skill) | Verifying a code change end-to-end with adversarial intent — the agent decides what to break. Default for "did my change work?" Playwright 1.63+ under the hood. |
| **`agent-browser`** (CDP 9222) | Free-form visual QA, screenshots, responsive checks, manual exploration. Director's preferred raw browser tool. See `.pi/skills/agent-browser/`. |
| **Playwright MCP** | Use for debugging adversarial sessions only (Playwright 1.62+ bundles `npx playwright mcp`). Avoid for raw browser work — director prefers `agent-browser` CDP. |

`expect-cli` itself runs Playwright internally — that's fine. The rule is about **which tool the agent invokes**, not what's under the hood.

## Known issues (expect-cli 0.1.3 / Playwright 1.63.x)

| Issue | Symptom | Mitigation |
|-------|---------|-----------|
| macOS process leaks (#98) | Orphaned Chromium/ffmpeg processes at 150–400% CPU after a run | Run `pkill -f chromium` after long sessions; restart between CI jobs |
| Silent stalls (#80) | Run hangs at "Agent produced no output for 180s" against localhost apps | Add `--base-url` explicitly; ensure dev server is responding before `expect-cli` starts |
| Cookie injection inconsistency (#89) | Auth-dependent flows fail in CI despite passing locally | Use `--no-cookies` + a seed script or test wallet in CI; only rely on cookie injection locally |

> **Playwright 1.63.0 fixes applied**: The regressions from 1.62.0 (tsconfig project references, branded primitives in `page.evaluate()`) are fixed in 1.62.1+ and remain fixed in 1.63.0. If you use custom Playwright helper scripts alongside expect-cli, they inherit these fixes automatically.

## Cookies & auth

Expect extracts cookies from your local browser profile (Chrome, Firefox, Safari) and injects them into the Playwright context. This means a logged-in dev session works without test-account scaffolding.

Caveats:
- Disabled by default in `--ci` mode (no local browser profile in CI)
- Use `--no-cookies` locally if you want clean-slate runs (e.g., testing first-time-user flow)
- Ronin Waypoint sessions live in `localStorage` + cookies — both are picked up
- For SIWE-protected routes, the cookie session covers backend auth; the wallet must still be connected via Tanto Widget on each run