@bdd @auth-siwe
Feature: Sesiones y tokens JWT
  Como jugador
  Quiero mantener sesiones seguras tras autenticarme
  Para poder operar en la plataforma sin re-autenticarme continuamente

  @bdd @auth-siwe
  Scenario: Crear sesión post-autenticación SIWE exitosa
    Given un jugador "player-42" autenticado con JWT v2
    Then se crea en Redis { key: "session:player-42", value: JWT, TTL 15min }
    And se emite evento { event: "session", action: "created", playerId }

  @bdd @auth-siwe
  Scenario: Renovación de sesión con WS heartbeat
    Given un jugador con sesión activa TTL 12 min restantes
    When el jugador envía ping WS (heartbeat)
    Then el worker extiende TTL en 15 min
    And se registra { event: "session", action: "extended", playerId }

  @bdd @auth-siwe
  Scenario: Sesión expirada por inactividad
    Given un jugador "player-99" con última actividad hace 16 min
    When el jugador intenta enviar message "join-queue" por WS
    Then el worker rechaza con { errorCode: "SESSION_EXPIRED", httpStatus: 401 }
    And se registra { event: "session", action: "expired", playerId, idleDuration: "16min" }

  @bdd @auth-siwe
  Scenario: Logout del jugador
    Given un jugador con sesión activa "session:player-42" en Redis
    When el jugador envía message "logout" por WS
    Then el worker elimina la key de sesión en Redis
    And se desconecta el WebSocket del jugador
    And se emite { event: "auth", action: "logout", playerId }

  @bdd @auth-siwe
  Scenario: Re-autenticación desde otra IP invalida sesión previa
    Given un jugador "player-42" con sesión activa desde IP "10.0.0.1"
    When el jugador se autentica desde IP "10.0.2.42" (nueva IP)
    Then se elimina "session:player-42" antigua
    And se emite { event: "security", action: "session_timed_out", playerId, oldIp, newIp }

  @bdd @auth-siwe
  Scenario: Un jugador con 3 conexiones WS abiertas simultáneamente
    Given un jugador "player-42" con conexiones WS desde browser, mobile, y desktop
    When el jugador envía "join-queue" desde una de las conexiones
    Then el worker procesa la acción desde la conexión fuente
    And las otras conexiones permanecen abiertas para recibir notificaciones
    And se registra { event: "session", action: "multi_connection_detected", playerId, connections: 3 }

  @bdd @auth-siwe
  Scenario: Redis caído durante autenticación — fail-closed
    Given el motor de Redis está inaccesible
    When el jugador envía mensaje SIWE firmado
    Then el worker rechaza con error { errorCode: "AUTH_SERVICE_UNAVAILABLE", httpStatus: 503 }
    And el worker no procesa la autenticación (fail-closed: sin nonce en Redis no hay verificación)
    And se emite alerta a monitoring { alert: "redis_auth_down", severity: "critical" }

  @bdd @auth-siwe
  Scenario: Token JWT reutilizado en diferentes conexiones WS — fail-closed
    Given un JWT válido emitido "session:player-42" con jti "jwt-42-abc"
    And el mismo JWT se usa en 2 conexiones WS diferentes simultáneamente
    When la segunda conexión intenta enviar "join-queue" con el mismo JWT
    Then el worker rechaza con error { errorCode: "SESSION_REUSE_DETECTED" }
    And se registra { event: "security", action: "jwt_reuse_detected", playerId, jti }
    And la sesión original "session:player-42" permanece activa en la primera conexión
