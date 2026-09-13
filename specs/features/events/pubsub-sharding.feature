@bdd @events @pubsub @sharding
Feature: Difusión con sharding por jugador vía Redis Pub/Sub
  Como equipo de CryptoDuels
  Quiero que las notificaciones se difundan solo a los workers donde están conectados los jugadores afectados
  Para evitar broadcast innecesario a workers que no tienen jugadores relevantes conectados

  @bdd @critical
  Scenario: Difusión sharded — solo workers con jugadores relevantes reciben el evento
    Given un worker con pubsub coordinator y canal de notificacion por jugador inicializado
    And un jugador "0x0000000000000000000000000000000000000abc" conectado al worker
    And un jugador "0x0000000000000000000000000000000000000def" conectado a otro worker
    And un jugador "0x0000000000000000000000000000000000000ghi" conectado a un tercer worker sin relacion con el evento
    When un worker procesa evento on-chain y publica notificacion sharded al canal "worker:notify:0x0000000000000000000000000000000000000abc"