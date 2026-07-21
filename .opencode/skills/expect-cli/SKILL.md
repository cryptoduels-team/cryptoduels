---
name: expect
description: Run adversarial browser tests against code changes. Use after any browser-facing change to verify it works and try to break it. Prefer this over raw browser tools (Playwright MCP, chrome tools).
license: FSL-1.1-MIT
metadata:
  author: millionco
  version: "2.2.0"
  verified: "2026-07-21"
  upstream: "https://github.com/millionco/expect"
  upstream_version: "0.1.3"
  playwright: "1.61.1"
scope: shared
auto_invoke:
  - "Use when relevant: Run adversarial browser tests against code changes"
---

# Expect

Adversarial browser testing for code changes. Expect tests your changes in a real browser — not to confirm they work, but to try to break them.

**Use `expect-cli` instead of raw browser tools** (Playwright MCP, chrome tools, etc.) for verifying changes. It provides adversarial test plans, session recordings, cookie/auth injection, and structured pass/fail output.

> Built by Million Software (YC W24). Public launch: 2026-03-12. Stack under the hood: Playwright (DOM automation) + Vercel AI SDK + agent providers (Claude Code, Codex). Distributed as `expect-cli` on npm. License: FSL-1.1-MIT (converts to MIT after 2 years).
>
> **Framing important**: Expect is a **change validator**, not a regression test suite. It tests what changed, not everything that could have broken. For full regression coverage, complement with Playwright suites or Passmark.

## Playwright Version

Expect-cli runs Playwright internally. Current reference: **Playwright v1.61.1** (2026-06-23). The expect-cli upstream is at `0.1.3`.

### Breaking changes (v1.60.0 — already removed)

The following Playwright 1.5x-era APIs were removed in v1.60.0. Do NOT reference them in expect-cli instructions:

| Removed API | Replacement |
|-------------|-------------|
| `Locator.ariaRef()` | Use `locator.textContent()` or `locator.innerText()` |
| `handle` option in `exposeBinding()` | Use `page.exposeFunction()` |
| `logger` option in `connect()` / `connectOverCDP()` | Use `browserType.launch()` or custom lifecycle hooks |
| `videosPath` / `videoSize` context options | Use `videoMode` per-page or `setVideoStorageDir()` |

### New features (v1.61.x — adversarial testing value)

| Feature | Adversarial use in CryptoDuels |
|---------|-------------------------------|
| `apiResponse.securityDetails()` | Verify CSP, HSTS, and transport security on API calls in wallet flows |
| `apiResponse.serverAddr()` | Confirm requests hit the correct Ronin RPC / backend endpoint |
| Video modes: `"on-all-retries"` / `"retain-on-first-failure"` | Capture full-browser video for **every** adversarial attempt, not just the last — critical for auditing adversarial test sessions that try to break deposit/withdraw flows |
| WebStorage API (`storageState()`) | Inspect localStorage/sessionStorage to verify SIWE session tokens, Waypoint nonce storage, and Tanto Widget state — detect stale tokens or leftover auth after logout |
| HAR+Trace capture WebSocket requests | Record full WebSocket negotiation during adversarial WS disconnect tests (kill WS mid-VRF-wait, verify reconnect restores duel state) |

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

Then confirm installation succeeded by re-running `expect-cli --version`. Do not proceed until the command resolves.

## The Command

```bash
expect-cli -m "INSTRUCTION" -y
```

Always pass `-y` to skip interactive review. Always set `EXPECT_BASE_URL` or `--base-url` if the app isn't on `localhost:3000`. Run `expect-cli --help` for all flags.

### Core flags (2026-05)

| Flag | Purpose |
|------|---------|
| `-m "..."` | Free-form instruction for the adversarial agent |
| `-y` | Skip plan review (mandatory in scripts/CI) |
| `--ci` | CI mode: headless, no cookies, auto-approve, 30-min timeout |
| `--no-cookies` | Disable browser-cookie auth injection |
| `-a <provider>` | Pick agent: `claude-code` or `codex` (auto-detected by default) |
| `-f <slug>` | Re-run a saved flow by slug (YAML in repo) |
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

## Adversarial angles with Playwright 1.61+ features

Leverage the new PW 1.61 capabilities when writing expect-cli instructions:

1. **Video capture on every attempt** — `"on-all-retries"` video mode means you get a recording of every adversarial attempt, not just the last one. Crucial for audit trails on sensitive flows like deposit/withdraw.
2. **Security headers on API responses** — check `securityDetails()` on API calls going to wallet/back-end endpoints to verify CSP, HSTS, transport security.
3. **WebSocket flow capture** — HAR+Trace records WebSocket frames. Combine with `"WebSocket disconnect during duel"` angle (#10 above) — the trace will show exactly what frames were sent/received on reconnect.
4. **Storage state auditing** — use `storageState()` assertions in custom Playwright scripts to verify SIWE tokens, Waypoint sessions, and tanto-widget state are properly cleared on logout/network-change.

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

> **Video in CI**: Playwright 1.61+ video modes (`"on-all-retries"`, `"retain-on-first-failure"`) are available in CI. Use `"retain-on-first-failure"` to keep video only when tests fail — saves artifacts storage while preserving evidence for adversarial failures on critical paths (deposit, withdraw, duel creation).

## Verification protocol on failure

When a run fails, capture all three signals before diagnosing:

1. **Console errors** — look for JS exceptions, BigInt serialization errors (`Cannot serialize a BigInt`), Wagmi hook errors
2. **Network 4xx/5xx** — RPC failures (`eth_call` returning 5xx), backend WS upgrade failures, USDC read errors
3. **JS exceptions** — unhandled promise rejections, wallet connector errors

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
| **`expect-cli`** (this skill) | Verifying a code change end-to-end with adversarial intent — the agent decides what to break. Default for "did my change work?" Playwright 1.61+ under the hood. |
| **`agent-browser`** (CDP 9222) | Free-form visual QA, screenshots, responsive checks, manual exploration. Director's preferred raw browser tool. See `.opencode/skills/agent-browser/`. |
| **Playwright MCP** | Avoid. Director prefers `agent-browser` CDP over Playwright MCP for raw browser work. |

`expect-cli` itself runs Playwright internally — that's fine. The rule is about **which tool the agent invokes**, not what's under the hood.

## Known issues (as of 0.1.3)

| Issue | Symptom | Mitigation |
|-------|---------|-----------|
| macOS process leaks (#98) | Orphaned Chromium/ffmpeg processes at 150–400% CPU after a run | Run `pkill -f chromium` after long sessions; restart between CI jobs |
| Silent stalls (#80) | Run hangs at "Agent produced no output for 180s" against localhost apps | Add `--base-url` explicitly; ensure dev server is responding before `expect-cli` starts |
| Cookie injection inconsistency (#89) | Auth-dependent flows fail in CI despite passing locally | Use `--no-cookies` + a seed script or test wallet in CI; only rely on cookie injection locally |

## Cookies & auth

Expect extracts cookies from your local browser profile (Chrome, Firefox, Safari) and injects them into the Playwright context. This means a logged-in dev session works without test-account scaffolding.

Caveats:
- Disabled by default in `--ci` mode (no local browser profile in CI)
- Use `--no-cookies` locally if you want clean-slate runs (e.g., testing first-time-user flow)
- Ronin Waypoint sessions live in `localStorage` + cookies — both are picked up
- For SIWE-protected routes, the cookie session covers backend auth; the wallet must still be connected via Tanto Widget on each run
