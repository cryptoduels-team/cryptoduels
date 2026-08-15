@bdd
Feature: Retry con backoff exponencial

  Como sistema backend
  Quiero reintentar llamadas fallidas con backoff
  Para no sobrecargar servicios temporariamente inestables

  @critical
  @bdd
Scenario: Retry con decorrelated jitter (3 intentos)
    Given un retry config: maxRetries=3, baseDelayMs=200, maxDelayMs=10000
    When se ejecuta una funcion que falla en el primer intento
    Then el retry reintentara hasta 3 veces (4 intentos total)
    And cada retry tiene delay con decorrelated jitter
    And se registra { event: "retry", action: "retrying", attempt: 1 }
    And se registra { event: "retry", action: "retrying", attempt: 2 }

  @bdd
Scenario: Retry se detiene en error no retryable
    Given un retry config con shouldRetry = { solo errores transitorios }
    When se ejecuta una funcion que falla con error NO retryable
    Then el retry NO reintentar (primer intento)
    And lanza el error original inmediatamente
    And se registra { event: "retry", action: "skipped", reason: "not-retryable" }

  @bdd
Scenario: Retry agota todos los intentos
    Given un retry config: maxRetries=3, baseDelayMs=200
    When se ejecuta una funcion que falla en TODOS los intentos
    Then el retry agota los 3 reintentos (4 intentos total)
    And lanza el error del ultimo intento
    And se registra { event: "retry", action: "exhausted", attempts: 4 }

  @skip
  @bdd
Scenario: Retry respeta maxDelayMs (cap)
    Given un retry config: maxRetries=10, baseDelayMs=500, maxDelayMs=1000
    When se ejecuta una funcion que falla en el primer intento
    Then cada delay nunca supera maxDelayMs (1000ms)
    And el retry agota los 10 reintentos (11 intentos total)

  @bdd
Scenario: Retry con AbortSignal puede cancelar
    Given un retry config con AbortSignal
    When se cancela el signal durante el retry
    And el retry lanza el error de cancelacion
    And no se realizan mas intentos

  @bdd
Scenario: isTransientError detecta errores de red
    Given el error "ECONNREFUSED"
    When se evalua isTransientError(error)
    Then devuelve true (conexion rechazada)

    Given el error "ETIMEDOUT"
    When se evalua isTransientError(error)
    Then devuelve true (timeout)

    Given el error "502 Bad Gateway"
    When se evalua isTransientError(error)
    Then devuelve true (error transitorio HTTP)

    Given el error "503 Service Unavailable"
    When se evalua isTransientError(error)
    Then devuelve true (servicio no disponible)

    Given el error "504 Gateway Timeout"
    When se evalua isTransientError(error)
    Then devuelve true (gateway timeout)

    Given el error "request timeout"
    When se evalua isTransientError(error)
    Then devuelve true (timeout de peticion)

    Given el error "Error: InsufficientBalance"
    When se evalua isTransientError(error)
    Then devuelve falso (error de negocio, no retryable)

    Given el error "Error: NotEnoughAllowance"
    When se evalua isTransientError(error)
    Then devuelve falso (error de negocio, no retryable)
