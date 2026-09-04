# Design: Effect-TS F3 — Operator Wallet Resilience

## Technical Approach

In-place wiring: 7 pure Effect functions in `effect-operator-resilience.ts` (seam) + 4 class hardening passes. Pattern follows F2 (`effect-listener-resilience.ts` + `listener.ts`). All Effect 4.0.0-rc.112 gotchas from Engram #4852 are law. No API signature changes; blast radius = 1 caller per class.

## Architecture Decisions

### D1: Schedule de retry — exponential backoff con jitter

**Choice**: `Schedule.recurs(maxRetries).pipe(Schedule.addDelay(meta => Effect.succeed(Duration.millis(Math.min(baseDelayMs * 2 ** meta.attempt, maxDelayMs) * (0.5 + Math.random() * 0.5)))))` — exact F2 pattern from `effect-listener-resilience.ts:80-88`.

**Alternatives**: `Schedule.exponential` + `Schedule.upTo` (used in `effect-rpc-layer.ts:106-108`) — rejected because F2 validated the `recurs + addDelay` pattern with property tests; operator wallet uses same approach for consistency.

**Jitter**: Applied inline as `(0.5 + Math.random() * 0.5)` inside `addDelay` — matches F2 exactly. `infra/jitter.ts` `withJitter` only adds positive random offset (for TTL), not bidirectional jitter needed for backoff. Reuse `withJitter` for VolumeCap Lua TTL only.

**Property test A8**: Schedule must be defined and `pipe`-able for arbitrary params. `recurs(n)` guarantees bounded iteration; `addDelay(Metadata.attempt)` returns `Effect<Duration>` per #4852. `map` on schedule does NOT affect delays — do not use it.

### D2: withOperatorTimeout — per-attempt, not global

**Choice**: `Effect.timeout(Duration.millis(timeoutMs))` → catch `TimeoutError._tag` → map to `OperatorTimeoutError({ method, timeoutMs, attempts: 0 })`. Exact F2 pattern from `effect-listener-resilience.ts:93-114`.

**Alternatives**: Global timeout wrapping entire retry pipeline — rejected because per-attempt timeout is more useful for operator writes (each RPC call has its own network budget; a slow `eth_call` should not consume the retry budget).

**Composition**: `withOperatorTimeout` is applied per-attempt inside `sendOperatorTransaction` via `Effect.retry` — the schedule re-delays between attempts, timeout fires within each attempt.

### D3: simulatePreSend — pure seam, caller builds simulation Effect

**Choice**: Signature `simulatePreSend<T>(simulateEffect: Effect<T, unknown>, sendEffect: (result: T) => Effect<1x{string}, unknown>, method, contractAddress)`. On simulation failure: extract error via `Cause.squash`, check for `execution reverted` / `ContractFunctionExecutionError`, map to `OperatorSimulationError({ method, revertData, contractAddress })`. On success: pipe simulation result into `sendEffect`.

**Wiring** (in `clients.ts`): caller constructs `simulationEffect = Effect.tryPromise({ try: () => publicClient.call({ to: cfg.vaultAddress, abi: vaultAbi, functionName, args }), catch: e => e })` with the Vault ABI from `abi.ts`. The seam is pure — no I/O.

### D4: Clasificadores de error — reglas exactas

**`isDeterministicRevert(error)`** returns `true` when:
- `error.message` includes `execution reverted` OR `call revert exception` OR `insufficient funds`
- OR `error.name === 'ContractFunctionExecutionError'` (viem typed error)

**`isTransientOperatorError(error)`** returns `true` when ALL of:
- `isDeterministicRevert(error) === false` (deterministic beats transient — conservative)
- AND `error.message` matches: `ECONNRESET` | `ETIMEDOUT` | `ECONNREFUSED` | `rate limit` | `nonce too low` | `replacement underpriced` | `-32005` | `-32009` | `timeout` | `socket hang up`

**Unknown errors**: NOT transient (conservative — fail-fast rather than retry blind).

### D5: NonceQueue.sync() wiring

**Choice**: Wrap `this.publicClient.getTransactionCount(...)` in `Effect.tryPromise` + `buildOperatorRetrySchedule(3, 500, 10_000)` + `Effect.timeout(Duration.millis(15_000))`. Run via `Effect.runPromise(...)`. Signature stays `async sync(): Promise<void>`.

**Fail-closed (D2 grill)**: On retry exhaustion or timeout, error propagates → caller (saga or startup) handles. `isAccepting` unchanged by sync failure.

**P3 fix**: Replace `.catch(() => {})` at L141 and L149 with:
```ts
.catch((err) => {
  logger.error('nonce:sync_retry_failed', { id: item.id, error: String(err) });
})
```
Pattern: structured JSON with `action` + `id` + `error` per `logger.ts` conventions.

### D6: VolumeCap Lua script + E3 fallback

**Lua script**:
```lua
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return c
```

**TTL with jitter**: Applied by caller before passing to `eval` — `withJitter(TTL_SECONDS)` from `infra/jitter.ts` → passed as `ARGV[1]`. Jitter lives outside the script (TTL is a parameter, not hardcoded).

**Redis-down (E3 fallback)**: When `eval` throws → fall back to local `Map<string, number>` counter with in-memory TTL via `setTimeout`. Fallback map lives as a private field in `VolumeCap` class — created lazily on first Redis failure. The mock-redis-store `eval` default returns `null`; tests override via `mockImplementation`.

**Mock integration**: `mock-redis-store.ts` already has `eval: vi.fn(...)` returning `null`. Tests override with `mockImplementation` that simulates atomic INCR+EXPIRE (volume-cap.resilience.test.ts E2.3 pattern). No changes to mock-redis-store needed.

### D7: BalanceMonitor wiring

**Choice**: Wrap `this.publicClient.getBalance(...)` in `Effect.tryPromise` + `buildOperatorRetrySchedule(3, 500, 10_000)` + `Effect.timeout(Duration.millis(5_000))`. Run via `Effect.runPromiseExit(...)`. On `Failure` → return status with `operatorRon: 0n` (current behavior preserved). Class API unchanged — `check()` returns `Promise<BalanceStatus>`.

**Poll loop survival**: `check()` never throws — always returns `BalanceStatus`. `start()` uses `void this.check()` fire-and-forget; errors caught inside `check()`.

### D8: clients.sendOperatorTransaction composition

**Choice**: Remove `throw new Error('NotYetImplemented')` stub. Wire:
```ts
export function sendOperatorTransaction(sendEffect, method) {
  return sendOperatorTransactionFromSeam(sendEffect, method);
}
```
Type: `(sendEffect: Effect<0x${string}, unknown>, method: string) => Effect<0x${string}, OperatorTransientRpcError | OperatorDeterministicRevertError | OperatorTimeoutError | unknown>`.

The seam's `sendOperatorTransaction` composes: `Effect.retry(schedule, while: isTransientOperatorError)` + `catchCause` (deterministic → `OperatorDeterministicRevertError`, transient → `OperatorTransientRpcError` after max retries) + `withOperatorTimeout` (per-attempt).

### D9: Pre-existing GREEN — structured logging

**nonce-queue.ts L141**: Replace `await this.sync().catch(() => {})` with:
```ts
await this.sync().catch((err) =>
  logger.error('nonce:sync_retry_failed', { id: item.id, error: String(err) })
);
```

**nonce-queue.ts L149**: Replace `await this.sync().catch(() => {})` with:
```ts
await this.sync().catch((err) =>
  logger.error('nonce:sync_after_nonce_error_failed', { id: item.id, error: String(err) })
);
```

### D10: GGA size budget — file size projections

| File | Current | Projected GREEN | Over 400? | Action |
|------|---------|----------------|-----------|--------|
| `effect-operator-resilience.ts` | 152 | ~210 | No | — |
| `clients.ts` | 158 | ~170 | No | — |
| `balance-monitor.ts` | 150 | ~180 | No | — |
| `nonce-queue.ts` | 203 | ~240 | No | — |
| `volume-cap.ts` | 85 | ~120 | No | — |

All files under 400. No splits needed. If `effect-operator-resilience.ts` were to exceed 400, extract classifiers to `operator-errors.ts` — but ponytail: not until it happens.

## Data Flow

```
caller (saga/saga-orchestration)
  │
  ├─► clients.ts sendOperatorTransaction(sendEffect, method)
  │     │
  │     └─► effect-operator-resilience.ts sendOperatorTransaction
  │           │
  │           ├─► Effect.retry(schedule, while: isTransientOperatorError)
  │           │     └─► sendEffect (walletClient.sendTransaction)
  │           ├─► catchCause → OperatorDeterministicRevertError | OperatorTransientRpcError
  │           └─► withOperatorTimeout → OperatorTimeoutError
  │
  ├─► NonceQueue.sync()
  │     └─► Effect.tryPromise(getTransactionCount) + retry + timeout
  │
  ├─► OperatorBalanceMonitor.check()
  │     └─► Effect.tryPromise(getBalance) + retry + timeout → BalanceStatus
  │
  └─► VolumeCap.checkAndIncrement()
        └─► redis.eval(LUA_SCRIPT, 1, key, withJitter(ttl)) → fallback: in-memory Map
```

## File Changes

| File | Action | Lines est. |
|------|--------|-----------|
| `apps/worker/src/operator/effect-operator-resilience.ts` | Implement 7 stubs | ~210 net |
| `apps/worker/src/operator/clients.ts` | Wire `sendOperatorTransaction` to seam | ~170 net |
| `apps/worker/src/operator/balance-monitor.ts` | Wrap `getBalance` with Effect retry+timeout | ~180 net |
| `apps/worker/src/operator/nonce-queue.ts` | Add Effect retry to `sync()`, fix 2 swallows (P3) | ~240 net |
| `apps/worker/src/operator/volume-cap.ts` | Replace `incr()+expire()` with atomic `eval(LuaScript)` | ~120 net |

## Testing Strategy

| Layer | What to Test | Approach |
|-------|-------------|----------|
| Unit (seam) | 18 tests: A1-A8 (sim, retry, timeout, gas, classify, property) | `vi.useFakeTimers()` + `advanceTimersByTimeAsync()` + fast-check |
| Unit (wiring) | 16 tests: B1-B2, C1-C2, D1-D3, E1-E3 | Mock viem clients + mock-redis-store eval override |
| Integration | Pre-existing operator tests must pass unchanged | `pnpm --filter worker test` |
| Quality | tsc 0, mutation ≥80%, anti-pattern grep 0 | CI pipeline |

## RED Test Amendment

**NOTE**: Several RED tests (D1, D2, D3) assert the *current broken behavior* (e.g., `toHaveBeenCalledTimes(1)` when GREEN requires 4). These assertions will fail in GREEN — that is the expected RED→GREEN transition. The test signatures and mock patterns are pinned; only the assertion values change. No test file rewrites needed; the tests are correct as written — they document what GREEN must do via their comments, and the assertion failures guide the implementor.

## Threat Matrix

N/A — no routing, shell, subprocess, VCS/PR automation, executable-file classification, or process-integration boundary.

## Migration / Rollout

No migration required. In-place wiring with same public APIs. Feature flag not needed — seam is internal.

## Open Questions

- None. All 10 decisions resolved by F2 pattern, spec requirements, and Engram constraints.
