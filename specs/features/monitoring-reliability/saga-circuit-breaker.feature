@bdd
Feature: Saga circuit breaker -- createDuel

  Como sistema backend
  Quiero pausar todo matchmaking cuando createDuel falla
  Para no sobrecargar un contrato on-chain que no responde

  @critical
  @skip
  Scenario: Saga circuit breaker abre tras 3 fallos de createDuel
    Given el saga circuit breaker con failureThreshold=3
    When se ejecutan 3 sagas que fallan en createDuel on-chain
    Then el saga circuit breaker transiciona a OPEN
    And las siguientes sagas fallan inmediatamente (CircuitOpenError)
    And se registra { event: "circuit-breaker", action: "opened", name: "createDuel" }

  @skip
  Scenario: Saga circuit breaker se recupera tras cooldown
    Given el saga circuit breaker en OPEN
    When el cooldown de 30s expira (auto-transition a HALF_OPEN)
    And una saga tiene exito en createDuel on-chain
    Then el saga circuit breaker transiciona a CLOSED (recuperado)
    And las sagas proceden normalmente

  @skip
  Scenario: Saga circuit breaker reabre si la prueba falla
    Given el saga circuit breaker en HALF_OPEN
    When una saga falla en createDuel on-chain
    Then el saga circuit breaker transiciona a OPEN (reabre)
    And se reinicia el cooldown de 30s

  @skip
  Scenario: Saga circuit breaker es reseteable
    Given el saga circuit breaker en OPEN
    When se llama resetDuelCircuitBreaker()
    Then el breaker transiciona a CLOSED (reset manual)
    And las sagas proceden normalmente

  @skip
  Scenario: Saga circuit breaker es shared por todas las fuentes
    Given el saga circuit breaker con 3 fallos de bot
    When un humano intenta crear un duelo
    Then el humano tambien recibe CircuitOpenError (shared breaker)
    And el breaker no distingue entre humano y bot

  @skip
  Scenario: Saga compensa cuando createDuel falla
    Given una saga con match exitoso
    When createDuel on-chain falla
    Then se compensa: clearDuel para ambos jugadores
    And se re-queue a ambos jugadores
    And se notifica duel:cancelled a ambos jugadores
    And se registra { event: "saga", action: "compensated" }