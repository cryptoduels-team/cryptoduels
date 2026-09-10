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

> Verificado: 2026-09-08 (viem latest published 2.56.3 — project pins `^2.55.19`, 2.56.x already resolves; jose latest 6.2.12 — AES-GCM perf + JWKS dedup, project ya está en `^6.2.10`; SIWE RFC 3339; tanto-widget 0.0.5 pin (npm latest); EIP-4361 Final; ERC-1271 Final; ERC-6492 soportado; EIP-1898 blockHash pinning; EIP-7702 no en Ronin; SIWE v3.0.0 latest; Waypoint→Stash CRITICO — deadline **2026-09-30** (extended from Sep 16 per blog EDIT Aug 18 2026); @safe-global/siwe eliminado; Privy global wallets gated ("Request access"); Wagmi 3.7.7 latest; wagmi v3 breaking changes catalogados)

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

| Library | Notes |
|---------|-------|
| `siwe` npm | Requires `ethers.js`. Heavier. Uses `SiweMessage` class. |
| `viem/siwe` | Pure viem. Zero extra dependencies. **Use this.** |

CryptoDuels uses viem throughout → always use `viem/siwe`. Pinned: `^2.55.19` in `apps/worker/package.json` (RFC 3339 date enforcement; nonce expiring fix from 2.55.13; withRetry hanging fix from 2.55.11). Latest published: **2.56.3** (2026-09-02) — el rango `^2.55.19` ya resuelve a 2.56.x, sin acción de upgrade requerida. Reference: <https://github.com/wevm/viem/releases>

> **jose 6.2.12 (2026-09-05 — project already at `^6.2.10`):** Performance improvements: AES-GCM without copy, JWKS dedup of pending imports, single-signature JWS encode once, native encoding. Sin API-breaking. Beneficia `createRemoteJWKSet`/`jwtVerify` en `WaypointValidator` bajo carga (menos allocations per verificación). Las rutas existentes en `apps/worker/src/auth/waypoint.ts` deben pasar un regression check. Reference: <https://github.com/panva/jose/releases/tag/v6.2.12>

> **siwe v3.0.0 (npm, SpruceID):** Versión estable actual. Pasa a depender de `@spruceid/siwe-parser` como pkg separado — tiene ethers como peer dep, NO soporta viem directamente. CryptoDuels ya usa `viem/siwe`'s `verifySiweMessage()`, no el npm `siwe` — sin breakage.
> Reference: <https://www.npmjs.com/package/siwe/v/3.0.0>
> **@safe-global/siwe (deprecated/404):** Eliminada del registry npm. No afecta a CryptoDuels (nunca fuimos dependientes).
> Reference: npm registry (404)
> **SIWX notice (Reown, 2026):** Reown recomienda migrar de SIWE a SIWX (multichain: EVM + Solana + Bitcoin). CryptoDuels es Ronin-only y no usa Reown AppKit — SIWE es correcto aquí. Re-evaluar si adoptamos auth cross-chain.
> **wagmi v3 (3.7.x, latest 3.7.7 <https://registry.npmjs.org/wagmi/latest>):** Breaking changes: (1) Connectors como peer dependencies separadas (batteries-included removed), (2) `Actions.wallet.send` → `Actions.wallet.transfer`, (3) Import path changes pero runtime API compatible. No urgente para CryptoDuels (tanto-widget 0.0.5 requiere wagmi v2; no usamos connectors custom). Re-evaluar post-MVP o cuando necesitemos nuevos connectors (Safe, WalletConnect). **NO actualizar a Wagmi v3 sin evaluar breaking changes.** tanto-widget sigue en Wagmi v2. Reference: <https://github.com/wevm/wagmi/pull/4857> (connectors peer deps), <https://github.com/wevm/wagmi/pull/5121> (Actions.wallet.transfer), <https://wagmi.sh/react/guides/migrate-from-v2-to-v3>

```typescript
import {
  createSiweMessage,
  generateSiweNonce,
  parseSiweMessage,
  verifySiweMessage,
} from "viem/siwe";
import { createPublicClient, http } from "viem";
```

> `verifySiweMessage` calls `eth_chainId` and `eth_call` (for EIP-1271) — requires a PublicClient.
> viem also exposes it as a client action: `publicClient.verifySiweMessage({ message, signature })`.

### `validateSiweMessage` vs `verifySiweMessage`

| Function | Network calls | Use case |
|----------|---------------|----------|
| `validateSiweMessage` | NONE — pure offline check of message fields (address, domain, nonce, scheme, time) | Cliente-side pre-flight, tests, fast path antes de RPC |
| `verifySiweMessage` | SÍ — `eth_chainId` + `eth_call` for EIP-1271 / ERC-6492 | Backend canonical verification |

`validateSiweMessage` valida estructura sin firmar; `verifySiweMessage` verifica la firma criptográfica. SIEMPRE usar el segundo en backend — nunca el primero como única defensa.

### `blockNumber` / `blockTag` / `blockHash` (EIP-1898 pinning)

`verifySiweMessage` acepta `blockNumber`, `blockTag`, `blockHash`, y `requireCanonical` opcionales — introducidos en viem 2.55.1 para EIP-1898 block pinning. Aplican solo cuando la firma proviene de un Smart Contract Account (EIP-1271/ERC-6492):

```typescript
// Por block number
publicClient.verifySiweMessage({ message, signature, blockNumber: 55577490n });

// Por block hash (strongest pinning)
publicClient.verifySiweMessage({ message, signature, blockHash: "0x..." });

// Con requisito de canonicalidad
publicClient.verifySiweMessage({ message, signature, blockNumber: 55577490n, requireCanonical: true });

// Por block tag ("safe", "latest", etc.)
publicClient.verifySiweMessage({ message, signature, blockTag: "safe" });
```

**¿Por qué blockHash pinning? (EIP-1898)**

El `blockHash` es el mecanismo más fuerte de pinning:
- `blockNumber`: el reorg puede invalidar un block en `< 32 blocks`
- `blockHash`: referencia un punto exacto en la cadena — un reorg tendría que cambiar el hash de un bloque específico (extremadamente improbable en Ronin/Arbitrum One con 32-block finality, pero posible)
- `requireCanonical: true`: viem hace `eth_getBlockByHash` y verifica el `number` coincide con el especificado — previene oracle manipulation
- `blockTag` (`"safe"`, `"latest"`, `"earliest"`): práctica pero menos precisa — `"safe"` espera block seguro por consenso

**EIP-1271 + blockHash pinning para smart contract wallets:**

Cuando verificas una SIWE signature de un EIP-1271 wallet (Safe, Ronin Wallet smart, Waypoint contract), la verificación es una `eth_call` al contract. Si no pinneas el block, un atacante podría:

1. Registrar una wallet inteligente que devuelva `true` para verificar el hash SIWE
2. Esperar a que la wallet sea destruida/actualizada
3. Reutilizar la firma vieja cuando ya no es válida

```typescript
// Verificación segura contra un block específico
// Ideal para production con EIP-1271 wallets — previene verification
// de signatures de wallets que ya no existen o cambiaron de owner
const valid = await verifySiweMessage(publicClient, {
  message,
  signature,
  domain: SIWE_DOMAIN,
  nonce,
  blockHash: currentBlockHash, // from viem's getBlock()
  requireCanonical: true,
});
```

**Cuándo usar pinning:**

| Caso | Recomendación |
|------|---------------|
| EOA (signing desde wallet extension) | No necesario — `blockHash` ignorado para ECDSA |
| ERC-1271 (Safe, smart wallet) | `blockHash` + `requireCanonical: true` en production |
| ERC-6492 (pre-deployment) | `blockTag: "latest"` — el contract aún no está deployed |
| Testing/development | Sin pinning — más flexible |

> **viem 2.55.13 — nonce expiring fix (#4967):** Previene nonce consumption cuando chain prep selecciona un nonce expirando. Mejora la confiabilidad del endpoint `/auth/nonce`. Reference: <https://github.com/wevm/viem/releases/tag/viem%402.55.13>
> **viem 2.55.11 — withRetry hanging fix (#4949):** Previene hanging cuando retry callback throws. Relevante para EIP-1271 verify en SIWE bajo red defectuosa. Reference: <https://github.com/wevm/viem/releases/tag/viem%402.55.11>
> **viem 2.55.16 — SIWE RFC 3339 enforcement (#4990):** `parsedSiweMessage` exige strings date-time RFC 3339 estrictos. Campas `issuedAt` y `expirationTime` deben seguir RFC 3339 (ISO 8601 completo con `Z` timezone). CryptoDuels usa ISO 8601 → compatible, pero verificar que no se usen formatos alternativos como `+00:00` en vez de `Z`. Reference: <https://github.com/wevm/viem/pull/4990>

> **viem 2.56.2 (2026-09-01) — isHash fix:** `isHash` ahora valida correctamente hex strings de longitud impar (odd-length). Relevante para validación de hashes en SIWE flow — previene que `isHash("0x123")` retorne false positivo. Reference: <https://github.com/wevm/viem/releases/tag/viem%402.56.2>

> **viem 2.56.3 (2026-09-02) — Tempo Zone:** Portable declaration emit para Tempo chains; multisig chain inference fix. No impacta CryptoDuels directamente (no usamos Tempo). Reference: <https://github.com/wevm/viem/releases/tag/viem%402.56.3>

> **viem 2.55.1 note:** EIP-1898 blockHash pinning añadido a `verifySiweMessage`. <https://github.com/wevm/viem/pull/4823>

Para EOAs el parámetro es ignorado.

---

## ⚠️ CRITICAL — Ronin Waypoint → Ronin Stash (Privy) Deadline: 2026-09-30

> **Deadline extension (oficial):** El blog de Ronin fue editado el 2026-08-18: *"Previously, the deadline was September 16th. Today, we extended it to September 30th"*. Cualquier referencia a 2026-09-16 en docs internas está obsoleta — usar **2026-09-30**. Reference: <https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash>

**Ronin Waypoint es ahora Ronin Stash, powered by [Privy](https://www.privy.io/).** El skill `ronin-waypoint-integration` actual sigue valido para deployments existentes, pero se requiere migracion.

| Fuente | Ronin Waypoint (legacy, Sky Mavis) | Ronin Stash (nuevo, Privy) |
|--------|-----------------------------------|--------------------------|
| Backend auth | `viem/siwe` + JWKS validation | Mismo flujo SIWE backend, pero cambia auth provider |
| Frontend | tanto-widget → Waypoint popup + OIDC | tanto-widget → Privy/Stash SDK (popup de confirmación OAuth en subdominio aislado) |
| JWKS endpoint | `https://waypoint.roninchain.com/.well-known/jwks.json` | Sin JWKS público documentado — Privy usa subdominio OAuth + custom access tokens (§9 legacy sigue vigente para Waypoint; confirmar con Privy antes de hardcodear URL) |
| OIDC issuer | `https://id.skymavis.com` | No es OIDC público: el provider actúa como "OAuth-compliant authentication provider" con custom access token por usuario |
| Scopes | `openid`, `profile`, `email` + `wallet` | Pendiente confirmar — no documentado en Global Wallets overview |
| SDK | tanto-widget Waypoint config | Privy SDK + `@privy-io/react-auth` o `@privy-io/server-auth` |
| Deadline | **30 Sep 2026** (extendido desde 16 Sep) — wallets Waypoint congeladas, assets sin migrar perdidos para siempre | Aceptando nuevas cuentas ahora |

**Acciones requeridas para CryptoDuels:**

1. **Antes de 2026-09-30**: Soportar SIWE (EOA via tanto-widget) Y Waypoint JWT auth. Usuarios existentes migran assets manualmente via <https://wallet.roninchain.com/app/migrating>. Tras el deadline, los assets no migrados se pierden para siempre.
2. **Despues de 2026-09-30**: Waypoint congelada para todas las operaciones. Nuevo onboarding requiere Ronin Stash (Privy).
3. **Plan de integracion** (29 dias restantes al 2026-09-01):
   - **Lead time obligatorio**: el acceso provider de Global Wallets es **gated** — hay que solicitarlo en Privy Dashboard (Global Wallet > My app → "Request access") ANTES de poder exponer wallets Stash como provider. Solicitarlo de inmediato. Reference: <https://docs.privy.io/wallets/global-wallets/overview>
   - Integrar Privy SDK como nuevo provider de auth keyless alongside tanto-widget EOA SIWE
   - Ronin Stash usa modelo **Global Wallets** (Privy cross-app wallet interoperability): el subdominio del provider actua como **auth provider OAuth-compliant**; el usuario recibe un **custom access token** y las direcciones del wallet se adjuntan al user object del requester como **cross-app linked accounts** — NO es un endpoint OIDC publico con JWKS/issuer documentados
   - Frontend: `@privy-io/react-auth` provider + `TantoProvider` para wallets EOA. Toda accion de wallet cross-app requiere **confirmacion explicita del usuario en popup** del subdominio aislado; existe modo provider **read-only** (solo expone direccion, sin firmas)
   - Backend: validar via **custom access token** con `@privy-io/server-auth` — NO asumir `createRemoteJWKSet(PrivyJwksUrl)` hasta que Privy publique una URL JWKS/issuer confirmada. El flujo `jwtVerify` de §9 queda solo para el id_token **legacy de Waypoint** mientras dure

**Prioridad: ALTA**. Este es el unico riesgo critico de auth infraestructura antes de mainnet. Budgetar sprint dedicado para integracion Privy (est. 3-5 dias).

> Detalles de migracion: <https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash>
> Docs Ronin Stash: <https://docs.privy.io/wallets/global-wallets/overview>
> Privy Dashboard: <https://dashboard.privy.io>

### `generateSiweNonce`

viem ships a built-in nonce generator. CryptoDuels uses `crypto.randomBytes` for server-side nonces (more entropy, 32-char hex), but `generateSiweNonce()` is acceptable for frontend-only flows or tests.

### ERC-4361 Status (Final, Aug 2025)

ERC-4361 está en estado **Final** desde agosto 2025. El spec es estable — sin breaking changes esperados. Todos los nombres de campo, message format y reglas de verification están congelados. La verificación por EOA usa EIP-191; smart contract accounts usan EIP-1271 (auto-detectado por `verifySiweMessage`).

---

## 3. EIP-4361 Message Format

| Field | CryptoDuels Value |
|-------|-------------------|
| `domain` | `cryptoduels.gg` |
| `address` | EIP-55 checksummed wallet address |
| `statement` | `"Sign in to CryptoDuels"` |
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

Sign in to CryptoDuels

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

| Concern | Solution |
|---------|----------|
| Storage (production — implementado) | Redis `SET siwe:nonce:{nonce} "1" EX 300` — el nonce es su propia clave (`apps/worker/src/auth/nonce.ts`) |
| Storage (alternativa con sessionId) | `SET siwe:nonce:{sessionId} {nonce} EX 300` — requiere devolver sessionId en el verify; no es el patron del worker |
| Fail-closed | `NonceManager` con Redis null → `generate()` lanza, `consume()` devuelve null — NUNCA fallback a `Map` en memoria (D2) |
| Anti-replay | `GETDEL` — atomic read + delete, prevents double-use |
| Expiry | TTL 300s in Redis; check `exp` in Map |
| Orphaned nonces | Redis TTL handles cleanup automatically |
| Nonce source | Server-generated only — never trust client-provided nonce |

Redis pattern (atomic anti-replay):

```typescript
// Store
await redis.set(`siwe:nonce:${sessionId}`, nonce, "EX", 300);

// Consume (atomic: returns value AND deletes in one operation)
const nonce = await redis.getdel(`siwe:nonce:${sessionId}`);
if (!nonce) throw new AuthError("nonce_expired_or_used");
```

---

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

### WS Server — Security Update (ws 8.21.3)

ws 8.21.3 incluye security fixes relevantes para SIWE/WSS:

- **permessage-deflate fix:** Server now rejects offers where `client_max_window_bits < configured`. Previene race condition de fragment counter que podría causar DoS. Reference: <https://github.com/websockets/ws/commit/e97a20eaa6f2ad7969419eed732a506453251eb9>
- **Fragment counter race condition fixed** (8.21.2/8.21.3): <https://github.com/websockets/ws/commit/18bcb11afa5ecebb7b1e33fc359acd5b7c7fcc9b>

**Recomendación:** Asegurar `ws` ≥ 8.21.3 en `apps/worker/package.json` y configurar `clientMaxWindowBits` explícitamente si se usa permessage-deflate.

---

## 8. Ronin-Specific Signing

### EOA Wallets (tanto-widget)

```typescript
// Uses personal_sign (EIP-191) under the hood
import { useTantoWidget } from "@sky-mavis/tanto-widget";

const { signMessage } = useTantoWidget();
const signature = await signMessage({ message: siweMessageString });
```

> **tanto-widget 0.0.5 (npm latest — pinned):** Version actual del proyecto. npm registry no publica 0.0.6 (solo release en GitHub tags). Changelog: <https://github.com/skymavis/tanto-kit/releases>

> **nuevos features en tanto-widget (pending en release npm):**
> - `TantoEmbeddedWidget` — Embedder widget de wallet directamente en la pagina (no modal). Útil para landing pages / auth screens custom. <https://github.com/skymavis/tanto-kit/blob/main/packages/widget/README.md>
> - `useTantoModal` hook — Control programatico del modal. Abre/cierra programaticamente.
> - RNS hooks integrados: `useRnsName(address)` y `useRnsAddress(name)` bundled en tanto-widget.
> - **multiInjectedProviderDiscovery:** tanto-widget lo soporta pero se recomienda deshabilitarlo en la config de Wagmi: `multiInjectedProviderDiscovery: false`. Evita conflictos con otros providers inyectados.

> **Nota sobre RNS:** tanto-widget integra RNS hooks directamente (useRnsName / useRnsAddress) sin depender del skill separado. Consulta [`rns-integration`](../rns-integration/SKILL.md) para uso standalone o integracion avanzada.

### Chain IDs

| Network | Chain ID | Use |
|---------|----------|-----|
| Ronin Mainnet | `2020` | Production |
| Saigon Testnet | `202601` | Dev / QA |

Always validate `parsed.chainId === EXPECTED_CHAIN_ID` server-side.

### Smart Wallets (EIP-1271, ERC-6492) y EIP-7702

`verifySiweMessage` de `viem/siwe` maneja EIP-1271 (smart contract wallets como Safe/Waypoint) automáticamente vía `eth_call`. También soporta ERC-6492 (counterfactual wallets pre-deployment) transparentemente.

```typescript
import { createPublicClient, http } from "viem";

const roninClient = createPublicClient({
  chain: { id: 2020, ... },
  transport: http(process.env.RONIN_RPC_URL),
});

// Funciona para EOA, Safe, Waypoint, y wallets pre-deployment (ERC-6492)
const valid = await verifySiweMessage(roninClient, { message, signature, ... });
```

**Estado en Ronin (May 2026):**

| Standard | Status | Acción CryptoDuels |
|----------|--------|--------------------|
| EIP-1271 | Final, soportado | viem lo maneja — sin cambios |
| ERC-6492 | Adoptado en ecosystem | viem lo maneja — sin cambios |
| EIP-7702 | NO soportado en Ronin | Sin acción; viem lo manejaría si Ronin lo adopta |
| ERC-7715/7710 | DRAFT, no en Ronin | Re-evaluar H2 2026 si Waypoint integra delegation toolkit |

**Regla universal:** Nunca asumas que una SIWE signature es ECDSA-only. Usa `verifySiweMessage` que auto-detecta EOA vs contract vs delegated EOA. NO reimplementes la detección con `getCode` (rompe ERC-6492 + EIP-7702).

> Detalle profundo de EIP-7702 (Pectra), ERC-6492 (counterfactual wallets), ERC-7715/7710 (delegated permissions), y la decisión PASETO vs JWT: ver `references/advanced-standards.md`. Safe deployment on Ronin: ver [`gnosis-safe-multisig`](../gnosis-safe-multisig/SKILL.md).

---

## 9. Waypoint JWT Validation (Alternative Auth Flow)

Ronin Waypoint issues JWTs (ID tokens) for social-login users (Google, Apple, Facebook, email). This is a **completely different auth flow** from SIWE — OAuth/OIDC instead of EIP-4361 signature verification.

> **Legacy-only:** este flujo aplica solo a id_tokens de Waypoint hasta el deadline **2026-09-30** (ver CRITICAL arriba). Ronin Stash (Privy) NO expone este mismo esquema JWKS/issuer — la validacion documentada es por custom access token, no por OIDC publico. No extender codigo nuevo contra estos endpoints.

### When This Flow Triggers

```
User clicks "Connect" in tanto-widget
  ├─ Chooses "Ronin Wallet" (extension/mobile)
  │   └─> SIWE flow (Section 4) — personal_sign → verify signature
  │
  └─ Chooses "Ronin Waypoint" (social login)
      └─> JWT flow (this section) — id_token → JWKS validation
```

**Decision tree for the backend auth handler:**

```typescript
// POST /auth/verify — unified auth endpoint
if (body.type === "waypoint") {
  // JWT validation via JWKS
  const payload = await verifyWaypointJwt(body.idToken);
  address = payload.sub; // Ronin address from JWT subject
} else {
  // SIWE signature verification (default)
  address = await verifySiweSignature(body.message, body.signature, sessionId);
}
// Both paths converge → issue same session JWT (Section 6)
```

### JWKS & OIDC Configuration

| Property | Value |
|----------|-------|
| JWKS endpoint | `https://waypoint.roninchain.com/.well-known/jwks.json` |
| OIDC issuer | `https://id.skymavis.com` |
| OIDC discovery | `https://api-gateway.skymavis.com/account/.well-known/openid-configuration` |
| Audience | Your Client ID from Developer Console |
| Algorithm | `RS256` (per official docs; JWKS may also contain EC keys) |
| Key rotation | Every 6 weeks |
| Previous key grace | 7 days post-rotation |
| Recommended cache TTL | 6-12 hours (well within 7-day grace) |

> **Algorithm note:** Official examples use `RS256`, but JWKS may include EC P-256 keys. Use `jose`'s `createRemoteJWKSet` — auto-selects by `kid` match, no algorithm hardcoding needed.

### Verifier (jose — preferred)

Usar `jose` (zero-dep, ESM-native, auto key rotation): `createRemoteJWKSet(jwksUrl, { cooldownDuration: 30_000 })` + `jwtVerify(token, JWKS, { issuer, audience, clockTolerance: "60s" })`. `createRemoteJWKSet` cachea JWKS automáticamente y re-fetchea solo en `kid` mismatch (zero-downtime key rotation). `cooldownDuration` previene hammering. NUNCA hardcodear keys — JWKS hace rotation un config change, no emergencia.

Implementación completa con error handling: `references/implementation-examples.md` → `waypoint-validator.ts`

### Frontend → Backend Flow

User clicks "Connect" → tanto-widget abre Waypoint popup → social login → recibe `id_token`. Frontend `POST /auth/verify { type: "waypoint", idToken }` → backend valida JWT vía JWKS → extrae address del `sub` → emite session (§6). Desde ahí, mismo flujo WS que SIWE (§7).

### Key Rotation & Gotchas

Monitor `JOSEError: "no applicable key found"` (missed rotation o endpoint unreachable). Cache TTL << 7-day grace period.

| Gotcha | Impact | Mitigation |
|--------|--------|-----------|
| Waypoint address ≠ Ronin Wallet address | Same Sky Mavis account has 2 distinct addresses | Store address from active auth method; never cross-derive |
| `audience` must match Client ID exactly | Any Waypoint JWT accepted without it | Always validate `audience` in `jwtVerify` options |
| Token expires (default 1h from Console) | Mid-duel expiry | Implement silent re-auth; use refresh tokens |
| JWKS endpoint unreachable | All Waypoint logins fail | Circuit breaker + fallback error message |
| `sub` field format | May include `ronin:` prefix in some SDK versions | Normalize: `address.replace(/^ronin:/, "0x")` |

**Env var** for `apps/worker/`: `WAYPOINT_CLIENT_ID=<from-developer-console>`. Full Waypoint integration (frontend, Gas Sponsoring, fiat on-ramp): [`ronin-waypoint-integration`](../ronin-waypoint-integration/SKILL.md)

---

## 10. Security Checklist

1. Domain binding: `parsed.domain === process.env.SIWE_DOMAIN` (exact match)
2. ChainId binding: `parsed.chainId === EXPECTED_CHAIN_ID` (2020 or 202601)
3. Nonce single-use: `GETDEL` atómico — nunca permitir reúso
4. Nonce server-generated: nunca aceptar nonce enviado por el cliente
5. `expirationTime` siempre presente: sin él la firma es válida indefinidamente si se intercepta
6. HTTPS/WSS only — SIWE signatures are only safe over encrypted transport
7. Nonce invalidation on logout: `GETDEL` the nonce to prevent session duplication via replayed cookies
8. Redis error handling: fail closed — reject auth if Redis unavailable
9. Rate-limit nonce endpoint: prevent nonce exhaustion attacks
10. Supply chain: Bybit ($1.5B, 2025) fue supply chain attack — pin dependencies, verify `tanto-widget` integrity
11. Cross-origin iframe: if signing inside an iframe, `domain` must match iframe origin (not parent window)
12. URI binding: `parsed.uri` debe pasar la allowlist de origins del worker (`allowedOrigins`) — previene replay cross-site de mensajes SIWE (implementado en `apps/worker/src/auth/siwe.ts`)
13. Nonce burn protection: consumir el nonce solo cuando el mensaje esta bien formado (todos los campos EIP-4361 presentes) — un atacante no debe poder quemar el nonce de una victima con basura
14. Uniform failure: todas las puertas corren sin short-circuit y el cliente siempre recibe el mismo fallo — no exponer que chequeo fallo (ni por timing ni por logs en production)
15. Zero-address defense: rechazar `address === 0x0000...` aunque la firma verifique (defense in depth, `siwe.ts`)

> Ver §6 y §11 para anti-patterns relacionados con JWT, token storage y rotación.

---

## 11. Anti-Patterns

| Anti-Pattern | Correct Approach |
|--------------|------------------|
| `siwe` npm (ethers) | Use `viem/siwe` — project uses viem |
| `message.validate()` | Use `verifySiweMessage()` — validate() is deprecated |
| JWT in query param `?token=` | Post-connect first-message pattern |
| Nonce from client request body | Server-generates nonce — client only reads it |
| `Map` for nonces in production | Redis with TTL + GETDEL |
| `SET nonce` + `GET` + `DEL` (3 ops) | `GETDEL` (atomic, 1 op) |
| Hardcoded `chainId: 2020` | Read from `process.env.CHAIN_ID` |
| Skip domain/chainId check | Always validate both server-side |
| `algorithm: "none"` in JWT | Explicit `algorithm: "HS256"` always |
| Ignore Redis errors | Fail closed — reject auth if Redis unreachable |
| `jwks-rsa` + `jsonwebtoken` for Waypoint | Use `jose` — zero-dep, ESM-native, auto key rotation |
| Skip `audience` in Waypoint JWT verify | Always validate `audience === WAYPOINT_CLIENT_ID` |
| Assume Waypoint address = Ronin Wallet address | They are distinct; always use address from active connector |
| Omit `expirationTime` in SIWE message | Always set `expirationTime` — without it, a signed message never expires |
| Skip nonce invalidation on logout | `GETDEL` nonce on logout to prevent session duplication via replayed cookies |
| Assume SIWE = ECDSA only | EIP-1271 (contract wallets) and future EIP-7702 require `verifySiweMessage` not raw `ecrecover` |
| Combine "Connect Wallet" + "Sign In" in one click | Breaks WalletConnect deep linking on iOS — 2 separate steps; pre-fetch nonce on render so the sign click is a single deep-link op |
| Stateless nonce (iron-session / cookie without server tracking) | Stateless sessions don't invalidate nonces — replay attacks remain possible; use Redis GETDEL |
| `useSignMessage({ message })` (wagmi v1 style) | wagmi v2/v3: message is passed at call time — `signMessageAsync({ message })`, not to the hook |
| CSRF token as SIWE nonce (NextAuth pattern) | Acceptable in NextAuth setups; CryptoDuels uses dedicated `/auth/nonce` endpoint for cleaner audit trail |
| Use deprecated `@safe-global/siwe` npm package | 404 on registry; always use `viem/siwe` |
| Skip the migration: Waypoint → Ronin Stash (Privy) by 2026-09-30 | See CRITICAL section before §3; budget Privy integration sprint; request Global Wallets provider access early (gated) |

> Session-specific anti-patterns (token storage, refresh rotation, wallet change) are in Section 6.

---

## 12. Reference Map

| Need | Skill / File |
|------|-------------|
| WS server setup, close codes, heartbeat, SIWE in WS context | [`ws-protocol`](../ws-protocol/SKILL.md) |
| Wallet connection, tanto-widget, Wagmi setup | `frontend-web3` |
| EIP-1271 Safe/contract wallet on Ronin | `gnosis-safe-multisig` |
| Waypoint setup, Gas Sponsoring, fiat on-ramp | [`ronin-waypoint-integration`](../ronin-waypoint-integration/SKILL.md) |
| Ronin Stash/Privy migration (Waypoint → Stash) | CRITICAL section in this skill (after blockHash) — no separate skill yet |
| Privy SDK / Global Wallets (future integration) | External: <https://docs.privy.io/wallets/global-wallets/overview> — provider access es gated: "Request access" en <https://dashboard.privy.io> (Global Wallet > My app) |
| Full code examples | `references/implementation-examples.md` |
| EIP-7702 / ERC-6492 / ERC-7715 / PASETO vs JWT | `references/advanced-standards.md` |

### references/implementation-examples.md Contents

| Section | Description |
|---------|-------------|
| `nonce-handler.ts` | Redis nonce generate / store / consume (GETDEL) |
| `siwe-verifier.ts` | Full `viem/siwe` verify flow with all validations |
| `jwt-manager.ts` | Issue / verify / refresh JWT with rotating refresh tokens |
| `ws-auth.ts` | WebSocket post-connect auth with timeout + session eviction |
| `waypoint-validator.ts` | Waypoint JWT validation via JWKS + `jose` (`createRemoteJWKSet` + `jwtVerify`) |

### references/advanced-standards.md Contents

| Section | Description |
|---------|-------------|
| ERC-1271 | Smart contract signature verification, EOA vs contract detection, overhead notes |
| ERC-6492 | Counterfactual smart wallet signatures (pre-deployment) |
| EIP-7702 | EOA → smart contract delegation (Pectra), impacto SIWE, status Ronin |
| ERC-7715 / ERC-7710 | Delegated permissions (DRAFT), MetaMask Delegation Toolkit, no-relevance MVP |
| PASETO vs JWT | Decisión CryptoDuels (mantener JWT), hard rules siempre activas |