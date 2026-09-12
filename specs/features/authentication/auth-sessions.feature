@bdd @auth-siwe
Feature: Sesiones y tokens JWT
  Como jugador
  Quiero mantener sesiones seguras tras autenticarme
  Para poder operar en la plataforma sin re-autenticarme continuamente

  @bdd @auth-siwe
  Scenario: Crear sesión post-autenticación SIWE exitosa
    Given un jugador "player-42" autenticado con JWT v2
    Then se crea en Redis { key: "session:player-42", value: JWT, TTL 15min }

  @bdd @auth-siwe
  Scenario: Logout del jugador
    When el jugador envía message "logout" por WS
    Then el worker elimina la key de sesión en Redis
    And se desconecta el WebSocket del jugador
