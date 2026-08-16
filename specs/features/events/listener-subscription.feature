@events @listener
Feature: Suscripcion a eventos on-chain del Vault

  Como operador del worker
  Quiero escuchar eventos on-chain del Vault contract
  Para procesar cambios de estado en tiempo real y mantener Redis sincronizado

  Background:
    Given el worker esta inicializado con EventListener y EventProcessor

  @bdd @critical
  Scenario: Suscripcion a eventos DuelCreated on-chain
    When se procesa evento DuelCreated
    Then el handler deberia invocarse una vez
    And deberia emitirse el evento DuelCreated
    And deberian notificarse los jugadores

  @bdd @critical
  Scenario: Suscripcion a eventos DuelResolved on-chain
    When se procesa evento DuelCreated
    And se procesa evento DuelResolved
    Then el handler deberia invocarse una vez
    And deberia emitirse el evento DuelResolved
    And deberia emitirse evento WS

  @bdd @critical
  Scenario: Suscripcion a eventos Deposited on-chain
    When se procesa evento Deposited
    Then se proceso el evento Deposited
    And deberia emitirse el evento BalanceChanged

  @bdd @critical
  Scenario: Suscripcion a eventos Withdrawn on-chain
    When se procesa evento Withdrawn
    Then el handler deberia invocarse una vez
    And deberia emitirse el evento BalanceChanged

  @bdd @critical
  Scenario: Suscripcion a eventos DuelCancelled on-chain
    When se procesa evento DuelCreated
    And se procesa evento DuelCancelled
    Then el handler deberia invocarse una vez
    And deberia emitirse el evento DuelCancelled
    And deberia emitirse evento WS