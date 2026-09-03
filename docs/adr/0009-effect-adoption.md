# ADR 0009: Adopt Effect-TS for Worker Infrastructure

## Status

Accepted with constraints

## Context

The worker backend has hand-rolled resilience primitives (`retry.ts`, `circuit-breaker.ts`)
that duplicate Effect-TS. The director chose Effect for multi-phase adoption (F2-F5).
F1 is the narrow first slice: RPC resilience only.

## Decision

Replace `resilient-rpc.ts` internals with Effect-based `effect-rpc-layer.ts`.
Keep `retry.ts` and `circuit-breaker.ts` as saga bridges (F4 migrates them).
Pin `effect@4.0.0-rc.112` (exact, no caret).
Plain functions + WeakMap (no Layer/Service). Ref-based CB state machine.

## Consequences

- Two CB implementations coexist temporarily (Effect-based in effect-rpc-layer.ts,
  hand-rolled in circuit-breaker.ts for saga)
- Two retry implementations coexist temporarily (Effect retry in effect-rpc-layer.ts,
  withRetry in retry.ts for saga)
- Both bridges migrate in F4 (saga refactor)
- Review date: when Effect 4.0 stable ships (Q3/Q4 2026)
- NEW capability: per-call timeoutMs (10_000 default, matching viem transport)
- Fund-adjacent proximity: effect-rpc-layer wraps PublicClient (reads only),
  not operator wallet (writes). Saga untouched.

### Bridge Files

Two files persist until F4:

| File | Consumer | Purpose |
|------|----------|---------|
| `circuit-breaker.ts` | `create-duel-saga.ts` | Saga CB (fund-adjacent) |
| `retry.ts` | `materialize-duel-from-receipt.ts:23`, `receipt-check.ts:13` | Saga retry with `withRetry`/`isTransientError` |

Both are tested by their own test suites (`circuit-breaker.test.ts`, `retry.test.ts`,
`retry.bdd.test.ts`, `retry.property.test.ts`) which remain untouched.

### F2-F5 Roadmap

| Phase | Scope | Bridge files |
|-------|-------|-------------|
| F1 | RPC resilience (effect-rpc-layer.ts) | circuit-breaker.ts, retry.ts |
| F2 | Event listener resilience | — |
| F3 | Operator wallet resilience | — |
| F4 | Saga refactor (migrate bridges) | Delete both bridges |
| F5 | Structured logging integration | — |

## Alternatives

- **Cockatiel**: rejected (single-purpose lib, not foundational runtime)
- **Keep hand-rolled**: rejected (doesn't fulfill directive)
- **Full Effect adoption**: rejected (violates F1 scope)
- **Delete retry.ts in F1**: rejected (saga imports it — fund-adjacent)

## Constraints

- Exact pin: `effect@4.0.0-rc.112` (no caret)
- Isolation: `effect-rpc-layer.ts` only (no fund-adjacent code)
- Review: Q3/Q4 2026 when 4.0 stable ships
