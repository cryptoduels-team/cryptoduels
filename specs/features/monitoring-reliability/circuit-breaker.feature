@bdd
Feature: Circuit breaker para RPC

  Como sistema backend
  Quiero detectar caidas de RPC And desconectar graceful
  Para no sobrecargar con llamadas RPC fallidas

  @critical
@bdd
Scenario: Circuit breaker abre despues de 5 fallos consecutivos
    Given un circuit breaker con failureThreshold de 5 y resetTimeoutMs de 30000
    When se ejecutan 5 llamadas que fallan con error transitorio
    Then el circuit breaker transiciona a estado OPEN
    And el siguiente execute() lanza CircuitOpenError
    And se registra { event: "circuit-breaker", action: "opened", name: "test", consecutiveFailures: 5 }

  @critical
  @bdd
Scenario: Circuit breaker en estado half-open (prueba de recuperacion)
    Given un circuit breaker en estado OPEN que abrio hace 30 segundos
    When se consulta el currentState (auto-transition OPEN -> HALF_OPEN)
    Then el circuit breaker transiciona a estado HALF_OPEN
    And un execute() exitoso transiciona a CLOSED (recuperado)
    And el contador de fallos se resetea a 0

  @bdd
Scenario: Circuit breaker se cierra tras prueba exitosa (half-open -> closed)
    Given un circuit breaker en estado HALF_OPEN
    When se ejecuta una llamada exitosa
    Then el circuit breaker transiciona a CLOSED (recuperado)
    And las llamadas normales proceden sin error
    And se registra { event: "circuit-breaker", action: "closed", name: "test" }

  @bdd
Scenario: Circuit breaker reabre si la prueba de half-open falla
    Given un circuit breaker en estado HALF_OPEN
    When se ejecuta una llamada que falla
    Then el circuit breaker transiciona a OPEN (reabre)
    And se reinicia el cooldown de 30s

  @bdd
Scenario: Circuit breaker con threshold configurable por servicio
    Given un circuit breaker con failureThreshold de 2
    When se ejecutan 1 llamadas que fallan (menos de 2)
    Then el circuit breaker permanece CLOSED (1 < 2)
    And se ejecutan 2 llamadas que fallan (igual a 2)
    Then el circuit breaker transiciona a OPEN (2 >= 2)

  @bdd
Scenario: Circuit breaker no cuenta errores no transitorios como fallos
    Given un circuit breaker con isFailure = { solo errores transitorios }
    When se ejecuta una llamada que falla con error NO transitorio
    Then el circuit breaker NO incrementa el contador de fallos
    And permanece CLOSED a pesar del error

  @bdd
Scenario: Circuit breaker resetea fallos tras exit
    Given un circuit breaker con failureThreshold de 3
    When se ejecutan 2 llamadas que fallan
    And se ejecuta 1 llamada exitosa
    And se ejecutan 2 llamadas que fallan de nuevo
    Then el circuit breaker permanece CLOSED (2 < 3, contador reseteado)

  @bdd
Scenario: Half-open limita concurrent probe calls
    Given un circuit breaker con halfOpenMax de 1
    When el breaker esta en HALF_OPEN
    And se ejecuta 1 probe call exitoso
    Then el breaker transiciona a CLOSED (limite alcanzado)
    And un segundo probe call no se ejecuta (ya CLOSED)
