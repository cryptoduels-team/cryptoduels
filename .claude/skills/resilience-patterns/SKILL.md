---
name: resilience-patterns
description: Resilience and lifecycle patterns for CryptoDuels Node.js backend worker. Circuit breaker for Ronin RPC (cockatiel or manual), bulkhead isolation, timeout with AbortController, retry with exponential backoff + jitter, RPC failover (multiple endpoints), graceful degradation strategies, health checks (liveness vs readiness), graceful shutdown (SIGTERM, drain WS connections, flush nonce queue, save event checkpoint), worker lifecycle management (startup order, initialization, draining), Railway drainingSeconds integration, and hard-exit watchdog. Triggers on circuit breaker, resilience, timeout, retry, backoff, fallback, failover, graceful shutdown, SIGTERM, SIGINT, health check, liveness, readiness, bulkhead, degrade, AbortController, drain, startup, initialization, lifecycle, draining, startup order, going away, railway restart, shutdown sequence, nonce flush, ws close, event listener cleanup, redis quit, matchmaking drain, process exit, signal handler. Trigger: cuando se implementa tolerancia a fallos, graceful shutdown, inicialización del worker, o drenado de conexiones
disable_model_invocation: false
allowed_tools:
  - Read Edit Write Glob Grep Bash
---

