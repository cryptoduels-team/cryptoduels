# Backend Worker — Node.js WebSocket Service

## Conventions

- Auth SIWE (EIP-4361). Mutex por jugador para operaciones criticas.
- Nonce queue para operator transactions. Reconstruir estado de duelos al arrancar.
- WS + HTTP en el mismo `process.env.PORT`. Heartbeat ping/pong cada 30s.
- Graceful shutdown: `drainingSeconds = 30` para conexiones activas.
- Upload validation: verificar por content signature (magic bytes), NEVER por extension de archivo.
- Log critico obligatorio para: deposits, withdrawals, duel creation/resolution, operator tx, fee collection. Formato structured (JSON) con `action`, `playerId`, `amount`, `txHash`, `timestamp`.
- Tests con Vitest 4.1+ (`vitest --pool=forks`).

## RPC Limits

- HTTP: 100/s, 140k/dia. WS: 10/s, 100 subs/dia. Produccion = provider dedicado.
- WS requiere API key — `X-API-Key` header.

## Skills — Backend

| Accion | Skill | Trigger |
|--------|-------|---------|
| Chess cheating detection and prevention | `chess-anti-cheat` | engine detection, timing analysis, Stockfish |
| Implementing per-player mutex or locks | `concurrency-patterns` | mutex, lock, race condition, concurrent |
| Structuring worker services with dependency injection | `dependency-injection-node` | DI, composition root, constructor injection |
| Implementing worker startup and state recovery | `duel-state-recovery` | worker restart, state recovery, checkpoint, replay |
| Designing internal event flow in the worker | `event-driven-architecture` | event bus, domain events, CQRS, pub/sub |
| Implementing or modifying matchmaking queue logic | `matchmaking-engine` | matchmaking, queue, pairing, join-queue |
| Subscribing to contract events on Ronin | `on-chain-event-listener` | event listener, watchContractEvent, getLogs |
| Implementing operator transaction sending | `operator-wallet-management` | operator, nonce, gas, sendTransaction, walletClient |
| Working with Redis data structures | `redis-patterns` | Redis, ioredis, sorted set, pub/sub, pipeline |
| Implementing circuit breaker for RPC calls | `worker-resilience` | circuit breaker, graceful shutdown, health check |
| Implementing multi-step duel creation flow | `saga-orchestration` | saga, orchestration, compensation, multi-step |
| Implementing SIWE authentication flow | `siwe-authentication` | SIWE, EIP-4361, sign-in, nonce, JWT, session |
| Writing or debugging worker tests with Vitest | `vitest-worker-testing` | vitest, test.ts, viem mock, ws mock, fake timers |
| configurar servidor WebSocket | `ws-protocol` | WebSocket, ws, SIWE auth, heartbeat, matchmaking |
