---
name: caching-strategies
description: Caching strategies for CryptoDuels — two-layer architecture: frontend TanStack Query (on-chain reads, RNS) and worker ioredis/Redis (player session, idempotency, balance cache). Cache-aside, TTL strategies, event-driven invalidation (blockchain events → cache clear), cache stampede prevention (singleflight), stale-while-revalidate, Redis Pub/Sub multi-instance broadcast, and decision tree for what to cache vs query on-chain. Triggers on cache, Redis, TTL, ioredis, cache-aside, invalidation, stale, pipeline, player balance, game config, cache stampede, TanStack Query, staleTime. Trigger: cuando se implementa caching o se optimizan queries repetitivas
disable_model_invocation: false
allowed_tools:
  - Read Edit Write Glob Grep Bash
---

