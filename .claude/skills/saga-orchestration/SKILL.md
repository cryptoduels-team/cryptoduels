---
name: saga-orchestration
description: >-
  Saga orchestration pattern for CryptoDuels multi-step duel flows.
  Orchestrator-based sagas for match→createDuel→VRF→resolve→payout,
  compensation actions (cancel duel, return escrow), timeout handling
  for unresponsive VRF, saga state persistence for crash recovery,
  orchestrator vs choreography decision, and step-by-step rollback.
  Triggers on saga, orchestration, compensation, rollback, multi-step,
  distributed transaction, duel flow, timeout, recovery, step.
trigger: "cuando se implementan flujos multi-paso con compensación"
scope: backend
auto_invoke:
  - "Implementing multi-step duel creation flow"
  - "Handling VRF timeout with compensation"
  - "Designing rollback for failed transactions"
  - "Persisting saga state for crash recovery"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/saga*"
    - "**/orchestrator*"
    - "**/duel-flow*"
    - "**/compensation*"
  priority: 75
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/saga-examples.md` — load only when implementing the duel saga orchestrator, compensation actions, or state persistence
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-04-01. Patrones saga vigentes. Node.js 24: `AbortSignal` mas rapido (util para timeouts de saga). viem 2.x estable.

# Saga Orchestration — CryptoDuels

## 1. The Duel Saga

A duel in CryptoDuels is a multi-step distributed process. Each step has a forward action and a compensation (rollback) action.

```
matchPlayers → lockPlayers → createDuel(tx) → waitVRF → resolveDuel → unlockPlayers → notifyResult
     ↓ fail        ↓ fail         ↓ fail          ↓ timeout    ↓ fail
   (no-op)    unlockPlayers    cancelDuel       cancelDuel   manualResolve
                               + unlock          + unlock      + unlock
```

- Steps to the **left of waitVRF** are compensable (can be undone).
- **waitVRF** is the pivot — once VRF is requested, compensation requires an on-chain cancel.
- Steps to the **right of resolveDuel** are retryable but not compensable (notifications are best-effort).

---

## 2. Orchestrator vs Choreography

CryptoDuels uses **orchestrator** (central saga coordinator).

| Factor            | Orchestration (chosen)                      | Choreography                        |
|-------------------|---------------------------------------------|-------------------------------------|
| Control flow      | Centralized in one place                    | Distributed across event handlers   |
| Debuggability     | Easy — single place to trace                | Hard — must trace event chains      |
| Step ordering     | Explicit, enforced by orchestrator          | Implicit, depends on event ordering |
| Timeout handling  | Orchestrator owns timeout logic             | Each service handles its own        |
| Crash recovery    | Single state store to scan on restart       | State scattered across services     |
| Coupling          | Orchestrator knows all steps                | Services react to events            |
| Best for          | Single-process worker, complex ordering     | Microservices, high throughput      |

**Why orchestrator for CryptoDuels:** Single worker process, strict step ordering (VRF must come after on-chain create), easier to reason about during incidents, one Redis state store to inspect.

---

## 3. Saga Step Definition

Every step implements this interface:

```typescript
interface SagaStep<TContext> {
  name: string;
  execute(ctx: TContext): Promise<void>;
  compensate(ctx: TContext): Promise<void>;
}
```

| Property     | Purpose                                           |
|--------------|---------------------------------------------------|
| `name`       | Identifier for logging and state persistence      |
| `execute`    | Forward action — must be idempotent               |
| `compensate` | Rollback action — must be idempotent              |

Both `execute` and `compensate` must be **idempotent** — safe to call multiple times with the same outcome. Check on-chain state before executing (a previous crashed attempt may have already completed the step).

---

## 4. CryptoDuels Duel Saga Steps

| # | Step             | Execute                                      | Compensate                                    |
|---|------------------|----------------------------------------------|-----------------------------------------------|
| 1 | `lockPlayers`    | Acquire mutex for both players               | Release mutex for both players                |
| 2 | `createDuel`     | Operator sends `createDuel` tx on-chain      | Operator sends `cancelDuel` tx on-chain       |
| 3 | `waitVRF`        | Subscribe to VRF callback event              | Cancel duel on-chain (timeout path)           |
| 4 | `resolveDuel`    | Determine winner from VRF seed               | Manual intervention (should never fail)       |
| 5 | `notifyPlayers`  | Send result via WebSocket to both players    | None — best-effort, no compensation needed    |
| 6 | `unlockPlayers`  | Release mutex for both players               | None — final step, always runs                |

**Compensation order on failure at step N:** N−1 → N−2 → … → 1 (reverse).

---

## 5. Saga Orchestrator Implementation

```typescript
// Full implementation in references/saga-examples.md

class SagaOrchestrator<TContext> {
  constructor(
    private steps: SagaStep<TContext>[],
    private store: SagaStateStore,
  ) {}

  async execute(sagaId: string, ctx: TContext): Promise<void> {
    const completed: number[] = [];
    for (let i = 0; i < this.steps.length; i++) {
      await this.store.save(sagaId, { step: i, status: 'running' });
      try {
        await this.steps[i].execute(ctx);
        completed.push(i);
      } catch (err) {
        await this.compensate(completed, ctx, sagaId);
        throw err;
      }
    }
    await this.store.save(sagaId, { status: 'completed' });
  }

  private async compensate(
    completed: number[],
    ctx: TContext,
    sagaId: string,
  ): Promise<void> {
    await this.store.save(sagaId, { status: 'compensating' });
    for (const i of [...completed].reverse()) {
      await this.steps[i].compensate(ctx).catch(/* log, alert */);
    }
    await this.store.save(sagaId, { status: 'compensated' });
  }
}
```

---

## 6. Timeout Handling (VRF)

The VRF callback may never arrive. The `waitVRF` step wraps the callback wait in a `Promise.race` against a timeout:

```typescript
// Inside waitVRF.execute()
const result = await Promise.race([
  vrfCallbackPromise(ctx.vrfRequestId),
  sleep(VRF_TIMEOUT_MS).then(() => { throw new VrfTimeoutError(); }),
]);
```

On `VrfTimeoutError`:
1. Compensation triggers `cancelDuel` on-chain (returns escrow to players).
2. Operator sends cancellation tx — players receive USDC back from Vault.
3. WS notification: `"duel cancelled — VRF did not respond in time"`.

**Recommended timeout:** 120 seconds for VRF (Ronin VRF is typically sub-30s in practice).

Distinguish error types before compensating:

| Error type           | Action                          |
|----------------------|---------------------------------|
| `VrfTimeoutError`    | Compensate (cancel on-chain)    |
| `TxRevertError`      | Compensate (step failed)        |
| Network/RPC timeout  | Retry with backoff (transient)  |
| `NonceTooLow`        | Retry with bumped nonce         |

---

## 7. Saga State Persistence (Redis)

Persist saga state after each step. On worker crash, scan pending sagas and resume or compensate.

**Key:** `saga:duel:{duelId}`
**Value (Redis Hash):**

```
status      running | compensating | completed | compensated | failed
currentStep 0..N
startedAt   ISO timestamp
context     JSON (duelId, player1, player2, entryAmount, vrfRequestId)
```

**Lifecycle:**
1. On saga start → `SET saga:duel:{id} {status: 'running', step: 0, startedAt}` with TTL 24h.
2. After each `execute` success → update `currentStep`.
3. On compensation start → update `status: 'compensating'`.
4. On completion → update `status: 'completed'` (TTL shrinks to 1h).
5. On worker restart → `SCAN saga:duel:*` for `status: running | compensating` → resume.

---

## 8. Error Classification

| Error                   | Trigger             | Recovery strategy               |
|-------------------------|---------------------|---------------------------------|
| `VrfTimeoutError`       | VRF never callbacks | Compensate — cancel on-chain    |
| `TxRevertError`         | Tx reverted on-chain| Compensate — step failed        |
| `DuelAlreadyExists`     | Idempotency check   | Skip `createDuel`, continue     |
| `PlayerAlreadyInDuel`   | `inDuel` mapping    | No compensation — saga rejected |
| `RpcNetworkError`       | HTTP/WS failure     | Retry × 3 with backoff          |
| `NonceTooLow`           | Nonce conflict      | Retry with bumped nonce         |
| `InsufficientBalance`   | USDC balance low    | Compensate — abort saga         |
| `OperatorError (other)` | Unexpected          | Compensate + alert              |

---

## 9. Saga + State Machine Integration

The duel status state machine (see `state-machine-patterns`) maps 1:1 to saga steps:

| Duel status (state machine) | Saga step       | Transition trigger              |
|-----------------------------|------------------|---------------------------------|
| `WAITING`                   | matchPlayers     | Both players matched            |
| `LOCKED`                    | lockPlayers      | Mutex acquired                  |
| `CREATING`                  | createDuel       | Tx submitted                    |
| `ACTIVE`                    | waitVRF          | Tx confirmed, VRF requested     |
| `RESOLVING`                 | resolveDuel      | VRF callback received           |
| `COMPLETED`                 | notifyPlayers    | Winner determined               |
| `CANCELLED`                 | (compensation)   | Any compensation path           |

---

## 10. Idempotent Saga Steps

Each step must be safe to retry. Before executing:

- `createDuel`: Query on-chain if duel already exists for this `duelId`. If yes, skip tx and mark step done.
- `cancelDuel` (compensation): Query duel status on-chain. If already `CANCELLED`, skip.
- `lockPlayers`: Mutex acquire is naturally idempotent per player ID.
- `resolveDuel`: Check duel status before resolving. If already `COMPLETED`, skip.

Cross-reference: `idempotency-patterns` for full idempotency checklist and deduplication strategies.

---

## 11. Anti-Patterns

| Anti-pattern                              | Problem                                                      |
|-------------------------------------------|--------------------------------------------------------------|
| No compensation defined for a step        | Saga cannot roll back — partial state left on failure        |
| Compensating a non-reversible action      | Sending USDC already withdrawn — compensation is impossible  |
| Saga without timeout on async waits       | VRF never arrives → saga hangs forever, player funds locked  |
| No state persistence                      | Worker crash → in-flight sagas lost, funds locked on-chain   |
| Compensating in wrong order               | Step 2 compensation depends on Step 1 state being intact     |
| Compensation that can itself fail silently| Failed compensation not logged/alerted → funds stuck         |
| Saga without idempotency checks           | Retry after crash creates duplicate on-chain duels           |
| Sharing saga state across concurrent runs | Two sagas for same player overlap → mutex not respected      |
| No correlation ID                         | Cannot trace multi-step flow in logs                         |
| Using saga for synchronous short flows    | Overhead not justified for sub-second operations             |
| Mutable context passed by reference       | Step mutations bleed into compensation context               |

---

## 12. Reference Map

| Skill / Pattern             | Relationship to Saga                                        |
|-----------------------------|-------------------------------------------------------------|
| `state-machine-patterns`    | Duel status transitions map to saga steps                   |
| `idempotency-patterns`      | Each saga step must be idempotent                           |
| `operator-wallet-management`| createDuel and cancelDuel use operator tx pipeline          |
| `concurrency-patterns`      | Player mutex (lockPlayers step)                             |
| `resilience-patterns`       | Retry with backoff for transient errors before compensating |

Full code examples: `references/saga-examples.md`
