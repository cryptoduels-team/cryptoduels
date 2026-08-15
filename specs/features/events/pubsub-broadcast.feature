@bdd @events @pubsub @broadcast
Feature: Difusión de eventos on-chain via Redis Pub/Sub
  Como equipo de CryptoDuels
  Quiero que las notificaciones de eventos on-chain se difundan entre todos los workers en ejecucion
  Para que cada worker pueda avisar a los jugadores conectados a su instancia, aunque el evento se haya procesado en otro worker

  @bdd @critical
  Scenario: Difusión de notificacion de emparejamiento entre workers
    Given un worker con pubsub coordinator inicializado
    And un jugador "0x0000000000000000000000000000000000000abc" conectado al worker y en cola TIER_1
    And un jugador "0x0000000000000000000000000000000000000def" conectado a otro worker y en cola TIER_1
    When un otro worker encuentra emparejamiento entre los dos jugadores y publica en Redis channel "matchmaking:events"
    Then ambos workers deberian recibir el evento de Redis
    And el worker que maneja jugador 1 deberia notificar con mensaje de emparejamiento en su sesion WS
    And el worker que maneja jugador 2 deberia notificar con mensaje de emparejamiento en su sesion WS
    And deberia registrarse evento de difusion de emparejamiento

  @bdd @critical
  Scenario: Difusión de notificacion de resolucion de duelo entre workers
    Given un worker con pubsub coordinator inicializado
    And un jugador "0x0000000000000000000000000000000000000abc" conectado al worker en duelo activo
    And un jugador "0x0000000000000000000000000000000000000def" conectado a otro worker en duelo activo
    When un otro worker procesa resolucion de duelo con resultado "WIN" y publica en Redis channel "duel:events"
    Then ambos workers deberian recibir el evento de Redis
    And el worker que maneja jugador 1 deberia notificar resultado de duelo en su sesion WS
    And el worker que maneja jugador 2 deberia notificar resultado de duelo en su sesion WS

  @bdd
  Scenario: Difusión de notificacion de balance actualizado entre workers
    Given un worker con pubsub coordinator inicializado
    And un jugador "0x0000000000000000000000000000000000000abc" conectado al worker y en cola TIER_1
    And un jugador "0x0000000000000000000000000000000000000def" conectado a otro worker y en cola TIER_1
    When un otro worker procesa deposito y publica actualizacion de balance "USDC:deposit" en Redis channel "balance:events"
    Then ambos workers deberian recibir el evento de Redis
    And el worker que maneja jugador 1 deberia notificar balance actualizado en su sesion WS
    And el worker que maneja jugador 2 deberia notificar balance actualizado en su sesion WS
