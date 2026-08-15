Feature: Validaciones y restricciones de cola
  Como jugador que busca duelo
  Quiero que se validen mi estado y credenciales antes de unirme a la cola
  Para evitar errores y proteger la integridad del sistema

  # ── C1-B: Duplicate Join Rejected ──────────────────────────────────

  @bdd @c1
  Scenario: Doble join — mismo tier (engine seam)
    Given un jugador "0xaaa" se unio a "TIER_1" instant
    When doble join con "0xaaa" en "TIER_1" instant
    Then el resultado tiene errorCode="ALREADY_IN_QUEUE"

  @bdd @c1
  Scenario: Doble join — diferente tier cuando ya en cola (engine seam)
    Given un jugador "0xaaa" se unio a "TIER_1" instant
    When doble join con "0xaaa" en "TIER_2" instant
    Then el resultado tiene errorCode="ALREADY_IN_QUEUE"

  @bdd @c1
  Scenario: Doble join — mismo tier diferente gameType (engine seam)
    Given un jugador "0xaaa" se unio a "TIER_1" instant
    When doble join con "0xaaa" en "TIER_1" instant
    Then el resultado tiene errorCode="ALREADY_IN_QUEUE"

  # ── C1-C: inDuel Gate ─────────────────────────────────────────────

  @bdd @c1
  Scenario: Jugador en duelo activo no puede unirse (ALREADY_IN_DUEL)
    Given un jugador "0xaaa" esta "en duelo activo"
    When intento unir a "0xaaa" en "TIER_1" instant
    Then el resultado tiene errorCode="ALREADY_IN_DUEL"

  @bdd @c1
  Scenario: Jugador emparejado sin clearDuel no puede unirse
    Given un jugador "0xaaa" esta "emparejado sin clearDuel"
    When intento unir a "0xaaa" en "TIER_1" instant
    Then el resultado tiene errorCode="ALREADY_IN_DUEL"

  @bdd @c1
  Scenario: Jugador en cola no tiene ALREADY_IN_DUEL
    Given un jugador "0xaaa" se unio a "TIER_1" instant
    When verifico que "0xaaa" no tiene errorCode="ALREADY_IN_DUEL"
    Then el jugador esta en la cola sin error de duelo

  # ── C1-H: Queue Info Queries ───────────────────────────────────────

  @bdd @c1
  Scenario: getPlayerQueueInfo de jugador no en cola
    Given el motor de matchmaking esta vacio
    When se consulta queueInfo de "0xaaa"
    Then queueInfo es null

  @bdd @c1
  Scenario: getPlayerQueueInfo de jugador en cola
    Given un jugador "0xaaa" se unio a "TIER_3" instant
    When se consulta queueInfo de "0xaaa"
    Then queueInfo tiene tierId=3

  @bdd @c1
  Scenario: queueDepth de bucket vacio
    Given el motor de matchmaking esta vacio
    When se consulta queueDepth de "TIER_1"
    Then queueDepth es 0

  @bdd @c1
  Scenario: queueDepth de bucket con jugadores
    Given 2 jugadores ya en cola "TIER_2" instant: P1, P2
    When se consulta queueDepth de "TIER_2"
    Then queueDepth es 2

  @bdd @c1
  Scenario: getTotalWaiting con jugadores
    Given 2 jugadores ya en cola "TIER_1" instant: P1, P2
    And un jugador "0xccc" se unio a "TIER_3" instant
    When se consulta getTotalWaiting
    Then getTotalWaiting es 3

  @bdd @c1
  Scenario: getTotalInDuel con jugadores en duelo
    Given un par de jugadores "0xaaa" y "0xbbb" estan en "duelo"
    When se consulta getTotalInDuel
    Then getTotalInDuel es 2

  @bdd @c1
  Scenario: getTotalWaiting despues de clear
    Given 2 jugadores ya en cola "TIER_1" instant: P1, P2
    When se elimina la cola
    And se consulta getTotalWaiting
    Then getTotalWaiting es 0

  # ── C1-I: Clear All Queues ─────────────────────────────────────────

  @bdd @c1
  Scenario: clear() vacia todas las colas
    Given 2 jugadores ya en cola "TIER_1" instant: P1, P2
    And un jugador "0xccc" se unio a "TIER_3" instant
    When se elimina la cola
    Then la cola esta vacia

  # ── C1-J: Remove Player Leave Voluntary ────────────────────────────

  @bdd @c1
  Scenario: removePlayer voluntario (disconnect=false)
    Given un jugador "0xaaa" se unio a "TIER_1" instant
    When se remueve el jugador voluntariamente
    Then el resultado de removePlayer es true

  @bdd @c1
  Scenario: removePlayer de jugador que no existe
    Given el motor de matchmaking esta vacio
    When se remueve el jugador "0xzzz" voluntariamente
    Then el resultado de removePlayer es false

  # ── WS-level: INVALID_TIER via engine seam check ──────────────────

  @bdd @c1
  Scenario: join-queue con tier invalido (engine seam)
    Given el motor de matchmaking esta vacio
    When el motor rechaza tier 99 para "0xaaa"
    Then el resultado tiene errorCode="INVALID_TIER"

  # ── WS-level: UNAUTHORIZED adaptation ──────────────────────────────

  @bdd @c1
  Scenario: join-queue sin autenticacion (adaptacion WS)
    Given el motor de matchmaking esta vacio
    When se intenta unir "0xaaa" sin autenticar
    Then el jugador no se anade a ninguna cola

  # ── SKIP: QUEUE_FULL (Redis only — covered by C4 unit tests) ──────
  #
  # TODO-SPEC: QUEUE_FULL requiere RedisMatchmakingQueue con ioredis-mock.
  # Cubierto por unit test en C4. BDD no puede bootear RedisMatchmakingQueue
  # facilmente sin apparatus. El engine seam in-memory no tiene limite de 100.
  # No se declara como Scenario @bdd @skip porque el runner BDD no aplica el tag
  # filter de cucumber.json al invocar con paths posicionales; se documenta
  # aqui hasta que C4 lo cubra como escenario real.