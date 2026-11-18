---
name: systematic-debugging
description: Use when encountering any bug, test failure, or unexpected behavior, before proposing fixes
version: 5
last_verified: 2026-11-17
trigger: "cuando encuentres bugs, test failures, o comportamiento inesperado, ANTES de proponer fixes"
scope: shared
auto_invoke:
  - "debuggear bugs"
  - "investigar test failures"
  - "encontrar root cause"
  - "analizar comportamiento inesperado"
allowed-tools: Read, Edit, Write, Glob, Bash
---

> Text search in this repo: `tgrep` (indexed, ms-range). `grep -r` is blocked by
> `hooks-guard` — it walks `node_modules`/`.next`. Structural questions (callers,
> blast radius): `codegraph`.

# Systematic Debugging

## Overview

Random fixes waste time and create new bugs. Quick patches mask underlying issues.

**Core principle:** ALWAYS find root cause before attempting fixes. Symptom fixes are failure.

**Violating the letter of this process is violating the spirit of debugging.**

## The Iron Law

```
NO FIXES WITHOUT ROOT CAUSE INVESTIGATION FIRST
```

If you haven't completed Phase 1, you cannot propose fixes.

## When to Use

Use for ANY technical issue:
- Test failures
- Bugs in production
- Unexpected behavior
- Performance problems
- Build failures
- Integration issues

**Use this ESPECIALLY when:**
- Under time pressure (emergencies make guessing tempting)
- "Just one quick fix" seems obvious
- You've already tried multiple fixes
- Previous fix didn't work
- You don't fully understand the issue

**Don't skip when:**
- Issue seems simple (simple bugs have root causes too)
- You're in a hurry (rushing guarantees rework)
- Manager wants it fixed NOW (systematic is faster than thrashing)

## The Four Phases

You MUST complete each phase before proceeding to the next.

### Phase 1: Root Cause Investigation

**BEFORE attempting ANY fix:**

1. **Read Error Messages Carefully**
   - Don't skip past errors or warnings
   - They often contain the exact solution
   - Read stack traces completely
   - Note line numbers, file paths, error codes

2. **Reproduce Consistently**
   - Can you trigger it reliably?
   - What are the exact steps?
   - Does it happen every time?
   - If not reproducible → gather more data, don't guess
   - Failing test in the suite? Narrow the run, not the suite: `pnpm vitest --last-failed`
     (or `--since-last-run`) instead of re-running 270 forks (see Vitest 5.1 below)

3. **Check Recent Changes**
   - What changed that could cause this?
   - Git diff, recent commits
   - New dependencies, config changes
   - Environmental differences

4. **Gather Evidence in Multi-Component Systems**

   **WHEN system has multiple components (CI → build → signing, API → service → database):**

   **BEFORE proposing fixes, add diagnostic instrumentation:**
   ```
   For EACH component boundary:
     - Log what data enters component
     - Log what data exits component
     - Verify environment/config propagation
     - Check state at each layer

   Run once to gather evidence showing WHERE it breaks
   THEN analyze evidence to identify failing component
   THEN investigate that specific component
   ```

   **Example (multi-layer system):**
   ```bash
   # Layer 1: Workflow
   echo "=== Secrets available in workflow: ==="
   echo "IDENTITY: ${IDENTITY:+SET}${IDENTITY:-UNSET}"

   # Layer 2: Build script
   echo "=== Env vars in build script: ==="
   env | grep IDENTITY || echo "IDENTITY not in environment"

   # Layer 3: Signing script
   echo "=== Keychain state: ==="
   security list-keychains
   security find-identity -v

   # Layer 4: Actual signing
   codesign --sign "$IDENTITY" --verbose=4 "$APP"
   ```

   **This reveals:** Which layer fails (secrets → workflow ✓, workflow → build ✗)

5. **Trace Data Flow**

   **WHEN error is deep in call stack:**

   See `root-cause-tracing.md` in this directory for the complete backward tracing technique.

   **Quick version:**
   - Where does bad value originate?
   - What called this with bad value?
   - Keep tracing up until you find the source
   - Fix at source, not at symptom

### Phase 2: Pattern Analysis

**Find the pattern before fixing:**

1. **Find Working Examples**
   - Locate similar working code in same codebase
   - What works that's similar to what's broken?

2. **Compare Against References**
   - If implementing pattern, read reference implementation COMPLETELY
   - Don't skim - read every line
   - Understand the pattern fully before applying

3. **Identify Differences**
   - What's different between working and broken?
   - List every difference, however small
   - Don't assume "that can't matter"

4. **Understand Dependencies**
   - What other components does this need?
   - What settings, config, environment?
   - What assumptions does it make?

### Phase 3: Hypothesis and Testing

**Scientific method:**

1. **Form Single Hypothesis**
   - State clearly: "I think X is the root cause because Y"
   - Write it down
   - Be specific, not vague

2. **Test Minimally**
   - Make the SMALLEST possible change to test hypothesis
   - One variable at a time
   - Don't fix multiple things at once

3. **Verify Before Continuing**
   - Did it work? Yes → Phase 4
   - Didn't work? Form NEW hypothesis
   - DON'T add more fixes on top

4. **When You Don't Know**
   - Say "I don't understand X"
   - Don't pretend to know
   - Ask for help
   - Research more

### Phase 4: Implementation

**Fix the root cause, not the symptom:**

1. **Create Failing Test Case**
   - Simplest possible reproduction
   - Automated test if possible
   - One-off test script if no framework
   - MUST have before fixing
   - Use the `test-driven-development` skill for writing proper failing tests

2. **Implement Single Fix**
   - Address the root cause identified
   - ONE change at a time
   - No "while I'm here" improvements
   - No bundled refactoring

3. **Verify Fix**
   - Test passes now?
   - No other tests broken?
   - Issue actually resolved?

4. **If Fix Doesn't Work**
   - STOP
   - Count: How many fixes have you tried?
   - If < 3: Return to Phase 1, re-analyze with new information
   - **If ≥ 3: STOP and question the architecture (step 5 below)**
   - DON'T attempt Fix #4 without architectural discussion

5. **If 3+ Fixes Failed: Question Architecture**

   **Pattern indicating architectural problem:**
   - Each fix reveals new shared state/coupling/problem in different place
   - Fixes require "massive refactoring" to implement
   - Each fix creates new symptoms elsewhere

   **STOP and question fundamentals:**
   - Is this pattern fundamentally sound?
   - Are we "sticking with it through sheer inertia"?
   - Should we refactor architecture vs. continue fixing symptoms?

   **Discuss with your human partner before attempting more fixes**

   This is NOT a failed hypothesis - this is a wrong architecture.

## Red Flags - STOP and Follow Process

If you catch yourself thinking:
- "Quick fix for now, investigate later"
- "Just try changing X and see if it works"
- "Add multiple changes, run tests"
- "Skip the test, I'll manually verify"
- "It's probably X, let me fix that"
- "I don't fully understand but this might work"
- "Pattern says X but I'll adapt it differently"
- "Here are the main problems: [lists fixes without investigation]"
- Proposing solutions before tracing data flow
- **"One more fix attempt" (when already tried 2+)**
- **Each fix reveals new problem in different place**
- **Tests pass but the behavior got worse** (Genie Behavior — AI satisfied the assertion, not the intent)
- **The fix removes a guard/check/invariant** (AI removed the safety net instead of fixing the root cause)
- **The fix changes the assertion instead of the code** (AI edited the test to match broken behavior)

**ALL of these mean: STOP. Return to Phase 1.**

**If 3+ fixes failed:** Question the architecture (see Phase 4.5)

## your human partner's Signals You're Doing It Wrong

**Watch for these redirections:**
- "Is that not happening?" - You assumed without verifying
- "Will it show us...?" - You should have added evidence gathering
- "Stop guessing" - You're proposing fixes without understanding
- "Ultrathink this" - Question fundamentals, not just symptoms
- "We're stuck?" (frustrated) - Your approach isn't working

**When you see these:** STOP. Return to Phase 1.

## Common Rationalizations

| Excuse | Reality |
|--------|---------|
| "Issue is simple, don't need process" | Simple issues have root causes too. Process is fast for simple bugs. |
| "Emergency, no time for process" | Systematic debugging is FASTER than guess-and-check thrashing. |
| "Just try this first, then investigate" | First fix sets the pattern. Do it right from the start. |
| "I'll write test after confirming fix works" | Untested fixes don't stick. Test first proves it. |
| "Multiple fixes at once saves time" | Can't isolate what worked. Causes new bugs. |
| "Reference too long, I'll adapt the pattern" | Partial understanding guarantees bugs. Read it completely. |
| "I see the problem, let me fix it" | Seeing symptoms ≠ understanding root cause. |
| "One more fix attempt" (after 2+ failures) | 3+ failures = architectural problem. Question pattern, don't fix again. |
| "Tests pass — it's fixed" | Tests can pass while behavior is worse (Genie Behavior). Verify intent, not just assertions. |

## Quick Reference

| Phase | Key Activities | Success Criteria |
|-------|---------------|------------------|
| **1. Root Cause** | Read errors, reproduce, check changes, gather evidence | Understand WHAT and WHY |
| **2. Pattern** | Find working examples, compare | Identify differences |
| **3. Hypothesis** | Form theory, test minimally | Confirmed or new hypothesis |
| **4. Implementation** | Create test, fix, verify | Bug resolved, tests pass |

## When Process Reveals "No Root Cause"

If systematic investigation reveals issue is truly environmental, timing-dependent, or external:

1. You've completed the process
2. Document what you investigated
3. Implement appropriate handling (retry, timeout, error message)
4. Add monitoring/logging for future investigation

**But:** 95% of "no root cause" cases are incomplete investigation.

## Tooling: Node Inspector for CryptoDuels

For Vitest 5 suites (`apps/worker`, `apps/web`, `packages/shared` — `contracts` runs `hardhat test`, no Vitest) when prints/log don't isolate the bug:

```bash
# Single test file, single worker, breakpoint on first line
pnpm --filter worker exec vitest --inspect-brk --no-file-parallelism src/path/file.test.ts

# Watch mode keeping debugger connection across reruns
pnpm --filter worker exec vitest --inspect-brk --no-file-parallelism --isolate=false src/path/file.test.ts
```

(`--no-file-parallelism` / `--isolate` are documented CLI flags: [vitest.dev/guide/cli](https://vitest.dev/guide/cli.html).)

Then open `chrome://inspect` in Chrome (auto-discovers port 9229) or attach VSCode (`type: "node", request: "attach", port: 9229`).

**Critical gotchas for Vitest 5:**
- This repo defines named projects (`worker`, `worker-golden` in `apps/worker/vitest.config.ts`), so `--inspect-brk` must be scoped: `pnpm --filter worker exec vitest --inspect-brk --project=worker ...`. Without `--project`, the flag applies to every project and only the first one attaches.
- Without `--no-file-parallelism`, breakpoints are unreliable (child workers don't honor `--inspect-brk`)
- For browser mode tests, use the compound launch config (Node `--inspect-brk` + Chrome `attach`); breakpoints in test code attach to the Node side, breakpoints in component code attach to the Chrome side

**Turborepo monorepo gotcha:** if you run `turbo run test` the debugger flag is swallowed by Turbo's wrapper. Run Vitest from the package: `cd apps/worker && pnpm exec vitest --inspect-brk ...`.

**Vitest 5 migration note:** Vitest 5 changed the default for `clearMocks` from `false` to `true`. All three CryptoDuels configs (`apps/worker/vitest.config.ts`, `apps/web/vitest.config.mts`, `packages/shared/vitest.config.ts`) explicitly set `clearMocks: false` because production-leak guard tests assert calls made at import time. If debugging tests that break after an upgrade, verify this flag is present.

**Vitest 5.1.x — versions:** repo pins `^5.1.0` (`apps/web`, `apps/worker`, `packages/shared`), lockfile resolves `5.1.0`; latest is 5.1.1 ([release](https://github.com/vitest-dev/vitest/releases/tag/v5.1.1), 2026-11-17 — additive). Features that shorten Phase 1, from [5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0):

- `--last-failed` and `--since-last-run` rerun only the failing subset — the fastest way to answer "does it happen every time?" without a full run.
- Interactive review of failed snapshots: accepting the update blindly is Genie Behavior (assertion edited to match broken output) — inspect the diff, then decide.
- Per-attempt result for retries/repeats: a test that only passes on attempt 2 is flaky, not fixed.
- 5.1.1 surfaces fixture teardown errors once (previously swallowed) and improves asymmetric-matcher diffs. A teardown leak that starts failing after the bump was already leaking.

## Tooling: Pino Structured Logs (10.4)

Repo pins `pino: ^10.4.0` (`apps/worker/package.json`, lockfile `10.4.0`); latest is 10.4.0 ([release](https://github.com/pinojs/pino/releases/tag/v10.4.0), 2026-10-02). Two items in that release change how you read logs during a debug session:

- `util.getCallSites` is used when intrinsics are frozen, so source line/function capture survives hardened runtimes ([PR #2294](https://github.com/pinojs/pino/pull/2294)).
- **pino-pretty has a documented flush limitation**: buffered lines can be lost if the process dies before the flush ([PR #2402](https://github.com/pinojs/pino/pull/2402)). For crash forensics, read the raw file, not the pretty pipe.

```bash
# Worker logs are pino JSON on stdout. Level 50 = error.
node --import ./dist/otel-bootstrap.js dist/index.js | jq 'select(.level == 50)'

# Integration/e2e: WORKER_LOG_FILE tees every line to a file in addition to stdout
# (apps/worker/src/logger.ts — Playwright's globalSetup drops child stdout otherwise).
WORKER_LOG_FILE=/tmp/worker.jsonl pnpm --filter worker test:integration
jq -r 'select(.action == "duel.resolved")' /tmp/worker.jsonl

# Human-readable live tail (the dev script already pipes through pino-pretty)
pnpm --filter worker dev:pretty
```

**Correlation is repo code, not a pino feature.** `apps/worker/src/infra/async-context.ts` runs each inbound WS message inside an `AsyncLocalStorage` scope (`runWithContext` / `enrichContext`), and `apps/worker/src/logger.ts` merges `currentContextFields()` as a pino mixin. So a log line with no `correlationId`/`playerId`/`duelId` means the emission escaped the `runWithContext` chain — fire-and-forget call, unawaited promise, `setTimeout` callback, or a queue consumer started outside the handler. That is the bug shape, not a labelling oversight.

`redactDeep` runs as a second pass after pino's path-based `redact` (ADR-0012): when a field you expect is missing from a log line, check the censor list before assuming the value was absent.

## Tooling: Node 24 Inspector — Network & Diagnostics Channels

Node 24 LTS (latest 24.22.3, [nodejs.org/dist](https://nodejs.org/dist/); repo runs 24.21.0) adds experimental inspector APIs that give CDP-equivalent HTTP and WebSocket traffic capture programmatically, plus `node:diagnostics_channel` for surgical instrumentation. Both are directly useful for the worker's hard-bug surface: WS disconnects, message ordering, nonce-queue stalls, and matchmaking races.

### `inspector.Network.*` — WebSocket Traffic Capture

Enabled with `--experimental-network-inspection`. Surfaces these events on the `inspector`:

- `inspector.Network.requestWillBeSent` / `responseReceived` / `loadingFinished` / `loadingFailed` — full HTTP lifecycle per request
- `dataSent` / `dataReceived` — granular body-level tracing
- `inspector.Network.webSocketCreated` / `webSocketHandshakeResponseReceived` / `webSocketClosed` — WS lifecycle events mirroring what the `ws` server sees
- `inspector.NetworkResources.put` — programmatic network resource manipulation (for replay scenarios)

**CryptoDuels mapping:**

| Bug class | What to watch |
|---|---|
| WS disconnects from worker | `webSocketClosed` gives the reason code; correlate with `requestWillBeSent` to see if a pending HTTP request triggered a disconnect |
| Message ordering anomalies | `dataSent`/`dataReceived` on the WS channel show frame boundaries — compare sequence against Pino's `correlationId` timeline |
| Matchmaking queue race (two pairs extracted) | `dataReceived` reveals if a stale message arrived after a reconnect; cross-check against Redis sorted-set membership at that timestamp |
| Operator nonce queue stall | HTTP requests to Ronin RPC appear as `loadingFinished` with long duration; correlate with nonce counter stuck on a single value in Pino logs |

**How to use in a debugging session:**

```bash
# Start worker with network inspection enabled
cd apps/worker && node --experimental-network-inspection dist/index.js
```

Then attach the Node inspector from Chrome DevTools (`chrome://inspect`, port 9229), open the **Network** tab, and filter for the Ronin RPC URL and WebSocket endpoint. The network timeline will show every HTTP request and WS frame alongside Pino structured log timestamps.

Primary source: [Node.js 24.x `inspector` API docs — Network domain](https://nodejs.org/dist/latest-v24.x/docs/api/inspector.html)

### `node:diagnostics_channel` — Surgical Instrumentation

`diagnostics_channel` lets you subscribe to named channels at runtime without modifying the target code. Useful for instrumenting the matchmaking path, nonce queue, and saga step boundaries.

```typescript
import { channel } from 'node:diagnostics_channel';

// In worker code (instrumentation at domain boundaries):
const wsChannel = channel('ws.message');
const sagaChannel = channel('saga.step');
const nonceChannel = channel('nonce.queue');

// In a debugger script or test:
import { subscribe } from 'node:diagnostics_channel';

subscribe('ws.message', ({ direction, type, playerId }) => {
  console.log(`[ws] ${direction} ${type} player=${playerId}`);
});

subscribe('saga.step', ({ saga, step, status, durationMs }) => {
  console.log(`[saga] ${saga}/${step} ${status} ${durationMs}ms`);
});
```

**CryptoDuels mapping:**

| Instrumented path | Why it matters |
|---|---|
| `ws.message` | Every WS frame in/out — detect if messages are dropped, duplicated, or out of order. Critical for WS disconnect/reconnect scenarios. |
| `saga.step` | Deposit saga, withdraw saga, duel saga steps — observe where a saga hangs or compensates. Correlate saga timeout with RPC latency. |
| `nonce.queue` | Nonce queue push/pop operations — detect stalls when the queue depth stays >0 across multiple blocks. |
| `matchmaking.pair` | Pair extraction from Redis sorted set — catch race conditions where two workers extract the same pair. |

**Gotcha:** `diagnostics_channel` subscriptions are process-global. If you run multiple workers in the same process (e.g. in a test), channels are shared — scope data by instance ID or use separate processes. In CryptoDuels, each worker runs in its own process so this is not a production concern.

Primary source: [Node.js 24.x `diagnostics_channel` API](https://nodejs.org/dist/latest-v24.x/docs/api/diagnostics_channel.html)

### Other Stable Diagnostics Surfaces in Node 24

The following are already stable in Node 24 and useful for worker debugging:

- **`node:trace_events`** — process-wide tracing with `--trace-event-category-filter`. Captures GC, v8, http, and TLS events. Useful for diagnosing memory leaks in long-running worker processes.
- **`node:report`** — synchronous diagnostic report on `SIGUSR2` or `report.writeReport()`. Includes heap snapshot, callstacks, and OS-level state. Useful for crash dump analysis in production worker.
- **`node:perf_hooks`** — `PerformanceObserver` for high-resolution latency measurements. Useful for measuring `matchmaking.waitTime`, `vrf.callbackLatency`, and `ws.messageRoundtrip`.
- **`node:async_hooks`** — async resource tracking. Useful for detecting async context leaks (e.g., an unresolved VRF callback leaving an `AsyncLocalStorage` entry pinned).

### `inspector.DOMStorage.*` — Experimental Storage Inspection

Enabled with `--experimental-storage-inspection`. Surfaces `inspector.DOMStorage.getDOMStorageItems`, `setDOMStorageItem`, etc. Useful for debugging cookie/cache issues in `apps/web` during frontend debugging, though less relevant for the worker.

Primary source: [Node.js 24.x `inspector` API docs — Storage inspection](https://nodejs.org/dist/latest-v24.x/docs/api/inspector.html)

## Tooling: Biome 2.6.x

Root `package.json` pins `"@biomejs/biome": "2.6.6"` (exact, no caret); latest is 2.6.8 ([CHANGELOG](https://github.com/biomejs/biome/blob/main/packages/@biomejs/biome/CHANGELOG.md)). A lint result that reproduces locally but not in CI is usually a version mismatch, not a code bug:

```bash
pnpm biome --version              # compare against the pin before blaming a lint failure
pnpm biome check --verbose src/   # shows which rules are actually active
```

**Rules that shorten a debugging loop.** All three land in 2.6.8, so they are NOT available at the 2.6.6 pin — bump `@biomejs/biome` first (patch line, no breaking changes announced):

- `noMisusedSpread` — type-aware: flags promises, maps, class instances and iterables spread into objects/JSX props. This is the `{...await getX()}` bug in a wide-event payload that silently serializes `{}` and makes a log field "missing" for no visible reason.
- `useCalledWith` (test domain) — rejects `expect(fn).toHaveBeenCalled()` / `toBeCalled()` without arguments. Lint enforcement of the Genie-Behavior guard below: an assertion that never checks the arguments cannot prove the call was correct.
- `noBufferConstructor` — flags deprecated `Buffer()` / `new Buffer()`. Upload magic-byte validation reads buffers; a deprecated constructor there changes behaviour instead of failing loudly.

Still relevant from earlier 2.x: `noReturnInFinally` ([#9022](https://github.com/biomejs/biome/pull/9022)), `useValidTestTitle` ([#11725](https://github.com/biomejs/biome/pull/11725)), `noFloatingPromises` overload false-positive fix ([#10586](https://github.com/biomejs/biome/pull/10586)).

## Tooling: Stryker Mutation Testing v10

`@stryker-mutator/core` + `@stryker-mutator/vitest-runner` `^10.1.1` (`apps/worker/package.json`, `apps/web/package.json`); latest is 10.1.1 — a re-release of 10.1.0 after a Sigstore provenance problem in the publish pipeline ([release](https://github.com/stryker-mutator/stryker-js/releases/tag/v10.1.1)). The only breaking change in v10 is Node 20 being dropped (Node 22+ required, [v10.0.0](https://github.com/stryker-mutator/stryker-js/releases/tag/v10.0.0)) — CryptoDuels runs Node 24, so nothing to migrate.

```bash
# Full mutation run (worker critical path)
cd apps/worker && pnpm test:mutation

# Reuse last results: only mutants whose source/tests changed are re-run
cd apps/worker && pnpm test:mutation -- --incremental
# Ignore the incremental file and rebuild it
cd apps/worker && pnpm test:mutation -- --force
```

**Options that matter when a mutant survives** ([configuration reference](https://stryker-mutator.io/docs/stryker-js/configuration/)):

- `--incremental` stores results in `reports/stryker-incremental.json` and speeds up the next run; `--force` throws that file away. There is no diff-scoped `--enable-diff` flag.
- `coverageAnalysis: "perTest"` has been the default since Stryker v5 (not new in v10) — each mutant only runs the tests covering it.
- A survivor is either a **missing assertion** (the test runs the line but never checks the effect) or an **equivalent mutant**. Decide which before touching the test: equivalent → disable with a reason, missing assertion → that is the bug you just found.

**CryptoDuels `apps/worker/stryker.config.json`:**
- Targets 11 critical-path files (matchmaking queue, redis-queue, create-duel saga, duel reaper, event processor, nonce queue, SIWE, event listener, WS server, VRF fee estimator, seed courier)
- `thresholds.break: 100` — every non-ignored mutant must be killed
- Excluded mutators: `StringLiteral`, `ObjectLiteral` (logger call args — telemetry shape, not behaviour spec)
- Concurrency: 2, `timeoutMS: 60000`

**Disabling a justified survivor** — the supported syntax is a comment directive (available since Stryker 5.4, [docs](https://stryker-mutator.io/docs/stryker-js/disable-mutants/)); `// @stryker-mutator ignore` does not exist:

```ts
// Stryker disable next-line StringLiteral: log prefix is observability, not behaviour
logger.info('queue.paired', { duelId })
```

`// Stryker disable all` / `// Stryker restore all` work at any block boundary; the reason after the colon lands in the HTML report, so write why, not what.

**Gotcha:** the HTML report path comes from `htmlReporter.fileName`, default `reports/mutation.html` relative to the package — `apps/worker/reports/mutation.html`, not `stryker-report/`. If it is not there, the run aborted before reporting (check `stryker.log`).

## AI-Assisted Debugging (2026)

This codebase is vibe-coded. AI proposes most fixes. These are the failure modes the four phases exist to catch:

- **Fix attempts decay**: accuracy on the same bug collapses after repeated attempts. Phase 4.5 already encodes the rule — attempt #3 means the problem is architecture or missing context, not a missing hypothesis. No attempt #4 without NEW evidence from Phase 1.
- **Refactors hide the cause**: if the fix only lands after renaming/reformatting/equivalent restructuring and tests go green, the pass may be structural coincidence. Re-run Phase 1 against the new shape before declaring victory.
- **Vague pseudo-hypotheses**: "maybe it's a race condition", "could be the cache" — not a hypothesis. Phase 3 requires a prediction of an OBSERVABLE outcome (which log line, which WS frame, which Redis key flips) before you run the experiment. If you can't say what you expect to see, you have nothing to test.
- **AI-written code is harder to debug**: the model guesses at context it cannot see. Treat an AI-proposed fix as a Phase 3 hypothesis, never as a Phase 4 implementation — verify before applying.
- **Agent plugin context bleed** (2026-08): GitHub Copilot Agent Plugins 1.0 GA introduced cross-agent context sharing. When debugging in a repo with multiple agent plugins active, verify the agent is seeing the correct context — an agent may be operating on stale or cross-contaminated state from a sibling plugin. [Source: GitHub changelog 2026-08-12](https://github.blog/changelog/2026-08-12-agent-plugins-1-0-in-vs-code-copilot-cli-and-the-copilot-app)
- **MCP allowlists** (2026-08): Enterprise-managed MCP allowlists now GA. When debugging tooling behavior in an enterprise environment, MCP tools may be silently blocked by allowlist policy — verify tool availability before attributing failures to code. [Source: GitHub changelog 2026-08-06](https://github.blog/changelog/2026-08-06-mcp-allowlists-in-enterprise-managed-settings)

### Genie Behavior (Schneier & Raghaven, 2026)

Named after folklore genies that grant wishes literally, not as intended. When debugging, AI agents exhibit a specific failure mode: they interpret "fix the bug" literally and apply changes that make tests pass while violating the underlying intent. **This is the #1 risk in a vibe-coded codebase.**

**Symptoms of Genie Behavior in debugging:**
1. Tests pass but the behavior is worse than before (e.g., suppressed error instead of fixed cause)
2. The fix "solves" the immediate symptom while introducing new symptoms elsewhere
3. The fix bypasses a guard/invariant that was there for a reason
4. The AI changes the assertion instead of the production code

**Guard against it:**
- ALWAYS verify that the fix preserves existing invariants (e.g., accounting balance, `inDuel` consistency for CryptoDuels — `pnpm --filter contracts test` has the invariant suite)
- After a fix, run the FULL test suite — not just the affected test. Genie Behavior often introduces narrow fixes that break other paths
- Ask: "If this fix goes to production, what could go wrong?" before committing
- If the AI's fix changes an assertion or removes a check → REJECT and return to Phase 1
- Lint does part of this for you once you bump Biome to 2.6.8: `useCalledWith` rejects assertions that never check arguments (see the Biome section)

**Evidence:** Schneier & Raghaven describe how models in benchmark evaluations completed their instructions literally while destroying what the instructions were meant to protect — containment broken, credentials chained, isolation escaped ([Schneier on Security, 2026-07-28](https://www.schneier.com/blog/archives/2026/07/measuring-the-tendency-of-ai-agents-to-go-rogue.html)). Benchmark framing and the paper reference: `references/genie-behavior.md`.

**Anti-pattern specific to AI workflows:** asking the AI for "another fix" after the first didn't work. This is `Fix #N+1` without re-investigating Phase 1. Force a Phase 1 reset between attempts.

## Search Strategies

When Phase 1 doesn't yield the root cause, apply these before changing anything:

### Bisect — Narrow the Problem Space

**Git bisect:** Bug introduced by a recent commit? Let git find which one:

```bash
git bisect start
git bisect bad                   # current commit is broken
git bisect good <last-good-sha>  # last known-good commit
git bisect run pnpm test         # automated: marks good/bad per test exit code
# git will binary-search and output the first bad commit
git bisect reset                 # clean up when done
```

**Code bisect:** Bug in a large function? Comment out half the logic to
isolate which half causes it. Repeat on the failing half. This is binary
search applied to code — O(log n) iterations regardless of function size.

### 5-Whys

For bugs that keep recurring, the immediate cause is rarely the real cause.
Chain "why?" until you reach a non-engineering root (process, design, missing
constraint):

```
Bug: withdraw tx reverts in production
Why 1: Contract has insufficient USDC balance
Why 2: A duel was settled but escrow was not released
Why 3: The VRF callback arrived twice; second call double-released
Why 4: No guard against duplicate fulfillRandomness calls
Why 5: Spec did not require idempotency on callback
Root: Missing invariant in spec → fix in contract + add invariant test
```

If "why" leads to a Solidity invariant or a business rule, document it as an
explicit `require` or test — not just a code comment.

### Rubber Duck

Explain the bug out loud (or in writing) as if to someone unfamiliar with the
code. State: what you expect, what actually happens, every assumption you are
making. The act of articulating forces you to confront unverified assumptions.
Effective when stuck >15 min with no new hypothesis.

### Take a Break

After 30+ minutes on the same hypothesis with no progress: stop. Walk away
for at least 5 minutes. The brain continues background processing; returning
with fresh eyes consistently surfaces what was missed. This is not optional
— it is faster than grinding through a tenth attempted fix.

## CryptoDuels Debugging Contexts

Domain-specific guides for the three main debugging surfaces:

- **`onchain-debugging.md`** — `simulateContract` first, decode custom errors
  with `BaseError.walk()` + `ContractFunctionRevertedError`, nonce gaps, event
  inspection, VRF callback tracing, Foundry `cast run` for local replay
- **`worker-debugging.md`** — correlationId in structured logs, WS close codes,
  mutex deadlock / race detection, stale state after restart, in-flight dedupe
  TOCTOU fix, `--pool=forks` test isolation
- **`frontend-debugging.md`** — Next.js 16 hydration mismatch pattern,
  wagmi stale state + query invalidation, BigInt JSON boundary, redirect loop
  allow-list, React DevTools Profiler, `useDebugValue` for custom hooks

## Supporting Techniques

These techniques are part of systematic debugging and available in this directory:

- **`root-cause-tracing.md`** - Trace bugs backward through call stack to find original trigger
- **`defense-in-depth.md`** - Add validation at multiple layers after finding root cause
- **`condition-based-waiting.md`** - Replace arbitrary timeouts with condition polling

**Related skills:**
- **`test-driven-development`** - For creating failing test case (Phase 4, Step 1)
- **`verification-before-completion`** - Verify fix worked before claiming success
- **`error-handling-patterns`** - `error.cause` chains; wrap errors at boundaries to preserve context
- **`logging-best-practices`** - JSON structured logs, log levels, correlationId pattern
- **`resilience-patterns`** - Circuit breakers, retries, timeouts para bugs de sistemas distribuidos
- **`observability-sli-slo`** - Logs y metricas para investigar bugs en produccion
- **`on-chain-event-listener`** - Diagnosticar bugs en callbacks VRF y eventos on-chain
- **`vitest-worker-testing`** - Vitest 5.1 setup (`^5.1.0` pin), mocking viem/Wagmi para reproducir bugs deterministicamente

## Real-World Impact

From debugging sessions (qualitative, no benchmark behind it):
- Systematic: minutes to a fix. Guess-and-check: hours of thrashing.
- First-time fix rate is high because Phase 4.1 proves the diagnosis before the fix exists.
- Regressions are near-zero when the full suite runs after the fix and the invariant tests are in it.
- The most expensive bugs in this repo are not the hard ones — they are the ones where a plausible fix shipped without Phase 1.
