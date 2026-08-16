---
name: vitest-worker-testing
description: Vitest 4.1+ testing patterns for CryptoDuels Node.js backend worker. Covers vitest.config.ts with pool:forks for isolated processes, viem mocking (walletClient, publicClient, watchContractEvent, simulateContract), ws library mocking (Server, client, broadcast, close/error events), fake timers for heartbeat/queue/reconnect, BigInt assertions, duel state fixtures, async leak detection, error scenario testing, and Redis integration testing (ioredis-mock for unit tests, testcontainers for integration tests, matchmaking queue pairing, nonce management, rate limiting). Stryker mutation testing (diff-scoped, fixtures, vitest related, concurrency). fast-check property-based testing with vitest adapter (test.each, entityGraph). Triggers on vitest, test.ts, spec.ts, viem mock, ws mock, fake timers, pool:forks, BigInt assertions, duel fixture, heartbeat test, redis test, ioredis-mock, testcontainers, matchmaking test, nonce test, rate limit test, stryker, mutation testing, fast-check, property-based testing, test.each. Trigger: cuando se escriben o depuran tests del worker Node.js con Vitest
disable_model_invocation: false
allowed_tools:
  - Read
  - Edit
  - Write
  - Glob
  - Grep
  - Bash
---

