# BDD/Gherkin — Resolución de Juegos y Distribución de Premios

## Resumen

| Estado | Escenarios | Prioridad |
|--------|-----------|-----------|
| 🟡 IMPORTANT | ~80-100 | Game resolution, prize distribution, anti-cheat, VRF |

## Estado Actual

- Feature files existentes: 0 en este dominio directamente (duel-matching cubre parcialmente)
- Unit tests existentes: cubren juegos (pong, chess), VRF resolver, prize distribution
- Source: `packages/shared/src/games/`, `contracts/src/resolvers/`

---

## 1. Resolución de Juegos Pong (Instant Game)

### ✅ Pong — Flujo de Juego

- [ ] **Scenario: Pong duel — jugador 1 gana por más pongs**

```gherkin
Feature: Resolución de duelos Pong

  As sistema del worker
  Quiero resolver duelos Pong según el número de pongs exitosos
  Para premiar al jugador con más golpes

  @critical
  Scenario: Pong duel — player1 gana 10-9
    Given un duelo Pong activo entre "player-42" (P1) y "player-99" (P2)
    And P1 envió 10 pong messages (validados por worker)
    And P2 envió 9 pong messages (validados por worker)
    And el VRF seed fue consumido y verificado on-chain
    When el worker procesa el evento VRF_fulfilled (DuelResolved)
    Then el worker interpreta: P1_ganó (10 > 9)
    Y P1 recibe 97% = 1.94 USDC del prize pool (4 USDC total)
    Y P2 recibe 3% = 0.06 USDC (refund)
    Y se emite DuelResolved(on-chain) con winner = PLAYER_1
    And ambos jugadores reciben WS "duel-resolved" { type: "pong", score: "10-9", winner: "player-42" }
```

- [ ] **Scenario: Pong duel — empate (8-8)**

```gherkin
  @critical
  Scenario: Pong duel — empate (draw 8-8)
    Given un duelo Pong activo entre P1 y P2
    And ambos enviaron 8 pong messages cada uno
    When el worker procesa el resultado del VRF
    Then el worker interpreta: DRAW (score tied)
    Y ambos reciben 50% = 2.00 USDC del prize pool (4 USDC total)
    Y se emite DuelResolved(on-chain) con winner = DRAW
    And ambos reciben WS "duel-resolved" { type: "pong", score: "8-8", result: "draw" }
```

- [ ] **Scenario: Pong duel — jugador 2 gana 12-5**

```gherkin
  Scenario: Pong duel — player2 gana 12-5
    Given un duelo Pong activo entre P1 (5 pongs) y P2 (12 pongs)
    And el VFD seed fue consumido on-chain
    When el worker procesa el evento VRF_fulfilled
    Then el worker interpreta: P2_ganó (12 > 5)
    Y P2 recibe 97% = 1.94 USDC
    Y P1 recibe 3% = 0.06 USDC (refund)
    And DuelResolved emit on-chain con winner = PLAYER_2
```

- [ ] **Scenario: Pong duel — un jugador se desconecta (0 pongs)**

```gherkin
  Scenario: Pong duel — un jugador se desconecta (P2 envió 0 pongs)
    Given un duelo Pong activo entre P1 (7 pongs) y P2 (0 pongs — desconectó antes de jugar)
    And el VRF seed fue consumido
    When el worker procesa el resultado del VRF
    Then P1_gana automáticamente (P2 abandonó)
    Y P1 recibe 97% del prize pool
    Y se registra { event: "pong", action: "opponent_disconnect", duelId }
    And DuelResolved on-chain con winner = PLAYER_1, forfeit = true
```

### ✅ Pong — Validaciones

- [ ] **Scenario: Pong message con timestamp fuera de rango (fuera de tiempo)**

```gherkin
  Scenario: Pong message rechazado (timestamp > 10s desfasado)
    Given un duelo Pong activo entre P1 y P2
    When P1 envia pong message con timestamp hace 15 segundos (> 10s max)
    Then el worker rechaza el pong con { type: "pong-rejected", reason: "timestamp-too-old" }
    Y no se cuenta el pong
    And se registra { event: "pong", action: "invalid-timestamp", playerId, offset: "15s" }
```

- [ ] **Scenario: Pong message con requestId duplicado (anti-duplicado)**

```gherkin
  Scenario: Pong message con requestId duplicado (anti doble-envío)
    Given un duelo Pong activo
    When P1 envía pong con requestId "abc-123" por primera vez
    And P1 envía el mismo requestId "abc-123" una segunda vez (retry)
    Then el worker procesa solo el primer pong (idempotente por requestId)
    Y el segundo pong se descarta con { errorCode: "DUPLICATE_REQUEST_ID" }
```

- [ ] **Scenario: Pong rate limit — jugador envía pongs demasiado rápido**

```gherkin
  Scenario: Pong rate limit excedido (30 pongs en 1 segundo — > 10 req/s permitido)
    Given un duelo Pong activo
    When P1 envía 30 pongs en 1 segundo (excede 10 req/s max)
    Then los primeros 10 pongs se procesan y los 20 restantes se rechazan
    Y se registra { event: "pong", action: "rate-limited", playerId, excessPings: 20 }
    Y si 3+ rate-limit events → se marca como "suspicious" para anti-cheat
```

---

## 2. Resolución de Chess (Skill Game)

### ✅ Chess — Motor de Juego

- [ ] **Scenario: Chess duel — jugador 1 gana por checkmate**

```gherkin
Feature: Resolución de duelos Chess

  As sistema del worker
  Quiero resolver duelos Chess con evaluación del motor
  Para determinar el ganador basado en jugadas

  @critical
  Scenario: Chess duel — player1 gana por checkmate (movimientos válidos)
    Given un duelo Chess activo entre P1 (white) y P2 (black)
    And P1 envió 30 movimientos válidos (checkmate en movimiento 31)
    And P2 envió 29 movimientos válidos (en su turno 30, ya no puede mover)
    And el engine validó todos los movimientos (sin ilegalidades)
    When el worker procesa el VRF callback y el estado del tablero
    Then el worker interpreta: P1_ganó (checkmate validado)
    Y P1 recibe 97% del prize pool
    And chess-anti-cheat registra engine-detection = false
    And DuelResolved on-chain con winner = PLAYER_1, method: "checkmate"
```

- [ ] **Scenario: Chess duel — empate por ahogado (stalemate)**

```gherkin
  Scenario: Chess duel — empate por ahogado (stalemate)
    Given un duelo Chess activo entre P1 (white, 20 move) y P2 (black, 19 move)
    And el engine detecta que P2 no tiene movimientos legales posibles (stalemate)
    When el worker procesa el resultado del engine
    Then el worker interpreta: DRAW (stalemate)
    Y ambos reciben 50% del prize pool (2.00 USDC cada uno en pool de 4 USDC)
    And DuelResolved on-chain con winner = DRAW, method: "stalemate"
```

- [ ] **Scenario: Chess duel — empate por regla de 50 movimientos**

```gherkin
  Scenario: Chess duel — empate por regla de 50 movimientos sin captura/pawn
    Given un duelo Chess activo con 100 movimientos consecutivos sin captura ni movimiento de peón
    When el worker verifica la regla de 50 movimientos on-chain o en motor
    Then el worker interpreta: DRAW (50-move rule)
    And ambos reciben prize pool equal (50/50 split)
```

### ✅ Chess — Anti-Cheat (Engine Detection)

- [ ] **Scenario: Chess anti-cheat detecta engine (Stockfish eval > 3.0)**

```gherkin
  @critical
  Scenario: Chess anti-cheat — detección de uso de engine (Stockfish)
    Given un duelo Chess activo entre P1 y P2
    And el motor de análisis compara las jugadas de P1 con Stockfish v16 (eval = +3.5 average)
    When el worker detecta: P1's move accuracy = 98%, Stockfish eval consistently > +2.0
    Then el worker marca P1 como "ENGINE_SUSPECTED"
    Y P1 recibe penalización: pérdida automática del duelo (forfeit)
    Y P2 recibe 100% del prize pool (como compensación)
    And se registra { event: "anti-cheat", action: "engine-detected", playerId: "P1", confidence: 0.98 }
    And el account de P1 se marca para revisión humana
```

- [ ] **Scenario: Chess anti-cheat — timing analysis (jugadas en < 0.1s consistentemente)**

```gherkin
  Scenario: Chess anti-cheat — detección por timing (movimientos en < 0.1s consistentemente)
    Given un duelo Chess activo
    When el worker analiza los timing de las jugadas de P1: 95% de movimientos en < 200ms
    And P1 no tiene patrón de timing natural (humano típicamente 5-30s por jugada)
    Then el worker marca P1 como "TIMING_SUSPECTED"
    Y se registra { event: "anti-cheat", action: "timing-anomaly", playerId: "P1", avgMoveTime: "150ms" }
    Y P1 recibe 1 warning (3 warnings → forfeit auto)
```

- [ ] **Scenario: Chess anti-cheat — falso positivo (jugador legítimo con good timing)**

```gherkin
  Scenario: Chess anti-cheat — falso positivo (jugador habilidoso con timing rápido)
    Given un jugador P1 con rating 1500 (intermedio) y avgMoveTime = 10s
    And P1 usualmente responde en 3-15s (timing natural de jugador humano real)
    When el motor de anti-cheat evalúa: P1 move accuracy = 85% (good pero no engine-level)
    Then el worker no marca P1 como sospechoso (accuracy < 95% + timing within human range)
    And se registra { event: "anti-cheat", action: "false-positive", playerId: "P1", verdict: "human" }
```

- [ ] **Scenario: Chess multi-game flagging (múltiples partidas sospechosas)**

```gherkin
  Scenario: Chess anti-cheat — multi-game flagging (patrón consistente en 5 duelos)
    Given un jugador P1 que jugó 5 duelos Chess la última semana
    And en 4 de 5 duelos: avgMoveTime < 1s + move accuracy > 95% (similar a engine)
    When el sistema detecta patrón consistente en múltiples juegos
    Then el worker marca P1 como "MULTI-GAME_SUSPECTED" (confianza: 0.95)
    Y el 5º duelo (en progreso) se resuelve: P1 forfeits, P2 recibe 100%
    And se registra { event: "anti-cheat", action: "multi-game-flagging", playerId: "P1", gamesAnalyzed: 5 }
```

- [ ] **Scenario: Chess post-game review (análisis post-juego de toda la partida)**

```gherkin
  Scenario: Chess post-game analysis (revise la partida después de resolverse)
    Given un duelo Chess ya resuelto (P1 ganó por checkmate)
    When el worker ejecuta post-game review con engine analysis de cada movimiento
    And detecta que P1 jugó correctamente 70% de los movimientos (70% engine-compatible)
    Then se registra { event: "anti-cheat", action: "post-game-review", playerId: "P1", engineMatch: "70%" }
    Y si engineMatch > 90% → se marca como "post-game engine suspect" para revisión manual
```

---

## 3. Distribución de Premios y Fees

### ✅ Prize Distribution — Cálculo

- [ ] **Scenario: Distribución de premios estándar (97%/3%)**

```gherkin
Feature: Distribución de premios y fees

  As player del duelo
  Quiero recibir mi recompensa justa
  Para mantener la confianza en la plataforma

  @critical
  Scenario: Distribución 97%/3% estándar (ganador/perdedor)
    Given un duelo Pong resuelto con prize pool = 4 USDC (8_000_000 satoshis, 6 dec)
    When el worker distribuye los premios
    Then el ganador recibe: 97% = 3.88 USDC (3_880_000 satoshis)
    Y el perdedor recibe: 3% = 0.12 USDC (120_000 satoshis) como refund
    Y se emiten eventos: PrizeAwarded(winner, 3_880_000n), PrizeRefunded(loser, 120_000n)
    And se registra { event: "prize", action: "distributed", winner, loser, winnerAmount: 3.88, loserAmount: 0.12 }
```

- [ ] **Scenario: Distribución de empate (50%/50%)**

```gherkin
  Scenario: Distribución de empate (50%/50%)
    Given un duelo resuelto como DRAW con prize pool = 4 USDC (8_000_000)
    When el worker distribuye los premios
    Then P1 recibe: 50% = 2.00 USDC (2_000_000)
    Y P2 recibe: 50% = 2.00 USDC (2_000_000)
    And se emiten PrizeAwarded(bothPlayers, 2_000_000) on-chain
```

- [ ] **Scenario: Cálculo de fee del jugador (0.5% fee del prize pool)**

```gherkin
  Scenario: Fee de plataforma (0.5% del total del pool)
    Given un duelo con prize pool = 4 USDC (8_000_000 satoshis)
    And feeRate = 0.005 (0.5% — configuración del juego)
    When se calcula el fee de plataforma
    Then fee = floor(8_000_000 * 0.005) = 40_000 satoshis = 0.04 USDC
    Y prize pool distribuido = 8_000_000 - 40_000 = 7_960_000 (3.96 USDC)
    Y fee se envía a feeReceiver vault address
    And se emite FeeCollected(platform, 40_000) on-chain
```

- [ ] **Scenario: Fee de plataforma sobre pool mínimo (1 USDC total = 2 USDC entry fee x2)**

```gherkin
  Scenario: Fee mínimo (pool = 2 USDC, fee = 0.01 USDC)
    Given un duelo con prize pool = 2 USDC (4_000_000 satoshis)
    When se calcula fee 0.5%: 4_000_000 * 0.005 = 20_000 satoshis (0.02 USDC)
    Then fee = 20_000 (sin truncación, manteniendo 6 decimales)
    Y prize pool distribuido = 3_980_000 satoshis (1.98 USDC)
```

### ✅ Prize Distribution — Precision

- [ ] **Scenario: Cálculo de premiso con BigInt (sin pérdida de precisión)**

```gherkin
  Scenario: Cálculo de premio con BigInt — sin truncación
    Given prize pool = 7 USDC (7_000_000 satoshis)
    When se distribuye 97%: BigInt 7_000_000n * 97n / 100n = 6_790_000n
    Then el ganador recibe exactamente 6 790 000 satoshis = 6.79 USDC (sin truncación)
    Y perdedor recibe: 3% = 210_000n = 0.21 USDC
    Y suma total = 6 790 000n + 210 000n = 7 000 000n (conservación de funds)
```

- [ ] **Scenario: Distribución con remainder (pool de 7 USDC, 97% / 3% no es exacto)**

```gherkin
  Scenario: Pool de 7 USDC —_remainder_ después del 97% / 3%
    Given pool = 7_000_000 satoshis (7 USDC exactos)
    When se calcula 97%: 7_000_000 * 97 / 100 = 6_790_000 (exacto, sin remainder)
    Y 3%: 7_000_000 * 3 / 100 = 210_000 (exacto, sin remainder)
    Then suma = 6_790_000 + 210_000 = 7_000_000 (conservación exacta)
    And se registra { event: "prize", action: "exact-calculation", pool: 7.00, remainder: 0 }
```

- [ ] **Scenario: Distribución pool impar (3 USDC = 3_000_000, remainder 1 satoshi)**

```gherkin
  Scenario: Pool impar 3 USDC → remainder 1 satoshi en distribución 97/3
    Given pool = 3_000_000 (3 USDC)
    When se calcula 97%: 3_000_000 * 97 / 100 = 2_910_000
    Y 3%: 3_000_000 * 3 / 100 = 90_000
    Then suma = 2_910_000 + 90_000 = 3_000_000 (sin remainder)
    Y si hubiera remainder de 1 satoshi → se asigna al ganador
```

---

## 4. Integración VRF para Randomness

### ✅ VRF Integration

- [ ] **Scenario: VRF request on-chain antes del resultado del juego**

```gherkin
Feature: Integración VRF con juegos

  As motor de resolución de juegos
  Quiero solicitar VRF antes de resolver el resultado
  Para garantizar randomness imparcial

  @critical
  Scenario: VRF request on-chain durante creación de duelo (antes del juego)
    Given un jugador "player-42" invocó createDuel() on-chain con gameType Pong
    When el Vault registra el duelo y emite evento DuelCreated
    Then el worker detecta el evento y solicita VRF seed on-chain
    And el worker espera el VRF callback (DuelResolved evento)
    Y envía msg.value = VRF.gasPriceToFulfill (30 gwei base fee) para la llamada VRF
```

- [ ] **Scenario: VRF fallback — timeout sin respuesta en 60s**

```gherkin
  Scenario: VRF no llega en 60s → timeout y cancelación del duelo
    Given un duelo ACTIVE (VRF_PENDING) creado hace 60 segundos
    When el VRF callback no llegó después de 60s (timeout)
    Then el worker cancela el duelo
    Y libera el escrow de vuelta a ambos jugadores (2 USDC cada uno)
    And emite DuelCancelled(player, reason: "vrf-timeout") on-chain
    And notifica { type: "duel-cancelled", reason: "vrf-timeout" } a ambos jugadores
```

- [ ] **Scenario: VRF seed utilizado correctamente (verificación on-chain)**

```gherkin
  Scenario: VRF seed verificado on-chain — seed correcto para juego seleccionado
    Given un duelo Pong entre P1 (10 pongs) y P2 (9 pongs)
    Y el VRF seed = 5 (dentro de range 0-10)
    When el worker interpreta el seed para Pong: seed < 5 → P1 wins, seed > 5 → P2 wins, seed == 5 → draw
    Then si seed = 5: empate (DRAW) — ambos reciben 50/50
    And si seed = 3: P1_gana (porque P1 tiene más pongs + seed < 5)
    And si seed = 7: P2_gana (porque P2 tiene más pongs + seed > 5)
```

---

## Resumen

### Escenarios por Dominio

| Dominio | Escenarios Estimados | Prioridad | Completados |
|---------|---------------------|-----------|-------------|
| 1. Resolución Pong (flujo principal + validaciones) | ~30 | 🟡 IMPORTANT | 0 |
| 2. Resolución Chess (engine + anti-cheat) | ~25 | 🟡 IMPORTANT | 0 |
| 3. Distribución premios y fees | ~20 | 🟡 IMPORTANT | 0 |
| 4. Anti-cheat (engine detection, timing, multi-game) | ~15 | 🟡 IMPORTANT | 0 |
| 5. VRF integration (request, timeout, seed) | ~20 | 🟡 IMPORTANT | 0 |
| **TOTAL** | **~80-100** | **🟡 IMPORTANT** | **0** |

### Desglose de Prioridad

| Prioridad | Cantidad | Cobertura |
|-----------|----------|-----------|
| 🟡 IMPORTANT | ~60 | Game resolution, prize distribution, VRF integration |
| 🔴 CRITICAL | ~20 | Anti-cheat (engine detection — funds at stake) |
| 🟢 NICE-TO-HAVE | ~0 | Post-game analysis, edge case calculations |