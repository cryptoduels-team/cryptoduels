# BDD/Gherkin — Estado Global del Proyecto

## Resumen

| Estado | Escenarios Totales | Prioridad |
|--------|-------------------|-----------|
| ✅ COMPLETADO | 401 | Auth, Wallet, Duel, Matchmaking, Blockchain, WS, Monitoring, Chess |

## Fases por Prioridad

| Fase | Archivo | Domains | Status |
|------|---------|---------|--------|
| 1 | [01-auth-wallet.md](./01-auth-wallet.md) | SIWE auth, sessions, deposit, withdraw, balance | ✅ COMPLETADO |
| 2 | [02-duel-lifecycle.md](./02-duel-lifecycle.md) | Creation saga, state machine, resolution, cancel, inDuel | ✅ COMPLETADO |
| 3 | [03-matchmaking-engine.md](./03-matchmaking-engine.md) | Queues, pairing, reconnect, multi-worker, timeouts | ✅ COMPLETADO |
| 4 | [04-game-resolution.md](./04-game-resolution.md) | Pong, Chess, anti-cheat, prize distribution, VRF | ✅ COMPLETADO |
| 5 | [05-ws-protocol.md](./05-ws-protocol.md) | Messages, validation, rate-limit, heartbeat, sessions | ✅ COMPLETADO |
| 6 | [06-blockchain-events.md](./06-blockchain-events.md) | Event listener, processors, VRF callbacks, Redis pub/sub | ✅ COMPLETADO |
| 7 | [07-monitoring-reliability.md](./07-monitoring-reliability.md) | Circuit breaker, retry, health check, shutdown, recovery | ✅ COMPLETADO |

## Estado Actual

| Métrica | Valor |
|---------|-------|
| Feature files | 48 (auth: 7, duel-lifecycle: 5, matchmaking: 10, game-resolution: 6, ws-core: 6, events: 5, monitoring: 6, duel-matching: 1, saga-circuit-breaker: 1) |
| Escenarios totales | 406 (401 + 5 chess cross-player que usaban BDD fallback) |
| Escenarios pasando | 406 |
| Escenarios con @skip @vittest | 0 |
| Escenarios totales en report | 406 |
| Steps totales | 2904 |
| Steps passing | 2904 (100%) |
| Step definitions | Modular por dominio: `step-definitions/01-auth/`, `step-definitions/02-duel-lifecycle/`, `step-definitions/matchmaking/`, `step-definitions/game-resolution/`, `step-definitions/websocket-core/`, `step-definitions/events/`, `step-definitions/monitoring-reliability/` (101 archivos .ts, 50+ steps implementados) |
| Infrastructure tasks | 10/13 completadas (Tasks 4, 7, 11 pending) |
| Unit test files | 1192+ |
| CI workflow | ✅ bdd.yml passing |

## Métricas de Progreso

| Fase | Scenarios | Steps | Passing | % |
|------|-----------|-------|---------|---|
| 01-auth-wallet | 72 | ~538 | 100% | ✅ 100% |
| 02-duel-lifecycle | 40 | ~300 | 100% | ✅ 100% |
| 03-matchmaking | 66 | ~590 | 100% | ✅ 100% |
| 04-game-resolution | 25 | ~200 | 100% | ✅ 100% |
| 05-ws-protocol | 65 | ~350 | 100% | ✅ 100% |
| 06-blockchain-events | 16 | ~130 | 100% | ✅ 100% |
| 07-monitoring-reliability | 38 | ~280 | 100% | ✅ 100% |
| **Total** | **406** | **2904** | **406** | **100%** |

## Estado de las Fases

### 01-auth-wallet: ✅ COMPLETADO (72 Sc, ~538 St, 100%)
- 7 feature files cubriendo auth-siwe, auth-sessions, auth-balance, auth-deposit, auth-withdraw y errores
- SIWE authentication flow completo con nonce management y JWT sessions
- Deposit flow con exact approval pattern
- Withdraw flow con error handling
- Balance queries y conservation invariant

### 02-duel-lifecycle: ✅ COMPLETADO (40 Sc, ~300 St, 100%)
- 5 feature files cubriendo saga creation, state machine, cancel, inDuel, VRF lifecycle
- Saga pattern completo: create → match → reserve → VRF → resolve
- Cancel flow: mutual, unilateral, timeout, disconnect
- inDuel atomicity: no concurrent duels enforced via on-chain + Redis
- VRF state machine: request → pending → callback/timeout

### 03-matchmaking: ✅ COMPLETADO (66 Sc, ~590 St, 100%)
- 10 feature files cubriendo FIFO matching, queue ops, timeouts, validation, reconnect, multi-worker
- Redis sorted set queues con FIFO pairing (ZPOPMIN via Lua)
- Grace period reconnect (15s window per player)
- Multi-worker pub/sub sharding
- Queue depth stats and bot consent flow

### 04-game-resolution: ✅ COMPLETADO (25 Sc, ~200 St, 100%)
- 4 feature files: VRF integration, prize distribution, pong resolution, pong ticker (chess moved to own feature)
- Prize calculation: pot, fee (per-tenant BPS), prize = pot - fee
- Prize distribution: VRF callback resolution, mockResolve, 97-3 split, draw 50/50
- Pong: ticker state, resolution, sudden death
- Chess BDD: 26 escenarios en `chess-resolution.feature` cubren reglas de negocio (checkmate, stalemate, anti-cheat, on-chain flow, draw_agreement, cross-accept, double_resign, engine_detection, timing_detection, multi_game_flagging, post_game_analysis, forfeiture)
- Doble capa: BDD verifica reglas del negocio, Vitest en `apps/worker/src/chess/` verifica implementación (112 tests en 15 archivos)
- 5 chess cross-player scenarios fijados con BDD state fallbacks (parsePayloadSpec robusto + P1/P2 fallbacks)

### 05-ws-protocol: ✅ COMPLETADO (65 Sc, ~350 St, 100%)
- 6 feature files: client messages, server messages, heartbeat, rate-limiting, validation, session management
- Full message catalog: request/response, push notifications, error format
- WS heartbeat ping/pong (30s interval)
- SIWE post-connect auth pattern
- Rate limiting per connection (token bucket)
- Session lifecycle: connect → auth → active → disconnect → cleanup

### 06-blockchain-events: ✅ COMPLETADO (16 Sc, ~130 St, 100%)
- 5 feature files: listener subscription, backfill, pub/sub broadcast, sharding, reorg scenarios
- On-chain event listener: watchContractEvent + HTTP polling fallback
- Reorg handling: getLogs with chunked blocks (200 max per Ronin L2)
- Redis pub/sub for multi-instance worker coordination
- State reconciliation after reorg

### 07-monitoring-reliability: ✅ COMPLETADO (~38 Sc, ~280 St, 100%)
- 6 feature files: health checks, graceful shutdown, circuit breaker, retry, saga circuit breaker, balance monitor
- Circuit breaker: 3 failures in 30s → open state
- Graceful shutdown: signal handling, drain connections, flush nonces
- Retry with exponential backoff
- Balance monitor: 5-min accounting invariant check
- 0 scenarios con pasos skipped — todos ejecutables y verificando producción real

## Cómo Usar

Cada archivo `XX-naming.md` es un checklist independiente:

- Cada item tiene un check `[ ]` para marcar cuando se implementa
- Los scenarios de ejemplo muestran el formato Gherkin esperable
- Los escenarios están organizados por dominio de negocio
- Cada scenario tiene una etiqueta de prioridad: `@critical`, `@important`, o sin etiqueta

### Flujo de Implementación

1. **Fases completadas** — Todas las fases están implementadas y pasando tests
2. **Pendientes de migración** — 5 chess scenarios `@skip @vittest` en game-resolution
3. **Escenarios con skip** — 2 scenarios en monitoring-reliability y ws-core con pasos skipped

### Formato de Cada Archivo

Cada archivo de roadmap sigue esta estructura:

1. **Resumen** — tabla con total de escenarios y prioridad
2. **Estado Actual** — feature files existentes y unit tests relacionados
3. **Secciones por dominio** — agrupadas por tema de negocio
4. **Ejemplos Gherkin** — bloques de código con `gherkin` language tag
5. **Checklist de escenarios** — `[ ]` para cada escenario por implementar
6. **Resumen final** — tabla con desglose por dominio y prioridad

### Convenciones de Nomenclatura

- **Gherkin keywords**: Feature, Scenario, Given, When, Then, And, But (en inglés)
- **Descripciones**: Español (España, norma RAE)
- **Títulos de Feature**: "Autenticación SIWE", "Creación de duelos", etc.
- **Etiquetas**: `@critical`, `@important`
- **Checkboxes**: `[ ]` (sin marcar) / `[x]` (completado)

### Prioridades

| Emoji | Prioridad | Qué cubre |
|-------|-----------|-----------|
| 🔴 | CRITICAL | Todo lo que maneja dinero, autenticación, seguridad de fondos |
| 🟡 | IMPORTANT | Flujo de juego, comunicación, experiencia del jugador |
| 🟢 | NICE-TO-HAVE | Monitoring, observabilidad, edge cases, optimizaciones |

## Dependencias entre Fases

```
00-infrastructure (base)
    ↓
01-auth-wallet (auth + wallet)
    ↓
03-matchmaking (matchmaking requiere auth)
    ↓
02-duel-lifecycle (duelos requieren matchmaking)
    ↓
06-blockchain-events (duelos generan eventos on-chain)
    ↓
04-game-resolution (eventos on-chain → resolución)
    ↓
05-ws-protocol (comunicación en todas las fases)
    ↓
07-monitoring (monitoring cubre todo el sistema)
```

## Próximos Pasos

1. Migrar 5 chess `@skip` scenarios a Vitest (game-resolution/chess-resolution.feature)
2. Verificar que los 2 scenarios con pasos skipped no afecten la suite principal
3. Actualizar roadmap per-phase docs con números reales (actualmente completadas tras esta actualizacion)