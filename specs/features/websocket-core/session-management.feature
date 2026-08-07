@bdd
Feature: Gestion de sesiones WebSocket

  Como servidor
  Quiero autenticar y gestionar sesiones de jugadores
  Para asegurar conexiones validas

  @bdd @critical
  Scenario: Autenticacion SIWE como primer mensaje post-connect
    Given una conexion WS abierta sin autenticar
    When el cliente envia auth SIWE con firma valida
    Then la sesion se establece correctamente
    And el jugador queda autenticado

  @bdd @critical
  Scenario: Autenticacion fallida cierra conexion
    Given una conexion WS abierta sin autenticar
    When el cliente envia auth SIWE con firma invalida
    Then la conexion se cierra con codigo 4001

  @bdd @critical
  Scenario: Auth timeout cierra conexion en 10 segundos
    Given una conexion WS abierta sin autenticar
    When avanzo el tiempo 10 segundos sin autenticar
    Then la conexion se cierra con codigo 4001

  @bdd @important
  Scenario: Logout cierra todas las conexiones del jugador
    Given un jugador "player-42" con 2 conexiones WS abiertas
    When el jugador envia logout desde una conexion
    Then las 2 conexiones se cierran
    And la sesion se elimina de Redis

  @bdd @important
  Scenario: Sesion reemplazada cierra conexion anterior
    Given un jugador "player-42" con sesion activa
    When el jugador se reconecta desde otra ventana
    Then la conexion anterior se cierra con codigo 4002
    And la nueva sesion se establece
