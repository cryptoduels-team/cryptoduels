# Proposal: Effect-TS F2 — Event Listener Resilience

## Intent

Adopt Effect-TS for the on-chain event listener resilience layer as phase 2 of the F2-F5 roadmap (ADR 0009). The listener currently has hand-rolled reconnect logic with no backoff, no poll timeout, no circuit breaker, non-atomic checkpoint persistence, and O(n) array-based dedup. F2 replaces these with Effect primitives from a dedicated seam, fixing 6 pre-existing bugs (2 eliminated by the wiring itself). F2 ships as its own PR (grill D1).

## Scope

### In Scope
- Wire `listener.ts` to `effect-listener-resilience.ts` seam (7 delegation points: constructor CB/Ref init, WS resilientResubscribe, poll resilientPollCycle, replay timeout, checkpoint atomic, dedup Ref-based, reorg handleRemovedLogs)
- Extract helpers from `listener.ts` to stay under 400-line GGA cap (processLogs body → helper module or restructured orchestration)
- Fix all 6 pre-existing bugs: `as any` casts (#1), process.exit drainless (#2), fire-and-forget checkpoint (#3), sync throw in WS (#4), bridge cast (#5), WS no retry (#6)
- 35 RED tests → GREEN (seam API: buildReconnectSchedule, withTimeout, CB state machine, advanceCheckpointAtomic, deduplicateEvent, eventKey, handleRemovedLogs)
- ≥1 property test for reconnect schedule pipeline (fast-check)
- Bar v2 gates: tsc 0, suite exit 0 + 0 new skips, mutation ≥80%, Semgrep 0/0, pnpm audit 0, anti-patterns grep 0, DRY diff-scan clean

### Out of Scope
- F3 (operator wallet resilience + hardening)
- F4 (saga refactor + DELETE bridge files)
- F5 (structured logging integration over custom logger)
- Business semantics, Redis dedup, block sweeper, dry-run replay, reorg RPC reconciliation
- Contract event changes, ICheckpointStore interface changes

## Capabilities

### New Capabilities
- `listener-resilience`: Effect-based reconnect schedule, poll timeout, circuit breaker, and atomic checkpoint for the on-chain event listener

### Modified Capabilities
- None — this is pure resilience layer replacement; no spec-level behavior changes for existing capabilities

## Approach

**Pattern**: Plain functions + WeakMap + `Ref.makeUnsafe` (proven in F1 `effect-rpc-layer.ts`). No Layer/Service — YAGNI single consumer.

**Extraction strategy**: Extract `processLogs` orchestration into a helper module (e.g., `listener-orchestration.ts`) or restructure to delegate more to the seam. The seam handles resilience primitives; `listener.ts` only orchestrates. Design phase determines the exact split.

**Checkpoint tension resolution**: Ref is source of truth (atomic, synchronous). `ICheckpointStore.setLastProcessedBlock` becomes a non-blocking async side-effect after Ref advance — never the source of truth. This resolves the dual checkpoint tension from explore.

**Commit strategy** (grill D1): Single F2 PR. Work-unit ordering: (1) tests RED (already done), (2) seam implementation GREEN, (3) wiring to listener.ts, (4) bug fixes, (5) extraction for line cap, (6) final verification.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `apps/worker/src/events/listener.ts` | Modified | Wire 7 delegation points, extract helpers, fix 6 bugs, stay <400 lines |
| `apps/worker/src/events/effect-listener-resilience.ts` | Modified | Implement seam (stubs → real Effect functions) |
| `apps/worker/src/events/listener-orchestration.ts` | New | Extracted processLogs helpers (if needed for line cap) |
| `apps/worker/src/events/effect-listener-resilience.test.ts` | Modified | 35 RED → GREEN |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| listener.ts exceeds 400 lines after wiring | Medium | Extract helpers or restructure orchestration; design phase decides |
| Checkpoint Ref/ICheckpointStore divergence | Low | Ref is sole source of truth; persist is fire-and-forget side-effect |
| Effect.runSync in CB hot path perf | Low | F1 pattern proven; benchmark if needed during design |
| Mutation <80% on seam modules | Medium | Design phase must cover all branches; property tests help |

## Rollback Plan

Git revert of F2 PR. No data migration. No on-chain changes. Seam file is additive. listener.ts reverts to pre-wiring state. Existing 24/24 listener tests pass identically on revert.

## Dependencies

- F1 (effect-rpc-layer.ts) — proven pattern reference
- `effect@4.0.0-rc.112` exact pin (already installed, grill D5 confirmed)
- ADR 0009 (accepted, F2-F5 roadmap)

## Success Criteria

- [ ] tsc 0 errors
- [ ] Suite: 0 failures + 0 new skips (24/24 existing + 35 new GREEN)
- [ ] Mutation ≥80% on effect-listener-resilience.ts and listener.ts
- [ ] Semgrep 0/0 (explicit targets)
- [ ] pnpm audit exit 0
- [ ] Anti-patterns grep 0 (Promise.race timeouts, process.on SIGTERM→once, redis.disconnect→quit, fromBlock latest→checkpoint)
- [ ] DRY diff-scan clean (no clones in Engram)
- [ ] ≥1 property test GREEN for reconnect schedule
- [ ] listener.ts <400 lines
- [ ] 0 pre-existing bugs unfixed
