@bdd
Feature: Duel reaper  deteccion de duelos stuck

  Como sistema backend
  Quiero detectar y limpiar duelos stuck en estado ACTIVE
  Para no dejar fondos bloqueados indefinidamente

  @skip
  @bdd
Scenario: Reaper detecta duelos que exceden timeout
    Given un duel reaper con intervalMs=1000, instantTimeoutMs=5000
    And un duelo ACTIVE que tiene 6000ms de antiguedad
    When se ejecuta un tick del reaper
    Then el reaper detecta el duelo como stale (6000ms > 5000ms)
    And verifica el estado on-chain del duelo

  @skip
  @bdd
Scenario: Reaper self-heals duelo ya resuelto on-chain
    Given un duelo ACTIVE in-memory pero RESOLVED on-chain
    When se ejecuta un tick del reaper
    Then el reaper se llama self-heal (RESOLVED on-chain)
    And actualiza el estado in-memory a RESOLVED
    And limpia el matchmaking inDuel para ambos jugadores
    And se registra { event: "reaper", action: "self_heal", duelStatus: "resolved" }

  @skip
  @bdd
Scenario: Reaper self-heals duelo ya cancelado on-chain
    Given un duelo ACTIVE in-memory pero CANCELLED on-chain
    When se ejecuta un tick del reaper
    Then el reaper se llama self-heal (CANCELLED on-chain)
    And actualiza el estado in-memory a CANCELLED
    And limpia el matchmaking inDuel para ambos jugadores
    And se registra { event: "reaper", action: "self_heal", duelStatus: "cancelled" }

  @skip
  @bdd
Scenario: Reaper no cancela si hay blocks insuficientes
    Given un duelo ACTIVE in-memory con timeout excedido
    And blocksElapsed < reaperEmergencyTimeoutBlocks
    When se ejecuta un tick del reaper
    Then el reaper NO llama emergencyCancel
    And el duelo permanece ACTIVE (soft timeout)
    And se registra { event: "reaper", action: "pending", reason: "soft_timeout" }

  @skip
  @bdd
Scenario: Reaper cancela emergency tras blocks suficientes
    Given un duelo ACTIVE in-memory con timeout excedido
    And blocksElapsed >= reaperEmergencyTimeoutBlocks
    When se ejecuta un tick del reaper
    Then el reaper llama emergencyCancel on-chain
    And espera confirmacion (waitForTransactionReceipt)
    And actualiza estado in-memory a CANCELLED
    And notifica a ambos jugadores (duel:force_cancelled)
    And limpia el matchmaking inDuel
    And se registra { event: "reaper", action: "emergency_cancel" }

  @skip
  @bdd
Scenario: Reaper tiene per-duel error isolation
    Given 3 duelos stale
    When uno falla con error de RPC
    Then los otros 2 duelos se procesan normalmente
    And se registra { event: "reaper", action: "error", duelId: "failing-duel" }
    And el error no bloquea el tick (finally cleanup)

  @skip
  @bdd
Scenario: Reaper no procesa si no hay duelos activos
    Given no hay duelos activos
    When se ejecuta un tick del reaper
    Then el reaper retorna temprano (sin procesar nada)
    And no se hacen llamadas a on-chain

  @skip
  @bdd
Scenario: Reaper valida config al construir
    Given un reaper config con reaperIntervalMs=0
    When se construye el reaper
    Then se lanza error "reaperIntervalMs must be positive"

    Given un reaper config con reaperInstantTimeoutMs=0
    When se construye el reaper
    Then se lanza error "reaperInstantTimeoutMs must be positive"

    Given un reaper config con reaperEmergencyTimeoutBlocks=0
    When se construye el reaper
    Then se lanza error "reaperEmergencyTimeoutBlocks must be positive"

  @skip
  @bdd
Scenario: Reaper start es idempotente
    Given un duel reaper sin interval
    When se llama start() dos veces
    Then solo se crea un interval (idempotente)

  @skip
  @bdd
Scenario: Reaper stop es idempotente
    Given un duel reaper con interval activo
    When se llama stop() dos veces
    Then el segundo stop no tiene efecto (idempotente)
