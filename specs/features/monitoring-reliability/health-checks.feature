@bdd
Feature: Health checks del sistema

  Como sistema de monitoring
  Quiero verificar el estado de salud del worker
  Para detectar problemas antes de que afecten a los jugadores

  @bdd
  @critical
  @bdd
Scenario: Health check liveness /healthz retorna 200 OK
    Given un health server en estado "ready"
    When se hace una peticion GET /healthz
    Then el servidor responde 200 OK
    And el response body es { status: "ok", state: "ready" }
    And se registra { event: "healthcheck", action: "check", status: "healthy" }

  @bdd
Scenario: Health check liveness /healthz retorna 200 incluso en draining
    Given un health server en estado "draining"
    When se hace una peticion GET /healthz
    Then el servidor responde 200 OK
    And el response body es { status: "ok", state: "draining" }
    And el liveness probe siempre retorna 200 (nunca 503)

  @bdd
Scenario: Health check readiness /readyz retorna 200 cuando todo OK
    Given un health server en estado "ready" con RPC conectada
    When se hace una peticion GET /readyz
    Then el servidor responde 200 OK
    And el response body incluye { status: "ready", checks: { rpc: true } }

  @bdd
Scenario: Health check readiness /readyz retorna 503 cuando RPC caida
    Given un health server en estado "ready" con RPC desconectada
    When se hace una peticion GET /readyz
    Then el servidor responde 503 Service Unavailable
    And el response body incluye { status: "degraded", checks: { rpc: false } }

  @bdd
Scenario: Health check readiness /readyz retorna 503 cuando draining
    Given un health server en estado "draining"
    When se hace una peticion GET /readyz
    Then el servidor responde 503
    And el response body es { status: "draining" }

  @bdd
Scenario: Health check readiness /readyz retorna 503 cuando starting
    Given un health server en estado "starting"
    When se hace una peticion GET /readyz
    Then el servidor responde 503
    And el response body es { status: "starting" }

  @bdd
  Scenario: Health check metrics /metricsz retorna 404 sin METRICS_TOKEN configurado
    Given un health server en cualquier estado
    And la variable METRICS_TOKEN no esta configurada
    When se hace una peticion GET /metricsz
    Then el servidor responde 404
    And el response body es { error: "Not found" }

  @bdd
  Scenario: Health check metrics /metricsz rechaza bearer invalido con 404
    Given un health server en cualquier estado
    And la variable METRICS_TOKEN esta configurada como "secreto-metrics-test"
    When se hace una peticion GET /metricsz con bearer invalido
    Then el servidor responde 404
    And el response body es { error: "Not found" }

  @bdd
  Scenario: Health check metrics /metricsz retorna 200 con bearer valido
    Given un health server en cualquier estado
    And la variable METRICS_TOKEN esta configurada como "secreto-metrics-test"
    When se hace una peticion GET /metricsz autenticada
    Then el servidor responde 200 OK
    And el response body incluye { timestamp, rpc, matchmaking, duels, ws, delivery, redis }

  @bdd
Scenario: Health check endpoint desconocido retorna 404
    Given un health server en estado "ready"
    When se hace una peticion GET /unknown
    Then el servidor responde 404
    And el response body es { error: "Not found" }

  @bdd
Scenario: Health check con Redis health check habilitado
    Given un health server en estado "ready" con checkRedis habilitado
    And Redis responde PING OK
    When se hace una peticion GET /readyz
    Then el servidor responde 200 OK
    And el response body incluye { checks: { rpc: true, redis: true } }

  @bdd
Scenario: Health check con Redis health check falla
    Given un health server en estado "ready" con checkRedis habilitado
    And Redis NO responde PING
    When se hace una peticion GET /readyz
    Then el servidor responde 503
    And el response body incluye { checks: { rpc: true, redis: false } }

  @bdd
Scenario: Health check con matchmaking pausado
    Given un health server en estado "ready" con matchmaking pausado
    When se hace una peticion GET /readyz
    Then el servidor responde 503
    And el response body incluye { checks: { matchmakingPaused: true } }
    And el response body incluye { pauseReason }
