---
name: saga-orchestration
description: Saga orchestration pattern for CryptoDuels multi-step flows. Covers four sagas: Deposit, Withdraw (observer), Duel create+match, Cancel (observer). Orchestrator-based sagas with compensation actions, NEVER-PAUSE rule for user-initiated on-chain flows, event-driven observer flows, idempotency by eventKey (txHash:logIndex), JSON structured logs for fund-moving steps, outbox pattern for Redis+WS delivery, DLQ/stuck-saga handling, saga state persistence in Redis, and durable execution decision. viem 2.55.13 patches (withRetry fix, expiring nonces fix), gas estimation Math.round. Zod 4.4.3 catch handling. ioredis v6 pub/sub behavior update. Triggers on saga, orchestration, compensation, rollback, multi-step, distributed transaction, duel flow, timeout, recovery, step, deposit, withdraw. Trigger: cuando se implementan flujos multi-paso con compensación
disable_model_invocation: false
allowed_tools:
  - Read Edit Write Glob Grep Bash
---

