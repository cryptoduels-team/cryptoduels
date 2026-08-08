Feature: PongClockTicker — tick loop y broadcast de snapshots

  Como el motor de juego Pong del worker
  Quiero ejecutar ticks a cadencia fija y broadcast de snapshots
  Para que ambos jugadores vean la simulacion sincronizada

  PongClockTicker ejecuta fisica a 60Hz y broadcast de snapshots a 30Hz.
  Los ticks se acumulan en un accumulator que se clampa al frame rate.

  @bdd @game-resolution @pong @ticker
  Scenario: PongClockTicker — tick manual actualiza las fisicas
    Given un PongClockTicker se crea con tickIntervalMs=17 (60Hz)
    And un duelo Pong activo "DUEL-T01" con estado inicial de simulacion
    When se avanza 1 tick en el PongClockTicker
    Then las fisicas del juego se actualizan (ball position, paddle positions)
    And el tick counter incrementa a 1
    And no se envia snapshot vacio

  @bdd @game-resolution @pong @ticker
  Scenario: PongClockTicker — accumulator drift no excede frame clamp
    Given un PongClockTicker se crea con tickIntervalMs=16 (60Hz)
    And el accumulator esta en 0ms
    When se acumulan 94 ticks de 16ms (1504ms total)
    Then el accumulator no excede el frame clamp de 16ms
    And se ejecutan exactamente 90 ticks de fisica
    And el accumulator se resetea tras cada batch de ticks

  @bdd @game-resolution @pong @ticker
  Scenario: PongClockTicker — snapshot broadcast
    Given un PongClockTicker se ejecuta a 60Hz (tickIntervalMs=17)
    And un duelo Pong activo "DUEL-T02" con 2 jugadores conectados
    When se avanza 60 ticks (1 segundo)
    Then se envian snapshots (snapshot count > 0)
    And cada snapshot contiene informacion de estado valida