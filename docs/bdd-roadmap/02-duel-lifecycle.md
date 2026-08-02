# BDD/Gherkin — Ciclo Completo de Duelos

## Resumen

| Estado | Escenarios | Prioridad |
|--------|-----------|-----------|
| 🔴 CRITICAL | ~120-150 | Saga creation, state machine, VRF resolution, cancellation, inDuel lock |

## Estado Actual

- Feature files existentes: 5 (02-duel-lifecycle-{saga,state,vrf,cancel,induel}.feature, 38 escenarios)
- Unit tests existentes: cubren saga, state machine, VRF en worker
- Step definitions: `duel-lifecycle/` (12 archivos: saga-given, saga-when, saga-then, state-then, vrf-then, cancel-then, induel-then, etc.)
- Contrato: GameResolver.sol con UUPS proxy, VRF integration

---

## 1. Creación de Duelos (Saga Pattern)

### ✅ Saga de Creación — Flujo Principal

- [x] **Scenario: Saga de creación exitosa (createDuel completo)**

```gherkin
Feature: Creación de duelos

  As un jugador con saldo
  Quiero crear un duelo con otro jugador
  Para competir en un juego

  @critical
  Scenario: Saga de creación exitosa completa
    Given un jugador "player-42" autenticado con saldo = 20 USDC
    And el jugador selecciona gameType = "pong" y tier = "TIER_1"
    When el jugador invoca createDuel() vía smart contract
    Then la saga secuestra 2xUSDC (entryFee) del saldo del jugador (escrow)
    And emite evento DuelCreated(player, gameType, tier, fee, nonce) on-chain
    And el matchmaking encuentra opponent "player-99" en cola TIER_1
    And notifica a ambos jugadores por WS con "match-found"
    And la saga se marca como "completed" en Redis
    And el estado del duelo cambia a ACTIVE
```

- [x] **Scenario: Saga de creación con opponent que se desconecta**

```gherkin
  @critical
  Scenario: Saga cancelada porque opponent se desconectó
    Given un jugador "player-42" invocó createDuel()
    And el matchmaking encontró "player-99" como opponent
    But el opponent "player-99" se desconectó de WS antes de confirmar match
    When la saga intenta notificar "player-99" con "match-found"
    Then la saga cancela la creación del duelo
    Y libera el escrow de 2 USDC de vuelta al balance "player-42"
    And emite DuelCancelled(player-42, reason: "opponent-disconnected") on-chain
    And notifica a "player-42" por WS { type: "duel-cancelled", reason: "opponent-disconnected" }
```

- [x] **Scenario: Saga con timeout de matchmaking**

```gherkin
  Scenario: Saga cancelada por timeout de matchmaking (30s sin opponent)
    Given un jugador "player-42" invocó createDuel()
    When el matchmaking no encuentra opponent en TIER_1 durante 30 segundos
    Then la saga cancela la creación del duelo
    Y libera el escrow de 2 USDC de vuelta al balance "player-42"
    And emite DuelCancelled(player-42, reason: "matchmaking-timeout") on-chain
    And notifica a "player-42" { type: "duel-cancelled", reason: "matchmaking-timeout" }
```

- [x] **Scenario: Saga con vault balance insuficiente para payout**

```gherkin
  Scenario: Saga falla porque vault no tiene saldo suficiente para payout
    Given un jugador "player-42" invocó createDuel() con fee 2 USDC
    And el vault tiene balance < 2 USDC (insuficiente para payout al ganador)
    When la saga intenta registrar el duelo on-chain
    Then la saga aborta con error { errorCode: "VAULT_INSUFFICIENT_LIQUIDITY" }
    Y el escrow se libera al jugador "player-42"
    And se registra { event: "saga", action: "failed", reason: "vault-liquidity", playerId }
```

### ✅ Saga — Casos de Error y Compensación

- [x] **Scenario: Saga con tx revertida on-chain**

```gherkin
  Scenario: Saga cancelada porque tx createDuel revertió on-chain
    Given un jugador "player-42" con saldo = 20 USDC
    When el jugador invoca createDuel() pero la tx revert con "InsufficientBalance"
    Then la saga detecta el revert y aborta inmediatamente
    Y no se escrow ningún fondo (tx nunca se confirmó)
    And se notifica { type: "duel-creation-failed", reason: "tx-reverted", error: "InsufficientBalance" }
```

- [x] **Scenario: Saga con race condition — jugador intenta 2 duelos simultáneos**

```gherkin
  Scenario: Intento de crear 2 duelos simultáneos (inDuel lock)
    Given un jugador "player-42" con un duelo activo (inDuel = true)
    When el jugador intenta crear un segundo duelo createDuel()
    Then el vault revert con custom error "PlayerAlreadyInDuel"
    Y la saga no se ejecuta (falla antes de empezar)
    And se registra { event: "duel", action: "concurrent_creation_attempted", playerId }
```

- [x] **Scenario: Saga con compensación parcial (escrow liberado tras fallo en step 3)**

```gherkin
  Scenario: Saga compensa correctamente en step 3 de 4
    Given la saga ejecutó: step1=approve ✅, step2=escrow ✅, step3=notify-match ❌ (WS error)
    When la saga detecta fallo en step 3 (notify-match)
    Then la saga ejecuta compensación: libera escrow de vuelta al jugador
    And emite DuelCancelled(player, reason: "step3-failed") on-chain
    And notifica al jugador { type: "duel-cancelled", reason: "step3-failed" }
```

- [x] **Scenario: Saga con retry automático en step de notificación**

```gherkin
  Scenario: Saga retry automático en step de notificación WS fallida
    Given la saga falló en step "notify-match" por timeout de WS (1er intento)
    When la saga retry con backoff exponencial (1s, 2s, 4s)
    Then al 3er intento la notificación se envía correctamente
    Y la saga continúa con step siguiente "start-duel"
    And se registra { event: "saga", action: "retry-success", retries: 3, playerId }
```

- [x] **Scenario: Saga fallida después de 3 retries**

```gherkin
  Scenario: Saga falla después de 3 retries agotados
    Given la saga falló 3 veces en step "notify-match" (WS no disponible)
    When el 4er intento también falla (max retries = 3)
    Then la saga marca el estado como "failed" y no retry más
    And libera el escrow de vuelta al jugador
    And emite DuelCancelled(player, reason: "max-retries-exhausted") on-chain
    And notifica al jugador { type: "duel-cancelled", reason: "max-retries-exhausted" }
```

---

## 2. Transiciones de Estado del Duelo

### ✅ State Machine — Transiciones Válidas

- [x] **Scenario: Transición WAITING → MATCHED**

```gherkin
Feature: Transiciones de estado del duelo

  As el sistema del worker
  Quiero transicionar el duelo entre estados validados
  Para mantener la integridad del flujo

  @critical
  Scenario: Transición WAITING → MATCHED (match encontrado)
    Given un duelo en estado WAITING (creado pero sin opponent)
    When el matchmaking encuentra opponent y emite MatchFound event
    Then el duelo transiciona a estado MATCHED
    And se notifica a ambos jugadores por WS "match-found"
    And se registra { event: "duel", action: "state-transition", from: "WAITING", to: "MATCHED", duelId }
```

- [x] **Scenario: Transición MATCHED → ACTIVE (juego iniciado)**

```gherkin
  @critical
  Scenario: Transición MATCHED → ACTIVE (juego iniciado)
    Given un duelo en estado MATCHED (ambos jugadores confirmados)
    When ambos jugadores confirman que están listos
    And el VRF seed se solicita on-chain (VRF request)
    Then el duelo transiciona a estado ACTIVE (VRF_PENDING)
    And se registra { event: "duel", action: "state-transition", from: "MATCHED", to: "ACTIVE", duelId }
```

- [x] **Scenario: Transición ACTIVE → RESOLVED (VRF callback completado)**

```gherkin
  Scenario: Transición ACTIVE → RESOLVED (VRF callback completado)
    Given un duelo en estado ACTIVE (VRF_PENDING)
    And el VRF seed se consumió en blockchain
    When el VRF callback llega (DuelResolved event on-chain)
    Then el duelo transiciona a estado RESOLVED
    Y se distribuyen premios (97% ganador, 3% refund perdedor)
    And se notifica { type: "duel-resolved", duelId, winner, result } a ambos jugadores
```

- [x] **Scenario: Transición WAITING → CANCELLED (cancelación por timeout)**

```gherkin
  Scenario: Transición WAITING → CANCELLED (timeout sin opponent)
    Given un duelo WAITING creado hace 30 segundos sin opponent
    When el timeout de matchmaking expira
    Then el duelo transiciona a estado CANCELLED
    Y el escrow se libera al jugador
    And se registra { event: "duel", action: "timeout-cancelled", duelId }
```

- [x] **Scenario: Transición MATCHED → CANCELLED (cancelación mutua)**

```gherkin
  Scenario: Transición MATCHED → CANCELLED (cancelación mutua)
    Given un duelo en estado MATCHED
    When ambos jugadores aceptan cancelar el duelo
    Then el duelo transiciona a estado CANCELLED
    Y el escrow se libera a ambos jugadores (1:1 split)
    And se registra { event: "duel", action: "mutual-cancel", duelId }
```

### ✅ State Machine — Transiciones Inválidas

- [x] **Scenario: Intentar transición RESOLVED → ACTIVE (inválida)**

```gherkin
  @critical
  Scenario: Intentar transición de estado inválida (RESOLVED → ACTIVE)
    Given un duelo en estado RESOLVED (ya resuelto)
    When el sistema intenta transicionar a ACTIVE
    Then la transición se rechaza con InvalidTransitionError
    And el estado permanece como RESOLVED
    And se registra { event: "duel", action: "invalid-transition-attempted", from: "RESOLVED", to: "ACTIVE" }
```

- [x] **Scenario: Intentar transición CANCELLED → ACTIVE (inválida)**

```gherkin
  Scenario: Intentar transición CANCELLED → ACTIVE (inválida)
    Given un duelo en estado CANCELLED
    When se intenta transicionar a ACTIVE
    Then la transición se rechaza con InvalidTransitionError
    And el estado permanece como CANCELLED
```

- [x] **Scenario: Intentar transición ACTIVE → WAITING (inválida, no backwards)**

```gherkin
  Scenario: Intentar transición activa hacia atrás (ACTIVE → WAITING)
    Given un duelo en estado ACTIVE (en progreso)
    When se intenta transicionar de vuelta a WAITING
    Then la transición se rechaza con InvalidTransitionError
    And el estado permanece como ACTIVE
```

---

## 3. Resolución de Duelos (VRF Callback)

### ✅ VRF Callback — Flujo Principal

- [x] **Scenario: VRF resolve Pong duel — player1 wins**

```gherkin
Feature: Resolución de duelos con VRF

  As el sistema del worker
  Quiero resolver duelos cuando el VRF devuelve el resultado
  Para distribuir premios correctamente

  @critical
  Scenario: VRF resolve Pong duel — player1 wins
    Given un duelo Pong activo entre "player-42" (P1) y "player-99" (P2)
    And P1 envió 10 pong messages, P2 envió 9 pong messages
    And el VRF seed fue consumido on-chain
    When el worker procesa el evento VRF_fulfilled (DuelResolved)
    Then el worker interpreta: player1_ganó (10 > 9)
    And player1 recibe 97% del prize pool = 1.94 USDC
    And player2 recibe 3% del prize pool = 0.06 USDC (refund)
    And se emite evento DuelResolved(on-chain) con winner = P1
    And ambos jugadores reciben WS "duel-resolved"
    And el estado del duelo cambia a RESOLVED
```

- [x] **Scenario: VRF resolve Pong duel — empate (draw)**

```gherkin
  @critical
  Scenario: VRF resolve Pong duel — empate (draw)
    Given un duelo Pong activo entre P1 y P2
    And ambos enviaron el mismo número de pongs (ej: 8-8)
    When el VRF devuelve resultado DRAW
    Then el worker distribuye: 50% a P1, 50% a P2 (prize pool split)
    And se emite DuelResolved(on-chain) con winner = DRAW
    And ambos reciben WS "duel-resolved" { type: "draw", share: "50%" }
```

- [x] **Scenario: VRF resolve Pong duel — player2 wins**

```gherkin
  Scenario: VRF resolve Pong duel — player2 wins
    Given un duelo Pong activo entre P1 y P2
    And P1 envió 7 pongs, P2 envió 12 pongs
    When el VFD devuelve resultado: P2 gana
    Then P2 recibe 97% del prize pool
    And P1 recibe 3% como refund
    And DuelResolved emit on-chain con winner = P2
```

### ✅ VRF Callback — Edge Cases

- [x] **Scenario: VRF callback tardío (duelo ya fue cancelado)**

```gherkin
  @critical
  Scenario: VRF callback llega tarde (duelo ya cancelado on-chain)
    Given un duelo DUEL-ABC en estado CANCELLED (cancelado hace 5 min)
    And el VRF callback de ese duelo llega ahora (retraso de blockchain)
    When el worker procesa el DuelResolved evento on-chain
    Then el worker verifica: duel.status == CANCELLED (no ACTIVE)
    And el worker descarta el callback (no resuelve)
    And se registra { event: "vrf", action: "late-callback-discarded", duelId, reason: "duel-already-cancelled" }
```

- [x] **Scenario: VRF callback duplicado (retries RPC)**

```gherkin
  Scenario: Callback VRF duplicado por retry de RPC
    Given un duelo DUEL-ABC en estado ACTIVE
    And el VRF callback ya fue procesado una vez (RESOLVED)
    When el worker recibe el mismo evento DUEL_RESOLVED dos veces (retries)
    Then el procesador usa deduplication key { txHash, logIndex }
    Y no procesa el evento la segunda vez (idempotente)
    Y el estado del duelo permanece como RESOLVED
```

- [x] **Scenario: VRF callback con resultado inesperado (seed 0)**

```gherkin
  Scenario: VRF devuelve seed 0 (valor extremo)
    Given un duelo ACTIVE DUEL-XYZ
    When el VRF devuelve seed = 0 (mínimo posible)
    Then el worker interpreta el seed según gameType rules (ej: Pong → player1_wins si seed < 0.5)
    And no crash (handle edge case gracefully)
    And se registra { event: "vrf", action: "edge-seed", seed: 0, duelId }
```

- [x] **Scenario: VRF callback con seed máximo (uint256)**

```gherkin
  Scenario: VRF devuelve seed máximo (uint256 max)
    Given un duelo ACTIVE DUEL-XYZ
    When el VRF devuelve seed = 115792089237316195423570985008687907853269984665640564039457584007913129639935 (max uint256)
    Then el worker interpreta el seed como valor extremo (≥ 0.5 → player2 wins en Pong)
    And se registra { event: "vrf", action: "max-seed", seed: "max_uint256", duelId }
```

- [x] **Scenario: VRF callback sin evento on-chain (falla la lectura)**

```gherkin
  Scenario: VRF callback no se encuentra on-chain (RPC error)
    Given el worker intenta leer evento DuelResolved on-chain
    When la RPC de Ronin falla y no devuelve el evento
    Then el worker retry con backoff exponencial (3 intentos)
    Y si falla los 3, se registra { event: "vrf", action: "rpc-failed", duelId, retries: 3 }
    Y el worker no resuelve el duelo (espera siguiente poll)
```

---

## 4. Cancelación y Reembolso

### ✅ Cancelación — Flujo Principal

- [x] **Scenario: Cancelación por timeout de espera de opponent**

```gherkin
Feature: Cancelación de duelos

  As un jugador
  Quiero cancelar duelos en ciertos casos
  Para recuperar mis fondos

  @critical
  Scenario: Cancelación por timeout de matchmaking
    Given un jugador "player-42" creó duelo WAITING hace 30s
    When el timeout de matchmaking expira (30s sin opponent)
    Then el duelo transiciona a CANCELLED
    Y el escrow de 2 USDC se libera de vuelta al balance "player-42"
    And se notifica { type: "duel-cancelled", reason: "matchmaking-timeout", refund: 2 }
    And se registra { event: "duel", action: "timeout-cancelled", duelId, playerId, refund: 2 }
```

- [x] **Scenario: Cancelación mutua de ambos jugadores**

```gherkin
  @critical
  Scenario: Cancelación mutua (ambos jugadores aceptan)
    Given un duelo en estado MATCHED (listo para iniciar)
    When ambos jugadores envían "accept-cancel" por WS
    Then el duelo transiciona a CANCELLED
    Y el escrow se divide 50/50 entre ambos jugadores
    And ambos reciben { type: "duel-cancelled", reason: "mutual", refund: 1 }
```

- [x] **Scenario: Cancelación unilatera del creador antes de confirmación**

```gherkin
  Scenario: Cancelación unilateral del creador (antes de MATCHED)
    Given un duelo WAITING creado por "player-42" (sin opponent aún)
    When "player-42" envía "cancel-duel" por WS
    Then el duelo transiciona a CANCELLED
    Y el escrow completo (2 USDC) se libera al creador "player-42"
    Y se registra { event: "duel", action: "creator-cancel", duelId, playerId }
```

### ✅ Cancelación — Edge Cases

- [x] **Scenario: Intentar cancelar un duelo ya resuelto**

```gherkin
  Scenario: Intentar cancelar un duelo ya resuelto (RESOLVED)
    Given un duelo en estado RESOLVED (ya resuelto)
    When "player-42" intenta cancelar el duelo
    Then la cancelación se rechaza con error { errorCode: "DUEL_ALREADY_RESOLVED" }
    Y no cambia el estado del duelo
```

- [x] **Scenario: Cancelación en estado ACTIVE (durante juego)**

```gherkin
  Scenario: Intentar cancelar un duelo activo (durante juego)
    Given un duelo en estado ACTIVE (juego en progreso)
    When "player-42" intenta cancelar el duelo
    Then la cancelación se rechaza con error { errorCode: "DUEL_IN_PROGRESS" }
    And se registra { event: "duel", action: "cancel-during-game", playerId }
```

- [x] **Scenario: Cancelación del duelo cuando opponent está offline**

```gherkin
  Scenario: Cancelación porque el opponent se desconectó (disconnect timeout)
    Given un duelo en estado MATCHED (listo para iniciar)
    And el opponent "player-99" se desconectó de WS hace 15 segundos
    When el timeout de disconnect expira (30s)
    Then el duelo transiciona a CANCELLED
    Y el escrow se libera al jugador "player-42" (no conectado)
    And se registra { event: "duel", action: "opponent-disconnect-cancel", duelId }
```

- [x] **Scenario: Reembolso parcial por tiempo de espera (griefing protection)**

```gherkin
  Scenario: Reembolso parcial con penalización por griefing
    Given un duelo WAITING creado por "player-42" hace 30s (timeout expirado)
    When el duelo se cancela por timeout
    Then el escrow se libera al jugador (2 USDC completos)
    And se registra { event: "duel", action: "timeout-cancel", refund: 2, playerId }
    And si el jugador tiene 3+ cancelaciones por timeout → se marca como "frecuente canceller"
```

---

## 5. Estado inDuel (Bloqueo de Duelos Simultáneos)

### ✅ inDuel — Lock Pattern

- [x] **Scenario: inDuel bloquea segundo duelo (on-chain lock)**

```gherkin
Feature: Bloqueo inDuel (duelos simultáneos)

  As el sistema
  Quiero prevenir que un jugador tenga 2 duelos activos
  Para evitar race conditions y griefing

  @critical
  Scenario: inDuel = true bloquea createDuel
    Given un jugador "player-42" con inDuel = true (duelo activo en vault)
    When el jugador intenta createDuel() una segunda vez
    Then el vault revert con custom error "PlayerAlreadyInDuel"
    Y no se crea el segundo duelo
    And se registra { event: "duel", action: "concurrent-duel-attempt-blocked", playerId }
```

- [x] **Scenario: inDuel se libera tras resolución del duelo**

```gherkin
  @critical
  Scenario: inDuel se libera tras DuelResolved on-chain
    Given un jugador "player-42" con inDuel = true (duelo DUEL-ABC activo)
    And el duelo DUEL-ABC fue resuelto on-chain (DuelResolved event)
    When el on-chain event listener procesa DuelResolved
    Then el worker actualiza on-chain: vault.freeEscrow(player-42, 2 USDC)
    Y actualiza inDuel = false en Redis
    And el jugador puede crear un nuevo duelo inmediatamente
```

- [x] **Scenario: inDuel se libera tras cancelación del duelo**

```gherkin
  Scenario: inDuel se libera tras DuelCancelled on-chain
    Given un jugador "player-42" con inDuel = true
    And el duelo fue cancelado on-chain (DuelCancelled event)
    When el on-chain event listener procesa DuelCancelled
    Then el worker libera escrow: vault.freeEscrow(player-42, 2 USDC)
    Y actualiza inDuel = false en Redis
    And el jugador puede crear un nuevo duelo
```

- [x] **Scenario: inDuel persiste en Redis durante crash del worker**

```gherkin
  Scenario: inDuel persiste en Redis tras crash del worker
    Given un jugador "player-42" con inDuel = true en Redis
    And el worker crash (proceso muere)
    When el worker se reinicia desde Redis checkpoint
    Then el worker reconstruye inDuel para "player-42" = true desde on-chain
    Y el jugador no puede crear otro duelo (on-chain check: inDuel = true)
    And el estado se mantiene consistente tras recovery
```

- [x] **Scenario: inDuel inconsistente on-chain vs Redis**

```gherkin
  Scenario: Sincronización de inDuel on-chain vs Redis
    Given on-chain vault dice inDuel("player-42") = true
    Pero Redis tiene inDuel("player-42") = false (desincronizado)
    When el jugador "player-42" intenta createDuel()
    Then el vault on-chain bloquea con "PlayerAlreadyInDuel"
    Y el worker detecta la discrepancia y corrige Redis: inDuel = true
    And se registra { event: "inDuel", action: "synced", playerId, source: "on-chain" }
```

- [x] **Scenario: inDuel no se libera si VRF callback se pierde**

```gherkin
  Scenario: Duel resuelto on-chain pero VRF callback no procesado
    Given un jugador "player-42" con inDuel = true
    And el duelo fue resuelto on-chain pero el worker no procesó el callback (RPC error)
    When el worker retry la lectura on-chain (poll cada 5s)
    Then eventualmente detecta DuelResolved on-chain
    Y libera inDuel = false en Redis
    Y se registra { event: "inDuel", action: "delayed-release", duelId, delay: "5s-poll" }
```

- [x] **Scenario: inDuel timeout de emergencia (stuck duel)**

```gherkin
  Scenario: inDuel stuck — timeout de emergencia después de 24h
    Given un jugador "player-42" con inDuel = true desde hace 24 horas
    And el duelo DUEL-ABC está en estado ACTIVE (sin resolver)
    When el sistema detecta stuck duel (24h > max-duel-duration)
    Then el sistema fuerza liberación de inDuel = false
    Y escrow se libera al jugador (refund completo)
    And se registra { event: "inDuel", action: "emergency-release", duelId, reason: "stuck-duel-24h" }
    And se alerta al equipo { alert: "stuck-duel", severity: "critical", duelId }
```

---

## Resumen

### Escenarios por Dominio

| Dominio | Escenarios Estimados | Prioridad | Completados |
|---------|---------------------|-----------|-------------|
| 1. Saga de creación (flujo principal) | ~25 | 🔴 CRITICAL | 8 |
| 2. Transiciones de estado | ~30 | 🔴 CRITICAL | 8 |
| 3. Resolución VRF (flujo principal) | ~30 | 🔴 CRITICAL | 8 |
| 4. Cancelación y reembolso | ~20 | 🔴 CRITICAL | 7 |
| 5. Bloqueo inDuel | ~15 | 🔴 CRITICAL | 7 |
| **TOTAL** | **~120-150** | **🔴 CRITICAL** | **38** |

### Desglose de Prioridad

| Prioridad | Cantidad | Cobertura |
|-----------|----------|-----------|
| 🔴 CRITICAL | ~120 | Todo el ciclo de duelos: creación, estado, resolución, cancelación, inDuel |
| 🟡 IMPORTANT | ~20 | Edge cases de VRF (seed extremo, callback tardío) |
| 🟢 NICE-TO-HAVE | ~0 | Cancelación con penalización por griefing |

> 38 escenarios cubiertos por feature files (`02-duel-lifecycle-{saga,state,vrf,cancel,induel}.feature`) y step definitions (`duel-lifecycle/`). Todos los escenarios pasan (130/130 BDD suite completa).