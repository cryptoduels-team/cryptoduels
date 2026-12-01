---
name: siwe-authentication
description: >-
  SIWE (Sign-In with Ethereum, EIP-4361) authentication for CryptoDuels.
  Backend verification with viem/siwe, nonce management with Redis (GETDEL,
  TTL, replay protection), session lifecycle (JWT + refresh tokens),
  WebSocket authentication (post-connect first-message pattern), Ronin
  wallet signing (personal_sign via tanto-widget), Privy/Stash access-token
  JWT (ES256) validation, and EIP-1271/ERC-6492 smart contract wallet
  support (EIP-4361 = ERC-4361, spec movida a ethereum/ercs).
  CRITICAL: Ronin Waypoint migration deadline 2026-09-30 YA VENCIDO → Ronin
  Stash (Privy) es la unica via keyless; el camino EIP-1271 no es opcional.
  Triggers on SIWE, EIP-4361, ERC-4361, sign-in, authentication, nonce,
  personal_sign, verify signature, JWT, session, Waypoint, Stash, JWKS,
  login, auth, privy.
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

> Verificado: 2026-11-24. Pins del repo: `viem 2.57.16`, `jose 6.2.15`, `ws ^8.23.0` (apps/worker; 8.22.2 en contracts), `ioredis ^6`. Fuentes primarias, PRs y deltas upstream: `references/version-evidence.md`.

## Context Economy

> **Lazy-load**: NO leer sub-files upfront. `references/version-evidence.md` = pins y hardening. `references/auth-runtime-state.md` = estado runtime real, diseno HTTP+JWT, tablas de sesion y de amenazas. `references/implementation-examples.md` = codigo. `references/advanced-standards.md` = ERC-1271/6492/7702, JWT vs PASETO. `references/9-waypoint-jwt-validation-alternative-au.md` = legacy Waypoint JWKS + security checklist.

# SIWE Authentication — CryptoDuels

## 1. Que existe hoy (SIWE nativo sobre WS)

- Server genera el nonce al conectar → `{ type:"nonce", nonce }`.
- Cliente → `{ type:"auth:siwe", v, payload:{ message, signature } }`, o `{ type:"auth:resume", v, payload:{ token }, lastSeq? }` con token de reanudacion.
- Server verifica contra Redis + `verifySiweMessage`, **sin capa JWT intermedia** → `{ type:"auth:success", correlationId, payload:{ address, resumeToken? } }`.
- Auth timer 10 s (`AUTH_TIMEOUT_MS`); sesion re-validada a los 30 min (`AUTH_SESSION_LIFETIME_MS`).
- Resume token: `sha256(token)` en `ws:resume:{hash}`, TTL 900 s, single-use por GETDEL, rotado en cada auth. Sin Redis no se emite (fail closed → el cliente cae a SIWE completo). Evita una firma de wallet (popup + round-trip humano) y un `eth_call` por reconexion: el verify completo corre una vez por conexion.

`apps/web/src/auth/` esta vacio: no hay `/auth/*` HTTP; el diseno HTTP+JWT de 7 pasos vive en `references/auth-runtime-state.md`. Fuentes: `apps/worker/src/ws/{auth-handlers,resume-tokens,handlers,server}.ts`, `apps/worker/src/auth/{siwe,nonce}.ts`, `apps/web/src/ws/lib/ws-siwe-auth.ts`, `packages/shared/src/schemas/ws-messages.ts`.

---

## 2. Librerias (pins)

| Lib | Uso | Version |
|-----|-----|---------|
| viem/siwe | Verificacion de mensajes SIWE (backend) | `2.57.16` (pin exacto) |
| jose | JWT signing/verification (session) | `6.2.15` (pin exacto) |
| ws | WebSocket server (WS auth flow) | `^8.23.0` en apps/worker (pin `8.22.2` en contracts) |
| ioredis | Nonce store + resume tokens | `^6.0.0` (RESP3 por defecto) |
| @safe-global/siwe | DEPRECATED — usar viem/siwe | N/A |

`viem/siwe` es la unica lib de SIWE que usamos: cubre EIP-4361 (message), EIP-1271 (smart wallet), EIP-6492 (wallets contrapactuales) y EIP-1898 (blockHash pinning).

> **⚠️ viem fija `2.57.16` exacto: el hardening de libreria llega en 2.57.18 y el SIWE de 2.58.1–3; la validacion de version es explicita en codigo.**
>
> El pin sin caret es deliberado (un solo viem en el grafo, ABI en paridad); subirlo es PR propio. 2.57.18 rechaza nonce de menos de 8 alfanumericos y `version != 1` ([#5440](https://github.com/wevm/viem/pull/5440)), y devuelve `false` para zero address y firmas con recuperacion ECDSA fallida ([#5468](https://github.com/wevm/viem/pull/5468)). El pin **no** los tiene:
>
> - **`version`: gap real.** El gate `wellFormed` comprueba presencia, no valor: un `Version: 2` firmado por la wallet pasa con 2.57.16. Anade `fields.version === '1'` en `apps/worker/src/auth/siwe.ts` o sube a `>= 2.57.18`. No es explotable (nonce single-use + domain/URI/chainId/expiration atados) pero es gratis de cerrar.
> - **Zero address: ya cubierto** por `address.toLowerCase() !== ZERO_ADDRESS` (`INV-NoBypass`, `siwe.property.test.ts`). El bump lo mueve a la libreria — defense in depth.
> - **`nonce`: irrelevante.** Lo genera el server (`randomBytes(16).toString('hex')`, 32 hex) y se compara con `safeCompare`.
> - **Nunca `generateSiweNonce`**: hasta 2.58.0 generaba consecutivos que compartian 95 de 96 caracteres ([#5543](https://github.com/wevm/viem/pull/5543)). Usa `randomBytes(16)`, como `apps/worker/src/auth/nonce.ts`.
>
> **Hardening SIWE nuevo en 2.58.1–2.58.3 (latest 2.58.4, 2026-11-21) que el pin tampoco tiene** — razon honesta para bump `>= 2.58.3`:
>
> - **2.58.1 [#5580](https://github.com/wevm/viem/pull/5580)**: `createSiweMessage` ya no acepta `requestId` con salto de linea (antes permitia inyectar campos como `Resources` en el mensaje firmado); ahora lanza `SiweInvalidMessageFieldError`. En CryptoDuels el `requestId` lo controla el repo (no explotable hoy), y la hardening cierra la clase de bug en la libreria.
> - **2.58.2 [#5609](https://github.com/wevm/viem/pull/5609)**: `parseSiweMessage`/`createSiweMessage` rechazan CR/LF/U+2028/U+2029 en statements y anclan el sufijo al inicio de linea — elimina un DoS de tiempo cuadratico por input largo. **Este si toca el hot path del worker** (parse de mensajes recibidos) hasta el bump.
> - **2.58.3 [#5621](https://github.com/wevm/viem/pull/5621)**: `validateSiweMessage` asume `https` cuando el mensaje omite el scheme, como exige la ABNF de ERC-4361 (ahora opcional). Sin impacto hoy: la allowlist de `uri` en el worker hace match exacto. Detalle: `references/version-evidence.md`.

**ws `^8.23.0`** (apps/worker): 8.23.0 (2026-11-12) fija un **memory-exhaustion DoS remoto** — un peer malicioso inunda con Ping frames mientras pausa la lectura y fuerza a bufferizar los Pong automaticos hasta OOM — y anade la opcion `maxPendingAutoPongs` (<https://github.com/websockets/ws/releases/tag/8.23.0>). Es exigible: el worker corre WS publico. Los fixes de permessage-deflate de 8.22.x siguen aplicando: si se activa `permessage-deflate`, configurar `clientMaxWindowBits` explicitamente.

**jose `6.2.15`** (pin exacto, latest 6.2.17) para JWT: AES-GCM perf + dedup de imports JWKS, sin breaking para nuestra config (no usamos valores negativos).

---

## 3. EIP-4361 Message Format

> La spec normativa es hoy **ERC-4361** (Final, <https://github.com/ethereum/ercs/blob/master/ERCS/erc-4361.md>; el stub de EIPS marca "Moved"). La ABNF hace el `scheme` OPCIONAL — "si no se especifica, se asume HTTPS" — lo que implementa viem 2.58.3. El termino "EIP-4361" sigue siendo semanticamente valido.

| Field | CryptoDuels Value |
|-------|-------------------|
| `domain` | `cryptoduels.gg` |
| `address` | EIP-55 checksummed wallet address |
| `statement` | `"Inicia sesión en CryptoDuels"` (ES — visible en la ventana de firma; la politica del repo exige español en UI) |
| `uri` | `"https://cryptoduels.gg"` (HTTP API) |
| `version` | `"1"` |
| `chainId` | `2020` (mainnet) / `202601` (Saigon) |
| `nonce` | Server-generated, 32-char hex, single-use |
| `issuedAt` | ISO 8601, set by server |
| `expirationTime` | `issuedAt + 300s` |
| `notBefore` | Optional — el verifier rechaza `notBefore` en el futuro (gate `timeValid`) |
| `requestId` | Optional — unique request correlation ID (audit logging) |

Mensaje de ejemplo completo: `references/auth-runtime-state.md` §2.

---

## 4. Verify gate — que se comprueba

1. **Server genera nonce**: `randomBytes(16).toString("hex")` + `redis.set("siwe:nonce:{nonce}", "1", "EX", 300)` — **el valor del nonce es la propia clave** (`apps/worker/src/auth/nonce.ts`). En el worker se entrega por WS, no por HTTP.
2. **Cliente firma**: `createSiweMessage({ domain, address, nonce, chainId, ... })` + `walletClient.signMessage({ message })` (tanto-widget).
3. **Server verifica** (`apps/worker/src/auth/siwe.ts`, `SiweVerifier.verify`), en este orden y **sin short-circuit**:
   - `parseSiweMessage(messageStr)` — **gate de bien-formado primero**: el nonce SOLO se consume si todos los campos EIP-4361 estan presentes; un mensaje basura no debe quemar el nonce de la victima (DoS).
   - `safeCompare(parsed.nonce, expectedNonce)` + `redis.getdel("siwe:nonce:{expectedNonce}")` (atomic anti-replay).
   - `chainId`, domain allowlist y **URI allowlist** (`parsed.uri` ∈ `allowedOrigins`, previene replay cross-site); `expirationTime` presente y futura; `notBefore` no futura.
   - `verifySiweMessage(publicClient, { message, signature })` — EOA vs smart contract account via `verifyHash` (ERC-1271 si el contrato esta desplegado, ERC-6492 si es counterfactual); export publico `viem/siwe` sin cambios.
   - Fallo uniforme (`{ success: false }`) y mismo close: no filtrar que chequeo fallo, ni por timing ni por logs en produccion.
4. **Sesion**: en el worker se registra la direccion en el session map tras el verify. La capa JWT+refresh de §6 es diseno, no codigo.

Codigo completo con tipos y error handling: `references/implementation-examples.md` → `siwe-verifier.ts`, `nonce-handler.ts`.

---

## 5. Nonce Management

```typescript
import { randomBytes } from 'node:crypto';
import { createClient } from 'ioredis';
const redis = createClient(process.env.REDIS_URL);

async function createNonce(): Promise<string> {
  // 16 bytes → 32 hex: cumple el minimo de 8 alfanumericos de EIP-4361 con holgura.
  // Nunca viem.generateSiweNonce (nonces casi identicos hasta 2.58.0, §2).
  const nonce = randomBytes(16).toString('hex');
  await redis.set(`siwe:nonce:${nonce}`, '1', 'EX', 300); // 5 min TTL
  return nonce;
}

async function validateNonce(nonce: string): Promise<boolean> {
  const deleted = await redis.getdel(`siwe:nonce:${nonce}`);
  return deleted !== null;
}
```

**Atomicidad no negociable:** `GETDEL` es una sola operacion (Redis ≥ 6.2) y es lo que hace el nonce single-use con dos conexiones concurrentes; `SET`+`GET`+`DEL` deja una ventana de replay. `NonceManager.consume()` es **fail-closed**: sin Redis no autentica (`nonce-fail-closed.test.ts`). Coste por auth: 2 ops O(1) (SET al conectar, GETDEL al verificar), sin barridos ni timers.

**ioredis v6:** RESP3 por defecto (breaking v5→v6: exige Node 20+); `protocol: 2` solo si un proxy/Redis antiguo no negocia RESP3. <https://github.com/redis/ioredis/releases/tag/v6.0.0>

---

## 6. Session Post-SIWE (diseno, aun sin codigo)

| Token | Type | Lifetime | Storage |
|-------|------|----------|---------|
| Access token | JWT (HS256), payload: `{ sub: address, chainId, iat, exp }` | 15 min | Memory (React state) — never `localStorage` |
| Refresh token | Opaque (random 32-byte hex) | 7 days | `HttpOnly; Secure; SameSite=Strict` cookie |

Reglas duras:

- Refresh **siempre rota** (`GETDEL` del viejo) — un token robado no se reusa.
- `algorithms: ["HS256"]` explicito; nunca `jsonwebtoken` (acepta `alg: none`).
- `accountsChanged` → limpiar access token, revocar refresh, SIWE nuevo. **Nunca** migrar una sesion a otra address.
- Toda sesion en Redis con TTL (7d) y blocklist `session:revoked:{jti}` (900 s) comprobada antes de confiar en el JWT.

**¿JWT o PASETO?** Se mantiene JWT (compatibilidad con el id_token de Waypoint; el refresh es opaque random, no se beneficia de PASETO). Comparativa y mitigaciones: `references/advanced-standards.md` §5. Refresh flow, multi-device, expiracion por evento, layout Redis y tabla de amenazas: `references/auth-runtime-state.md` §3–4.

---

## 7. WebSocket Authentication

> **WS transport layer:** setup del server, close codes, heartbeat, session map: [`ws-protocol`](../ws-protocol/SKILL.md). Aqui solo las reglas de auth.

Patron **post-connect first-message** (nunca query param: se filtra en logs). Flujo exacto con close codes: `references/auth-runtime-state.md` §5.

- Rechazar cualquier mensaje que no sea `auth:siwe` / `auth:resume` en una conexion no autenticada.
- Registrar la address en el session map solo tras verificar.
- Una sesion por address: la conexion vieja se cierra con `4002 SESSION_REPLACED`.
- Timer de auth vencido o verify fallido → `4001 AUTH_FAILED` (respuesta uniforme); sesion > 30 min → `4010 AUTH_EXPIRED`. Close codes en `apps/worker/src/ws/close-codes.ts`.
- Loggear la address, nunca el token ni la firma. Rate-limit pre-auth por IP; el wallet verificado libera el slot anonimo (`handlers.ts`).

Implementacion con eviction + cleanup: `references/implementation-examples.md` → `ws-auth.ts`

---

## 8. Ronin-Specific Signing — ERC-1271 no es opcional

| Wallet | Firma | Verificacion en el worker |
|--------|-------|---------------------------|
| Ronin Wallet (extension) | `personal_sign` (EIP-191) — nunca EIP-712 para SIWE | ECDSA via `verifySiweMessage` |
| Ronin Stash (Privy) | firma de smart wallet → **ERC-1271** | smart contract account via `verifySiweMessage` (`eth_call` a `isValidSignature` internamente, via `verifyHash`) |
| Safe{Wallet} multisig | ERC-1271 | idem |

**Ronin Stash (Privy) es la unica via keyless.** El deadline Waypoint→Stash (**2026-09-30**) esta vencido; los docs abren con «Ronin Waypoint is now Ronin Stash, which utilizes Privy»: <https://docs.skymavis.com/mavis/ronin-waypoint/overview>. Anuncio con la fecha: <https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash> («migrate your tokens and NFTs before September 30th»).

**El camino EIP-1271 no es opcional:** Privy expone el modo de firma `signatureOptions: {type:'erc1271'}` y lista "SIWE with smart contract wallets" como caso de uso — necesario cuando el wallet esta delegado por EIP-7702 o gas-sponsorship y el verificador off-chain llama `isValidSignature` (<https://docs.privy.io/recipes/evm/erc-1271-signatures>). Cortocircuitar el branch de contrato de `verifySiweMessage`, o sustituirlo por `recoverMessageAddress` (solo ve EOA), rompe el login de Stash. No reimplementes `isValidSignature` a mano en el worker: el ruteo EOA/contract/6492 lo hace `verifySiweMessage` → `verifyHash`.

**Estandares:** ERC-1271 es **Final** — `isValidSignature(bytes32,bytes)` debe devolver `0x1626ba7e` (<https://eips.ethereum.org/EIPS/eip-1271>). **ERC-6492** es **Final, Standards Track: ERC, y `Requires: EIP-1271`** (<https://eips.ethereum.org/EIPS/eip-6492>): no hay flag que activar, viem ya envuelve/desenvuelve 6492 dentro de `verifySiweMessage`.

Legacy: la validacion de `id_token` JWKS de Waypoint queda como referencia historica en `references/9-waypoint-jwt-validation-alternative-au.md`. No escribir codigo nuevo contra esos endpoints: **el esquema JWKS/issuer + rotacion de 6 semanas es solo de Waypoint** — Ronin Stash (Privy) valida por access token propio (JWT ES256, claims `sid/sub/iss/aud/iat/exp` + `app_client_id`; la cookie HTTP-only `privy-token` es alternativa), no por JWKS publico documentado: <https://docs.privy.io/authentication/user-authentication/access-tokens.md>
