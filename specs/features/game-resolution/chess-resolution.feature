Feature: Resolucion de duelos de ajedrez
  Como motor de juego del worker
  Quiero resolver duelos de ajedrez segun reglas oficiales
  Para determinar ganador, empate, o deteccion de trampa

  Los escenarios cubren:
  - Resolucion de resultados (checkmate, ahogado, empate, timeout, resignacion)
  - Validacion de jugadas (validas e invalidas)
  - Anti-cheat post-juego (analisis de timing CV)
  - Hash determinista del replay log para verificacion on-chain

  Reglas del motor:
  - chess.js para validacion de jugadas (UCI format)
  - Reloj de 60s por jugador (server-authoritative)
  - Resolucion via checkGameEnd (checkmate, stalemate, 50-move, 3-fold)
  - Anti-cheat: CV < 0.15 con >15 movimientos → flagged

  @bdd @game-resolution @chess
  Scenario: Chess duel — player1 gana por checkmate (7 moves)
    Given un juego de ajedrez esta activo entre P1 (blancas) y P2 (negras)
    And se aplican las jugadas del mate del escolatico
    Then la partida termina con victoria para P1 por checkmate

  @bdd @game-resolution @chess
  Scenario: Chess duel — empate por ahogado (stalemate)
    Given un juego de ajedrez esta activo entre P1 (blancas) y P2 (negras)
    And la posicion del tablero produce un ahogado para las negras
    Then el motor verifica que es ahogado
    And la partida termina en empate por stalemate

  @bdd @game-resolution @chess
  Scenario: Chess duel — empate por 50 movimientos
    Given un juego de ajedrez esta activo entre P1 (blancas) y P2 (negras)
    And la partida tiene 100 movimientos sin capturas ni movimientos de peon
    Then el motor detecta un empate por 50 movimientos
    And la partida termina en empate por fifty_moves

  @bdd @game-resolution @chess
  Scenario: Chess duel — empate por triple repeticion
    Given un juego de ajedrez esta activo entre P1 (blancas) y P2 (negras)
    And se aplican jugadas que repiten la posicion 3 veces
    Then la partida termina en empate por threefold_repetition

  @bdd @game-resolution @chess
  Scenario: Chess duel — empate por timeout (reloj se agota)
    Given un juego de ajedrez esta activo entre P1 (blancas) y P2 (negras)
    And se aplican 10 jugadas y el reloj blanco se agota
    Then la partida termina con victoria para P2 por timeout

  @bdd @game-resolution @chess
  Scenario: Chess duel — P1 gana por resignacion (P2 se rinde)
    Given un juego de ajedrez esta activo entre P1 (blancas) y P2 (negras)
    And la partida tiene algunos movimientos ya jugados
    When el jugador P2 se rinde
    Then la partida termina con victoria para P1 por resign

  @bdd @game-resolution @chess
  Scenario: Chess — jugada valida (movimiento aceptado, tablero actualizado)
    Given un juego de ajedrez esta activo entre P1 (blancas) y P2 (negras)
    And la partida tiene movimientos validos para aplicar
    When se aplican las jugadas: e2e4,e7e5,g1f3,b8c6
    Then la jugada es aceptada y el tablero se actualiza
    And el juego continua activo

  @bdd @game-resolution @chess
  Scenario: Chess — jugada invalida (movimiento ilegal rechazado, estado no cambia)
    Given un juego de ajedrez esta activo entre P1 (blancas) y P2 (negras)
    And la partida tiene algunos movimientos ya jugados
    When se intenta aplicar la jugada: e2e9
    Then la jugada invalida es rechazada y el estado no cambia

  @bdd @game-resolution @chess
  Scenario: Chess anti-cheat — analisis de timing detecta CV baja (suspicious)
    Given un juego de ajedrez esta activo entre P1 (blancas) y P2 (negras)
    And el jugador real 20 jugadas con tempo uniformes de 2000 ms
    Then el analisis de timing tiene CV 0 — sospechoso true

  @bdd @game-resolution @chess
  Scenario: Chess anti-cheat — falso positivo (tiempo humano normal)
    Given un juego de ajedrez esta activo entre P1 (blancas) y P2 (negras)
    And el jugador tiene tiempos de respuesta naturales
    Then el CV es mayor a 0.3 — no sospechoso

  @bdd @game-resolution @chess
  Scenario: Chess — hash del replay log es determinista
    Given un juego de ajedrez esta activo entre P1 (blancas) y P2 (negras)
    And se aplican las jugadas del mate del escolatico
    Then el hash del replay log es determinista
    And el hash del replay log es no vacio

  # ── NEW: Insufficient material draw ───────────────────────────────────

  @bdd @game-resolution @chess
  Scenario: Chess duel — empate por material insuficiente (rey vs rey)
    Given un duelo Chess activo entre P1 (blancas) y P2 (negras)
    And el tablero tiene solo 2 reyes (re1,e8)
    When el worker verifica las condiciones de fin de juego
    Then el resultado es "draw" por insufficient_material
    And ambos reciben refund del prize pool (sin fee)

  # ── NEW: Draw by agreement ───────────────────────────────────────────

  @bdd @game-resolution @chess
  Scenario: Chess duel — empate por mutuo acuerdo
    Given un duelo Chess activo entre P1 (blancas) y P2 (negras)
    And P1 envía draw_offer
    When P2 acepta el draw_offer (draw_accept)
    Then el resultado es "draw" por draw_agreement
    And ambos reciben refund del prize pool (sin fee)

  # ── NEW: Engine detection — @critical ─────────────────────────────────

  @bdd @game-resolution @chess @critical
  Scenario: Chess anti-cheat — deteccion de uso de engine (Stockfish)
    Given un duelo Chess activo entre P1 y P2
    And el motor de analisis compara las jugadas de P1 con Stockfish v16
    And P1 move accuracy = 98%, Stockfish eval consistently > +2.0
    When el worker detecta la anomalía
    Then el worker marca P1 como "ENGINE_SUSPECTED"
    And P1 recibe penalizacion: pérdida automática del duelo (forfeit)
    And P2 recibe 100% del prize pool
    And se registra { event: "anti-cheat", action: "engine-detected", playerId: "engine", confidence: 0.98 }

  # ── NEW: Timing detection ────────────────────────────────────────────

  @bdd @game-resolution @chess
  Scenario: Chess anti-cheat — deteccion por timing (< 200ms de forma consistente)
    Given un duelo Chess activo entre P1 y P2
    When el worker analiza los timing de las jugadas de P1: 95% de movimientos en < 200ms
    And P1 no tiene patron de timing natural
    Then el worker marca P1 como "TIMING_SUSPECTED"
    And se registra { event: "anti-cheat", action: "timing-anomaly", playerId: "timing", avgMoveTime: "150ms" }
    And P1 recibe 1 warning (3 warnings → forfeit auto)

  # ── NEW: Multi-game flagging ─────────────────────────────────────────

  @bdd @game-resolution @chess
  Scenario: Chess anti-cheat — multi-game flagging (patron en 5 duelos)
    Given un jugador P1 que jugo 5 duelos Chess la ultima semana
    And en 4 de 5 duelos: avgMoveTime < 1s + move accuracy > 95%
    When el sistema detecta patron consistente en multiples juegos
    Then el worker marca P1 como "MULTI-GAME_SUSPECTED" (confianza: 0.95)
    And el 5º duelo se resuelve: P1 forfeits, P2 recibe 100%
    And se registra { event: "anti-cheat", action: "multi-game-flagging", playerId: "multi", gamesAnalyzed: 5 }

  # ── NEW: Post-game analysis ──────────────────────────────────────────

  @bdd @game-resolution @chess
  Scenario: Chess post-game analysis (engine match check)
    Given un duelo Chess ya resuelto (P1 ganó por checkmate)
    When el worker ejecuta post-game review con engine analysis de cada movimiento
    And detecta que P1 jugo correctamente 70% de los movimientos
    Then se registra { event: "anti-cheat", action: "post-game-review", playerId: "postgame", engineMatch: "70%" }
    And si engineMatch > 90% → se marca como "post-game engine suspect" para revision manual

  # ── NEW: P1 resign (blancas) — inverso del existente P2 resign ─────────

  @bdd @game-resolution @chess
  Scenario: Chess duel — P2 gana por resignacion (P1 se rinde, blancas)
    Given un duelo Chess activo entre P1 (blancas) y P2 (negras)
    And la partida tiene algunos movimientos ya jugados
    When el jugador P1 se rinde
    Then la partida termina con victoria para P2 por resign
    And sessionManager envia mensaje WS "duel-resolved" a P2 { type: "chess", winner: "P2", method: "resign" }
    And sessionManager envia mensaje WS "duel-resolved" a P1 { type: "chess", winner: "P2", method: "resign" }

  # ── NEW: Draw offer rechazado ─────────────────────────────────────────

  @bdd @game-resolution @chess
  Scenario: Chess — draw offer rechazado (duelo continua activo)
    Given un duelo Chess activo entre P1 (blancas) y P2 (negras)
    And la partida tiene 10 jugadas jugadas
    And P1 envia draw_offer
    When P2 rechaza el draw_offer (draw_reject)
    Then el resultado es null (draw no aceptado)
    And el duelo continua activo
    And sessionManager envia mensaje WS "draw-offer-rejected" a P1 { type: "draw", from: "P1", status: "rejected" }

  # ── NEW: Draw offer → accept + WS verify ─────────────────────────────

  @bdd @game-resolution @chess
  Scenario: Chess — draw offer aceptado (mutuo acuerdo) + WS verify
    Given un duelo Chess activo entre P1 (blancas) y P2 (negras)
    And la partida tiene 10 jugadas jugadas
    And P1 envia draw_offer
    When P2 acepta el draw_offer (draw_accept)
    Then el resultado es "draw" por draw_agreement
    And sessionManager envia mensaje WS "duel-resolved" a P1 { type: "chess", result: "draw", method: "draw_agreement" }
    And sessionManager envia mensaje WS "duel-resolved" a P2 { type: "chess", result: "draw", method: "draw_agreement" }

  # ── NEW: Cross-accept reject (solo el offerer puede aceptar) ─────────

  @bdd @game-resolution @chess
  Scenario: Chess — cross-accept reject (P2 ofrece, P1 intenta aceptar)
    Given un duelo Chess activo entre P1 (blancas) y P2 (negras)
    And la partida tiene 10 jugadas jugadas
    And P2 envia draw_offer
    When P1 intenta aceptar el draw_offer (draw_accept)
    Then el worker rechaza el cross-accept
    And el duelo continua activo
    And sessionManager envia mensaje WS "draw-offer-error" a P1 { type: "draw", error: "not_your_offer", from: "P2" }

  # ── NEW: Doble resignacion — primer resign gana ─────────────────────

  @bdd @game-resolution @chess
  Scenario: Chess — doble resignacion (primer resign gana)
    Given un duelo Chess activo entre P1 (blancas) y P2 (negras)
    And la partida tiene algunos movimientos ya jugados
    When P1 se rinde primero
    And P2 se rinde segundos (despues de P1)
    Then la partida termina con victoria para P2 por resign
    And el segundo resign se ignora (solo cuenta el primero)
    And sessionManager envia mensaje WS "duel-resolved" a P1 { type: "chess", result: "lost", method: "resign" }
    And sessionManager envia mensaje WS "duel-resolved" a P2 { type: "chess", winner: "P2", method: "resign" }

  # ── NEW: resolveSkillDuel on-chain flow ──────────────────────────────

  @bdd @game-resolution @chess
  Scenario: Chess — resolveSkillDuel on-chain tras checkmate
    Given un duelo Chess resuelto con winner = P1, method = "checkmate"
    When el worker computa replayHash (keccak256 del replay log)
    And el worker envía resolveSkillDuel(duelId, winner=1, replayHash)
    Then se emite SkillDuelResolved on-chain con winner = PLAYER_1
    And fee se distribuye según tier.feeBps (20% RON, 20% Treasury, 60% Ops)
    And ambos jugadores reciben WS "duel-resolved" { type: "chess", winner: "P1", method: "checkmate" }

  # ── NEW: resolveSkillDuelDraw on-chain flow ──────────────────────────

  @bdd @game-resolution @chess
  Scenario: Chess — resolveSkillDuelDraw on-chain (refund total, 0 fee)
    Given un duelo Chess resuelto como DRAW (stalemate)
    When el worker computa replayHash
    And el worker envía resolveSkillDuelDraw(duelId, replayHash)
    Then se emite SkillDuelDraw on-chain
    And cada jugador recibe entryAmount de vuelta (refund completo)
    And fee = 0 (no se cobra fee en empate)
    And ambos jugadores reciben WS "duel-resolved" { type: "chess", result: "draw" }

  # ── NEW: Anti-cheat → forfeiture flow — @critical ────────────────────

  @bdd @game-resolution @chess @critical
  Scenario: Chess anti-cheat → forfeiture automática
    Given un duelo Chess activo entre P1 y P2
    And P1 es marcado como "ENGINE_SUSPECTED" por el anti-cheat
    When el worker procesa la detección
    Then P1 forfeits automáticamente
    And P2 recibe 100% del prize pool via resolveSkillDuel(duelId, P2, replayHash)
    And se emite SkillDuelResolved on-chain con forfeit = true
    And P1 account se marca para revision humana