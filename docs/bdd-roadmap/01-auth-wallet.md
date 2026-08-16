# BDD/Gherkin — Autenticación SIWE, Sesiones y Wallet

## Resumen

| Estado | Escenarios | Prioridad |
|--------|-----------|-----------|
| 🔴 CRITICAL | ~80-100 | SIWE auth, nonce, sessions, deposit, withdraw, balance, USDC approval |

## Estado Actual

- Feature files existentes: 0 en este dominio
- Unit tests existentes: cubren auth, WS, SIWE, wallet en el worker y web

---

## 1. Autenticación SIWE

### ✅ Autenticación — Flujo Principal

- [x] **Scenario: Login exitoso con firma SIWE válida**

```gherkin
Feature: Autenticación SIWE

  As un jugador nuevo
  Quiero autenticarme con mi wallet
  Para poder acceder a la plataforma

  @critical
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
```

- [x] **Scenario: Login con firma inválida**

```gherkin
  @critical
  Scenario: Login con firma inválida
    Given un jugador que no está autenticado
    And el worker envía un mensaje SIWE con nonce UUID-9a3f
    When el jugador firma un mensaje SIWE con signature incorrecta "0x0000dead..."
    Then el worker rechaza la autenticación con error { errorCode: "INVALID_SIGNATURE", httpStatus: 401 }
    And no se crea sesión en Redis
    And se registra evento { event: "auth", action: "login_failed", reason: "invalid-signature" }
```

- [x] **Scenario: Login con mensaje SIWE expirado**

```gherkin
  @critical
  Scenario: Login con mensaje SIWE expirado
    Given un jugador autenticado y el worker envía mensaje SIWE con deadline hace 2 horas
    When el jugador firma el mensaje SIWE expirado
    Then el worker rechaza la autenticación con error { errorCode: "MESSAGE_EXPIRED" }
    And no se crea sesión ni se emite token
```

- [x] **Scenario: Login desde IP diferente a la registrada**

```gherkin
  @critical
  Scenario: Login desde IP nueva (re-autenticación requerida)
    Given un jugador autenticado con sesión activa desde IP "10.0.0.1"
    When el jugador intenta autenticar desde IP "10.0.2.42"
    Then el worker fuerza re-autenticación SIWE
    And el worker invalida la sesión anterior
    And se registra evento { event: "auth", action: "ip_changed", playerId, oldIp, newIp }
```

### ✅ Autenticación — Anti-Replay y Nonce

- [x] **Scenario: Reutilización de nonce (replay attack)**

```gherkin
  @critical
  Scenario: Ataque de replay con nonce ya consumido
    Given un jugador autenticado con nonce "nonce-7f3b" consumido hace 10 minutos
    When el jugador envía la misma firma SIWE con nonce "nonce-7f3b"
    Then el worker rechaza con error { errorCode: "NONCE_CONSUMED" }
    Y se registra intento de replay { event: "security", action: "replay_attempt", playerId }
```

- [x] **Scenario: Nonce no consumido en primera autenticación**

```gherkin
  @critical
  Scenario: Nonce válido no consumido (primera vez)
    Given un jugador sin sesión activa
    And el worker generó nonce "nonce-abc123" en Redis con TTL 300s
    When el jugador firma el mensaje con nonce "nonce-abc123"
    Then el worker verifica y marca nonce como consumido
    And el worker emite JWT con TTL 15 min
```

- [x] **Scenario: Nonse expirado en Redis**

```gherkin
  Scenario: Nonce expirado antes de firma del jugador
    Given un trabajador envía nonce "nonce-old" con TTL expirado
    When el jugador firma y envía la respuesta
    Then el worker rechaza { errorCode: "NONCE_EXPIRED" }
    And el worker emite un nuevo nonce al jugador
```

### ✅ Autenticación — Ronin Waypoint (Keyless)

- [x] **Scenario: Autenticación con Waypoint JWT**

```gherkin
  Scenario: Login con Ronin Waypoint JWT
    Given un jugador que usa Waypoint (keyless) en lugar de MetaMask
    And el jugador inicia sesión con email a través del flujo Waypoint Headless
    When el backend valida el JWT firmado por JWKS con key "waypoint-signer-v2"
    And el payload contiene { sub: "0xabc...def", walletAddress: "0xabc...def" }
    Then el worker deriva playerId del wallet address y emite JWT con exp 15m
    Y se registra { event: "auth", action: "waypoint_login", playerId }
```

- [x] **Scenario: JWT expired Waypoint**

```gherkin
  Scenario: JWT Waypoint expirado
    Given un jugador autenticado con Waypoint JWT
    And elJWT expiró hace 5 min
    When el jugador intenta acceder a endpoint protegido
    Then el worker rechaza con 401 { errorCode: "TOKEN_EXPIRED" }
    And el jugador debe refrescar su sesión con nuevo JWKS
```

- [x] **Scenario: JWKS key rotation**

```gherkin
  Scenario: JWKS key rotation durante sesión activa
    Given una key de JWKS fue invalidada hace 30 días (debería rotar cada 6 sem)
    When un jugador nuevo intenta autenticar con Waypoint firmada por key antigua "key-rotate-2024-q4"
    Then el worker rechaza con { errorCode: "KEY_REVOKED" }
    Y se registra { event: "security", action: "key_rotation_warning" }
```

### ✅ Autenticación — EIP-1271 (Smart Contract Wallets)

- [x] **Scenario: Autenticación con smart contract wallet**

```gherkin
  Scenario: SIWE con wallet de contrato inteligente (EIP-1271)
    Given un jugador cuya wallet es un contrato (ProxyERC20 con EIP-1271)
    And el jugador firma el mensaje SIWE con su clave privada del contrato
    When el worker verifica la firma contra wallet address vía `isValidSignature()`
    Then el worker acepta la firma si el contrato devuelve "0x1626ba7e"
    And emite JWT { playerId, wallet: "0x..." } como autenticación válida
```

### ✅ Autenticación — Edge Cases

- [x] **Scenario: Autenticar sin wallet conectada**

```gherkin
  Scenario: Intentar autenticar sin wallet conectada
    Given un jugador que no conectó su wallet
    When el jugador intenta autenticar vía WS "authenticate" message
    Then el worker rechaza con error { errorCode: "NO_CONNECTED_WALLET" }
```

- [x] **Scenario: Autenticar con wallet de otra red**

```gherkin
  Scenario: Intentar autenticar con wallet de red equivocada (Ethereum mainnet)
    Given un jugador conecta su wallet en red Ethereum Mainnet
    When el mensaje SIWE tiene chainId 2026 (Ronin) pero wallet envía firma desde Mainnet
    Then el worker rechaza { errorCode: "WRONG_CHAIN" } indicando que debe conectar Ronin Mainnet/Testnet
```

- [x] **Scenario: Autenticar con account index diferente**

```gherkin
  Scenario: Usuario con múltiples cuentas (account 0 vs account 1)
    Given un jugador tiene 2 cuentas en su wallet: account 0 y account 1
    Cuando account 1 se autentica con address "0x111...222"
    Then el worker crea session para "0x111...222" como playerId independiente
    Y account 0 "0x333...444" no comparten sesión ni saldo
```

---

## 2. Sesiones y Tokens JWT

### ✅ Sesiones — Ciclo de Vida

- [x] **Scenario: Creación de sesión post-auth**

```gherkin
  Scenario: Crear sesión post-autenticación SIWE exitosa
    Given un jugador { playerId: "player-42" } autenticado con JWT v2
    Then se crea en Redis { key: "session:player-42", value: JWT, TTL 15min }
    Y se emite evento { event: "session", action: "created", playerId }
```

- [x] **Scenario: Renovación de sesión automática**

```gherkin
  Scenario: Renovación de sesión con WS heartbeat
    Given un jugador con sesión activa TTL 12 min restantes
    When el jugador envía ping WS (heartbeat)
    Then el worker extiende TTL en 15 min
    Y se registra { event: "session", action: "extended", playerId }
```

- [x] **Scenario: Sesión expirada después de 15 min de inactividad**

```gherkin
  Scenario: Sesión expirada por inactividad
    Given un jugador { playerId: "player-99" } con última actividad hace 16 min
    When el jugador intenta enviar message "join-queue" por WS
    Then el worker rechaza con { errorCode: "SESSION_EXPIRED", httpStatus: 401 }
    Y se registra { event: "session", action: "expired", playerId, idleDuration: "16min" }
```

- [x] **Scenario: Logout/cierre de sesión**

```gherkin
  Scenario: Logout del jugador
    Given un jugador con sesión activa "session:player-42" en Redis
    When el jugador envía message "logout" por WS
    Then el worker elimina la key de sesión en Redis
    Y se desconecta el WebSocket del jugador
    And se emite { event: "auth", action: "logout", playerId }
```

- [x] **Scenario: Forzar logout desde otro dispositivo**

```gherkin
  Scenario: Re-autenticación desde otra IP invalida sesión previa
    Given un jugador "player-42" con sesión activa desde IP "10.0.0.1"
    When el jugador se autentica desde IP "10.0.2.42" (nueva IP)
    Then se elimina "session:player-42" antigua
    Y se emite { event: "security", action: "session_tomed_out", playerId, oldIp, newIp }
```

### ✅ Sessions — Casos Extremos

- [x] **Scenario: Múltiples conexiones WS del mismo jugador**

```gherkin
  Scenario: Un jugador con 3 conexiones WS abiertas simultáneamente
    Given un jugador "player-42" con conexiones WS desde browser, mobile, y desktop
    When el jugador envía "join-queue" desde una de las conexiones
    Then el worker procesa la acción desde la conexión fuente
    Y las otras conexiones permanecen abiertas para recibir notificaciones
    Y se registra { event: "session", action: "multi_connection_detected", playerId, connections: 3 }
```

- [x] **Scenario: Redis caído — sesión no recuperable**

```gherkin
  Scenario: Redis caído durante autenticación
    Given el motor de Redis está inaccesible
    When el jugador envía mensaje SIWE firmado
    Then el worker rechaza con error { errorCode: "AUTH_SERVICE_UNAVAILABLE", httpStatus: 503 }
    Y el worker no almacena el nonce (replay vulnerable)
    Y se emite alerta a monitoring { alert: "redis_auth_down", severity: "critical" }
```

- [x] **Scenario: JWT reutilizado (token replay)**

```gherkin
  Scenario: Token JWT reutilizado en diferentes conexiones WS
    Given un JWT válido emitido "session:player-42" con jti "jwt-42-abc"
    And el mismo JWT se usa en 2 conexiones WS diferentes simultáneamente
    Then el worker permite las 2 conexiones (stateless JWT validation)
    Pero ambas comparten la misma sesión y estado de jogador
```

---

## 3. Deposito USDC

### ✅ Deposito — Flujo Principal (2-step: approve + deposit)

- [x] **Scenario: Deposito USDC exitoso con approval previo**

```gherkin
  Scenario: Deposito exitoso con approval previa
    Given un jugador "player-42" autenticado con saldo = 0 USDC
    And el jugador aprobó vault "0x..." para 20 USDC previa transacción approve
    When el jugador deposita 20 USDC via vault.deposit(20_000_000n)
    Then la transacción se confirma en blockchain Ronin
    Y el saldo del jugador "player-42" se actualiza a 20 USDC (BigInt)
    And se emiten eventos { event: "deposit", action: "completed", playerId, amount }
    And se notifica al jugador por WS { type: "balance-updated", balance: 20 }
```

- [x] **Scenario: Deposito fail — saldo insuficiente en wallet**

```gherkin
  Scenario: Deposito falla — usuario no tiene suficientes USDC
    Given un jugador "player-42" con USDC balance en wallet = 3 USDC
    When el jugador intenta depositar 5 USDC (5_000_000)
    Then la transacción revert con error "ERC20InsufficientBalance"
    Y el saldo del jugador permanece en 0 (no se actualiza)
    And se registra { event: "deposit", action: "failed", playerId, reason: "insufficient-balance" }
```

- [x] **Scenario: Deposito con amount = 0 (revert)**

```gherkin
  Scenario: Deposito con 0 USDC
    Given un jugador "player-42" autenticado con USDC balance = 100
    When el jugador intenta depositar 0 (ZERO_AMOUNT)
    Then la transacción revert con error "AmountZero" (custom error on Vault contract)
    Y no se actualiza el saldo del jugador
```

- [x] **Scenario: Deposito con 0 USDC — ZeroAmount error real (production-first)**

```gherkin
  @critical @auth-deposit
  Scenario: Deposito con 0 USDC — ZeroAmount error
    Given un jugador "player-42" autenticado con USDC balance = 100
    When el jugador deposita 0 USDC via vault.deposit(0n)
    Then la transacción revert con error "ZeroAmount"
    And no se actualiza el saldo del jugador
```
→ specs/features/authentication/auth-deposit-errors.feature:7
→ When: specs/step-definitions/auth/auth-deposit-when.ts:25 (calls vault.deposit(0n) real → ZeroAmountError)
→ Then: specs/step-definitions/auth/auth-deposit-then.ts:25 (verifies vault.getBalance() = 0n)

- [x] **Scenario: Deposito con amount = 0 (revert)**

- [x] **Scenario: Deposito con monto máximo (BigInt precision)**

```gherkin
  Scenario: Deposito max_uint256 (precisión decimal completa)
    Given un jugador con 100000000000000000000000000 USDC (BigInt)
    When el jugador deposita 100000000000000000000000000 (max precision)
    Then el vault balance reflects exactly 100_000_000_000_000_000_000_000_000
    And no hay truncación ni loss de precisión en el cálculo
```

### ✅ Deposito — Approval USDC

- [x] **Scenario: Approval unificado antes de primer deposito**

```gherkin
  Scenario: Approval de USDC unificada a vault antes de depositar
    Given un jugador "player-42" sin approval previa a vault
    When el jugador envía tx { to: VAULT_ADDRESS, data: approve(20_000_000n) }
    Then el vault approval registra allowance = 20 USDC (6 dec)
    Y el jugador ve UI confirmada "Aprobado 20 USDC para CryptoDuels Vault"
    Y la UI muestra exactamente 20 USDC (NO símbolo de infinito "∞")
```

- [x] **Scenario: Aprobación exacta del monto del deposito**

```gherkin
  Scenario: Aprobación exacta al monto del deposito
    Given el jugador quiere depositar exactamente 7.5 USDC
    When se calcula amount in satoshi: parseUnits("7.5", 6) = 7_500_000n
    Then la approval es exactamente para 7_500_000 (USDC 6 decimales)
    Y la UI muestra "Aprobar 7.50 USDC" sin redondeo ni truncación
```

- [x] **Scenario: Revisar approval de USDC después de deposito**

```gherkin
  Scenario: Revisar approval después de depositar exitosamente
    Given un jugador con approval previa = 20 USDC del vault
    And depositó 20 USDC correctamente
    When la UI consulta allowance(PLAYER_ADDRESS, VAULT_ADDRESS) post deposit
    Then el allowance on-chain debería ser 0 (o close a 0) after vault claim
    Y se recomienda al usuario revisar su approval si no fue revocada automáticamente
```

### ✅ Deposito — Edge Cases y Seguridad

- [x] **Scenario: Deposito sin approval previa (2-step flow)**

```gherkin
  Scenario: Deposito sin approval previa requiere flujo de 2 pasos
    Given un jugador "player-42" sin approval previa a vault
    When el jugador intenta depositar 10 USDC sin haber hecho approve antes
    Then la UI muestra 2 botones secuenciales: 1) "Aprobar 10 USDC" 2) "Depositar 10 USDC"
    Y después del approve, el segundo botton (deposit) se activa y se puede invocar
```

- [x] **Scenario: Deposito con USDC de red equivocada**

```gherkin
  Scenario: Intentar depositar USDC de Ethereum Mainnet en Vault Ronin
    Given un usuario tiene USDC en Ethereum Mainnet (no Ronin)
    When el jugador intenta depositar en Vault Ronin USDC del Mainnet
    Then la transacción revert con error "TOKEN_NOT_ON_CHAIN" (vault detect mismatch)
    And se muestra al usuario "USDC debe estar en red Ronin, no en Ethereum Mainnet"
```

- [x] **Scenario: Deposito con USDC CCIP Bridge**

```gherkin
  Scenario: Deposito de USDC CCIP bridged (mismo contrato en Ronin post-L2)
    Given USDC bridged CCIP está en "0x0b7007c13325c48911f73a2dad5fa5dcbf808adc" en Ronin
    When el jugador deposita 5 USDC del CCIP-USDC contract al vault
    Then el vault acepta porque es ERC-20 compatible y same 6 decimal precision
    Y el saldo "player-42" se incrementa en 5 USDC
```

- [x] **Scenario: Deposito en mitad de transacción (pendedng tx)**

```gherkin
  Scenario: Deposito simultaneo desde 2 tabs del mismo browser
    Given un jugador "player-42" con balance = 20 USDC en Redis
    When el jugador envía deposit 15 USDC desde tab 1 Y deposit 15 USDC desde tab 2
    Then la primera tx se confirma (余额 → 5 USDC)
    Y la segunda revert con "ERC20InsufficientBalance" (余额 real = 5, no 20)
    Y se registra event { event: "deposit", action: "concurrent_rejected", playerId }
```

- [x] **Scenario: Deposito de 0.000001 USDC (mínima cantidad)**

```gherkin
  Scenario: Deposito de 1 wei (monto mínimo posible)
    Given un jugador "player-42" con balance = 0.100001 USDC (100001 satoshis)
    When el jugador deposita 0.000001 USDC (1 wei satoshi — 1n en BigInt)
    Then el deposit se procesa con 1n sin truncación
    Y el nuevo saldo = 99_999n = 0.099999 USDC
    Y se registra { event: "deposit", action: "micro_deposit", amount: 1n, playerId }
```

---

## 4. Retiro USDC

### ✅ Retiro — Flujo Principal

- [x] **Scenario: Retiro exitoso (withdraw USDC con balance suficiente)**

```gherkin
  Scenario: Retiro exitoso de 15 USDC
    Given un jugador "player-42" con saldo = 25 USDC
    When el jugador invoca vault.withdraw(15_000_000n)
    Then el vault envía 15 USDC al wallet del jugador "0x..."
    Y el saldo "player-42" se reduce a 10 USDC
    Y se emite { event: "withdraw", action: "completed", playerId, amount: 15 }
    And se notifica por WS { type: "balance-updated", balance: 10 }
```

- [x] **Scenario: Retiro con 0 USDC (error)**

```gherkin
  Scenario: Retiro con monto 0 (ZeroAmount error)
    Given un jugador "player-42" con saldo = 100 USDC
    When el jugador intenta retirar 0 USDC
    Then la transacción revert con error "AmountZero"
    Y no cambia el saldo del jugador
```

- [x] **Scenario: Retiro mayor que el saldo (InsufficientBalance)**

```gherkin
  Scenario: Retiro mayor que el saldo disponible
    Given un jugador "player-42" con saldo = 10 USDC
    When el jugador intenta retirar 50 USDC
    Then la transacción revert con error "InsufficientBalance" (custom error on Vault)
    Y el saldo permanece en 10 USDC (sin cambios)
    And no se envia fondos al jugador
```

- [x] **Scenario: Retiro igual al saldo exacto (withdraw-all)**

```gherkin
  Scenario: Retirar exactamente todo el saldo (withdraw all)
    Given un jugador "player-42" con saldo = 5.23 USDC (5_230_000)
    When el jugador invoca vault.withdraw(5_230_000n)
    Then el vault envía 5.23 USDC al player wallet
    Y el saldo "player-42" se actualiza a 0 USDC
    And se notifica { type: "balance-updated", balance: 0 } por WS
```

### ✅ Retiro — Edge Cases

- [x] **Scenario: Retiro duplicado (retry/timeout en transacción)**

```gherkin
  Scenario: Retiro duplicado por retry de transacción fallida
    Given un jugador "player-42" con saldo = 20 USDC
    And el jugador intentó retirar 10 USDC pero el tx no confirmó (timeout)
    When el jugador reintenta retirar los mismos 10 USDC (con nonce incrementado)
    Then la segunda tx se confirma (nonce único por tx)
    Y el saldo "player-42" se actualiza correctamente a 10 USDC
    And no se duplica el envío de fondos
```

- [x] **Scenario: Retiro en mitad de un duelo activo (should fail)**

```gherkin
  Scenario: Intente retirar cuando hay un duelo activo (inDuel = true)
    Given un jugador "player-42" con saldo = 100 USDC
    And el jugador tiene un duelo activo (inDuel = true, escrowed 2 USDC)
    When el jugador intenta retirar 50 USDC del vault
    Then el vault reject con custom error "PlayerHasActiveDuel"
    And el saldo permanece sin cambios
    Y se registra { event: "withdraw", action: "rejected_inDuel", playerId }
```

- [x] **Scenario: Retiro con monto menor que la cuota (min withdraw)**

```gherkin
  Scenario: Retiro menor que el mínimo permitido (min withdraw 1 USDC)
    Given un jugador "player-42" con saldo = 0.50 USDC
    When el jugador intenta retirar 0.50 USDC (menos de 1 USDC minimum)
    Then el vault rejected con custom error "BelowMinWithdraw" si existe, ó
    Then se permite y envía los 0.50 USDC si no hay minimum on-chain
    Y el saldo se actualiza a 0 USDC
```

- [x] **Scenario: Retiro durante mantenimiento del vault (pausa)**

```gherkin
  Scenario: Retiro cuando vault está pausado (pause)
    Given el administrador pausó el vault (pause() por owner)
    When un jugador "player-42" intenta retirar 10 USDC
    Then la transacción revert con error "Paused" (Pausable from OZ v5)
    And no cambia el saldo del jugador
```

### ✅ Retiro — Flujo Observador (SAGAS)

- [x] **Scenario: Retiro observador del worker (off-chain record update)**

```gherkin
  Scenario: Worker actualiza balance on-chain tras withdraw confirmado
    Given el jugador "player-42" envió tx de withdrawal 15 USDC confirmada en bloque #57281
    When el on-chain event listener detecta el evento Withdrawn(player, 15_000_000n, 57281)
    Then el worker actualiza Redis { key: "balance:player-42", value: currentBalance - 15 }
    Y emite { type: "balance-updated", balance: newBalance } por WS al jugador
```

- [x] **Scenario: Retiro fallido (tx reverted on-chain)**

```gherkin
  Scenario: Retiro fallido — transacción revertida en blockchain
    Given el jugador "player-42" envió tx withdraw 10 USDC que resultó en revert on-chain
    When el worker recibe el evento o detecta tx reverted (receipt status = 0)
    Then el worker NO actualiza el Redis balance
    Y notifica al jugador { type: "withdrawal-failed", reason: "tx-reverted" } por WS
    Y se registra { event: "withdraw", action: "tx-reverted", playerId, txHash }
```

---

## 5. Consulta de Saldo

### ✅ Consulta de Saldo — Flujo Principal

- [x] **Scenario: Consulta de saldo on-chain en vault**

```gherkin
  Scenario: Consultar saldo on-chain del vault para un jugador
    Given un jugador "player-42" autenticado
    When se llama readContract({ contract: Vault, function: balanceOf("0x..."), args: [address] })
    Then la lectura on-chain devuelve el saldo exacto del jugador (como BigInt / string)
    Y el worker lo convierte a formato humano: formatUnits(balance, 6) = "42.500000"
    And se muestra en la UI "Saldo: 42.50 USDC"
```

- [x] **Scenario: Consulta de saldo en caché Redis (más rápido)**

```gherkin
  Scenario: Consulta de saldo desde Redis cache
    Given la caché Redis almacena { key: "balance:player-42", value: 42_500_000n }
    When el jugador consulta su saldo
    Then el worker devuelve balance de Redis: { balance: 42.50, source: "cache" }
    And si la caché está stale (> 30s), se refresca on-chain en background
    Y se notifica cuando la caché se actualiza
```

- [x] **Scenario: Saldo sincronizado on-chain vs Redis**

```gherkin
  Scenario: Sincronización automática on-chain con Redis
    Given Redis tiene balance player-42 = "42 500 000"
    And on-chain Vault tiene balanceOf(player-42) = "45 000 000" (difference = 2.50 USDC)
    When el worker detecta discrepancia (on-chain read vs Redis)
    Then el worker actualiza Redis a la valor on-chain correcto de "45_000_000"
    Y emite { type: "balance-synced", balance: 45.00, source: "on-chain", playerId }
    And un evento de alerta { event: "balance_sync", discrepancy: "+2.50", playerId }
```

### ✅ Consulta de Saldo — Edge Cases

- [x] **Scenario: Consulta de saldo de otro jugador**

```gherkin
  Scenario: Consultar el saldo de un jugador distinto (solo publico)
    Given un jugador "player-42" autenticado
    When consulta el saldo de "player-99" (otro jugador) en la pantalla de matchmaking
    Then se muestra el balance solo si el otro jugador lo hizo público explícitamente
    Y si no es público, se muestra "—" o "No revelado"
```

- [x] **Scenario: Consulta de saldo sin autenticar (no autorizada)**

```gherkin
  Scenario: Intentar obtener el saldo sin estar autenticado
    Given un cliente sin conexión WS autenticada (sin SIWE)
    When intenta GET /api/wallet/balance
    Then el servidor rechaza con 401 { errorCode: "UNAUTHORIZED" }
    And no revela ningún balance (ni el de ningún jugador)
```

- [x] **Scenario: Consulta de saldo durante duelo activo**

```gherkin
  Scenario: Saldo muestra escrow en duelo activo
    Given un jugador "player-42" con balance total = 100 USDC
    And tiene 2 ESCROW (duelo activo): 1 USDC cada uno (2 USDC en escrow)
    When el jugador consulta su saldo disponible
    Then el worker devuelve { available: 98, escrowed: 2, total: 100 }
    Y no puede retirar los 2 USDC en escrow mientras el duelo esté activo
```

- [x] **Scenario: Consulta de saldo de jugador cancelado duelo (reembolso pending)**

```gherkin
  Scenario: Saldo incluyendo reembolso de duelo cancelado
    Given un jugador "player-42" con escrow de 2 USDC en duelo DUEL-42
    And el jugador canceló el duelo exitosamente
    When el worker detecta DuelCancelled on-chain y procesa el reembolso
    Then el escrow de 2 USDC se libera de vuelta al balance "player-42"
    Y se actualiza { available: 100, escrowed: 0, total: 100 }
    And se notifica { type: "duel-cancelled-refund", amount: 2 } por WS
```

- [x] **Scenario: Consulta de saldo durante transacción pendente**

```gherkin
  Scenario: Balance muestra saldo "pending" durante deposito en confirmación
    Given un jugador "player-42" envía deposit 10 USDC con status "pending"
    When el jugador consulta balance antes de que la tx se confirme
    Then el worker devuelve { available: 90, pending: 10, projected: 100 }
    Y si la tx falla, se elimina el pending y se muestra { available: 90, pending: 0 }
    Y si la tx se confirma, se actualiza a { available: 100, pending: 0 }
```

---

## Resumen

### Escenarios por Dominio

| Dominio | Escenarios Estimados | Prioridad | Completados |
|---------|---------------------|-----------|-------------|
| 1. Autenticación SIWE flow principal | ~20 | 🔴 CRITICAL | 14 |
| 2. Anti-replay / Nonce | ~50 | 🔴 CRITICAL | 6 |
| 3. Ronin Waypoint (keyless JWT) | ~5 | 🔴 CRITICAL | 3 |
| 4. EIP-1271 (smart contract wallets) | ~3 | 🟡 IMPORTANT | 1 |
| 5. Sesiones y ciclo de vida | ~15 | 🔴 CRITICAL | 8 |
| 6. Deposito USDC flujo principal | ~7 | 🔴 CRITICAL | 5 |
| 7. Approval USDC | ~4 | 🔴 CRITICAL | 3 |
| 8. Retiro USDC principal + edge | ~10 | 🔴 CRITICAL | 8 |
| 9. Consulta de Saldo | ~5 | 🔴 CRITICAL | 4 |
| 10. Casos de seguridad (replay, IP, key rotation) | ~5 | 🔴 CRITICAL | 0 |
| 11. Deposito errores (ZeroAmount, InsufficientBalance) | ~9 | 🔴 CRITICAL | 9 |
| 12. Retiro errores (ZeroAmount, PlayerHasActiveDuel, BelowMinWithdraw) | ~8 | 🔴 CRITICAL | 8 |
| **TOTAL** | **~80-100** | **🔴 CRITICAL** | **73** |

### Escenarios Nuevos (Fase 01 — Production-First)

| Archivo Feature | Escenarios | Código Real Que Ejecuta |
|----------------|-----------|------------------------|
| auth-deposit-errors.feature | 9 | TestableVault.deposit() → ZeroAmountError, InsufficientBalanceError |
| auth-withdraw-errors.feature | 8 | TestableVault.withdraw() → ZeroAmountError, PlayerHasActiveDuel, BelowMinWithdraw, InsufficientBalanceError |

### Auditoría de Falsos Positivos (Visión Obligatoria del BDD)

Los siguientes scenarios son **falsos positivos** — solo asignan `this.state.x = valor` sin llamar código production real:

| Dominio | Escenarios Falso Positivo | Por Qué |
|---------|--------------------------|--------|
| Deposito — approval | "Approval de USDC unificada", "Aprobación exacta", "Revisar approval", "Deposito sin approval previa" | Solo set `s.vaultAllowance` → no llama vault ni USDC contract |
| Deposito — chain | "Intentar depositar USDC de Ethereum Mainnet", "Deposito de USDC CCIP bridged" | Set `s.txReverted = true` → no llama vault.deposit() |
| Deposito — concurrent | "Deposito simultáneo", "Deposito de 1 wei" | Lógica de estado → no vault.deposit() real |
| Balance — on-chain | "Consulta de saldo on-chain", "Sincronización automática on-chain" | Set `s.onChainBalance` → no llama readContract |
| Balance — estado | "Saldo muestra escrow", "Balance muestra saldo pending" | Cálculo state-only → no vault.getBalance() ni duelState |
| Security | "Casos de seguridad" | Set flags → no NonceManager.consume() real |
| **Total falsos positivos** | **~12 de ~73 escenarios (16%)** → **Convertir a unit test Vitest** |

### Desglose de Prioridad

| Prioridad | Cantidad | Cobertura |
|-----------|----------|-----------|
| 🔴 CRITICAL | ~75 | Todo lo que maneja dinero, auth, sessions, nonce, security |
| 🟡 IMPORTANT | ~15 | EIP-1271, min withdraw, concurrent deposits |
| 🟢 NICE-TO-HAVE | ~0 | Micro-deposit edge cases (micro-satoshis) |
| ⚠️ FALSE POSITIVO | ~12 | Solo estado sin código → Mover a Vitest |