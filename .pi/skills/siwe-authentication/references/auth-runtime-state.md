# Auth Runtime State & Session Design — CryptoDuels

Detalle movido desde `SKILL.md` §1, §3, §6 y §7 (2026-11-17). Decisión y reglas: `SKILL.md`.

## 1. Diseno HTTP+JWT (7 pasos, NO implementado)

| Step | Client → Server | Server response | Side effects |
|------|-----------------|-----------------|--------------|
| 1 | `GET /auth/nonce` | `{ nonce, sessionId }` | Redis SET nonce, TTL 300s |
| 2 | (user firma SIWE message offline) | — | — |
| 3 | `POST /auth/verify` con message + signature | `{ accessToken, exp }` + `Set-Cookie: refreshToken` (HttpOnly) | Parse + verify, GETDEL nonce, emit JWT 15m + refresh 7d |
| 4 | WS connect (sin credentials en URL) | — | Server arranca timer 5s |
| 5 | WS first msg `{ type:"auth", token }` | `{ type:"auth_ok" }` | Verify JWT, register session, clear timer |
| 6 | (play duels vía WebSocket) | — | — |
| 7 | `POST /auth/refresh` | `{ accessToken, exp }` + nuevo cookie | Rotate refresh token (GETDEL old) |

**Estado implementado hoy (SIWE nativo sobre WS + resume token):** en el worker los pasos 1–5 convergen en la propia conexion WS — el server genera el nonce al conectar y lo envia como `{ type:"nonce", nonce }`; el cliente responde `{ type:"auth:siwe", v, payload:{ message, signature } }`, o `{ type:"auth:resume", v, payload:{ token }, lastSeq? }` si trae token de reanudacion; el worker verifica contra Redis + `verifySiweMessage` **sin capa JWT intermedia** y contesta `{ type:"auth:success", correlationId, payload:{ address, resumeToken? } }`. Timer de auth real: **10 s** (`AUTH_TIMEOUT_MS = 10_000`). Vida de sesion antes de re-validar: **30 min** (`AUTH_SESSION_LIFETIME_MS`). El resume token se guarda como `sha256(token)` (`ws:resume:{hash}`), TTL 900 s, single-use por GETDEL y **se rota en cada auth**; sin Redis no se emite (fail closed → el cliente cae a SIWE completo).

La tabla de arriba describe la capa HTTP+JWT disenada: `apps/web/src/auth/` esta vacio, no hay `/auth/*` HTTP. Lo que existe en el cliente es `performSiweAuth`/`performAuth` en `apps/web/src/ws/lib/ws-siwe-auth.ts` (mensaje via `createSiweMessage` con `domain = window.location.host`, `uri = window.location.origin`, `expirationTime = now + 5 min`).

Por que aguanta miles de conexiones: el resume token evita una firma de wallet (popup + round-trip humano) y un `eth_call` de verificacion por cada reconexion; el verify completo solo ocurre en la primera conexion o tras expirar el token.

Fuentes: `apps/worker/src/ws/{auth-handlers,resume-tokens,handlers,server}.ts`, `apps/worker/src/auth/{siwe,nonce}.ts`, `apps/web/src/ws/lib/ws-siwe-auth.ts`, `packages/shared/src/schemas/ws-messages.ts` (`AuthMessageSchema`, `ResumeAuthPayloadSchema`).

## 2. Mensaje SIWE de ejemplo

```
cryptoduels.gg wants you to sign in with your Ethereum account:
0xABCD...1234

Inicia sesión en CryptoDuels

URI: https://cryptoduels.gg
Version: 1
Chain ID: 2020
Nonce: a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6
Issued At: 2026-03-19T10:00:00.000Z
Expiration Time: 2026-03-19T10:05:00.000Z
```

## 3. Session Management Post-SIWE

### Token Pair

| Token | Type | Lifetime | Storage |
|-------|------|----------|---------|
| Access token | JWT (HS256), payload: `{ sub: address, chainId, iat, exp }` | 15 min | Memory (React state) — never `localStorage` |
| Refresh token | Opaque (random 32-byte hex) | 7 days | `HttpOnly; Secure; SameSite=Strict` cookie |

Access token is stateless (verified by signature). Refresh token is stateful (validated against Redis).

### Refresh Flow

```
Client detects 401 or near-expiry → POST /auth/refresh (cookie: refreshToken=<old>)

Server:
  1. Read refresh token from cookie
  2. Redis GETDEL session:refresh:{tokenId} → { address, chainId, deviceId }
  3. If missing → 401 (expired/revoked) → force re-SIWE
  4. Issue NEW access token (15m) + NEW refresh token (7d)
  5. Store new refresh in Redis (TTL 7d), set new cookie, return access token
```

Old refresh token invalidated atomically via `GETDEL` — prevents reuse even if intercepted.

### Concurrent Sessions (Multi-Device)

Each device gets its own refresh token. Redis keys:

```
session:player:{address}:devices  →  SET { deviceId1, deviceId2, ... }  TTL 7d
session:refresh:{tokenId}         →  { address, chainId, deviceId }     TTL 7d
```

- **Allow**: multiple devices, each with independent refresh cycle
- **Revoke all**: `POST /auth/disconnect-all` — iterate device set, delete all refresh tokens, blocklist active `jti` values
- **Password change**: N/A for Web3 (no passwords). "Disconnect all" serves the same purpose

### Session Expiry & Reconnection

| Event | Behavior |
|-------|----------|
| WS disconnects (network blip) | Session stays valid — reconnect with same access token |
| Access token expires during WS | WS stays open (already authed). Next HTTP call triggers refresh |
| Refresh token expires | Force re-SIWE. WS closed with `4003` if no valid token |
| Player idle > 7 days | All tokens expired. Full re-SIWE required |

### Redis Session Store

Key layout (TTLs en segundos):

| Key | Value | TTL |
|-----|-------|-----|
| `session:refresh:{tokenId}` | JSON `{ address, chainId, deviceId }` | 604800 (7d) |
| `session:player:{address}:devices` | SET de `deviceId` | 604800 |
| `session:revoked:{jti}` | `"1"` (blocklist) | 900 (15m, = access token lifetime) |

`deviceId = deriveDeviceId(req)` (fingerprint User-Agent + IP prefix). `tokenId = randomBytes(16).toString("hex")`. En cada JWT verify: check blocklist `session:revoked:{jti}` ANTES de confiar en el token. Force logout = `redis.set("session:revoked:{jti}", "1", "EX", 900)`.

Implementación completa: `references/implementation-examples.md` → `jwt-manager.ts`

### Wallet Change Detection

If the player switches wallet in the Ronin Wallet extension (triggers `accountsChanged`):

1. Frontend detects `accountsChanged` from Wagmi/tanto-widget
2. Clears access token from memory
3. Calls `POST /auth/logout` to revoke refresh token server-side
4. Initiates fresh SIWE flow with the new address

**Never** silently migrate a session to a different address — each address is a distinct player identity.

## 4. Session Anti-Patterns (tabla de amenazas)

| Anti-Pattern | Risk | Correct Approach |
|--------------|------|------------------|
| Never-expiring tokens | Token theft = permanent access | 15m access + 7d refresh with rotation |
| Session in `localStorage` only | XSS can steal tokens | Access in memory, refresh in `HttpOnly` cookie |
| Single refresh token for all devices | Revoking one logs out all | Per-device refresh tokens |
| Ignoring `accountsChanged` | Player acts as wrong identity | Invalidate session, force re-SIWE |
| Refresh without rotation | Stolen token reusable forever | New token on every `/auth/refresh` |
| No Redis TTL on sessions | Orphaned sessions accumulate | TTL = refresh token lifetime (7d) |

> Security checklist completa: `references/9-waypoint-jwt-validation-alternative-au.md` §10. Anti-patterns generales: §11 del mismo fichero.

## 5. WS Authentication — flujo detallado

> **WS transport layer:** WS server setup, close codes, heartbeat, session map: skill [`ws-protocol`](../../ws-protocol/SKILL.md).

```
[Implementado en el worker — SIWE directo sobre WS + resume token]
Client connects (no credentials in URL)
  └─> Server starts 10s auth timer (AUTH_TIMEOUT_MS = 10_000)
      Server sends: { "type": "nonce", "nonce": "<server-generated>" }
      Client signs SIWE and sends: { "type": "auth:siwe", "v", "payload": { message, signature } }
        (o, si tiene token: { "type": "auth:resume", "v", "payload": { token }, "lastSeq"? })
      Server verifies (SiweVerifier / ResumeTokenStore) → registers session → clears timer
        → releases pre-auth IP-cap slot (users behind NAT share upgrade path)
      Server sends: { "type": "auth:success", correlationId, payload: { address, resumeToken? } }
      [Normal message flow begins]

If timer expires OR verification fails → server closes: 4001 AUTH_FAILED (respuesta uniforme, no distingue)
New connection same address → old socket closes: 4002 SESSION_REPLACED
SIWE session older than 30 min → 4010 AUTH_EXPIRED (revalidation timer)

[Diseno de capa JWT (HTTP login) — first message { type:"auth", token:<accessToken> }, mismo principio post-connect]
```

Key rules (close codes de `apps/worker/src/ws/close-codes.ts`):

- Reject any message that is not `auth:siwe` / `auth:resume` from an unauthenticated connection
- Register address in session map only after verification succeeds
- One session per address — evict old connection with `4002 SESSION_REPLACED` on new auth
- Log address (not token/signature) after successful auth
- Rate-limiting pre-auth por IP existe en el server; un wallet verificado libera el slot del cap anonimo (`handlers.ts`)

Full implementation with eviction + cleanup: `references/implementation-examples.md` → `ws-auth.ts`

### WS Server — Security Update (ws 8.22.0)

ws 8.22.0 incluye security fixes relevantes para SIWE/WSS (8.21.3 → 8.22.0: #2337 close() fix).

- **permessage-deflate fix:** Server now rejects offers where `client_max_window_bits < configured`. Previene race condition de fragment counter que podría causar DoS. Reference: <https://github.com/websockets/ws/commit/e97a20eaa6f2ad7969419eed732a506453251eb9>
- **Fragment counter race condition fixed** (8.21.2/8.21.3): <https://github.com/websockets/ws/commit/18bcb11afa5ecebb7b1e33fc359acd5b7c7fcc9b>

`apps/worker/package.json` usa `ws` `^8.23.0` — cubre 8.22.0/8.22.1 y el fix de DoS por ping-flood de 8.23.0 (`maxPendingAutoPongs`). Si se activa permessage-deflate, configurar `clientMaxWindowBits` explícitamente.
