---
name: siwe-authentication
description: >-
  SIWE (Sign-In with Ethereum, EIP-4361) authentication for CryptoDuels.
  Backend verification with viem/siwe, nonce management with Redis (GETDEL,
  TTL, replay protection), session lifecycle (JWT + refresh tokens),
  WebSocket authentication (post-connect first-message pattern), Ronin
  wallet signing (personal_sign via tanto-widget), Waypoint JWT validation
  (JWKS endpoint, key rotation), and EIP-1271 smart contract wallet support.
  Triggers on SIWE, EIP-4361, sign-in, authentication, nonce, personal_sign,
  verify signature, JWT, session, Waypoint, JWKS, login, auth.
trigger: "cuando se implementa autenticación SIWE o sesiones de usuario"
scope: backend
auto_invoke:
  - "Implementing SIWE authentication flow"
  - "Setting up WebSocket authentication"
  - "Managing nonces and session tokens"
  - "Validating Ronin Waypoint JWT tokens"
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

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront. Load `references/implementation-examples.md` only when needing concrete code examples.

# SIWE Authentication — CryptoDuels

## 1. Auth Architecture

```
Client                         Server (Worker)
  |                                 |
  |-- GET /auth/nonce ------------->|
  |<-- { nonce, sessionId } --------|  nonce stored in Redis, TTL 300s
  |                                 |
  |  [user signs SIWE message]      |
  |                                 |
  |-- POST /auth/verify ----------->|  parse + verify + GETDEL nonce
  |<-- { accessToken, exp } --------|  JWT access token (15 min)
  |   [Set-Cookie: refreshToken]    |  refresh token in HttpOnly cookie
  |                                 |
  |-- WS connect ------------------>|
  |-- first msg: { type:"auth",     |
  |    token: accessToken } ------->|  verify JWT, register session
  |<-- { type:"auth_ok" } ---------|  5s timeout enforced
  |                                 |
  |  [play duels via WebSocket]     |
  |                                 |
  |-- POST /auth/refresh ---------->|  rotate refresh token
  |<-- { accessToken, exp } --------|
```

---

## 2. Library Choice

| Library | Notes |
|---------|-------|
| `siwe` npm | Requires `ethers.js`. Heavier. Uses `SiweMessage` class. |
| `viem/siwe` | Pure viem. Zero extra dependencies. **Use this.** |

CryptoDuels uses viem throughout → always use `viem/siwe`.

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

### `generateSiweNonce`

viem ships a built-in nonce generator. CryptoDuels uses `crypto.randomBytes` for server-side nonces (more entropy, 32-char hex), but `generateSiweNonce()` is acceptable for frontend-only flows or tests.

### ERC-4361 Status (Aug 2025)

ERC-4361 moved to **Final** status in August 2025. The spec is stable — no breaking changes expected. All field names, message format, and verification rules are frozen.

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

### Step 1 — Generate nonce

```typescript
import { createHash, randomBytes } from "crypto";

const nonce = randomBytes(16).toString("hex"); // 32-char hex
const sessionId = randomBytes(16).toString("hex");
await redis.set(`siwe:nonce:${sessionId}`, nonce, "EX", 300);
return { nonce, sessionId };
```

### Step 2 — Client signs (frontend, no server work)

```typescript
// apps/web — uses tanto-widget provider
const message = createSiweMessage({ domain, address, nonce, chainId, ... });
const signature = await walletClient.signMessage({ message });
```

See `references/implementation-examples.md` → `siwe-verifier.ts` for full flow.

### Step 3 — Server verifies

```typescript
import { parseSiweMessage, verifySiweMessage } from "viem/siwe";

const parsed = parseSiweMessage(messageStr);

// Fetch and delete nonce atomically (anti-replay)
const storedNonce = await redis.getdel(`siwe:nonce:${sessionId}`);
if (!storedNonce || storedNonce !== parsed.nonce) throw new AuthError("invalid_nonce");

const valid = await verifySiweMessage(publicClient, {
  message: messageStr,
  signature,
  domain: EXPECTED_DOMAIN,
  nonce: storedNonce,
});
if (!valid) throw new AuthError("invalid_signature");
if (parsed.chainId !== EXPECTED_CHAIN_ID) throw new AuthError("wrong_chain");
```

### Step 4 — Issue JWT

```typescript
const accessToken = jwt.sign(
  { sub: parsed.address, chainId: parsed.chainId },
  JWT_SECRET,
  { expiresIn: "15m" }
);
// refresh token set in HttpOnly cookie — see references/jwt-manager.ts
```

Full implementations: `references/implementation-examples.md`

---

## 5. Nonce Management

| Concern | Solution |
|---------|----------|
| Storage (single instance) | `Map<sessionId, { nonce, exp }>` |
| Storage (production) | Redis `SET siwe:nonce:{sessionId} {nonce} EX 300` |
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

```typescript
// Key layout:
// session:refresh:{tokenId}         → JSON { address, chainId, deviceId }  EX 604800 (7d)
// session:player:{address}:devices  → Redis SET of deviceIds               EX 604800
// session:revoked:{jti}             → "1"                                  EX 900 (15m)

const tokenId = randomBytes(16).toString("hex");
const deviceId = deriveDeviceId(req); // fingerprint from User-Agent + IP prefix
await redis.set(`session:refresh:${tokenId}`, JSON.stringify({ address, chainId, deviceId }), "EX", 604800);
await redis.sadd(`session:player:${address}:devices`, deviceId);
await redis.expire(`session:player:${address}:devices`, 604800);
```

### Revocation

```typescript
// Force logout — add jti to blocklist with TTL = access token lifetime
await redis.set(`session:revoked:${jti}`, "1", "EX", 900);
// On every JWT verify: check blocklist BEFORE trusting the token
```

Full implementation: `references/implementation-examples.md` → `jwt-manager.ts`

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

> **WS transport layer**: For WS server setup, close codes, heartbeat, session map, and the full SIWE handshake in the WS context, see [`ws-protocol`](../ws-protocol/SKILL.md). This section covers the auth pattern principles that apply regardless of transport.

**Pattern: post-connect first-message** (not query param — avoids log leakage).

```
Client connects (no credentials in URL)
  └─> Server starts 5s auth timer
      Client sends: { "type": "auth", "token": "<accessToken>" }
      Server verifies JWT → registers session → clears timer
      Server sends: { "type": "auth_ok" }
      [Normal message flow begins]

If timer expires → server closes: 4001 "Authentication timeout"
If bad token    → server closes: 4003 "Invalid credentials"
```

Key rules:
- Reject any non-`auth` message from unauthenticated connection
- Register address in session map only after JWT verified
- One session per address — evict old connection on new auth
- Log address (not token) after successful auth

Full implementation with eviction + cleanup: `references/implementation-examples.md` → `ws-auth.ts`

---

## 8. Ronin-Specific Signing

### EOA Wallets (tanto-widget)

```typescript
// Uses personal_sign (EIP-191) under the hood
import { useTantoWidget } from "@sky-mavis/tanto-widget";

const { signMessage } = useTantoWidget();
const signature = await signMessage({ message: siweMessageString });
```

### Chain IDs

| Network | Chain ID | Use |
|---------|----------|-----|
| Ronin Mainnet | `2020` | Production |
| Saigon Testnet | `202601` | Dev / QA |

Always validate `parsed.chainId === EXPECTED_CHAIN_ID` server-side.

### EIP-1271 (Contract Wallets / Safe)

`verifySiweMessage` from `viem/siwe` handles EIP-1271 automatically via `eth_call`. Pass the PublicClient for the correct network:

```typescript
import { createPublicClient, http } from "viem";

const roninClient = createPublicClient({
  chain: { id: 2020, ... },
  transport: http(process.env.RONIN_RPC_URL),
});

// Works for both EOA and Safe/contract wallets
const valid = await verifySiweMessage(roninClient, { message, signature, ... });
```

See `gnosis-safe-multisig` skill for Safe deployment on Ronin.

### EIP-7702 Delegated Accounts (Pectra, May 2025)

EIP-7702 lets an EOA temporarily delegate execution to a smart contract via a new Type 4 transaction. The EOA's code field is set to a delegation marker (`0xef0100 || contractAddress`) for the transaction duration, then reverts to normal EOA.

**Impact on SIWE for CryptoDuels:**

| Concern | Impact | Mitigation |
|---------|--------|-----------|
| Signing address unchanged | EOA address stays the same under EIP-7702 — SIWE session binding preserved | No action needed |
| Signature type may vary | If EOA has active delegation, verification may route through EIP-1271 (`eth_call`) instead of `ecrecover` | `verifySiweMessage` handles both automatically |
| Session key delegation | EIP-7702 enables delegated session keys that could sign SIWE messages on behalf of the EOA | Verify `address` matches expected player identity; do not trust delegated signers |
| Delegation to malicious contract | If EOA delegates to compromised code, auth signatures could be manipulated | Not actionable at SIWE layer — wallet-level concern |

**For CryptoDuels (Ronin):** EIP-7702 is an Ethereum mainnet feature (Pectra upgrade). Ronin does not support EIP-7702 as of April 2026. However, keep `verifySiweMessage` (which already handles EIP-1271) so the code is forward-compatible if Ronin adopts it.

**Rule:** Never assume a SIWE signature is ECDSA-only. Always use `verifySiweMessage` which auto-detects EOA vs contract wallet verification.

---

## 9. Waypoint JWT Validation (Alternative Auth Flow)

Ronin Waypoint issues JWTs (ID tokens) for social-login users (Google, Apple, Facebook, email). This is a **completely different auth flow** from SIWE — OAuth/OIDC instead of EIP-4361 signature verification.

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

### Code Example (jose — preferred)

Use `jose` (zero-dep, ESM-native, auto key rotation): `createRemoteJWKSet` with JWKS URL + `jwtVerify` with issuer/audience/clockTolerance validation.

```typescript
import { createRemoteJWKSet, jwtVerify } from "jose";

const JWKS = createRemoteJWKSet(
  new URL("https://waypoint.roninchain.com/.well-known/jwks.json"),
  { cooldownDuration: 30_000 }, // prevent hammering on kid mismatch
);

const { payload } = await jwtVerify(token, JWKS, {
  issuer: "https://id.skymavis.com",
  audience: process.env.WAYPOINT_CLIENT_ID,
  clockTolerance: "60s", // tolerates minor clock skew
});
```

`createRemoteJWKSet` caches JWKS automatically and re-fetches only when a new `kid` is encountered (zero-downtime key rotation). `cooldownDuration` prevents repeated fetches within the window. Never hardcode public keys — JWKS makes rotation a config change, not an emergency.

Full example with error handling: `references/implementation-examples.md` → `waypoint-validator.ts`

### Frontend → Backend Flow

1. User clicks "Connect" → tanto-widget opens Waypoint popup → social login → receives `id_token`
2. Frontend sends: `POST /auth/verify { type: "waypoint", idToken: "<jwt>" }`
3. Backend validates JWT via JWKS → extracts address from `sub` → issues session (Section 6)
4. Frontend uses accessToken for WS auth (Section 7) — identical from here on

### Key Rotation & Gotchas

`jose`'s `createRemoteJWKSet` re-fetches JWKS automatically on `kid` mismatch. `cooldownDuration` prevents hammering. Set cache TTL well under the 7-day grace period. Monitor for `JOSEError: "no applicable key found"` (missed rotation or endpoint unreachable).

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
3. Nonce single-use: `GETDEL` is atomic — never allow reuse
4. Nonce server-generated: never accept client-provided nonce values
5. HTTPS/WSS only: SIWE signatures are only safe over encrypted transport
6. No JWT in `localStorage`: use memory (React state) for access token
7. No JWT in URL/query params: log leakage, Referer header leakage
8. `expirationTime` validated by `verifySiweMessage` automatically
9. Redis error handling: if Redis unavailable, fail closed (reject auth)
10. Refresh token rotation: revoke old token immediately on refresh
11. Force-logout: blocklist `jti` in Redis with TTL = remaining access token life
12. Rate-limit nonce endpoint: prevent nonce exhaustion attacks
13. Nonce invalidation on logout: `GETDEL` the nonce on explicit logout to prevent session duplication via backed-up cookies
14. `expirationTime` always set: without it, a signed SIWE message is valid indefinitely if intercepted
15. Supply chain awareness: largest 2025 crypto theft (Bybit, $1.5B) was supply chain attack on wallet infra, not smart contract — harden dev workstations, pin dependencies, verify `tanto-widget` integrity
16. Cross-origin iframe protection: if SIWE signing happens in an iframe, `domain` must match the iframe origin (not parent window) to prevent phishing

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
| Combine "Connect Wallet" + "Sign In" in one click | Breaks WalletConnect deep linking on iOS — keep them as 2 steps |

> Session-specific anti-patterns (token storage, refresh rotation, wallet change) are in Section 6.

---

## 12. Reference Map

| Need | Skill / File |
|------|-------------|
| WS server setup, close codes, heartbeat, SIWE in WS context | [`ws-protocol`](../ws-protocol/SKILL.md) |
| Wallet connection, tanto-widget, Wagmi setup | `frontend-web3` |
| EIP-1271 Safe/contract wallet on Ronin | `gnosis-safe-multisig` |
| Waypoint setup, Gas Sponsoring, fiat on-ramp | [`ronin-waypoint-integration`](../ronin-waypoint-integration/SKILL.md) |
| Full code examples | `references/implementation-examples.md` |

### references/implementation-examples.md Contents

| Section | Description |
|---------|-------------|
| `nonce-handler.ts` | Redis nonce generate / store / consume (GETDEL) |
| `siwe-verifier.ts` | Full `viem/siwe` verify flow with all validations |
| `jwt-manager.ts` | Issue / verify / refresh JWT with rotating refresh tokens |
| `ws-auth.ts` | WebSocket post-connect auth with timeout + session eviction |
| `waypoint-validator.ts` | Waypoint JWT validation via JWKS + `jose` (`createRemoteJWKSet` + `jwtVerify`) |
