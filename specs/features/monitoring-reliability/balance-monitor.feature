@bdd
Feature: Operator balance monitor

  Como sistema de monitoring
  Quiero verificar el balance del operador periodicamente
  Para detectar problemas de fondos y pausar matchmaking si es necesario

  @bdd
Scenario: Monitor detecta balance HEALTHY (>= 5 RON)
    Given un balance monitor con operator balance = 10 RON
    When se ejecuta un check
    Then el tier evaluado es "HEALTHY"
    And no se dispara callback de tier change
    And se registra { event: "balance", tier: "HEALTHY", action: "initial_tier" }

  @bdd
Scenario: Monitor detecta balance WARNING (< 5 RON)
    Given un balance monitor con operator balance = 3 RON
    When se ejecutan 2 checks consecutivos con balance = 3 RON
    Then el tier evaluado es "WARNING"
    And se registra { event: "balance", tier: "WARNING", action: "warning" }

  @bdd
Scenario: Monitor detecta balance CRITICAL (< 1 RON)
    Given un balance monitor con operator balance = 0.5 RON
    When se ejecutan 2 checks consecutivos con balance = 0.5 RON
    Then el tier evaluado es "CRITICAL"
    And se registra { event: "balance", tier: "CRITICAL", action: "critical" }

  @bdd
Scenario: Monitor detecta balance EMERGENCY (< 0.1 RON)
    Given un balance monitor con operator balance = 0.05 RON
    When se ejecutan 2 checks consecutivos con balance = 0.05 RON
    Then el tier evaluado es "EMERGENCY"
    And matchmakingPaused = true (EMERGENCY pausa matchmaking)

  @bdd
Scenario: Monitor debounces tier transitions (2 checks)
    Given un balance monitor con balance = 0.05 RON
    When se ejecuta 1 check con balance = 0.05 RON
    Then NO se dispara el callback (solo 1 check, necesita 2)
    And committedTier permanece en el valor anterior

  @bdd
Scenario: Monitor no cambia tier si balance se recupera
    Given un balance monitor con committedTier = "EMERGENCY"
    And balance = 10 RON (HEALTHY)
    When se ejecutan 2 checks consecutivos con balance = 10 RON
    Then el tier cambia a "HEALTHY"
    And matchmakingPaused = false (HEALTHY reanuda matchmaking)

  @bdd
Scenario: Monitor no cambia tier si observacion es inconsistente
    Given un balance monitor con lastObservedTier = "CRITICAL"
    And balance = 10 RON (HEALTHY)  primera observacion
    When se ejecuta 1 check con balance = 10 RON
    And committedTier NO cambia (necesita 2 checks consecutivos)

  @bdd
Scenario: Monitor maneja RPC failure gracefully
    Given un balance monitor
    When la RPC falla (getBalance throws)
    Then se registra { event: "balance", action: "check_failed" }
    And se retorna el tier comprometido anterior sin cambios
    And no se dispara callback de tier change

  @bdd
Scenario: Monitor start es idempotente
    Given un balance monitor sin timer activo
    When se llama start() dos veces
    Then solo se crea un interval (idempotente)

  @bdd
Scenario: Monitor stop es idempotente
    Given un balance monitor con timer activo
    When se llama stop() dos veces
    Then el segundo stop no tiene efecto (idempotente)

  @bdd
Scenario: Monitor evalua tier staticamente
    Given balance = 10 RON (>= 5)
    When se evalua evaluateTier(10 RON)
    Then returns "HEALTHY"

    Given balance = 3 RON (>= 1, < 5)
    When se evalua evaluateTier(3 RON)
    Then returns "WARNING"

    Given balance = 0.5 RON (>= 0.1, < 1)
    When se evalua evaluateTier(0.5 RON)
    Then returns "CRITICAL"

    Given balance = 0.05 RON (< 0.1)
    When se evalua evaluateTier(0.05 RON)
    Then returns "EMERGENCY"
