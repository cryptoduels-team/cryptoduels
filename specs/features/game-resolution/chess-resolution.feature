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
  Scenario: Chess duel — empate por resignacion (P2 se rinde)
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