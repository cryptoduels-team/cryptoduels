Feature: Autenticación SIWE
  Como jugador
  Quiero autenticarme con mi wallet Ronin
  Para poder acceder a la plataforma

  @bdd @critical @auth-siwe
  Scenario: Login exitoso con firma SIWE válida
    Given un jugador que no está autenticado
    And el jugador conecta su wallet Ronin con tanto-widget
    When el worker envía un mensaje SIWE al jugador con nonce único
    And el jugador firma el mensaje SIWE con su wallet
    And el worker verifica la firma contra la blockchain en red Ronin
    Then el worker devuelve un token JWT válido con payload { playerId, address }
    And el jugador queda autenticado en sesión
    And el nonce se marca como consumido en Redis
    And se registra evento { event: "auth", action: "login_success", playerId }

  @bdd @critical @auth-siwe
  Scenario: Login con firma inválida
    Given un jugador que no está autenticado
    And el worker envía un mensaje SIWE con nonce UUID-9a3f
    When el jugador firma un mensaje SIWE con signature incorrecta "0x0000dead..."
    Then el worker rechaza la autenticación con error { errorCode: "INVALID_SIGNATURE", httpStatus: 401 }
    And no se crea sesión en Redis
    And se registra evento { event: "auth", action: "login_failed", reason: "invalid-signature" }

  @bdd @critical @auth-siwe
  Scenario: Login con mensaje SIWE expirado
    Given un jugador autenticado y el worker envía mensaje SIWE con deadline hace 2 horas
    When el jugador firma el mensaje SIWE expirado
    Then el worker rechaza la autenticación con error { errorCode: "MESSAGE_EXPIRED" }
    And no se crea sesión ni se emite token

  @bdd @critical @auth-siwe
  Scenario: Login desde IP nueva (re-autenticación requerida)
    Given un jugador autenticado con sesión activa desde IP "10.0.0.1"
    When el jugador intenta autenticar desde IP "10.0.2.42"
    Then el worker fuerza re-autenticación SIWE
    And el worker invalida la sesión anterior
    And se registra evento { event: "auth", action: "ip_changed", playerId, oldIp, newIp }

  @bdd @critical @auth-siwe
  Scenario: Ataque de replay con nonce ya consumido
    Given un jugador autenticado con nonce "nonce-7f3b" consumido hace 10 minutos
    When el jugador envía la misma firma SIWE con nonce "nonce-7f3b"
    Then el worker rechaza con error { errorCode: "NONCE_CONSUMED" }
    And se registra intento de replay { event: "security", action: "replay_attempt", playerId }

  @bdd @critical @auth-siwe
  Scenario: Nonce válido no consumido (primera vez)
    Given un jugador sin sesión activa
    And el worker generó nonce "nonce-abc123" en Redis con TTL 300s
    When el jugador firma el mensaje con nonce "nonce-abc123"
    Then el worker verifica y marca nonce como consumido
    And el worker emite JWT con TTL 15 min

  @bdd @auth-siwe
  Scenario: Nonce expirado antes de firma del jugador
    Given un trabajador envía nonce "nonce-old" con TTL expirado
    When el jugador firma y envía la respuesta
    Then el worker rechaza { errorCode: "NONCE_EXPIRED" }
    And el worker emite un nuevo nonce al jugador

  @bdd @auth-siwe
  Scenario: Login con Ronin Waypoint JWT
    Given un jugador que usa Waypoint (keyless) en lugar de MetaMask
    And el jugador inicia sesión con email a través del flujo Waypoint Headless
    When el backend valida el JWT firmado por JWKS con key "waypoint-signer-v2"
    And el payload contiene { sub: "0xabc...def", walletAddress: "0xabc...def" }
    Then el worker deriva playerId del wallet address y emite JWT con exp 15m
    And se registra { event: "auth", action: "waypoint_login", playerId }

  @bdd @auth-siwe
  Scenario: JWT Waypoint expirado
    Given un jugador autenticado con Waypoint JWT
    And el JWT expiró hace 5 min
    When el jugador intenta acceder a endpoint protegido
    Then el worker rechaza con 401 { errorCode: "TOKEN_EXPIRED" }
    And el jugador debe refrescar su sesión con nuevo JWKS

  @bdd @auth-siwe
  Scenario: JWKS key rotation durante sesión activa
    Given una key de JWKS fue invalidada hace 30 días (debería rotar cada 6 sem)
    When un jugador nuevo intenta autenticar con Waypoint firmada por key antigua "key-rotate-2024-q4"
    Then el worker rechaza con { errorCode: "KEY_REVOKED" }
    And se registra { event: "security", action: "key_rotation_warning" }

  @bdd @auth-siwe
  Scenario: SIWE con wallet de contrato inteligente (EIP-1271)
    Given un jugador cuya wallet es un contrato (ProxyERC20 con EIP-1271)
    And el jugador firma el mensaje SIWE con su clave privada del contrato
    When el worker verifica la firma contra wallet address vía isValidSignature()
    Then el worker acepta la firma si el contrato devuelve "0x1626ba7e"
    And emite JWT { playerId, wallet: "0x..." } como autenticación válida

  @bdd @auth-siwe
  Scenario: Intentar autenticar sin wallet conectada
    Given un jugador que no conectó su wallet
    When el jugador intenta autenticar vía WS "authenticate" message
    Then el worker rechaza con error { errorCode: "NO_CONNECTED_WALLET" }

  @bdd @auth-siwe
  Scenario: Intentar autenticar con wallet de red equivocada (Ethereum mainnet)
    Given un jugador conecta su wallet en red Ethereum Mainnet
    When el mensaje SIWE tiene chainId 2026 (Ronin) pero wallet envía firma desde Mainnet
    Then el worker rechaza { errorCode: "WRONG_CHAIN" } indicando que debe conectar Ronin Mainnet/Testnet

  @bdd @auth-siwe
  Scenario: Usuario con múltiples cuentas (account 0 vs account 1)
    Given un jugador tiene 2 cuentas en su wallet: account 0 y account 1
    When account 1 se autentica con address "0x111...222"
    Then el worker crea session para "0x111...222" como playerId independiente
    And account 0 "0x333...444" no comparten sesión ni saldo
