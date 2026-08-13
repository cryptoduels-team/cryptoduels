@bdd @skip
Feature: Graceful shutdown

  Como sistema backend
  Quiero apagar el worker graceful
  Para no interrumpir a los jugadores activos

  @skip
  Scenario: Shutdown set health state a draining
    Given un worker con health server en estado "ready"
    When se inicia graceful shutdown (llama shutdown("SIGTERM"))
    Then el health server transiciona a estado "draining"
    And se registra { event: "worker:shutdown_start", signal: "SIGTERM" }

  @skip
  Scenario: Shutdown detiene el reaper de duelos
    Given un worker con duel reaper corriendo
    When se inicia graceful shutdown
    Then el duel reaper se detiene (interval clear)
    And se registra { event: "reaper:stopped" }

  @skip
  Scenario: Shutdown detiene el balance monitor
    Given un worker con balance monitor corriendo
    When se inicia graceful shutdown
    Then el balance monitor se detiene (interval clear)
    And el pause controller resume (clear pause)

  @skip
  Scenario: Shutdown cierra todas las sesiones WS
    Given un worker con sesiones WS activas
    When se inicia graceful shutdown
    Then se cierran todas las sesiones WS con close code SERVER_SHUTDOWN
    And se registra { event: "ws:close", code: 1012, reason: "Server shutting down" }

  @skip
  Scenario: Shutdown detiene el heartbeat
    Given un worker con heartbeat corriendo
    When se inicia graceful shutdown
    Then el heartbeat se detiene

  @skip
  Scenario: Shutdown detiene el stats broadcaster
    Given un worker con stats broadcaster corriendo
    When se inicia graceful shutdown
    Then el stats broadcaster se detiene

  @skip
  Scenario: Shutdown limpia listeners del event bus
    Given un worker con event bus con listeners
    When se inicia graceful shutdown
    Then se remueven todos los listeners del bus

  @skip
  Scenario: Shutdown desconecta Redis si esta activo
    Given un worker con Redis conectado
    When se inicia graceful shutdown
    Then se desconecta Redis
    And se registra { event: "redis:disconnect" }

  @skip
  Scenario: Shutdown cierra el servidor HTTP
    Given un worker con health server escuchando
    When se inicia graceful shutdown
    Then el servidor HTTP se cierra
    And se registra { event: "health:server_closed" }

  @skip
  Scenario: Shutdown completa se registra como completo
    Given un worker con todos los componentes activos
    When se inicia graceful shutdown (todos los componentes se paran)
    Then se registra { event: "worker:shutdown_complete", signal: "SIGTERM" }
    And el proceso exit(0)

  @skip
  Scenario: Shutdown ignora senales duplicadas
    Given un worker que ya esta en shutdown (isShuttingDown = true)
    When se envia SIGTERM de nuevo
    Then el shutdown NO se ejecuta dos veces (doble proteccion)
    And isShuttingDown permanece true

  @skip
  Scenario: Shutdown tiene watchdog timer
    Given un worker con drainingSeconds = 30
    When se inicia graceful shutdown
    Then se programa un watchdog de (30-2)*1000 = 28000ms
    And si el watchdog dispara se ejecuta exit(1) (force kill)