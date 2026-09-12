@bdd @graceful-shutdown
Feature: Graceful shutdown

  Como sistema backend
  Quiero apagar el worker graceful
  Para no interrumpir a los jugadores activos

  @bdd
  Scenario: Shutdown set health state a draining
    Given un health server en estado "ready"
    When se inicia graceful shutdown (llama shutdown("SIGTERM"))
    Then el health server transiciona a estado "draining"
    And se registra { event: "worker:shutdown_start", signal: "SIGTERM" }

  # GAP: These scenarios need per-scenario health server isolation.
  # The ShutdownOrchestrator closes the shared health server, causing
  # subsequent Before hooks to fail. Fix: each scenario needs its own
  # health server instance (not shared via _tracker). Coverage is
  # partially provided by "Shutdown set health state a draining" which
  # exercises the full orchestrator including reaper/bus/sessions.
  # Remaining per-component verification should use unit tests (Vitest).

  @skip
  @bdd
  Scenario: Shutdown detiene el reaper de duelos
    Given un health server en estado "ready" con un duel reaper corriendo
    When se inicia graceful shutdown
    Then el duel reaper se detiene (interval clear)
    And se registra { event: "reaper:stopped" }

  @skip
  @bdd
  Scenario: Shutdown detiene el balance monitor
    Given un health server en estado "ready" con un balance monitor corriendo
    When se inicia graceful shutdown
    Then el balance monitor se detiene (interval clear)
    And el pause controller resume (clear pause)

  @bdd
  Scenario: Shutdown cierra todas las sesiones WS
    Given un worker con sesiones WS activas
    When se inicia graceful shutdown
    Then se cierran todas las sesiones WS con close code SERVER_SHUTDOWN (4009)
    And se registra { event: "ws:close", code: 4009, reason: "Server shutting down" }

  @skip
  @bdd
  Scenario: Shutdown detiene el heartbeat
    Given un health server en estado "ready" con heartbeat corriendo
    When se inicia graceful shutdown
    Then el heartbeat se detiene

  @skip
  @bdd
  Scenario: Shutdown detiene el stats broadcaster
    Given un health server en estado "ready" con stats broadcaster corriendo
    When se inicia graceful shutdown
    Then el stats broadcaster se detiene

  @skip
  @bdd
  Scenario: Shutdown limpia listeners del event bus
    Given un health server en estado "ready" con event bus con listeners
    When se inicia graceful shutdown
    Then se remueven todos los listeners del bus

  @skip
  @bdd
  Scenario: Shutdown desconecta Redis
    Given un health server en estado "ready" con Redis activo
    When se inicia graceful shutdown
    Then se desconecta Redis

  # GAP: "Given un health server escuchando" step is undefined.
  # Needs: a Given step that creates a health server listening on a port
  # without setting a specific state, or the scenario should reuse the
  # existing "ready" state Given.

  @skip
  @bdd
  Scenario: Shutdown cierra el servidor HTTP
    Given un health server escuchando
    When se inicia graceful shutdown
    Then el health server se cierra
    And se registra { event: "health:server_closed" }

  @skip
  @bdd
  Scenario: Shutdown se registra como completo
    Given un health server en estado "ready" con todos los componentes activos
    When se inicia graceful shutdown (todos los componentes se paran)
    Then se registra { event: "worker:shutdown_complete", signal: "SIGTERM" }
    And el proceso exit(0)

  @bdd
  Scenario: Shutdown ignora señales duplicadas
    Given un worker que ya esta en shutdown (isShuttingDown = true)
    When se envia SIGTERM de nuevo
    Then el shutdown NO se ejecuta dos veces (doble proteccion)
    And isShuttingDown permanece true

  # GAP: Requires @fake-timers tag for time control. The watchdog timer
  # scenario needs vi.useFakeTimers() installed in the Before hook.
  # Add @fake-timers tag and fix the Before hook to install fake timers
  # for this specific scenario.

  @skip
  @bdd
  Scenario: Shutdown tiene watchdog timer
    Given un health server en estado "ready" con drainingSeconds = 30
    When se inicia graceful shutdown
    And un watchdog timer esta programado para 28000ms
    Then si el watchdog dispara se ejecuta exit(1) (force kill)
