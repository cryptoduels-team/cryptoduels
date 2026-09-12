Feature: Autenticación SIWE
  Como jugador
  Quiero autenticarme con mi wallet Ronin
  Para poder acceder a la plataforma

  @bdd @critical @auth-siwe
  Scenario: Login exitoso con firma SIWE válida
    When el worker envía un mensaje SIWE al jugador con nonce único
    And el jugador firma el mensaje SIWE con su wallet
    And el worker verifica la firma contra la blockchain en red Ronin
    Then el worker devuelve un token JWT válido con payload { playerId, address }
    And el jugador queda autenticado en sesión
    And el nonce se marca como consumido en Redis

  @bdd @critical @auth-siwe
  Scenario: Login con firma inválida
    And el worker envía un mensaje SIWE con nonce UUID-9a3f
    When el jugador firma un mensaje SIWE con signature incorrecta "0x0000dead..."
    And no se crea sesión en Redis

  @bdd @critical @auth-siwe
  Scenario: Login con mensaje SIWE expirado
    And no se crea sesión ni se emite token

  @bdd @critical @auth-siwe
  Scenario: Nonce válido no consumido (primera vez)
    Given un jugador sin sesión activa
    And el worker generó nonce "nonce-abc123" en Redis con TTL 300s
    When el jugador firma el mensaje con nonce "nonce-abc123"
    Then el worker verifica y marca nonce como consumido

  @bdd @auth-siwe
  Scenario: Nonce expirado antes de firma del jugador
    Given un trabajador envía nonce "nonce-old" con TTL expirado
    Then el worker rechaza { errorCode: "NONCE_EXPIRED" }

  @bdd @auth-siwe
  Scenario: Login con Ronin Waypoint JWT
    When el backend valida el JWT firmado por JWKS con key "waypoint-signer-v2"
    Then el worker deriva playerId del wallet address y emite JWT con exp 15m

  @bdd @auth-siwe
  Scenario: SIWE con wallet de contrato inteligente (EIP-1271)
    When el worker verifica la firma contra wallet address vía isValidSignature()
    Then el worker acepta la firma si el contrato devuelve "0x1626ba7e"

  @bdd @auth-siwe
  Scenario: Intentar autenticar con wallet de red equivocada (Ethereum mainnet)
    Then el worker rechaza { errorCode: "WRONG_CHAIN" } indicando que debe conectar Ronin Mainnet/Testnet
