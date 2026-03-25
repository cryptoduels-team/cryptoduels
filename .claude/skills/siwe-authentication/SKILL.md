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
allowed-tools: Read Edit Write Glob Grep Bash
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

## 9. Waypoint JWT Validation

Ronin Waypoint issues JWTs for social-login users (Google, Facebook). These are separate from SIWE session JWTs.

| Property | Value |
|----------|-------|
| JWKS URL | `https://waypoint.roninchain.com/.well-known/jwks.json` |
| Issuer | `https://id.skymavis.com` |
| Algorithm | EC P-256 (`ES256`) |
| Key rotation | ~every 6 weeks |
| JWKS cache TTL | 10 hours (balance freshness vs RPC calls) |

```typescript
import jwksRsa from "jwks-rsa";
import jwt from "jsonwebtoken";

const jwksClient = jwksRsa({
  jwksUri: "https://waypoint.roninchain.com/.well-known/jwks.json",
  cache: true,
  cacheMaxAge: 10 * 60 * 60 * 1000, // 10h
  rateLimit: true,
});

async function verifyWaypointJwt(token: string): Promise<WaypointPayload> {
  const decoded = jwt.decode(token, { complete: true });
  const key = await jwksClient.getSigningKey(decoded?.header.kid);
  return jwt.verify(token, key.getPublicKey(), {
    algorithms: ["ES256"],
    issuer: "https://id.skymavis.com",
  }) as WaypointPayload;
}
```

Full implementation: `references/implementation-examples.md` → `waypoint-validator.ts`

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

---

## 12. Reference Map

| Need | Skill / File |
|------|-------------|
| WS server setup, close codes, heartbeat, SIWE in WS context | [`ws-protocol`](../ws-protocol/SKILL.md) |
| Wallet connection, tanto-widget, Wagmi setup | `frontend-web3` |
| EIP-1271 Safe/contract wallet on Ronin | `gnosis-safe-multisig` |
| Full code examples | `references/implementation-examples.md` |

### references/implementation-examples.md Contents

| Section | Description |
|---------|-------------|
| `nonce-handler.ts` | Redis nonce generate / store / consume (GETDEL) |
| `siwe-verifier.ts` | Full `viem/siwe` verify flow with all validations |
| `jwt-manager.ts` | Issue / verify / refresh JWT with rotating refresh tokens |
| `ws-auth.ts` | WebSocket post-connect auth with timeout + session eviction |
| `waypoint-validator.ts` | Waypoint JWT validation via JWKS + `jwks-rsa` |
