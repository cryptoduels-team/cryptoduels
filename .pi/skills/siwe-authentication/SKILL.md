---
name: siwe-authentication
description: >-
  SIWE (Sign-In with Ethereum, EIP-4361) authentication for CryptoDuels.
  Backend verification with viem/siwe, nonce management with Redis (GETDEL,
  TTL, replay protection), session lifecycle (JWT + refresh tokens),
  WebSocket authentication (post-connect first-message pattern), Ronin
  wallet signing (personal_sign via tanto-widget), Waypoint/Ronin Stash JWT
  validation (JWKS endpoint, key rotation), and EIP-1271 smart contract
  wallet support.
  CRITICAL: Ronin Waypoint deprecated → Ronin Stash (Privy) by 2026-09-30
  (extended from Sep 16).
  Triggers on SIWE, EIP-4361, sign-in, authentication, nonce, personal_sign,
  verify signature, JWT, session, Waypoint, Stash, JWKS, login, auth, privy.
trigger: "cuando se implementa autenticación SIWE o sesiones de usuario"
scope: backend
auto_invoke:
  - "Implementing SIWE authentication flow"
  - "Setting up WebSocket authentication"
  - "Managing nonces and session tokens"
  - "Validating Ronin Waypoint/Ronin Stash JWT tokens"
  - "Migrating from Waypoint to Ronin Stash (Privy)"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/auth/**"
    - "**/*siwe*"
    - "**/*session*"
    - "**/*nonce*"
    - "**/*jwt*"
  bashPattern:
    - "siwe"
    - "jsonwebtoken"
    - "jwks-rsa"
    - "jose"
  priority: 85
---

> Verificado: 2026-11-10 (update) — viem latest 2.57.17; patch #5132 `parseSiweMessage`; jose 6.2.17 (6.2.13 rename `PEMImportOptions` → `KeyImportOptions`, targets ES2022; 6.2.16–6.2.17 reject negative `maxTokenAge`/`cacheDuration`/`clockTolerance`); ws 8.22.1 (IPC URL path truncation fix, `http.websocketMask()`/`websocketUnmask()`); SIWE standalone migration: `spruceid/siwe` → `signinwithethereum/siwe` (+ parser) npm `@signinwithethereum/siwe@4.2.1`; CryptoDuels usa `viem/siwe`, no migra; tanto-widget 0.0.5; EIP-4361/1271/6492/1898; EIP-7702 not on Ronin; Waypoint→Stash CRITICAL **2026-09-30**; @safe-global/siwe removed; Privy gated; Wagmi 3.7.7 (repo: `^2`)

## Context Economy

> **Lazy-load**: NO leer sub-files upfront. Load `references/implementation-examples.md` para código concreto. Load `references/advanced-standards.md` para EIP-7702/ERC-7715, smart wallet audit, o decisión JWT vs PASETO.

# SIWE Authentication — CryptoDuels

## 1. Auth Architecture

| Step | Client → Server | Server response | Side effects |
|------|-----------------|-----------------|--------------|
| 1 | `GET /auth/nonce` | `{ nonce, sessionId }` | Redis SET nonce, TTL 300s |
| 2 | (user firma SIWE message offline) | — | — |
| 3 | `POST /auth/verify` con message + signature | `{ accessToken, exp }` + `Set-Cookie: refreshToken` (HttpOnly) | Parse + verify, GETDEL nonce, emit JWT 15m + refresh 7d |
| 4 | WS connect (sin credentials en URL) | — | Server arranca timer 5s |
| 5 | WS first msg `{ type:"auth", token }` | `{ type:"auth_ok" }` | Verify JWT, register session, clear timer |
| 6 | (play duels vía WebSocket) | — | — |
| 7 | `POST /auth/refresh` | `{ accessToken, exp }` + nuevo cookie | Rotate refresh token (GETDEL old) |

> **Estado implementado hoy (WS-native SIWE):** en el worker, los pasos 1–5 convergen en la propia conexion WS — el server genera el nonce al conectar y lo envia como `{ type:"nonce", nonce }`, el cliente responde como primer mensaje con `{ type:"auth:siwe", v, payload:{ message, signature } }`, y el worker verifica directo contra Redis + `verifySiweMessage` (sin capa JWT intermedia). Timer de auth real: **10 s** (`AUTH_TIMEOUT_MS = 10_000`), no 5 s. La tabla describe la capa de sesion HTTP+JWT disenada — aun no implementada en `apps/web/src/auth/`. Fuentes: `apps/worker/src/ws/server.ts`, `apps/worker/src/ws/handlers.ts`, `packages/shared/src/schemas/ws-messages.ts` (`AuthMessageSchema`).

---

## 2. Library Choice

| Lib | Uso | Version |
|-----|-----|---------|
| viem/siwe | Verificacion de mensajes SIWE (backend) | ^2.56.7 |
| jose | JWT signing/verification (session) | ^6.2.12 |
| ws | WebSocket server (WS auth flow) | ^8.21.3 |
| @safe-global/siwe | DEPRECATED — usar viem/siwe | N/A |

> **⚠️ Ecosistema del paquete standalone `spruceid/siwe`: migración confirmada**
>
> El paquete standalone `siwe` (npm, latest 3.0.0, mantenedor `skgbafa`/`w4ll3`, ultimo publish 2025-01-21) corresponde al repositorio `spruceid/siwe` (archived? no, pero sin pushes desde 2025-05-30, 1122 ★).
>
> La comunidad SIWE migró el repositorio a una nueva organización:
>
> | Repo | Estado |
> |------|--------|
> | `spruceid/siwe` | Estancado — ultimo push 2025-05-30, sin maintainer activo |
> | `signinwithethereum/siwe` | Activo — push 2026-09-01, homepage `siwe.xyz`, 11 ★ |
>
> npm: `@signinwithethereum/siwe` latest 4.2.1 (pub 2026-09-01), depende de `@signinwithethereum/siwe-parser` 4.2.1. Autor: **Ethereum Identity Foundation**. License: Apache-2.0. Peer deps: viem `^2.7.0` / ethers `^5.7.0 || ^6.13.0`.
>
> Nueva API (confirmada via README): `configure(await createConfig(rpcUrl))` + `SiweMessage.verify(params, opts)` → `{ success, data, error }`. README: <https://github.com/signinwithethereum/siwe/blob/main/packages/siwe/README.md>
>
> **CryptoDuels no depende de este paquete.** Usamos `viem/siwe` directamente (`verifySiweMessage`, `parseSiweMessage`), sin importación del standalone. La migracion del standalone no afecta a CryptoDuels.

**viem/siwe** es la unica lib que usamos para SIWE. Soporta EIP-4361 (message), EIP-1271 (smart wallet), EIP-6492 (pre-deployed wallets), EIP-1898 (blockHash pinning).

> **⚠️ viem 2.57.x — next bump (DENTRO del rango `^2.56.7`; el lockfile es lo que hoy fija 2.56.7)**
> Latest: 2.57.17. Source: <https://github.com/wevm/viem/releases>
>
> **Breaking changes (do not affect `viem/siwe` directly):**
> - Modular entrypoints removed: `viem/abi`, `viem/contract`, `viem/public`, `viem/test`, `viem/wallet` → import from `viem` root. <https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx>
> - Chain types renamed, `bytesToBigint` → `bytesToBigInt`, `isAddress` checksum strict by default, `maxAge` → `cacheTime` on `getBlockNumber`.
> - `getContract` API: `publicClient`/`walletClient` → `client: { public, wallet }`.
>
> **SIWE-relevant patch:** #5132 — `parseSiweMessage` no longer loses/truncates `resources` when `Resources:` appears in statement, URI, Request ID, or resource. <https://github.com/wevm/viem/pull/5132>
>
> **Plan:** bump to `^2.57.0` in a separate PR after verifying no removed entrypoints (`viem/abi`, `viem/contract`, etc.) are used in the codebase.

> **ws 8.22.1** (within `^8.21.3`): new `protocols` option; fix — `websocket.close()` with invalid args no longer transitions to CLOSING (#2337); fixed IPC URL path truncation; switched to `http.websocketMask()`/`websocketUnmask()`. Subsequent patch 8.22.2 fixed userinfo percent-decoding and http URL mutation — all Node server-side constructor changes, relevant to `apps/worker` but not to the auth protocol itself. No breaking. <https://github.com/websockets/ws/releases/tag/8.22.1>

**jose** para JWT: version `^6.2.12` (resuelve a 6.2.15; latest 6.2.17). AES-GCM perf + JWKS dedup.

> **⚠️ jose breaking changes (relevantes a JWKS config del worker):**
>
> - **6.2.13**: renombró `PEMImportOptions` → `KeyImportOptions`, ahora target ES2022. Afecta código que importa `PEMImportOptions` para carga de claves JWKS. No afecta configs positivas.
> - **6.2.16–6.2.17**: ahora rechazan valores negativos en `maxTokenAge`, `cacheDuration` y `clockTolerance` (antes los aceptaban silenciosamente). Afecta JWKS config si se usan valores negativos.
>
> **CryptoDuels no usa valores negativos** en JWKS config → **sin break para la codebase actual**. Fuente: <https://github.com/panva/jose/blob/main/CHANGELOG.md>

## 3. EIP-4361 Message Format

| Field | CryptoDuels Value |
|-------|-------------------|
| `domain` | `cryptoduels.gg` |
| `address` | EIP-55 checksummed wallet address |
| `statement` | `"Inicia sesión en CryptoDuels"` (ES — el texto se muestra en la ventana de firma de la wallet, por lo que es un campo visible para el usuario; la política del repositorio exige español en todo texto de UI) |
| `uri` | `"https://cryptoduels.gg"` (HTTP API) |
| `version` | `"1"` |
| `chainId` | `2020` (mainnet) / `202601` (Saigon) |
| `nonce` | Server-generated, 32-char hex, single-use |
| `issuedAt` | ISO 8601, set by server |
| `expirationTime` | `issuedAt + 300s` |
| `notBefore` | Optional — el verifier del worker rechaza mensajes con `notBefore` en el futuro (`apps/worker/src/auth/siwe.ts`, gate `timeValid`) |
| `requestId` | Optional — unique request correlation ID (useful for audit logging) |

Example message text:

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

---

## 4. Backend Flow

### Pasos del flujo

1. **Server genera nonce**: `randomBytes(16).toString("hex")`, `redis.set("siwe:nonce:{nonce}", "1", "EX", 300)` — **el valor del nonce es la propia clave** (implementado en `apps/worker/src/auth/nonce.ts`, `NonceManager`). En el worker el nonce se entrega al cliente por WS (`{ type:"nonce", nonce }`) en lugar de un endpoint HTTP.
2. **Client firma**: `createSiweMessage({ domain, address, nonce, chainId, ... })` + `walletClient.signMessage({ message })` (vía tanto-widget).
3. **Server verifica** (`apps/worker/src/auth/siwe.ts`, `SiweVerifier.verify(message, signature, expectedNonce)`):
   - `parsed = parseSiweMessage(messageStr)` — **gate de bien-formado primero**: el nonce SOLO se consume si todos los campos requeridos de EIP-4361 estan presentes; un mensaje basura de un atacante no debe quemar el nonce de la victima (vector DoS)
   - `safeCompare(parsed.nonce, expectedNonce)` (comparacion timing-safe) + `redis.getdel("siwe:nonce:{expectedNonce}")` (atomic anti-replay)
   - Validar `chainId`, domain allowlist, **URI allowlist** (`parsed.uri` ∈ `allowedOrigins` — previene replay cross-site), `expirationTime` presente y futura, `notBefore` no futura
   - `verifySiweMessage(publicClient, { message, signature })` — auto-detecta EOA vs EIP-1271
   - Todas las puertas se ejecutan sin short-circuit y el fallo es uniforme (`{ success: false }`) para no filtrar que chequeo fallo via timing ni logs en produccion
4. **Server emite JWT**: `jose.SignJWT({ sub: parsed.address, chainId })` con HS256, expiry 15m. Refresh token opaque en HttpOnly cookie (§6). *(Diseno de la capa de sesion — el worker hoy registra la direccion directamente en el session map tras el verify.)*

Implementación completa con tipos y error handling: `references/implementation-examples.md` → `siwe-verifier.ts`, `nonce-handler.ts`, `jwt-manager.ts`.

---

## 5. Nonce Management

Redis SETNX+TTL para nonce unico. GETDEL para lectura+deletion atomicas.

```typescript
import { createClient } from 'ioredis';
const redis = createClient(process.env.REDIS_URL);

async function createNonce(): Promise<string> {
  const nonce = crypto.randomUUID();
  await redis.setex(`siwe:nonce:${nonce}`, 300, '1'); // 5 min TTL
  return nonce;
}

async function validateNonce(nonce: string): Promise<boolean> {
  const deleted = await redis.getdel(`siwe:nonce:${nonce}`);
  return deleted !== null;
}
```

## 6. Session Management Post-SIWE

After SIWE verification (or Waypoint JWT validation) succeeds, the server issues a session token pair.

### Token Pair

| Token | Type | Lifetime | Storage |
|-------|------|----------|---------|
| Access token | JWT (HS256), payload: `{ sub: address, chainId, iat, exp }` | 15 min | Memory (React state) — never `localStorage` |
| Refresh token | Opaque (random 32-byte hex) | 7 days | `HttpOnly; Secure; SameSite=Strict` cookie |

Access token is stateless (verified by signature). Refresh token is stateful (validated against Redis).

> **¿JWT o PASETO?** CryptoDuels mantiene JWT (HS256 con `jose`) por compatibilidad con Waypoint id_token (también JWT) y porque el refresh token es opaque random — no se beneficia de PASETO. Mitigaciones obligatorias: algorithm pinning explícito (`algorithms: ["HS256"]`), nunca usar `jsonwebtoken` (acepta `alg: none` por default), HttpOnly cookie + rotation. Detalle de la decisión y comparativa: `references/advanced-standards.md` § 5.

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

### Session Anti-Patterns

| Anti-Pattern | Risk | Correct Approach |
|--------------|------|------------------|
| Never-expiring tokens | Token theft = permanent access | 15m access + 7d refresh with rotation |
| Session in `localStorage` only | XSS can steal tokens | Access in memory, refresh in `HttpOnly` cookie |
| Single refresh token for all devices | Revoking one logs out all | Per-device refresh tokens |
| Ignoring `accountsChanged` | Player acts as wrong identity | Invalidate session, force re-SIWE |
| Refresh without rotation | Stolen token reusable forever | New token on every `/auth/refresh` |
| No Redis TTL on sessions | Orphaned sessions accumulate | TTL = refresh token lifetime (7d) |

---

## 7. WebSocket Authentication

> **WS transport layer:** For WS server setup, close codes, heartbeat, session map, and the full SIWE handshake in the WS context, see [`ws-protocol`](../ws-protocol/SKILL.md). This section covers the auth pattern principles that apply regardless of transport.

**Pattern: post-connect first-message** (not query param — avoids log leakage).

```
[Implementado en el worker — SIWE directo sobre WS]
Client connects (no credentials in URL)
  └─> Server starts 10s auth timer (AUTH_TIMEOUT_MS = 10_000)
      Server sends: { "type": "nonce", "nonce": "<server-generated>" }
      Client signs SIWE and sends: { "type": "auth:siwe", "v", "payload": { message, signature } }
      Server verifies (SiweVerifier) → registers session → clears timer
        → releases pre-auth IP-cap slot (users behind NAT share upgrade path)
      Server sends: { "type": "auth:success", correlationId, payload: { address } }
      [Normal message flow begins]

If timer expires OR verification fails → server closes: 4001 AUTH_FAILED (respuesta uniforme, no distingue)
New connection same address → old socket closes: 4002 SESSION_REPLACED
SIWE session older than 30 min → 4010 AUTH_EXPIRED (revalidation timer)

[Diseno de capa JWT (HTTP login) — first message { type:"auth", token:<accessToken> }, mismo principio post-connect]
```

Key rules (close codes de `apps/worker/src/ws/close-codes.ts`):
- Reject any non-`auth:siwe` message from unauthenticated connection
- Register address in session map only after verification succeeds
- One session per address — evict old connection with `4002 SESSION_REPLACED` on new auth
- Log address (not token/signature) after successful auth
- Rate-limiting pre-auth por IP existe en el server; un wallet verificado libera el slot del cap anonimo (`handlers.ts`)

Full implementation with eviction + cleanup: `references/implementation-examples.md` → `ws-auth.ts`

### WS Server — Security Update (ws 8.22.0)

ws 8.22.0 incluye security fixes relevantes para SIWE/WSS (8.21.3 → 8.22.0: #2337 close() fix).

- **permessage-deflate fix:** Server now rejects offers where `client_max_window_bits < configured`. Previene race condition de fragment counter que podría causar DoS. Reference: <https://github.com/websockets/ws/commit/e97a20eaa6f2ad7969419eed732a506453251eb9>
- **Fragment counter race condition fixed** (8.21.2/8.21.3): <https://github.com/websockets/ws/commit/18bcb11afa5ecebb7b1e33fc359acd5b7c7fcc9b>

**Recomendación:** Asegurar `ws` ≥ 8.22.0 en `apps/worker/package.json` (actualmente `^8.21.3` ya incluye 8.22.0) y configurar `clientMaxWindowBits` explícitamente si se usa permessage-deflate.

---

## 8. Ronin-Specific Signing

- **Ronin Wallet:** Usa `personal_sign` (EIP-191) — no EIP-712 para SIWE
- **Waypoint/Stash:** Token JWT del SDK — no necesita `personal_sign` directo
- **Smart Wallets:** EIP-1271 soportado por viem/siwe ( `verifySiweMessage` detecta automaticamente)

---

