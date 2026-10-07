# Feature: post-game engine detection pipeline (Wave 6d + 6b.2 + 6c)

Branch family (stacked PRs, each base = the previous branch):
`feat/chess-engine-metrics` (#1409) → `feat/stockfish-analyzer` (#1410) →
`feat/stockfish-process-driver` (#1411) → `feat/engine-analysis-loop` (#1412) → this work.

## Terrain facts (verified 2026-10-07, with evidence)

- Chess replay moves are **full UCI strings** (`e2e4`, `e7e8q`) — `game-manager.ts:105-133`
  (`parseUciMove` + `ReplayEntry.move = moveStr`). The analyzer consumes them directly; no
  SAN→UCI conversion is needed.
- `ChessGameEnded` bus event carries `{ duelId, winner, reason, replayLog }` —
  `bootstrap-chess.ts:45-56`. This is the post-game hook.
- `processor.ts:263 handleDuelResolved` clears the duel record before the activity feed
  dispatch at `:282`, so the duel state is NOT readable there after the command runs.
- Multi-game score: `anti-cheat-multigame.ts` — `update(wallet, delta)`, `get(wallet)`,
  `checkThreshold(wallet)` → `{flagged, restricted, banned}`; decay 0.95^days. Signals only:
  **never auto-ban** (enforcement is a human decision).
- Config: `config/env-schema.ts` (Zod) + `config/env-validator.ts buildConfig()`; boolean flag
  precedent `VRF_USE_XSTATE` → `vrfUseXstate`. `specs/support/bdd-ws-helpers.ts:103-186`
  hardcodes a `Config` literal and casts with `as unknown as Config`, so it must be updated by
  hand whenever a field is added.
- `p-limit ^7.3.2` is already a direct worker dependency.
- Logging: `logger.ts` — `logger.info|warn|error|debug(action, details)`. Metrics:
  `infra/metrics.ts` singleton, `cryptoduels_`-prefixed counters/histograms/gauges, `/metricsz`.
- Deploy: **no Dockerfile**; Railway IaC in `.railway/railway.ts` (Nixpacks builder, one service
  `worker`, build `pnpm turbo build --filter worker`, start `node apps/worker/dist/index.js`,
  healthcheck `/healthz`, drainingSeconds 30, restartPolicyType ALWAYS, watchPatterns
  `apps/worker/**` + `packages/shared/**`). Invariants asserted by `scripts/check-railway-iac.mjs`.

## Gaps found that block production wiring (must be closed, not deferred)

1. **No per-player attribution.** `EngineAnalysisResult` returns one `metrics`/`verdict` pair for
   the whole game. In a two-player duel, suspicion must be attributed to a side or the flag is
   useless (and unfair). Fix by **ply parity** — plies 0,2,4,… are White; 1,3,5,… are Black. This
   costs zero extra engine calls: `lossesCp[i]` is already per-ply. Metrics then recompute per
   side, honouring `minMovesForAnalysis` per side.
2. **Duel state is gone at the resolved-dispatch point**, and the event payload lacks the two
   player wallets, so the queue cannot attribute a signal to an address. Must resolve the wallets
   where they are still available (skill handler / duel record) and carry them in the enqueue
   input.
3. **No binary provisioning path** — see 2c-3 below.
4. **Thresholds are arbitrary** and must be documented as calibration-required before enabling
   detection in production.

## Tasks

- [ ] **2c-2a** per-side attribution in the analysis result (parity split, game-level aggregate
      kept for compatibility) + tests.
- [ ] **2c-2b** bounded post-game queue `chess/engine-analysis-queue.ts`: `p-limit` concurrency
      1-2, bounded pending buffer with explicit drop policy (drop lowest-priority first; never
      drop a triaged/flagged job), fire-and-forget `enqueue()` that never throws,
      `drain()` for shutdown/tests, structure only — the engine work already runs in
      `child_process` so the WS event loop stays free.
- [ ] **2c-2c** config/env: `STOCKFISH_PATH`, `ENGINE_DETECTION_ENABLED` (default **false**),
      `ENGINE_ANALYSIS_CONCURRENCY`, `ENGINE_NODES_PER_MOVE`, `ENGINE_MAX_ANALYSIS_MS`,
      `ENGINE_STD_CPL_THRESHOLD`, `ENGINE_CV_THRESHOLD`, `ENGINE_MIN_MOVES` + update
      `specs/support/bdd-ws-helpers.ts`.
- [ ] **2c-2d** wiring on `ChessGameEnded` → enqueue → on completion feed the multi-game score
      with a per-side signal (`suspect`/`normal` counts preserved); metrics + structured logs;
      never auto-ban.
- [ ] **2c-2e** apply the advisory hardening of #1411 and #1412 inside this same candidate
      (driver: duplicate cursor scan, dead linesRead-on-exit, abort indirection, quit-then-kill,
      state naming, R3-*/R4-*; loop: `engine-analysis.ts:177-191`, `:209-216`, `:218-240`,
      `:248-251`, `engine-analysis.test.ts:468-486`).
- [ ] **2c-3** provision Stockfish in the image: pinned official release + **SHA-256 verification**
      at build time, runtime CPU-feature probe with variant fallback (the build host may differ
      from the runner, so a build-time probe is unsafe), `STOCKFISH_PATH` default, railway IaC
      invariant extended, runbook + deploy verification.
- [ ] **6b.2** VRF cutover behind `VRF_USE_XSTATE`: add a `STATUS_CHANGED` event that updates
      `context.duelStatus` so the guard reads live state with no ambient I/O (keeps the actor
      pure), shared types + ADR, parity tests between the legacy path and the machine.
- [ ] **6c** XState v5 full duel lifecycle (largest and riskiest, kept last).

## Advisory debt to burn (all non-blocking, all to be applied — no deferral)

- #1411 driver: `R2-dup-cursor-scan`, `R2-exit-linesread-dead`, `R2-abort-indirection`,
  `R2-quit-then-kill`, `R2-state-naming`, `R3-001`..`R3-007`, `R4-1`..`R4-3`.
- #1412 loop: `R3-002` (`engine-analysis.ts:248-251`), `R3-003` (`:177-191`),
  `R3-004` (`:209-216`), `R3-005` (`:218-240`), `R3-006` (`engine-analysis.test.ts:468-486`).
- Earlier waves: `R3-init-flag-ttl`, `R4-feed-stale-misclassification`,
  `R2-001` (`processor.ts:288`), `R3-cv-boundary`, `R3-address-checksum-assumption`,
  `R3-pad40-guard-order`, `R1-cors-activityz`, `R1-tsnum`, `R2-feed-addr-log-comment`,
  `R2-mm-tests-name-vs-assert`, `R2-route-dead-stale-branch`, `R2-slo-dead-ternary`,
  `R2-feed-silent-default-logger`, `R3-feed-fetch-no-abort`, `R3-activity-endpoint-cache-grace`,
  `R3-feed-relative-time-stale`, `R3-read-activity-console-logger`,
  `R3-resolved-feed-serialized-await`, `R3-duelstatus-frozen`, `R3-flag-unwired`,
  `R3-vrf-context-any`, `R3-ff-lost-entry`, `R3-malformed-empty-200`, `R4-activityz-positive-path`,
  `R4-dispatch-no-retry`, `R4-feed-fetch-no-timeout`, `R4-vrf-timeout-nan`.

## Calibration and policy (locked with the director)

L2 (engine) analysis runs only on: L1 statistical triage flags, rival reports, high-tier duels,
and a ~2% random sample. Never per-duel, never live. Benchmarks: 10k duels/day at 100% coverage
≈ 1.2 cores; triaged ≈ 0.05-0.15 cores; one persistent engine process ≈ 8.6k games/day per core.
Verdicts are signals; a human decides enforcement.

## 6b.2 state (VRF cutover) — machine ready, cutover open

Done and committed: `vrf-request-machine.ts` tracks the duel's live status
through a `STATUS_CHANGED` event (the actor stays pure — no store reads, no
subscriptions, deterministic with an injected clock), with tests that pin the
behaviour that matters (a duel that ended refuses a late callback).

Rejected and removed: an adapter that shipped **shadow reimplementations** of
the legacy lifecycle (`vrf-impl.ts`), so the "parity evidence" compared two
new code paths with each other while the real call sites
(`DuelStateManager.pendingVrf`, `events/vrf-double-check.ts`,
`events/commands/created.ts`, the reaper) were never modified, and the
adapter was wired into nothing.

What the cutover unit must do, in this order:
1. Read the four real legacy call sites and write down their exact
   obligations: exactly-once fulfilment, the Redis `vrf:pending` fast path,
   the player mutex, the reaper's block-based timeout.
2. Adapt the machine to those obligations (the reaper clock is block time,
   the machine clock is injected — they must not drift).
3. Wire the adapter into the real call sites with the flag OFF running the
   existing code path untouched, and prove it with a test that the machine is
   not even constructed when the flag is off.
4. Parity evidence must drive the REAL services with a fake transport, never
   a reimplementation, and must include a duplicate callback and a
   callback-vs-timeout race.
5. Write the ADR only once the cutover is real.

## Detection enablement — director decision (2026-10-07): SHADOW FIRST

The director chose: collect signals in production for 2-3 weeks with **no
consequence for any player**, calibrate the thresholds with that data, and
only then decide the warning level.

That has one precise engineering consequence: **shadow mode must NOT write the
anti-cheat score.** Today the wiring applies the suspect delta (+3) as soon as
a side looks engine-assisted; with uncalibrated thresholds that would let a
player accumulate a score that no measurement backs. Shadow mode is therefore:

- analysis runs in production at the configured sample plus reports/triage;
- the signal is recorded as a metric and one structured log line (duel id,
  side, reason codes, metrics — never the move list);
- `updateAntiCheatScore` is NOT called, so `checkThreshold` can never flip on
  uncalibrated data;
- the mode is explicit in config and stated in the startup log, so nobody has
  to read the code to know whether a deployment can affect a player.

Exiting shadow mode is a separate, deliberate step: pick the thresholds from
the collected distribution, then enable scoring.

## 6c scope — director decision (2026-10-07): XState only where it earns it

Rejected: migrating the whole duel lifecycle (matchmaking -> create -> VRF ->
resolve/pay) to a single statechart. The resolution path works, its tests
pass, and rewriting a short linear sequence moves risk into new code instead
of removing it.

Chosen scope:
- **Duel resolution stays imperative** and untested code is not rewritten for
  its own sake. Every step must stay repeatable without double side effects,
  which it already is.
- **XState is used where the state is genuinely tangled**: the VRF window
  (machine already built, commit 88f7ff3f) and the matchmaking saga (queue,
  double-match, cancellation, bot recovery).
- Accepted gap: the "impossible state" paths that today are guarded by
  scattered checks rather than by construction stay as they are. Each has a
  test; none is assumed.

Consequence for the queue of work: **6b.2 (wiring the VRF machine into the
four real call sites) is now in scope and is the next unit**, followed by the
matchmaking saga in XState, followed by the shadow-mode implementation already
recorded above.

## 6b.2a — callback-path cutover: DELIVERED BUT NOT ARMED (two hard blockers)

Committed work (flag-gated, and the flag defaults to false, so production is
untouched today): a real adapter drives the machine for the callback decision
and hands the outcome to the SAME `executeResolution()` the legacy path uses.
Parity tests import and drive the real `handleDuelResolved` and
`DuelStateManager` with fake transports — no reimplementation anywhere, which
is what the rejected attempt got wrong.

**Blocker 1 — the cutover is not wired.** `VRF_USE_XSTATE=true` changes
nothing in production: `apps/worker/src/events/processor.ts:264` calls
`handleDuelResolved` without passing `useXstate`, so the deps default to
false and the legacy branch always runs. Finishing it needs the flag in the
processor (constructor) and in its bootstrap call site. Until then the flag is
decoration, not a cutover.

**Blocker 2 — one parity divergence, and it can strand money.** For a
callback whose request id is NOT tracked (restart, lost state), the legacy
path proceeds and resolves the duel, while the machine SKIPS the resolution.
The parity table recorded this as "extra safety"; it is not. On the fund path
an unresolved duel means the money stays where it is. The machine must be
aligned with the legacy behaviour — or the legacy behaviour must be changed
deliberately — **before** the flag is ever enabled. Recommended: align the
machine (proceed on an unknown request id, exactly as legacy does) and add a
parity row that fails while they differ.

Exit criteria for 6b.2: flag plumbed through the processor, SC.8 divergence
gone with a test that proves it, parity table green for every row, and the ADR
written only then.

## 6b.2a blockers — CLOSED

**Blocker 1 closed**: the flag now travels
`config.vrfUseXstate` -> bootstrap -> `EventProcessor` constructor (default
false) -> `DuelResolvedDeps.useXstate` -> the guard in `resolved.ts`. A test
spies on the actor factory and proves the machine is never constructed when
the flag is off. The processor stays at 397 lines, under the 400 cap.

**Blocker 2 closed**: the legacy path for an untracked request id resolves the
duel (it checks only that the duel exists and is not RESOLVED, because the
on-chain callback is authoritative). The machine path now does the same under
the same guard, so both paths agree. The parity rows SC.2 and SC.8 were
observed FAILING before the alignment (`expected { status: 'ACTIVE' } to equal
{ status: 'RESOLVED' }`) and pass after it.

The flag still defaults to false, so production behaviour is unchanged. What
remains for the full cutover is the other three call sites (request tracking,
the reaper timeout, status propagation) and the ADR, which is written only
once the cutover is real.

## 6b.2 — CLOSED at the decision point (director decision, 2026-10-07)

The director chose to stop the cutover where it earns its keep: the machine
decides whether a callback pays a duel (done, parity verified against the real
services, reviewed and approved), while the request registry, the reaper
timeout and the status propagation stay imperative. Migrating those would
require a live actor per duel - TTL, cleanup and restart semantics - which is
new state on the fund path for little gain.

Decision recorded in `docs/adr/0017-vrf-cutover-decision-point.md`, including
the criterion for revisiting it: if the imperative registry ever becomes a
source of fund bugs (a timeout cancelling an already resolved duel, a lost
request leaving a duel unresolved), the full cutover with an actor registry is
justified.

Remaining ODD work: the matchmaking saga in XState (the 6c scope the director
chose) and the threshold calibration during the shadow window.
