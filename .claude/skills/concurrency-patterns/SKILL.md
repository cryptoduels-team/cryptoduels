---
name: concurrency-patterns
description: Concurrency patterns for CryptoDuels Node.js backend worker. Per-player mutex with Redis SETNX+TTL, distributed locks (Redlock), matchmaking race condition prevention, bounded parallelism (p-limit), async-mutex for in-process locking, atomic Redis operations (Lua scripts), concurrent WebSocket message ordering, inDuel on-chain lock pattern, pessimistic vs optimistic locking strategies, fencing tokens, serialized nonce queue for operator wallet, in-flight request dedupe, debounce for balance refresh, VRF callback status double-check, await using / Symbol.asyncDispose for deterministic mutex release. Triggers on mutex, lock, race condition, concurrent, parallel, SETNX, Redlock, p-limit, async-mutex, matchmaking, double-join, bounded concurrency, atomic, Lua script, pessimistic, optimistic, nonce, vrf, debounce, dedupe, using, Symbol.dispose, Symbol.asyncDispose. Trigger: cuando se manejan operaciones concurrentes o se previenen race conditions
disable_model_invocation: false
allowed_tools:
  - Read Edit Write Glob Grep Bash
---

