---
name: matchmaking-engine
description: Matchmaking engine for CryptoDuels P2P duels. Per-gameType+tier queues backed by Redis sorted sets, FIFO fair pairing, atomic pair extraction via Lua, per-player mutex (SETNX), disconnect grace period and reconnect restoration, max-wait timeouts per tier, double-match prevention with MULTI/EXEC and on-chain inDuel check, operator createDuel transition with rollback, and queue depth / wait-time monitoring. Redis pub/sub cross-worker notifications, SLO congestion detection, fail-closed Redis degradation. ioredis v6 RESP3, GCRA rate limiting, sharded pub/sub for multi-worker. p-limit v7.3 options. Triggers on matchmaking, queue, pairing, duel creation, join-queue, leave-queue, tier queue, ZADD, ZPOPMIN, GCRA, rate-limit, ioredis multi-worker, pub/sub, congestion, fail-closed, Redis outage. Trigger: cuando se implementa o modifica el motor de matchmaking o colas de duelos
disable_model_invocation: false
allowed_tools:
  - Read Edit Write Glob Grep Bash
---

