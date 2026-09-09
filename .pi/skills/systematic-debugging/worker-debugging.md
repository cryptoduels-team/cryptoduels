# Worker Debugging — CryptoDuels

Stack: Node.js 22, Vitest 4.1+, WebSocket (`ws`), Mutex (per-player), Nonce queue.

## 1. Structured Logs with correlationId

Every request through the worker should carry a `correlationId` that threads
across log lines. Without it, concurrent connections produce interleaved logs
that are impossible to follow.

```typescript
// At WS message entry point
const correlationId = crypto.randomUUID();
logger.info('ws:message', {
  correlationId,
  playerId,
  type: msg.type,
  timestamp: Date.now(),
});

// Pass it down into every sub-call
await processAction(msg, { correlationId, playerId });
```

When debugging: grep logs by `correlationId` to reconstruct the exact sequence
for one connection, filtering out all others.

Cross-ref: `logging-best-practices` skill for JSON log structure and log levels.

## 2. WS Connection Dropped Without Reason

`ws` fires `close` with a numeric code. Log it:

```typescript
ws.on('close', (code, reason) => {
  logger.warn('ws:close', {
    correlationId,
    playerId,
    code,
    reason: reason.toString(),
  });
});
```

Common codes in CryptoDuels:
| Code | Meaning | Likely cause |
|------|---------|--------------|
| 1000 | Normal closure | Client navigated away |
| 1001 | Going away | Server restart (graceful shutdown) |
| 1006 | Abnormal (no close frame) | Network drop or process crash |
| 1008 | Policy violation | Server sent close due to auth/validation |
| 1011 | Internal error | Unhandled exception in message handler |

For 1011: check the `error` event log right before `close`. Unhandled promise
rejections in message handlers will surface here if you have a top-level
`try/catch` wrapping the handler.

## 3. Race Condition — Mutex Misuse

CryptoDuels uses per-player mutexes for critical sections (balance ops, duel
entry). A race condition almost always means the mutex is either:

a) **Acquired but not released** — deadlock. Symptom: player action hangs
   indefinitely. Check for missing `finally` release or early return before
   `mutex.release()`.

b) **Not acquired at all** for a new code path** — concurrent ops corrupt state.
   Symptom: balance goes negative or duel entered twice.

Diagnostic for (a):
```typescript
// Add timeout to mutex acquire to detect deadlock
const release = await Promise.race([
  mutex.acquire(),
  new Promise<never>((_, rej) =>
    setTimeout(() => rej(new Error(`mutex timeout for player ${playerId}`)), 5000)
  ),
]);
```

Diagnostic for (b): add a counter assertion:
```typescript
let inFlight = 0;
// At start of critical section (before mutex.acquire)
inFlight++;
if (inFlight > 1) {
  logger.error('RACE: concurrent entry to critical section', { playerId, inFlight });
}
// At end
inFlight--;
```

## 4. Stale State After Restart

The worker reconstructs duel state from on-chain data at startup. Stale state
symptoms: worker believes a duel is `PENDING` but the contract shows `SETTLED`.

Diagnostic:
1. Log the full state snapshot after reconstruction (`logger.info('state:restored', snapshot)`)
2. Query the contract directly for the suspect duel ID and compare
3. Check if the last graceful shutdown wrote state before restart (shutdown
   race: state persisted at T=0, contract settled at T=1, crash at T=2 →
   state is behind)

Fix pattern: always re-query the contract for in-flight duels during reconstruction,
not just for duels in a terminal state.

## 5. In-Flight Dedupe Not Working

CryptoDuels uses in-flight deduplication to prevent duplicate tx submissions
for the same action. If a duplicate slips through:

1. Check the dedupe key — is it unique enough? `(playerId, action, nonce)` is
   more reliable than `(playerId, action)` alone.
2. Check TTL — if dedupe entries expire too fast, a slow network path can
   arrive after expiry and be treated as new.
3. Check async boundary — is the dedupe check and insertion atomic? A gap
   between check and insert (e.g. `await` in between) creates a TOCTOU race.

```typescript
// Correct: check + insert inside mutex or using a Map.set-then-check idiom
if (inFlight.has(key)) return; // Already processing
inFlight.set(key, true);       // Claim immediately — NO AWAIT between these two lines
try {
  await processAction(key);
} finally {
  inFlight.delete(key);
}
```

## 6. Deterministic Test Isolation with Vitest 4.1+

Worker tests use `--pool=forks` to ensure each test file runs in its own Node.js
process. This prevents shared module-level state from leaking between files.

```bash
# Run a single worker test file in isolation
pnpm vitest run apps/worker/src/path/to/file.test.ts --pool=forks

# Run with inspector for breakpoints (see SKILL.md Tooling section)
pnpm vitest --inspect-brk --no-file-parallelism apps/worker/src/path/to/file.test.ts
```

If a test passes alone but fails in suite: use the `find-polluter.sh` script
(in this skills directory) to bisect which file pollutes the module state.

Cross-ref: `vitest-worker-testing` skill for full WS test harness setup.

## 7. Idempotency Bypass

If an action that should be idempotent executes twice (e.g. a `withdraw` is
processed twice for the same tx), the bypass is almost always:

- The idempotency key is derived from mutable state (e.g. current timestamp
  rather than txHash)
- The key store (Redis/Map) was flushed during restart (non-persistent)
- The key TTL is shorter than the retry window

Diagnostic: log the full idempotency key at every check point. Compare the
key value across the two duplicate executions — if they differ, the key
derivation is wrong.
