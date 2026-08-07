@bdd
Feature: Heartbeat y keep-alive

  Como servidor
  Quiero mantener las conexiones activas via ping/pong
  Para detectar clientes desconectados

  @bdd @critical
  Scenario: Heartbeat ping/pong cada 30 segundos
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000001"
    When avanzo el tiempo 30 segundos
    And ejecuto el heartbeat tick
    Then el servidor envia ping al jugador
    And la conexion se mantiene activa

  @bdd @critical
  Scenario: Cliente no responde pong → conexion cerrada
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000002"
    When avanzo el tiempo 30 segundos
    And ejecuto el heartbeat tick sin respuesta pong
    Then la conexion del jugador se cierra

  @bdd
  Scenario: Heartbeat no interrumpe duelo activo
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000003"
    And el jugador esta en un duelo activo
    When avanzo el tiempo 30 segundos
    And ejecuto el heartbeat tick
    Then el duelo permanece activo
    And la latencia se registra
