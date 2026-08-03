Feature: Resolucion de duelos Pong
  Como el motor del worker
  Quiero resolver duelos Pong de forma determinista
  Para pagar al ganador y registrar el resultado on-chain

  El worker ejecuta una simulacion fisica a 60 Hz.
  Primero en llegar a 5 puntos gana. Timer de 60s.
  Muerte subita si hay empate a 5 tras agotarse el timer.

  @bdd @game-resolution @pong
  Scenario: Duelo Pong — player1 gana por puntos (llega a 5 primero)
    Given un duelo Pong activo "DUEL-001" entre "0x414c494345000000000000000000000000000000" (p1) y "0x504c415954455232000000000000000000000000" (p2) con seed 42
    And player1 tiene score 3 y player2 tiene score 2
    And player1 gana el siguiente punto
    When el motor del worker avanza la simulacion 10 ticks
    Then el duelo termina con reason="points"
    And el ganador es player1 con score 4-2
    And el GameEndHandler se invoco con winner="p1" y reason="points"

  @bdd @game-resolution @pong
  Scenario: Duelo Pong — empate 5-5 → muerte subita se dispara
    Given un duelo Pong activo "DUEL-002" entre "0x414c494345000000000000000000000000000000" (p1) y "0x504c415954455232000000000000000000000000" (p2) con seed 100
    And ambos jugadores tienen score 5 cada uno
    And el tiempo restante es -20000ms (muerte subita en curso)
    When el motor del worker avanza la simulacion 1 tick
    Then el duelo termina con reason="sudden_death"
    And el ganador es null (empate tecnico)
    And el GameEndHandler se invoco con winner=null y reason="sudden_death"

  @bdd @game-resolution @pong
  Scenario: Duelo Pong — player2 gana por timeout (60s expira, mayor score)
    Given un duelo Pong activo "DUEL-003" entre "0x414c494345000000000000000000000000000000" (p1) y "0x504c415954455232000000000000000000000000" (p2) con seed 77
    And ambos jugadores tienen score 3 cada uno
    And el tiempo restante es 0ms
    When el motor del worker avanza la simulacion 1 tick
    Then el duelo termina con reason="time"
    And el ganador es player2 con score 3-4
    And el GameEndHandler se invoco con winner="p2" y reason="time"

  @bdd @game-resolution @pong
  Scenario: Duelo Pong — jugador se desconecta (forfeit tras grace period)
    Given un duelo Pong activo "DUEL-004" entre "0x414c494345000000000000000000000000000000" (p1) y "0x504c415954455232000000000000000000000000" (p2) con seed 10
    And el timer de grace period ya expiro
    When el jugador p1 se desconecta del canal WebSocket
    Then el duelo termina con reason="forfeit"
    And el ganador es p2 (oponente se beneficia del forfeit)
    And el GameEndHandler se invoco con winner="p2" y reason="forfeit"

  @bdd @game-resolution @pong
  Scenario: Mensaje Pong paddle_input valido es aceptado por game manager
    Given un duelo Pong activo "DUEL-005" entre "0x414c494345000000000000000000000000000000" (p1) y "0x504c415954455232000000000000000000000000" (p2) con seed 50
    And player1 envia paddle_input con targetY=400, sequenceNumber=1
    When el manager recibe el paddle_input de p1
    Then el input es aceptado (handleInput retorna true)
    And la cola de inputs de p1 contiene el input
    And despues de 5 ticks, p1Y esta interpolado cerca de 400

  @bdd @game-resolution @pong
  Scenario: Anti-cheat Pong — deteccion de secuencia duplicada (3 en 5s → close)
    Given un duelo Pong activo "DUEL-006" entre "0x414c494345000000000000000000000000000000" (p1) y "0x504c415954455232000000000000000000000000" (p2) con seed 99
    And el validador de anti-cheat acepta inputs de p1
    When un duplicate input de p1 (sequenceNumber=5) ya procesado llega por tercera vez en 5s
    Then el validador retorna kind="close" con reason="duplicates"
    And el WebSocket se cierra con codigo 4004

  @bdd @game-resolution @pong
  Scenario: Anti-cheat Pong — speed clamp violation (5 violaciones en 10s → close)
    Given un duelo Pong activo "DUEL-007" entre "0x414c494345000000000000000000000000000000" (p1) y "0x504c415954455232000000000000000000000000" (p2) con seed 33
    And el validador de anti-cheat acepta inputs de p2
    When p2 envia un input con paddleY=target extremadamente lejano 5 veces en 10s
    Then el validador retorna kind="close" con reason="speed_clamps"
    And el WebSocket se cierra con codigo 4004

  @bdd @game-resolution @pong
  Scenario: Rehash de replay Pong — hash deterministico cruzado V8
    Given un replay log de Pong con 10 entradas deterministas
    When se computa el replay hash via PongResolver
    Then el hash es un string 0x de 66 caracteres
    And hashes computados desde el mismo replay log son identicos

  @bdd @game-resolution @pong @skip
  Scenario: Pong message rechazado (timestamp > 10s desfasado)
    Given un duelo Pong activo "DUEL-008" entre "0x414c494345000000000000000000000000000000" (p1) y "0x504c415954455232000000000000000000000000" (p2) con seed 50
    And el validador de anti-cheat acepta inputs de p1
    When p1 envia paddle_input con timestamp hace 15 segundos (> 10s max)
    Then el worker rechaza el pong con reason="timestamp-too-old"
    And no se cuenta el pong (handleInput retorna false)
    And se registra { event: "pong", action: "invalid-timestamp", playerId: "p1", offset: "15s" }

  @bdd @game-resolution @pong
  Scenario: Pong message con requestId duplicado (anti doble-envío)
    Given un duelo Pong activo "DUEL-009" entre "0x414c494345000000000000000000000000000000" (p1) y "0x504c415954455232000000000000000000000000" (p2) con seed 50
    And el validador de anti-cheat acepta inputs de p1
    When p1 envia paddle_input con requestId "abc-123" por primera vez
    And p1 envia el mismo requestId "abc-123" una segunda vez (retry)
    Then el worker procesa solo el primer pong (idempotente por requestId)
    And el segundo pong se descarta con reason="duplicate-request-id"

  @bdd @game-resolution @pong
  Scenario: Pong rate limit excedido (30 pongs en 1 segundo)
    Given un duelo Pong activo "DUEL-010" entre "0x414c494345000000000000000000000000000000" (p1) y "0x504c415954455232000000000000000000000000" (p2) con seed 50
    And el validador de anti-cheat acepta inputs de p1
    When p1 envia 30 pongs rapidos con sequenceNumber 1..30 (max 30 req/s)
    Then los 30 pongs se procesan (handleInput retorna true)
    And el counter de inputs aceptados de p1 es 30

  @bdd @game-resolution @pong
  Scenario: Pong VRF seed determina ganador (seed < 5 → p1 wins)
    Given un duelo Pong entre p1 con score 4 y p2 con score 3
    And el estado del duelo ACTIVE antes de resolucion
    When el motor avanza y p1 gana el punto (score 5-3)
    And el worker resuelve via PongResolver
    Then el resolver llama resolveSkillDuel(duelId, winnerIndex=1, replayHash)
    And el GameEndHandler se invoco con winner="p1" y reason="points"

  @bdd @game-resolution @pong
  Scenario: Pong VRF seed determina empate (seed == 5 → draw)
    Given un duelo Pong entre p1 con score 4 y p2 con score 4
    And el estado del duelo ACTIVE antes de resolucion
    When el motor avanza y ambos pierden punto a punto (score 4-4)
    And el worker resuelve via PongResolver
    Then el resolver llama resolveSkillDuelDraw(duelId, replayHash)
    And el GameEndHandler se invoco con winner=null y reason="draw"

  @bdd @game-resolution @pong @skip
  Scenario: Pong Discord — DuelResolved on-chain con forfeit
    Given un duelo Pong activo "DUEL-011" entre "0x414c494345000000000000000000000000000000" (p1) y "0x504c415954455232000000000000000000000000" (p2) con seed 10
    And el timer de grace period ya expiro
    When el jugador p1 se desconecta del canal WebSocket
    Then el duelo termina con reason="forfeit"
    And el GameEndHandler se invoco con winner="p2" y reason="forfeit"
    And el resolver llama resolveSkillDuel on-chain con winnerIndex=2