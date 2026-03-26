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

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/implementation-examples.md` — load only when needing concrete code examples for the SIWE flow or JWT session management
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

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
import { parseSiweMessage, validateSiweMessage, verifySiweMessage } from "viem/siwe";
import { createPublicClient, http } from "viem";
import { ronin } from "viem/chains"; // or custom chain definition
```

> `verifySiweMessage` calls `eth_chainId` and `eth_call` (for EIP-1271) — requires a PublicClient.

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

## 6. Session Lifecycle

### Access Token (JWT)

```typescript
// Payload
{ sub: "0xABCD...1234", chainId: 2020, iat: 1710..., exp: 1710... + 900 }

// Config
expiresIn: "15m"
algorithm: "HS256"
```

### Refresh Token

- Stored as `HttpOnly; Secure; SameSite=Strict` cookie
- TTL: 7 days
- Rotation: new refresh token issued on every `/auth/refresh` call
- Old token invalidated immediately (store in Redis blocklist)
- Redis key: `session:refresh:{tokenId}` → `{ address, chainId }`

### Revocation

```typescript
// Force logout — add jti to blocklist
await redis.set(`session:revoked:${jti}`, "1", "EX", 900); // 15min = access token TTL
// On verify: check blocklist before trusting JWT
```

Full implementation: `references/implementation-examples.md` → `jwt-manager.ts`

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

```typescript
wss.on("connection", (ws) => {
  let authed = false;
  const timer = setTimeout(() => ws.close(4001, "Authentication timeout"), 5_000);

  ws.on("message", (raw) => {
    const msg = JSON.parse(raw.toString());
    if (!authed) {
      if (msg.type !== "auth") return ws.close(4003, "Authenticate first");
      try {
        const payload = verifyAccessToken(msg.token);
        clearTimeout(timer);
        authed = true;
        sessions.set(payload.sub, ws);
        ws.send(JSON.stringify({ type: "auth_ok" }));
      } catch {
        ws.close(4003, "Invalid credentials");
      }
      return;
    }
    // ... handle authenticated messages
  });
});
```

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

### Code Example with `jose` (Recommended — zero-dep, ESM-native, auto key rotation)

```typescript
// apps/worker/src/auth/waypoint-jwt.ts
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

interface WaypointPayload extends JWTPayload {
  sub: string;    // Ronin address (0x...)
  aud: string;    // Client ID
  iss: string;    // https://id.skymavis.com
}

const JWKS = createRemoteJWKSet(
  new URL("https://waypoint.roninchain.com/.well-known/jwks.json"),
  {
    cooldownDuration: 30_000,      // min 30s between refetches on kid miss
    cacheMaxAge: 6 * 60 * 60_000,  // 6h cache — rotates every 6 weeks
  }
);

const WAYPOINT_CLIENT_ID = process.env.WAYPOINT_CLIENT_ID!;

export async function verifyWaypointJwt(idToken: string): Promise<WaypointPayload> {
  const { payload } = await jwtVerify(idToken, JWKS, {
    issuer: "https://id.skymavis.com",
    audience: WAYPOINT_CLIENT_ID,
  });

  if (!payload.sub) throw new AuthError("missing_subject");
  return payload as WaypointPayload;
}
```

### Frontend → Backend Flow

1. User clicks "Connect" → tanto-widget opens Waypoint popup → social login
2. Waypoint redirects back → tanto-widget receives `id_token` (JWT)
3. Frontend sends: `POST /auth/verify { type: "waypoint", idToken: "<jwt>" }`
4. Backend validates JWT via JWKS → extracts address from `sub` field
5. Backend issues session (same as SIWE): accessToken (15m) + refreshToken (7d)
6. Frontend uses accessToken for WS auth (Section 7) — identical from here on

### Session Management

After Waypoint JWT validation, the backend issues **identical session tokens** as the SIWE flow (access token, refresh token, WS auth, revocation). The only difference is how the address is obtained: SIWE recovers it from the signature; Waypoint reads it from the JWT `sub` claim.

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

---

## 11. Anti-Patterns

| Anti-Pattern | Correct Approach |
|--------------|------------------|
| `siwe` npm (ethers) | Use `viem/siwe` — project uses viem |
| `message.validate()` | Use `verifySiweMessage()` — validate() is deprecated |
| JWT in query param `?token=` | Post-connect first-message pattern |
| JWT in `localStorage` | Memory (React state) only |
| Nonce from client request body | Server-generates nonce — client only reads it |
| `Map` for nonces in production | Redis with TTL + GETDEL |
| `SET nonce` + `GET` + `DEL` (3 ops) | `GETDEL` (atomic, 1 op) |
| Hardcoded `chainId: 2020` | Read from `process.env.CHAIN_ID` |
| Skip domain check | Always `parsed.domain === EXPECTED_DOMAIN` |
| Skip chainId check | Always `parsed.chainId === EXPECTED_CHAIN_ID` |
| Long-lived access tokens | 15 min max; rotate via refresh token |
| `algorithm: "none"` in JWT | Explicit `algorithm: "HS256"` always |
| Ignore Redis errors | Fail closed — reject auth if Redis unreachable |
| Unlimited refresh tokens | Rotate on each use; revoke old immediately |
| `jwks-rsa` + `jsonwebtoken` for Waypoint | Use `jose` — zero-dep, ESM-native, auto key rotation |
| Skip `audience` in Waypoint JWT verify | Always validate `audience === WAYPOINT_CLIENT_ID` |
| Hardcode `algorithms: ["RS256"]` for Waypoint | Use `jose` `createRemoteJWKSet` — auto-selects by `kid` |
| Assume Waypoint address = Ronin Wallet address | They are distinct; always use address from active connector |
| Fetch JWKS on every Waypoint auth request | Use `createRemoteJWKSet` with cache (auto-handles rotation) |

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
| `waypoint-validator.ts` | Waypoint JWT validation via JWKS + `jose` (preferred) or `jwks-rsa` |
