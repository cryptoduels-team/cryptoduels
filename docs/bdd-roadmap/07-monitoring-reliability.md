# BDD/Gherkin — Monitoring, Observabilidad y Resiliencia

## Resumen

| Estado | Escenarios | Prioridad |
|--------|-----------|-----------|
| 🟢 NICE-TO-HAVE | ~30-40 | Circuit breaker, retry, health check, graceful shutdown, recovery |

## Estado Actual

- Feature files existentes: 0 en este dominio
- Unit tests existentes: cubren circuit breaker, retry, health checks, graceful shutdown
- Source: `apps/worker/src/health/`, `apps/worker/src/monitoring/`, `apps/worker/src/resilience/`

---

## 1. Circuit Breakers para RPC

### ✅ Circuit Breaker — Estados y Transiciones

- [ ] **Scenario: Circuit breaker abre después de 5 fallos consecutivos**

```gherkin
Feature: Circuit breaker para RPC

  As sistema backend
  Quiero detectar caídas de RPC y desconectar gracefully
  Para no sobrecargar con llamadas RPC fallidas

  @critical
  Scenario: Circuit breaker abre después de 5 fallos consecutivos
    Given el worker está intentando llamar a Ronin RPC
    And las últimas 5 llamadas RPC fallaron con timeout (504 Gateway Timeout)
    Then el circuit breaker se abre (open state)
    Y no se realizan más llamadas RPC durante 30 segundos (cooldown)
    Y se envía alerta al equipo { alert: "circuit-breaker-open", service: "rpc", failureCount: 5 }
    Y el worker entra en modo "degraded" (fallback a cache Redis)
    And se registra { event: "circuit-breaker", action: "opened", service: "rpc", consecutiveFailures: 5 }
```

- [ ] **Scenario: Circuit breaker en medio (half-open) — prueba de recuperación**

```gherkin
  @critical
  Scenario: Circuit breaker en estado half-open (prueba de recuperación)
    Given el circuit breaker está en estado open (abrió hace 25 segundos)
    When el cooldown de 30 segundos está por expirar (5s restantes)
    Then el circuit breaker transiciona a half-open (prueba de recuperación)
    Y se envía una llamada RPC de prueba (health check)
    Y si la llamada tiene éxito → transiciona a closed (recuperado)
    Y si falla → regresa a open (otro cooldown de 30s)
    And se registra { event: "circuit-breaker", action: "half-open-test", result: "success|failure" }
```

- [ ] **Scenario: Circuit breaker cerrado (recuperado) tras prueba exitosa**

```gherkin
  Scenario: Circuit breaker se cierra tras prueba exitosa (half-open → closed)
    Given el circuit breaker está en estado half-open
    When la llamada RPC de prueba tiene éxito (200 OK, response time < 500ms)
    Then el circuit breaker transiciona a closed (recuperado)
    Y las llamadas RPC normales se reactivan
    Y se envía alerta { alert: "circuit-breaker-closed", service: "rpc", recoveryTime: "30s" }
    And se registra { event: "circuit-breaker", action: "closed", service: "rpc", recoveryTime: "30s" }
```

- [ ] **Scenario: Circuit breaker con threshold configurable por servicio**

```gherkin
  Scenario: Threshold configurable por servicio (RPC = 5, Redis = 3)
    Given circuit-breaker config: { rpc: { failureThreshold: 5, cooldown: 30s }, redis: { failureThreshold: 3, cooldown: 15s } }
    When RPC falla 3 veces (menos de 5) → no abre
    And Redis falla 3 veces (igual a 3) → abre el circuit breaker de Redis
    Then el circuit breaker de RPC permanece closed (3 < 5)
    Y el circuit breaker de Redis se abre (3 >= 3)
    And se registra { event: "circuit-breaker", action: "opened", service: "redis", consecutiveFailures: 3 }
```

- [ ] **Scenario: Circuit breaker con métricas de monitoring (counters y histograms)**

```gherkin
  Scenario: Métricas de circuit breaker para monitoring (Prometheus/Grafana)
    Given el circuit breaker está en estado open
    When se consulta métrica circuit_breaker_state{service="rpc"} → 1 (open)
    And se consulta métrica circuit_breaker_failures_total{service="rpc"} → 5
    And se consulta métrica circuit_breaker_recovery_duration_seconds{service="rpc"} → 30
    Then Grafana muestra: circuit breaker open, 5 failures, 30s cooldown
    And se envía alerta a PagerDuty si open > 5 min
```

---

## 2. Retry con Backoff Exponencial

### ✅ Retry — Patrones de Reintento

- [ ] **Scenario: Retry con backoff exponencial y jitter (RPC call)**

```gherkin
Feature: Retry con backoff exponencial

  As sistema backend
  Quiero reintentar llamadas fallidas con backoff
  Para no sobrecargar servicios temporariamente inestables

  @critical
  Scenario: Retry RPC con backoff exponencial + jitter (3 intentos)
    Given el worker intenta llamar a Ronin RPC (getBalance)
    When la llamada falla con timeout (intent 1)
    Then el worker retry después de 1s + jitter (0.5s) = 1.5s (backoff exponencial)
    Y si falla de nuevo (intent 2) → retry después de 2s + jitter = 2.8s
    Y si falla de nuevo (intent 3) → retry después de 4s + jitter = 5.2s
    Y si el 4to intento tiene éxito → se registra { event: "retry", action: "success", service: "rpc", attempts: 4 }
    Y si los 4 intentos fallan → se marca como "permanent failure" (circuit breaker triggered)
```

- [ ] **Scenario: Retry con jitter decorrelado (decorrelated jitter — AWS pattern)**

```gherkin
  Scenario: Retry con decorrelated jitter (AWS pattern — evita thundering herd)
    Given el worker necesita retry 3 veces con baseDelay = 100ms, maxDelay = 5s
    When el primer retry: baseDelay * 3 = 300ms (decorrelated: 100 + random(0, 200))
    Y el segundo retry: primerDelay * 3 = 900ms (decorrelated: 300 + random(0, 600))
    Y el tercer retry: segundoDelay * 3 = 2700ms (decorrelated: 900 + random(0, 4500))
    Then cada retry tiene delay único (no sincronizado con otros workers)
    And se registra { event: "retry", action: "decorrelated-jitter", delays: ["300ms", "900ms", "2700ms"] }
```

- [ ] **Scenario: Retry con maxAttempts = 0 (sin retry — errores permanentes)**

```gherkin
  Scenario: Retry deshabilitado para errores permanentes (4xx HTTP)
    Given el worker recibe error HTTP 404 (Not Found) de la RPC
    When el worker aplica retry policy: { maxAttempts: 0, permanentErrors: [400, 401, 403, 404, 422] }
    Then el worker NO retry (404 es error permanente)
    Y se registra { event: "retry", action: "skipped", reason: "permanent-error", httpStatus: 404 }
```

- [ ] **Scenario: Retry solo para errores transitorios (5xx, timeout, network error)**

```gherkin
  Scenario: Retry solo para errores transitorios (5xx, timeout, network error)
    Given el worker recibe error HTTP 503 (Service Unavailable) de la RPC
    When el worker aplica retry policy: { maxAttempts: 3, retryableErrors: [500, 502, 503, 504, "TIMEOUT", "NETWORK_ERROR"] }
    Then el worker retry 3 veces con backoff exponencial
    Y si todos los retries fallan → se marca como "permanent failure"
    And se registra { event: "retry", action: "exhausted", service: "rpc", attempts: 4, error: "503" }
```

---

## 3. Health Checks del Sistema

### ✅ Health Check — Endpoint y Estado

- [ ] **Scenario: Health check GET /health retorna 200 OK**

```gherkin
Feature: Health checks del sistema

  As sistema de monitoring
  Quiero verificar el estado de salud del worker
  Para detectar problemas antes de que afecten a los jugadores

  @critical
  Scenario: Health check GET /health retorna 200 OK (todos los servicios OK)
    Given el worker está funcionando normalmente
    When el monitoring llama GET /health
    Then el servidor responde 200 OK con { status: "healthy", timestamp: "2026-07-30T10:00:00Z" }
    Y el response incluye checks detallados:
      - rpc: { status: "connected", latency: 50ms }
      - redis: { status: "connected", latency: 2ms }
      - ws: { status: "listening", port: 3000 }
      - blockchain: { status: "synced", blockNumber: 57300 }
    And se registra { event: "healthcheck", action: "check", status: "healthy" }
```

- [ ] **Scenario: Health check retorna 503 Service Unavailable (RPC caído)**

```gherkin
  Scenario: Health check retorna 503 (RPC caído)
    Given el circuit breaker de RPC está en estado open (abrió hace 10s)
    When el monitoring llama GET /health
    Then el servidor responde 503 Service Unavailable con { status: "unhealthy", timestamp: "2026-07-30T10:00:00Z" }
    Y el response incluye: { rpc: { status: "unhealthy", reason: "circuit-breaker-open" } }
    And se registra { event: "healthcheck", action: "check", status: "unhealthy", reason: "rpc-down" }
    And se envía alerta { alert: "healthcheck-failed", severity: "critical", service: "rpc" }
```

- [ ] **Scenario: Health check retorna 503 (Redis caído)**

```gherkin
  Scenario: Health check retorna 503 (Redis caído)
    Given la conexión a Redis está caída (timeout de 5s)
    When el monitoring llama GET /health
    Then el servidor responde 503 con { status: "unhealthy" }
    Y el response incluye: { redis: { status: "unhealthy", reason: "connection-timeout" } }
    And se envía alerta { alert: "healthcheck-failed", severity: "critical", service: "redis" }
```

- [ ] **Scenario: Readiness check (ready para recibir tráfico)**

```gherkin
  Scenario: Readiness check GET /ready (listo para recibir tráfico)
    Given el worker está iniciando y aún no se conectó a Redis
    When el monitoring llama GET /ready
    Then el servidor responde 503 con { ready: false, reason: "initializing" }
    Y el servidor NO recibe tráfico de matchmaking (no se añade a load balancer)
    Y cuando Redis se conecte correctamente → el servidor responde 200 a GET /ready
    And se registra { event: "healthcheck", action: "readiness", ready: true }
```

- [ ] **Scenario: Liveness check (proceso vivo)**

```gherkin
  Scenario: Liveness check GET /live (proceso vivo, sin deadlock)
    Given el worker está funcionando normalmente
    When el monitoring llama GET /live
    Then el servidor responde 200 OK con { alive: true }
    Y el check verifica: no hay deadlock en el mutex de matchmaking
    Y el check verifica: nonce queue del operator no está stuck
    Y si hubiera deadlock → responde 503 { alive: false, reason: "deadlock-detected" }
```

---

## 4. Graceful Shutdown

### ✅ Shutdown — Secuencia de Apagado

- [ ] **Scenario: Graceful shutdown con draining de WS connections**

```gherkin
Feature: Graceful shutdown

  As sistema backend
  Quiero apagar el worker gracefully
  Para no interrumpir a los jugadores activos

  @critical
  Scenario: Graceful shutdown — draining de WS connections (30s)
    Given el worker recibe señal SIGTERM (deploy / restart)
    When el worker inicia graceful shutdown
    Then el worker:
      1. Deja de aceptar nuevas conexiones WS
      2. Envía close frame a todas las conexiones WS activas (graceful disconnect)
      3. Espera 30 segundos (drainingSeconds = 30)
      4. Cierra las conexiones WS restantes forzosamente
      5. Detiene el event listener on-chain
      6. Cierra la conexión Redis
      7. Guarda checkpoint de estado en Redis (active duels, pending VRF, matchmaking queues)
    Y se registra { event: "shutdown", action: "graceful", activeConnections: 50, drained: 48, forced: 2 }
```

- [ ] **Scenario: Graceful shutdown — flush de nonce queue del operator**

```gherkin
  Scenario: Graceful shutdown — flush de nonce queue del operator wallet
    Given el operator wallet tiene 3 transacciones pendientes en nonce queue (nonces 42, 43, 44)
    When el worker inicia graceful shutdown
    Then el worker:
      1. Deja de aceptar nuevas transacciones en el nonce queue
      2. Envía las 3 transacciones pendientes (nonce 42, 43, 44)
      3. Espera confirmación de cada tx (max 30s por tx)
      4. Si alguna tx no confirma → se registra { event: "shutdown", action: "nonce-queue-flush", pending: 3, confirmed: 2, failed: 1 }
    Y el nonce queue se persiste en Redis para recovery al reiniciar
```

- [ ] **Scenario: Graceful shutdown — guardar checkpoint de estado**

```gherkin
  Scenario: Graceful shutdown — guardar checkpoint de estado en Redis
    Given el worker tiene 10 duelos activos, 3 pending VRF, 50 jugadores en matchmaking queues
    When el worker inicia graceful shutdown
    Then el worker guarda checkpoint:
      - activeDuels: [DUEL-001, DUEL-002, ...] (estado de cada duelo)
      - pendingVRF: [DUEL-005, DUEL-008] (duelos esperando VRF callback)
      - matchmakingQueues: { TIER_1: ["player-42", ...], TIER_2: ["player-99", ...] }
    Y el checkpoint se almacena en Redis { key: "checkpoint:shutdown", value: { timestamp, duels, vrf, queues }, TTL: 24h }
    And se registra { event: "shutdown", action: "checkpoint-saved", activeDuels: 10, pendingVRF: 3, queuedPlayers: 50 }
```

- [ ] **Scenario: Shutdown forzado después de timeout (SIGKILL)**

```gherkin
  Scenario: Shutdown forzado después de timeout (SIGKILL — 10s después de SIGTERM)
    Given el worker recibió SIGTERM hace 10 segundos
    And el graceful shutdown no completó (todavía hay 20 conexiones WS activas)
    When el sistema envía SIGKILL (timeout de 10s después de SIGTERM)
    Then el proceso se mata forzosamente
    Y las conexiones WS se cierran sin notificar a los jugadores
    Y el checkpoint se guarda parcialmente (puede estar incompleto)
    And se registra { event: "shutdown", action: "forced", reason: "timeout", activeConnections: 20 }
```

---

## 5. Recover Después de Crash

### ✅ Recovery — Estado Post-Crash

- [ ] **Scenario: Recovery de estado tras crash del worker**

```gherkin
Feature: Recovery después de crash

  As sistema backend
  Quiero reconstruir el estado después de un crash
  Para no perder información de duelos activos

  @critical
  Scenario: Recovery de estado tras crash del worker (desde checkpoint)
    Given el worker crash (proceso muere inesperadamente)
    And el checkpoint de shutdown existe en Redis { key: "checkpoint:shutdown", value: { activeDuels: [DUEL-001, DUEL-002], pendingVRF: [DUEL-005], queues: { TIER_1: ["player-42"] } } }
    When el worker se reinicia
    Then el worker carga el checkpoint desde Redis
    Y reconstruye:
      - Duelos activos: DUEL-001, DUEL-002 (estado ACTIVE desde on-chain)
      - Pending VRF: DUEL-005 (verifica si VRF callback llegó on-chain)
      - Matchmaking queues: player-42 en TIER_1 (re-join queue)
    Y se registra { event: "recovery", action: "checkpoint-loaded", activeDuels: 2, pendingVRF: 1, queuedPlayers: 1 }
```

- [ ] **Scenario: Recovery de pending VRF callbacks**

```gherkin
  Scenario: Recovery de pending VRF callbacks tras crash
    Given el worker crash con 3 duelos pending VRF: DUEL-005, DUEL-008, DUEL-012
    When el worker se reinicia y carga el checkpoint
    Then el worker verifica on-chain cada duelo:
      - DUEL-005: DuelResolved ya existe on-chain → se marca como RESOLVED (no se procesa de nuevo — idempotente)
      - DUEL-008: DuelResolved no existe on-chain → permanece ACTIVE (VRF_PENDING)
      - DUEL-012: DuelResolved ya existe on-chain → se marca como RESOLVED (idempotente)
    And se registra { event: "recovery", action: "vrf-recovery", pendingVRF: 3, resolved: 2, stillPending: 1 }
```

- [ ] **Scenario: Recovery de matchmaking queues tras crash**

```gherkin
  Scenario: Recovery de matchmaking queues tras crash
    Given el worker crash con 50 jugadores en matchmaking queues (TIER_1: 30, TIER_2: 20)
    When el worker se reinicia y carga el checkpoint
    Then el worker re-join a todos los jugadores en las colas correspondientes
    Y si los jugadores están conectados a WS → se notifica { type: "queue-restored", tier, position }
    Y si los jugadores no están conectados → se mantienen en la cola (esperan reconexión)
    And se registra { event: "recovery", action: "queues-restored", TIER_1: 30, TIER_2: 20 }
```

- [ ] **Scenario: Recovery de duelos stuck (más de 24h sin resolver)**

```gherkin
  Scenario: Recovery de duelos stuck (más de 24h sin resolver)
    Given el worker se reinicia y carga el checkpoint
    And encuentra DUEL-099 en estado ACTIVE hace 25 horas (más de 24h)
    When el worker detecta stuck duel (25h > 24h max-duel-duration)
    Then el worker:
      1. Verifica on-chain: DuelResolved existe? → No
      2. Verifica on-chain: DuelCancelled existe? → No
      3. Fuerza liberación de inDuel = false para ambos jugadores
      4. Libera el escrow de vuelta a ambos jugadores (refund completo)
      5. Marca el duelo como CANCELLED (reason: "stuck-duel-recovery")
    And se registra { event: "recovery", action: "stuck-duel-resolved", duelId: "DUEL-099", reason: "stuck-duel-recovery" }
    And se envía alerta { alert: "stuck-duel-recovery", severity: "high", duelId: "DUEL-099" }
```

- [ ] **Scenario: Recovery de balances on-chain vs Redis (reconciliación post-crash)**

```gherkin
  Scenario: Reconciliación de balances on-chain vs Redis post-crash
    Given el worker se reinicia y carga el checkpoint
    When el worker reconcilia Redis balances con on-chain Vault balances
    Then el worker detecta:
      - Redis balance["player-42"] = 15 USDC
      - On-chain balanceOf("player-42") = 17 USDC (discrepancia: +2 USDC)
    And el worker corrige: Redis balance["player-42"] = 17 USDC (on-chain wins)
    Y se registra { event: "recovery", action: "balance-reconciled", playerId: "player-42", redisBalance: 15, onChainBalance: 17, correction: "+2" }
    Y si hay discrepancias > 1 USDC → se envía alerta { alert: "balance-discrepancy", severity: "critical", playerId, discrepancy: "+2" }
```

---

## Resumen

### Escenarios por Dominio

| Dominio | Escenarios Estimados | Prioridad | Completados |
|---------|---------------------|-----------|-------------|
| 1. Circuit breakers para RPC | ~10 | 🟢 NICE-TO-HAVE | 0 |
| 2. Retry con backoff exponencial | ~8 | 🟢 NICE-TO-HAVE | 0 |
| 3. Health checks del sistema | ~5 | 🟢 NICE-TO-HAVE | 0 |
| 4. Graceful shutdown | ~5 | 🟢 NICE-TO-HAVE | 0 |
| 5. Recovery después de crash | ~5 | 🟢 NICE-TO-HAVE | 0 |
| **TOTAL** | **~30-40** | **🟢 NICE-TO-HAVE** | **0** |

### Desglose de Prioridad

| Prioridad | Cantidad | Cobertura |
|-----------|----------|-----------|
| 🟢 NICE-TO-HAVE | ~25 | Monitoring, observabilidad, graceful operations |
| 🔴 CRITICAL | ~10 | Circuit breaker open (evita sobrecarga RPC), graceful shutdown (evita pérdida de datos) |
| 🟡 IMPORTANT | ~0 | — |