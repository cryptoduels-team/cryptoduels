Feature: Timeouts de la cola de emparejamiento (C5)
  Como jugador del lobby
  Quiero que mi posicion en la cola tenga un tiempo maximo de espera
  Para que no quede atrapado indefinidamente sin emparejamiento

  @bdd @critical @c5
  Scenario: Iniciar timeout para jugador en cola
    Given TIER_1 (entry 1 USDC) timeout = 30 segundos
    When el jugador "0xaaa" entra en cola TIER_1
    Then el jugador "0xaaa" tiene un timeout activo

  @bdd @critical @c5
  Scenario: Cancelar timeout cuando jugador abandona cola
    Given el jugador "0xaaa" tiene un timeout activo TIER_1
    When el jugador "0xaaa" abandona la cola
    Then el jugador "0xaaa" no tiene timeout activo

  @bdd @critical @c5
  Scenario: Cancelar timeout cuando jugador es emparejado
    Given un jugador "0xaaa" en cola TIER_1 con timeout activo
    And un jugador "0xbbb" en cola TIER_1 con timeout activo
    When el jugador "0xaaa" es emparejado
    Then ambos jugadores no tienen timeout activo

  @bdd @critical @c5
  Scenario: Mapa de timeout por tier — TIER_1 (entry 1 USDC) = 30s
    Given TIER_1 (entry 1 USDC) timeout = 30 segundos
    Then el timeout para entry 1 USDC es 30 segundos

  @bdd @critical @c5
  Scenario: Mapa de timeout por tier — TIER_2 (entry 5 USDC) = 45s
    Given TIER_2 (entry 5 USDC) timeout = 45 segundos
    Then el timeout para entry 5 USDC es 45 segundos

  @bdd @critical @c5
  Scenario: Mapa de timeout por tier — TIER_3 (entry 10 USDC) = 60s
    Given TIER_3 (entry 10 USDC) timeout = 60 segundos
    Then el timeout para entry 10 USDC es 60 segundos

  @bdd @critical @c5
  Scenario: Mapa de timeout por tier — TIER_5 (entry 50 USDC) = 120s
    Given TIER_5 (entry 50 USDC) timeout = 120 segundos
    Then el timeout para entry 50 USDC es 120 segundos

  @bdd @critical @c5
  Scenario: Mapa de timeout por tier — TIER_6 (entry 100 USDC) = 60s
    Given TIER_6 (entry 100 USDC) timeout = 60 segundos
    Then el timeout para entry 100 USDC es 60 segundos

  @bdd @critical @c5
  Scenario: Timeout por defecto para tier desconocido (60s)
    Given un tier desconocido con entry 250 USDC
    Then el timeout por defecto es 60 segundos

  @bdd @critical @c5 @redis
  Scenario: expireStaleQueueEntries elimina entradas vencidas
    Given jugadores con entradas vencidas en TIER_1
    When se ejecuta expireStaleQueueEntries en TIER_1
    Then las entradas vencidas son eliminadas
    And los jugadores vencidos se almacenan en stalePlayers

  @bdd @critical @c5 @redis
  Scenario: expireStaleQueueEntries notifica jugadores eliminados
    Given jugadores con entradas vencidas en TIER_1 con notificacion
    When se ejecuta expireStaleQueueEntries en TIER_1
    Then los jugadores eliminados reciben notificacion queue:timeout

  @bdd @critical @c5
  Scenario: hasPendingTimeout verifica timer activo
    Given el jugador "0xaaa" tiene un timeout activo TIER_1
    When se verifica hasPendingTimeout para "0xaaa"
    Then hasPendingTimeout devuelve "true"
    And se verifica hasPendingTimeout para "0x999"
    Then hasPendingTimeout devuelve "false"

  @bdd @critical @c5
  Scenario: getPendingTimeoutCount cuenta timers activos
    Given el jugador "0xaaa" tiene un timeout activo TIER_1
    And el jugador "0xbbb" tiene un timeout activo TIER_1
    When se consulta getPendingTimeoutCount
    Then el conteo de timeouts activos es 2

  @bdd @skip @critical @c5
  Scenario: MAX_REARM_RETRIES = 3 agotamiento
    Given el jugador "0xaaa" tiene un timeout activo TIER_1
    And el timeout falla repetidamente
    When se agotan MAX_REARM_RETRIES intentos
    Then el timeout no se rearma mas
    And se llama al handler de agotamiento

  @bdd @critical @c5
  Scenario: timer.unref() no bloquea el proceso
    Given el jugador "0xaaa" tiene un timeout activo TIER_1
    Then el timer tiene unref() llamado

  @bdd @critical @c5
  Scenario: Cancelar todos los timeouts
    Given el jugador "0xaaa" tiene un timeout activo TIER_1
    And el jugador "0xbbb" tiene un timeout activo TIER_3
    When se ejecuta cancelAllQueueTimeouts
    Then no hay timeouts activos
    And el conteo de timeouts activos es 0

  @bdd @skip @critical @c5
  Scenario: Timeout no se reinicia al reconectar (continua cuenta atras)
    Given el jugador "0xaaa" tiene un timeout activo TIER_1
    When el jugador "0xaaa" reconecta
    Then el timeout no se reinicia
    And el jugador "0xaaa" sigue con timeout activo

  @bdd @critical @c5
  Scenario: Tier con timeout 0 (desactivado)
    Given un tier con entry 0 USDC (timeout 60)
    Then el timeout para entry 0 USDC es 60 segundos

  @bdd @important @c5
  Scenario: Timeout se mantiene tras reconexión (continua countdown)
    Given el jugador "0xaaa" tiene un timeout activo TIER_1
    When el jugador "0xaaa" se desconecta
    And el jugador "0xaaa" se reconecta
    Then el timeout no se reinicia
    And el jugador "0xaaa" sigue con timeout activo

  @bdd @important @c5
  Scenario: Fallo de worker — cooldown de matchmaking se activa
    Given el motor de matchmaking esta vacio
    When se produce un fallo de motor
    Then el matchmaking se pausa temporalmente
    And las uniones a cola reciben { errorCode: "INTERNAL_ERROR" }

  @bdd @critical @c5
  Scenario: Reiniciar timeout tras reconexión (restartQueueTimeout)
    Given el jugador "0xaaa" tiene un timeout activo TIER_1
    And el tiempo restante del timeout es de 20 segundos
    When se reinicia el timeout para "0xaaa"
    Then el jugador "0xaaa" tiene un timeout activo
    And el timeout tiene 20 segundos restantes (no reset)

  @bdd @critical @c5
  Scenario: Timeout de 30s para TIER_1 (entry 1 USDC) se dispara
    Given TIER_1 (entry 1 USDC) timeout = 30 segundos
    And el jugador "0xaaa" entra en cola TIER_1
    When el timeout de 30 segundos expira
    Then el jugador "0xaaa" se remueve de la cola
    And el jugador "0xaaa" no tiene timeout activo