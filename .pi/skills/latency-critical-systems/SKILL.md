---
name: latency-critical-systems
description: >
  Optimize and verify latency-sensitive systems — realtime game flows, market
  data, streaming agents, queues, and caches — by tracking p50/p95/p99 latency,
  freshness age, and queue depth, mapping hot paths, and running live readbacks.
  Trigger: when p95 latency, throughput, or data freshness matters, when
  optimizing duel hot paths, WS notification latency, matchmaking wait, or VRF
  callback time.
trigger: "latencia, hot path, p95, p99, throughput, freshness, realtime, queue depth, optimizar velocidad"
scope: backend
auto_invoke:
  - "optimizar latencia de duelo o notificacion WS"
  - "diagnosticar p95/p99 o queue depth"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# Latency Critical Systems

> Verificado: 2026-10-03 — Adapted from ECC v2.2.3 (`pi/core`, MIT, upstream `affaan-m/ECC` @ c05b2d6).

Use this skill when the user cares about realtime behavior, hot paths, streaming
freshness, or execution speed. Engineering-focused: it does not authorize live
trading, bypass of validation, or customer-impacting deploys.

## Split The Metrics

Do not collapse everything into "fast." Track separately (map to our SLIs in
`observability-sli-slo`):

- p50, p95, and p99 latency;
- throughput;
- freshness age (event → user-visible state);
- queue depth (matchmaking, operator tx nonce queue);
- cache hit rate (TanStack Query, worker Redis);
- provider/RPC response time (Ronin RPC failover);
- browser render time (INP, `core-web-vitals`);
- correctness under load;
- failure and retry behavior.

## Map The Hot Path

Write the path from player action to final visible state, then measure each
segment separately. CryptoDuels duel hot path:

```text
player action (client)
-> WebSocket (worker, SIWE session)
-> worker domain logic (matchmaking queue / duel state, Redis)
-> operator wallet tx (nonce queue, EIP-1559)
-> Ronin RPC + VRF callback (GameResolver)
-> DuelResolved event (on-chain listener)
-> worker WS notifyPlayers + outbox
-> client render (React 19 / Framer Motion result animation)
```

## Optimization Order

1. Remove unnecessary round trips (WS client, RPC, Redis pipelines).
2. Cache stable reads with freshness metadata (`caching-strategies`).
3. Batch small calls and writes (`redis-patterns` pipelines).
4. Move compute closer to the data or the user.
5. Split hot and cold paths (deposit/withdraw vs in-duel actions).
6. Apply backpressure before queues grow unbounded (`matchmaking-engine`,
   `ws-protocol` backpressure rules).
7. Use streaming only when it improves freshness or user experience.
8. Add canaries for stale data, degraded providers, and bad cache state
   (`resilience-patterns`, `monitoring-observability`).

## Verification

Use live readbacks when a deployed surface exists:

- WS round-trip timing (client action → notifyPlayers);
- RPC/provider freshness timestamps and block lag;
- matchmaking queue and operator nonce queue state;
- Redis cache state (stale keys, TTL correctness);
- browser verification for actual UI freshness (`qa-visual`, `core-web-vitals`);
- logs around retries and degraded mode (`logging-best-practices`).

For fund-adjacent paths (deposit, withdraw, duel resolution), also verify
accounting invariants, operator tx success rate, and kill-switch behavior
(`observability-sli-slo`, `incident-response`) before calling the path ready.

## Guardrails

- Do not optimize latency by dropping required validation (Zod boundaries,
  SIWE auth, `data-validation-patterns`).
- Do not hide stale data behind fast cache hits — never show unverified duel
  results as final (`game-result-verification` state machine).
- Do not claim millisecond behavior from client labels without measurement.
- Do not run live orders, destructive migrations, or customer-impacting deploys
  without an explicit approval gate (`deployment-strategies`).
- Keep secrets and private payloads out of logs and benchmark artifacts.

## Anti-Patterns

- Optimizing one segment (e.g., render) while the dominant cost is RPC or the
  operator nonce queue — always measure per segment first.
- Treating "fast in local dev" as evidence: production hot path includes
  Railway draining, Redis latency, and Ronin RPC variance.
- Collapsing p50/p95/p99 into an average — tail latency is where duels fail.
