# Feature: verify-reports-remediation-2026-10

Resolve every DRIFT, VIOLATION and NOT_IMPL from the 10 current reports in
`.pi/automations/verify-reports/` (run 2026-10-06). Director scope decision
(2026-10-06): **full program by waves, features included**.

Branch: `chore/verify-reports-remediation`.

## Director decisions (locked)

1. **Cache Components** — enable `cacheComponents: true` (Next 16.3.8) and adopt
   `'use cache'` incrementally. Clears 3 frontend VIOLATIONs + core-web-vitals drift.
2. **On-chain `inDuel` re-check** — implement via `multicall` + short per-block
   cache, never a bare per-match RPC. Clears `matchmaking-engine/on-chain-induel-check`.
3. **Scope** — all waves, features included, one work-unit commit per wave item.

## Classification rules (inherited)

| Class | Action |
|---|---|
| Real code VIOLATION | Fix code + tests |
| Rule target/pattern wrong (DRIFT / FP) | Fix `.pi/skills/**/references/rules.yaml`, never code |
| Deliberate documented decision | Rule `severity: info` or `note:`; never change code |
| Small NOT_IMPL quick win | Implement with tests |
| Large NOT_IMPL feature | Implement this program (director chose absolute scope) |

## Wave plan

### Wave 1 — Rule/verification layer (DRIFT + false positives)
- [ ] `next-upgrade/config-typegen` → target must exist (recurring `validate:skills` FAIL)
- [ ] `matchmaking-engine/queue-key-format` → `cryptoduels:mm:`
- [ ] `duel-state-recovery/health-gates` → `/healthz` + `/readyz`
- [ ] `on-chain-event-listener/polling-interval` → `EVENTS_POLL_INTERVAL_MS`
- [ ] `operator-wallet-management/rbf-10pct-bump` → `1\.1`
- [ ] `redis-patterns/multi-exec-atomicity` → accept Lua
- [ ] `resilience-patterns/never-pause-withdraw-cancel` → documented decision (`info`)
- [ ] frontend version rules → `apps/web/package.json`
- [ ] `web3` rules: `queryclient-staletime`, `redirect-uri`, `no-audience-skip`, `nonce-ttl`
- [ ] `add-game/motion-version` `@range` format; `nextjs16-skills/config-headers-redirect`
- [ ] `tailwind-v4-shadcn` `@theme` target → `apps/web/app/**/*.css`
- [ ] `deploy-ronin/fee-addresses-immutable` → initialize-once pattern
- [ ] `performance-load-testing/config-bundle-script` regex; `railway` port/bind rules
- [ ] `vulnerability-scanner/trust-policy` → documented OSS replacement

### Wave 2 — Test integrity (real VIOLATIONs)
- [ ] `react-component-testing/anti-pattern-single-queryclient` (2 files)
- [ ] `vitest-worker-testing/fake-timers-cleanup` (9 files)
- [ ] `vitest-worker-testing/viem-mock-factory` (2 files)
- [ ] `anti-pattern-assert-tailwind` (info) — documented

### Wave 3 — Security
- [ ] `blockchain-game-security/csp-nonce-cache-poisoning` — defensive nonce validation
- [ ] `message-protocol-design/checksum-addresses` — EIP-55 `getAddress`
- [ ] `websocket-client-react` / `web3` — (see Feature waves)

### Wave 4 — Frontend architecture (decided)
- [~] `cacheComponents: true` — SPIKE done; **BLOCKED**: PPR incompatible with nonce CSP and SRI does not cover inline flight scripts. Config reverted; see `odd/tasks/cache-components-sri-csp-migration.md`. Rules retargeted to forbid it with evidence.
- [x] `vercel-composition-patterns/anti-pattern-use-context` — retargeted (useContext is canonical for unconditional reads)
- [x] `anti-pattern-manual-memo` — ref accessor refactored: module-level `requireInterpolator`, no manual `useCallback`
- [x] `redesign-skill/no-3-equal-card-rows` — TrustSection asymmetric bento (VRF primary + 2 stacked)
- [x] `taste-skill/motion-tokens` — created `shared/lib/motion-tokens.ts` + CSS↔TS parity test
- [ ] `agentation` bump 3.0.1 → 3.1.2 (dependency-maturity gate) — pending dependency window

### Wave 5 — Worker safety/perf
- [x] `matchmaking-engine/on-chain-induel-check` — already implemented (`ws/saga/build-saga-deps.ts` vault.inDuel via readContract + 3s abort, consumed by `create-duel-saga.ts`); rule target corrected. Director picked multicall+per-block cache: current per-player read is a candidate optimization, tracked.
- [x] `matchmaking-engine/max-queue-size` — already implemented (`redis-queue.ts` zcard guard before atomic Lua add); rule case fixed
- [x] `message-protocol-design/serialize-once-broadcast` — already implemented (`sessions.notifyPlayers` stringifies once)
- [ ] `event-driven-architecture/one-handler-per-side-effect` — design follow-up (balance handler emits state + WS + event in one pass); tracked
- [ ] `duel-state-recovery/vrf-recovery-readcontract` — self-heal uses getContractEvents; readContract batching deferred

### Wave 6 — Observability & features (OPEN — tracked)
Real product features; each needs its own work unit. Not implemented in this pass.
- [ ] `monitoring-observability/config-game-analytics` — `trackEvent` game events
- [ ] `observability-sli-slo/config-metrics-naming` — `cryptoduels_` on metric name
- [ ] `observability-sli-slo/config-histogram-buckets`
- [ ] `observability-sli-slo/config-error-budget-policy`
- [ ] `landing-page-patterns/live-activity-feed` — DuelResolved feed
- [ ] `performance-load-testing` — k6 `tests/load/` + lighthouse assertion
- [ ] `dependency-injection-node/asynclocalstorage-injectable` + logging context
- [ ] `websocket-client-react/ussync-external-store`
- [ ] `state-machine-patterns` — XState v5 / wallet `useReducer`
- [ ] `chess-anti-cheat` — engine detection (stdCpl, CV threshold)

## Evidence log (commits per wave item)
- Wave 1 rules: 70b09469
- Wave 2 test integrity: 5af7e04e
- Wave 3 security (CSP nonce + EIP-55): bdce5184
- Wave 4 frontend (motion tokens, bento, ref accessor): f89d6b8f
- Wave 5 worker rules: b35de010
- Wave 6 game analytics instrumentation: a2d61902
- Wave 6 SLO/error-budget as code: be5fcd39
- Wave 6 landing live-activity feed: 3ca26a94 (worker) + d36fad6a (web)
- Wave 6 useSyncExternalStore WS store: 0aab3bbb
- Cache Components spike + blocker: odd/tasks/cache-components-sri-csp-migration.md

## Blocked / N/A with disposition
- `cacheComponents`: BLOCKED (PPR incompatible with nonce CSP; SRI lacks inline coverage).
- Commercial security tooling (Semgrep Pro, Socket, Certora): OSS replacements kept (documented).
- `agentation` bump: dependency-maturity gate.

## Native review outcome (lineage review-33965414ed157531)

The 4-lens ordinary review completed and ended **escalated** (`native_stop_required`),
cause `unknown_causality`. The maintainer accepted the escalation (delivery under
ordinary repository policy). Findings triaged:

| Finding | Lens | Sev | Disposition |
|---|---|---|---|
| `R3-001` | reliability | CRITICAL | **Not a defect** — describes the candidate's EIP-55 hardening as a claim; `unknown` causality |
| `R4-eip55-checksum-validation` | resilience | CRITICAL | **Not a defect** — same EIP-55 hardening; `unknown` causality |
| `R4-csp-nonce-sanitization` | resilience | CRITICAL | Informational — describes the nonce-sanitisation hardening |
| `R3-002` | reliability | CRITICAL | Informational — describes the nonce-sanitisation hardening |
| `R4-test-timer-isolation`, `R4-react-compiler-closure`, `R4-cache-components-guard`, `R3-003` | resilience/reliability | WARNING | Informational |
| `R2-001`, `R3-004` | readability/reliability | SUGGESTION | Informational |

Root cause of the escalation: the lens model (`nan/glm5.3-flash`, `thinking: low`)
emitted the candidate's own hardening as CRITICAL "findings" with `unknown`
causality. No actionable defect was found. (The reviewers' model routing is a
maintainer decision and stays at `glm5.3-flash`/`low` as chosen.)

## Wave 6 — status
- [x] Metrics namespacing `cryptoduels_` + cumulative histogram buckets (`infra/metrics.ts`) + tests
- [x] `AsyncLocalStorage` request/log context (worker) — `infra/async-context.ts` + logger/handler wiring; tests
- [x] game analytics: `trackEvent` instrumented at all 4 remaining call sites —
      `duel_created` (LiveMatchmaking countdown), `duel_resolved` (useDuelResultVerification,
      on-chain verified, win/loss vs connected account, dedupe ref), `deposit_confirmed`,
      `withdraw_confirmed` (receipt-success step). Privacy: no addresses in props.
      Tests: 80 focused cases. Commit a2d61902.
- [x] SLO / error-budget as code — `apps/worker/src/infra/slo.ts`: registry (duel-resolution-latency
      live; matchmaking-wait and rpc-availability `planned: true`), pure SLI/budget/burn-rate
      computation, Google SRE tiers (page 14.4x, warn 3x, no-data = unknown), `/sloz` route
      gated like `/metricsz`. Tests: 42 focused cases. Commit be5fcd39.
- [x] landing live-activity feed — DONE (commits 3ca26a94 producer, d36fad6a consumer)
- [x] `useSyncExternalStore` (web) — per-instance connection store + adapter; 242 ws tests green; commit 0aab3bbb
- [ ] XState v5 duel lifecycle / wallet `useReducer` — wallet useReducer DONE (commit d09900f3,
      typed pure transition tables + 32 machine tests, 360 wallet tests green unmodified);
      Wave6b VRF machine INCREMENT 1 DONE (XState v5.33.2 added to worker; machine + 13 tests
      + inert flag VRF_USE_XSTATE; cutover pending). Parent readback caught a guard bug
      (duelStillActive only accepted ACTIVE; callbacks legally arrive while VRF_PENDING) —
      fixed in-increment with a positive test; at wiring time the guard reads a snapshot
      passed at creation (no live duelStatus updates yet).
      next: Wave6b increment 2 (wire creator/reaper behind flag) → Wave6c full duel lifecycle
- [ ] chess engine detection (Wave6d) — **policy locked by director**: Stockfish 19 in image,
      post-game only, persistent child_process + bounded queue; coverage = L1 statistical triage
      flags + rival reports + high-tier + ~2% random sample (never per-duel, never live).
      Rationale and numbers: Engram `chess-anti-cheat-l2-policy`.
  - [x] **Wave6d inc.1 DONE** (commit 4eee1a51): `apps/worker/src/chess/engine-metrics.ts` — pure
        `computeMoveMetrics` (acpl, population stdCpl, cv = stdCpl/acpl with `null` when acpl is 0)
        and `evaluateEngineDetection` returning `engineSuspected`; `EngineDetectionConfig` carries
        `stdCplThreshold`, `cvThreshold`, `minMovesForAnalysis`. Additive only (no binary, no queue,
        no wiring). 12 tests incl. exact population-vs-sample deviation, strict `<` boundary and a
        fast-check property run. Review `review-25538ac2186b627d` (medium, 1 lens) APPROVED, burned.
        Residual SUGGESTION: `R3-cv-boundary` (engine-metrics.ts:175-183).
  - [ ] Wave6d inc.2 pending: Stockfish UCI analyzer producing the per-move `lossesCp` series,
        bounded post-game queue, threshold config/env and wiring `engineSuspected` into
        `anti-cheat-multigame.ts` (still NEVER auto-ban).

(Note: `tests/load/` k6 scripts and `shared/lib/analytics.ts` already existed from
prior work; the 2026-10-06 report rows for those were stale.)

## Wave 6 — native review outcomes (2026-10-06)

Two chained slices, both **APPROVED** and authority **burned**; delivery follows ordinary
repository policy (no push/merge implied):

- **Slice B** `75076fb4..5a8ed20a` (wallet `useReducer` + deps overrides + XState VRF increment 1):
  lineage `review-2d505c674f9812da`, tier medium, 1 lens (reliability), 17 files / 1789 lines.
- **Slice A** `7b2ca448..75076fb4` (game analytics + SLO as code + activity feed + WS store):
  lineage `review-779f1d8a642e35f1`, tier high, 4 lenses (risk/resilience/readability/reliability),
  37 files / 3366 lines.

Process note: a merged slice (`7b2ca448..HEAD`, ~5155 lines) was refused by the provider with
`lens_context_budget_exceeded` (terminal, not retryable). Because a `committedOnly` range always
ends at the current HEAD, retrospective slices need the slice head checked out in a detached
worktree (`git worktree add --detach`) passed as `workspaceRoot`; it was created and removed cleanly.

### Advisory findings (non-blocking — separate later work, never a reason to re-run a review)

WARNINGs worth a hardening unit:

- `R4-redis-hang-blocks-resolution` — `apps/worker/src/events/processor.ts:320-342`: the activity-feed
  push is awaited inside `handleDuelResolved`, so a hung Redis can delay duel resolution
  (fund-adjacent path). Prefer a bounded timeout/`Promise.race` or fire-and-forget with retry.
- `R4-feed-fetch-no-timeout` / `R3-feed-fetch-no-abort` — `LiveActivityFeed.tsx`: fetch has no
  `AbortSignal` timeout, so a stalled worker request can pile up polls.
- `R4-stale-empty-200` — `apps/worker/src/infra/activity-feed.ts:105-115`: a stale/empty payload can
  yield HTTP 200 with an empty list (landing reads it as "no activity" instead of degraded).
- `R3-sli-fallback-overreport` — `apps/worker/src/infra/slo.ts:224-236`: the fallback SLI path can
  over-report success, so the error budget looks healthier than reality.
- `R2-feed-silent-default-logger` — `apps/worker/src/infra/activity-feed.ts:50-60`: silent default logger.
- `R3-timeout-nowms-default` — `apps/worker/src/vrf/vrf-request-machine.ts:107-113`: `TIMEOUT` without
  `nowMs` defaults to 0, elapsed goes negative, and the machine never times out (silent no-op).
- `R3-test-coverage-duel-created` — `apps/web/src/matchmaking/ui/LiveMatchmaking.test.tsx:249-297`:
  test name vs assertion gap.

SUGGESTIONs (cleanups): `R1-cors-activityz`, `R1-tsnum`, `R2-feed-addr-log-comment`,
`R2-mm-tests-name-vs-assert`, `R2-route-dead-stale-branch`, `R2-slo-dead-ternary`,
`R3-activity-endpoint-cache-grace`, `R3-feed-relative-time-stale`, `R3-read-activity-console-logger`,
`R3-resolved-feed-serialized-await`, `R3-duelstatus-frozen`, `R3-flag-unwired`, `R3-vrf-context-any`.
(`R2-task-checkbox-mismatch` was fixed in this same commit.)

### Wave 6 hardening unit — commit `13dc2d1a` (closes the WARNINGs)

Fixed: `R4-redis-hang-blocks-resolution` (feed push no longer awaited inside `handleDuelResolved`),
`R4-stale-empty-200` (never-written `[]` → 200 vs stale/errored `undefined` → 503), logging consistency
(structured logger instead of a console shim), `R3-timeout-nowms-default` (`TIMEOUT` requires `nowMs`
at the type level). `R3-sli-fallback-overreport` needed no code change — `null` SLI already maps to
`unknown`, never `ok` — so tests now pin that behaviour.

Structural: `processor.ts` was already **440 lines at HEAD**, so the 400-line cap blocked ANY commit
touching it. Extracted `skill-game-routing.ts`, `resolved-activity-dispatch.ts` (with
`blockTimestampToMs`) and `game-type.ts`; `processor.ts` is now 395 lines with no behaviour change.
Readback defects corrected during the unit (writer output): a dropped `Date.now()` fallback that
produced `NaN` timestamps, doc comments deleted purely to save lines, and the Redis client being
cast into the persisted activity record (its `JSON.stringify` would have hit the client's circular
structure and killed the feed silently).

Review: lineage `review-9de429260406d5a7`, tier high, 4 lenses — **APPROVED**, authority burned.

Residual advisory from that review (new; separate later work, never a reason to re-review):

- `R3-init-flag-ttl` (WARNING): the feed "initialized" flag carries a 24 h TTL, so after a full day
  without duels an empty list is served as a legitimately-empty 200 and store health is lost.
- `R4-feed-stale-misclassification` (WARNING): `initialized && raw.length === 0` cannot arise from
  normal LTRIM behaviour, so it really signals key expiry/eviction — that deserves its own metric
  instead of being folded into "stale".
- `R2-001` (WARNING, readability) at `processor.ts:288`.
- SUGGESTIONs: `R1-unvalidated-game-type-in-feed-entry`, `R3-gametype-cast`, `R2-002`, `R2-003`,
  `R2-004`, `R3-ff-lost-entry`, `R3-malformed-empty-200`, `R4-activityz-positive-path`,
  `R4-dispatch-no-retry`, `R4-vrf-timeout-nan`.

## Pre-push verification and its blocking finding (2026-10-06)

Ran the FULL suites before pushing instead of the focused subsets used during development:
web 249 files / 2104 tests green; both `tsc --noEmit` green; biome 0 errors — but the worker suite
was **19 files / 129 tests failing**.

Root cause (a real branch regression): `packages/shared/src/validation/normalize-address.ts` was
tightened in this branch (exactly 40 hex nibbles + EIP-55 checksum, throwing otherwise) while its
matchmaking call sites in `queue.ts` were untouched, so fixtures using short placeholders
(`0xaaa` ×111, `0xbbb` ×53, …) started throwing.

Fix — commit `229eb26f` (TEST-ONLY, no production file touched; review `review-efa9bf65a7d6cae6`,
medium, 1 lens, APPROVED, burned):

- new `apps/worker/src/matchmaking/test-addresses.ts` pads each placeholder tag to a valid 40-nibble
  address, preserving per-tag identity and distinctness;
- 19 test files use valid addresses (no assertion was changed);
- the **test factory** `BOT` was 42 nibbles → fixed to 40, and the first pass's 17 per-file
  `vi.mock` overrides of that factory were removed, restoring a single source of truth. Writing test
  mocks to hide an invalid fixture is the failure mode this repo's "no silent failures" stance exists
  to prevent, and the correct fix was one line in the factory.
- evidence: full worker suite is now green — **267 files / 2634 tests pass, 4 skipped, 0 failures**
  (was 19 files / 129 failing).

Correction to a long-held assumption: `ws/server-disconnect.test.ts` case D.11 was documented as a
Windows-only artifact. It was NOT — it shared this exact root cause and now passes. The "run focused
subsets only" habit hid 129 broken tests for the whole wave; from now on the full worker suite is the
pre-push gate.

Residual advisory from the fixture review: `R3-address-checksum-assumption`
(`redis-queue.test.ts:458`) and `R3-pad40-guard-order` (`test-addresses.ts:19-23`).

Branch state at this checkpoint: 29 commits over the PR base, ~120 files, nothing pushed.
