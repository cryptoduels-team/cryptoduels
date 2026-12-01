# SIWE Authentication — Implementation Examples

> Verificado: 2026-09-30

All examples use TypeScript strict mode, `viem/siwe`, `ioredis`, `jose`, and `ws`. **NEVER `jsonwebtoken`** — the skill's own security rule (`no-hs256-none`, severity error) and `apps/worker/package.json` (jose only) forbid it; signing/verification here uses `jose`'s `SignJWT`/`jwtVerify` (<https://github.com/panva/jose>).

---

## nonce-handler.ts

Redis nonce generate / store / consume with atomic anti-replay. Mirrors the implemented `apps/worker/src/auth/nonce.ts` (`NonceManager`): the **nonce value is the Redis key** — no sessionId round-trip needed — and the manager is **fail-closed** (Redis null → throw / consume returns null; never an in-memory `Map` fallback).

```typescript
// apps/worker/src/auth/nonce.ts (implemented shape)
import { randomBytes } from "node:crypto";
import type { Redis } from "ioredis";

const NONCE_TTL_SECONDS = 300; // 5 minutes
const NONCE_KEY_PREFIX = "siwe:nonce:";

export class NonceManager {
  constructor(private readonly redis: Redis | null) {}

  /** Generate a new 32-hex-char nonce and store it with TTL. Fail-closed without Redis. */
  async generate(): Promise<string> {
    if (!this.redis) throw new Error("NonceManager requires Redis — service unavailable");
    const nonce = randomBytes(16).toString("hex");
    await this.redis.set(`${NONCE_KEY_PREFIX}${nonce}`, "1", "EX", NONCE_TTL_SECONDS);
    return nonce;
  }

  /**
   * Atomically consume — GETDEL returns the value AND deletes in one op.
   * null means expired or already used (anti-replay).
   */
  async consume(nonce: string): Promise<string | null> {
    if (!this.redis) return null;
    return this.redis.getdel(`${NONCE_KEY_PREFIX}${nonce}`);
  }
}
```

> **Consumo seguro del nonce (implementado en `siwe.ts`):** consume el nonce SOLO despues de confirmar que el mensaje parseado esta bien formado (todos los campos requeridos de EIP-4361 presentes). Un mensaje malformado no debe quemar el nonce de la victima — vector DoS. El match `parsed.nonce === expectedNonce` usa comparacion timing-safe (`safeCompare`).

---

## siwe-verifier.ts

Full `viem/siwe` verification flow — mirrors the gates implemented in `apps/worker/src/auth/siwe.ts` (`SiweVerifier`): domain allowlist, **URI allowlist**, chainId, `expirationTime`/`notBefore` window, nonce single-use with timing-safe compare, well-formed gate before nonce consumption, uniform failure shape, zero-address rejection. (The repo file additionally runs every gate without short-circuiting to defeat timing oracles — keep that property in any rewrite.)

```typescript
// apps/worker/src/auth/siwe-verifier.ts (condensed view of the implemented class)
import { parseSiweMessage, verifySiweMessage } from "viem/siwe";
import type { PublicClient } from "viem";
import { safeCompare } from "./safe-compare.js";
import type { NonceManager } from "./nonce.js";

export interface AuthResult {
  readonly success: boolean;
  readonly address?: `0x${string}`;
}

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export class SiweVerifier {
  constructor(
    private readonly nonceManager: NonceManager,
    private readonly publicClient: PublicClient,
    private readonly cfg: {
      chainId: number;
      isAllowedDomain: (d: string) => boolean;
      isAllowedOrigin: (u: string) => boolean;
    },
  ) {}

  async verify(
    messageStr: string,
    signature: string,
    expectedNonce: string,
  ): Promise<AuthResult> {
    let nonceValid = false;
    let sigValid = false;
    let domainValid = false;
    let chainValid = false;
    let uriValid = false;
    let timeValid = false;
    let address: `0x${string}` | undefined;

    try {
      const fields = parseSiweMessage(messageStr);

      // Well-formed gate: do NOT consume the nonce unless every required
      // EIP-4361 field is present — malformed garbage must not burn a
      // victim's pending nonce (DoS vector).
      const wellFormed =
        !!fields.address &&
        !!fields.domain &&
        !!fields.uri &&
        !!fields.version &&
        fields.nonce !== undefined &&
        fields.chainId !== undefined &&
        !!fields.issuedAt;

      if (wellFormed) {
        // Timing-safe match + atomic GETDEL consume (anti-replay).
        const nonceMatches = safeCompare(fields.nonce as string, expectedNonce);
        const consumed = await this.nonceManager.consume(expectedNonce);
        nonceValid = nonceMatches && consumed !== null;

        domainValid = this.cfg.isAllowedDomain(fields.domain as string);
        // URI allowlist — prevents cross-site SIWE replay (checked-in origin list).
        uriValid = this.cfg.isAllowedOrigin(fields.uri as string);
        chainValid = fields.chainId === this.cfg.chainId;

        // Temporal window: expirationTime present + future; notBefore, if set, past.
        const now = Date.now();
        timeValid =
          !!fields.expirationTime &&
          fields.expirationTime.getTime() > now &&
          (!fields.notBefore || fields.notBefore.getTime() <= now);

        // EOA (ECDSA) and EIP-1271 (contract wallets) auto-detected; also ERC-6492.
        sigValid = await verifySiweMessage(this.publicClient, {
          message: messageStr,
          signature: signature as `0x${string}`,
        });
        if (sigValid) address = fields.address as `0x${string}`;
      }
    } catch {
      // parse or verification error — all flags stay false
    }

    if (
      nonceValid && sigValid && domainValid && chainValid && uriValid &&
      timeValid && address && address.toLowerCase() !== ZERO_ADDRESS
    ) {
      return { success: true, address };
    }
    // Uniform failure — never tell the client which gate failed.
    return { success: false };
  }
}
```

---

## jwt-manager.ts

Issue / verify JWT access tokens and rotating refresh tokens with **`jose`** (never `jsonwebtoken` — it accepts `alg: none` by default; see rule `siwe-authentication/no-hs256-none`). Session layer design — not yet wired in the worker. jose API: <https://github.com/panva/jose>.

```typescript
// apps/worker/src/auth/jwt-manager.ts
import { SignJWT, jwtVerify } from "jose";
import { randomBytes } from "crypto";
import type { Redis } from "ioredis";
import type { Response, Request } from "express";

const JWT_SECRET = process.env.JWT_SECRET!;
const secretKey = new TextEncoder().encode(JWT_SECRET);
const ACCESS_TOKEN_TTL = "15m";
const REFRESH_TOKEN_TTL = 7 * 24 * 60 * 60; // 7 days (seconds)
const REFRESH_COOKIE_NAME = "cd_refresh";

export interface AccessTokenPayload {
  sub: string;    // EIP-55 checksummed address
  chainId: number;
  jti: string;    // unique token ID for revocation
  iat: number;
  exp: number;
}

export async function issueAccessToken(
  address: string,
  chainId: number,
): Promise<string> {
  const jti = randomBytes(8).toString("hex");
  return new SignJWT({ sub: address, chainId, jti })
    .setProtectedHeader({ alg: "HS256" }) // explicit alg in header — never trust the token's
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_TTL)
    .sign(secretKey);
}

export async function verifyAccessToken(token: string): Promise<AccessTokenPayload> {
  // jose rejects alg:none outright; pin the accepted algorithm list (jose 6.2.12 — enforces explicit verification policies — https://github.com/panva/jose/releases/tag/v6.2.12)
  const { payload } = await jwtVerify(token, secretKey, {
    algorithms: ["HS256"],
  });
  return payload as unknown as AccessTokenPayload;
}

async function isRevoked(redis: Redis, jti: string): Promise<boolean> {
  const val = await redis.get(`session:revoked:${jti}`);
  return val !== null;
}

export async function verifyAccessTokenWithRevocationCheck(
  redis: Redis,
  token: string,
): Promise<AccessTokenPayload> {
  const payload = await verifyAccessToken(token);
  if (await isRevoked(redis, payload.jti)) {
    throw new Error("Token has been revoked");
  }
  return payload;
}

export async function issueRefreshToken(
  redis: Redis,
  address: string,
  chainId: number,
): Promise<string> {
  const tokenId = randomBytes(32).toString("hex");
  await redis.set(
    `session:refresh:${tokenId}`,
    JSON.stringify({ address, chainId }),
    "EX",
    REFRESH_TOKEN_TTL,
  );
  return tokenId;
}

export function setRefreshCookie(res: Response, tokenId: string): void {
  res.cookie(REFRESH_COOKIE_NAME, tokenId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: REFRESH_TOKEN_TTL * 1000,
    path: "/auth",
  });
}

export async function rotateRefreshToken(
  redis: Redis,
  req: Request,
  res: Response,
): Promise<{ accessToken: string; exp: number }> {
  const oldTokenId = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
  if (!oldTokenId) throw new Error("No refresh token");

  const raw = await redis.getdel(`session:refresh:${oldTokenId}`);
  if (!raw) throw new Error("Refresh token expired or already used");

  const { address, chainId } = JSON.parse(raw) as { address: string; chainId: number };

  const newTokenId = await issueRefreshToken(redis, address, chainId);
  setRefreshCookie(res, newTokenId);

  const accessToken = await issueAccessToken(address, chainId);
  const payload = await verifyAccessToken(accessToken);

  return { accessToken, exp: payload.exp };
}

export async function revokeSession(
  redis: Redis,
  jti: string,
  remainingTtlSeconds: number,
  refreshCookieId?: string,
): Promise<void> {
  await redis.set(`session:revoked:${jti}`, "1", "EX", remainingTtlSeconds);
  if (refreshCookieId) {
    await redis.del(`session:refresh:${refreshCookieId}`);
  }
}
```

---

## ws-auth.ts

WebSocket post-connect authentication with timeout and session eviction. **Note:** the implemented worker flow (`apps/worker/src/ws/server.ts` + `handlers.ts`) is SIWE-direct — server pushes `{ type:"nonce" }` on connect, client replies `{ type:"auth:siwe", payload:{ message, signature } }`, `SiweVerifier` runs the gates; this example shows the **JWT session-layer variant** with the same envelope and the repo's real close codes (`apps/worker/src/ws/close-codes.ts`).

```typescript
// apps/worker/src/ws/ws-auth.ts
import { WebSocket, WebSocketServer } from "ws";
import type { Redis } from "ioredis";
import { verifyAccessToken } from "../auth/jwt-manager";

const AUTH_TIMEOUT_MS = 10_000; // repo value — wallet signing should be fast

// Close codes — must match apps/worker/src/ws/close-codes.ts
export const WS_CLOSE = {
  AUTH_FAILED: 4001, // verification failed OR auth timeout (uniform, no distinguish)
  SESSION_REPLACED: 4002, // replaced by new connection from same address
  RATE_LIMITED: 4003,
  POLICY_VIOLATION: 4008,
  SERVER_SHUTDOWN: 4009,
  AUTH_EXPIRED: 4010, // session revalidation: SIWE older than 30 min
} as const;

type SessionMap = Map<string, WebSocket>;

interface AuthMessage {
  type: "auth";
  token: string;
}

function isAuthMessage(msg: unknown): msg is AuthMessage {
  return (
    typeof msg === "object" &&
    msg !== null &&
    (msg as AuthMessage).type === "auth" &&
    typeof (msg as AuthMessage).token === "string"
  );
}

export function attachAuth(
  wss: WebSocketServer,
  sessions: SessionMap,
  _redis: Redis, // available for revocation check if needed
): void {
  wss.on("connection", (ws: WebSocket) => {
    let authenticated = false;
    let address: string | null = null;

    const authTimer = setTimeout(() => {
      // Timeout and verification failures share one uniform close — no signal to attackers
      ws.close(WS_CLOSE.AUTH_FAILED, "Authentication failed");
    }, AUTH_TIMEOUT_MS);

    ws.on("message", (raw: Buffer) => {
      if (!authenticated) {
        let msg: unknown;
        try {
          msg = JSON.parse(raw.toString());
        } catch {
          ws.close(WS_CLOSE.AUTH_FAILED, "Authentication failed");
          return;
        }

        if (!isAuthMessage(msg)) {
          ws.close(WS_CLOSE.AUTH_FAILED, "Authentication failed");
          return;
        }

        try {
          const payload = verifyAccessToken(msg.token);
          clearTimeout(authTimer);
          authenticated = true;
          address = payload.sub;

          // Evict existing session for this address
          const existing = sessions.get(address);
          if (existing && existing !== ws && existing.readyState === WebSocket.OPEN) {
            existing.close(WS_CLOSE.SESSION_REPLACED, "Replaced by new connection");
          }
          sessions.set(address, ws);

          // Worker envelope real: { type: "auth:success", correlationId, payload: { address } }
          ws.send(
            JSON.stringify({
              type: "auth:success",
              correlationId: crypto.randomUUID(),
              payload: { address },
            }),
          );
        } catch {
          clearTimeout(authTimer);
          ws.close(WS_CLOSE.AUTH_FAILED, "Authentication failed");
        }
        return;
      }

      // Authenticated — dispatch to message handler
      // (import your message router here)
    });

    ws.on("close", () => {
      clearTimeout(authTimer);
      if (address && sessions.get(address) === ws) {
        sessions.delete(address);
      }
    });

    ws.on("error", (err) => {
      clearTimeout(authTimer);
      console.error("[ws] connection error:", err.message);
    });
  });
}
```

---

## waypoint-validator.ts

Waypoint JWT validation via JWKS endpoint using `jose` (preferred over `jwks-rsa` + `jsonwebtoken`).

**LEGACY ONLY** — este verificador aplica a `id_token`s de Ronin Waypoint; el deadline de migracion **2026-09-30 ya vencio** (docs: <https://docs.skymavis.com/mavis/ronin-waypoint/overview>, anuncio: <https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash>). No escribir codigo nuevo contra estos endpoints. Para Ronin Stash (Privy) NO reutilizar este patron: el modelo documentado de Global Wallets es un provider OAuth en subdominio aislado que emite **custom access tokens** (direcciones como "cross-app linked accounts") — no un JWKS/issuer OIDC publico. Validar con `@privy-io/server-auth` hasta que Privy documente una URL JWKS. Referencia: <https://docs.privy.io/wallets/global-wallets/overview>. Nota jose 6.2.12: `createRemoteJWKSet` exige metadata de verificacion de claves y rechaza remote durations invalidos — patch hardening. Source: <https://github.com/panva/jose/releases/tag/v6.2.12>.

`createRemoteJWKSet` caches JWKS automatically and re-fetches only on `kid` mismatch.
`cooldownDuration` prevents hammering the endpoint during key rotation.

```typescript
// apps/worker/src/auth/waypoint-validator.ts
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

const WAYPOINT_JWKS_URI = "https://waypoint.roninchain.com/.well-known/jwks.json";
const WAYPOINT_ISSUER = "https://id.skymavis.com";
const WAYPOINT_CLIENT_ID = process.env.WAYPOINT_CLIENT_ID!;

// Singleton — caches JWKS, re-fetches on kid mismatch with cooldown
const JWKS = createRemoteJWKSet(
  new URL(WAYPOINT_JWKS_URI),
  { cooldownDuration: 30_000 }, // 30s cooldown between re-fetches
);

export interface WaypointPayload extends JWTPayload {
  sub: string;           // Waypoint user ID or Ronin address
  roninAddress?: string; // linked Ronin wallet (if connected)
}

export async function verifyWaypointJwt(token: string): Promise<WaypointPayload> {
  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: WAYPOINT_ISSUER,
      audience: WAYPOINT_CLIENT_ID,
      clockTolerance: "60s", // tolerate minor clock skew
    });

    if (!payload.sub) {
      throw new Error("Waypoint JWT missing sub claim");
    }

    return payload as WaypointPayload;
  } catch (err) {
    // Distinguish key rotation issues from invalid tokens
    if (err instanceof Error && err.message.includes("no applicable key found")) {
      throw new Error("JWKS key mismatch — possible key rotation or forged token");
    }
    throw err;
  }
}
```

---

## Frontend — SIWE Message Construction (apps/web)

```typescript
// apps/web/src/auth/create-siwe-message.ts
import { createSiweMessage } from "viem/siwe";

const DOMAIN =
  typeof window !== "undefined"
    ? window.location.host
    : process.env.NEXT_PUBLIC_DOMAIN ?? "cryptoduels.gg";

export function buildSiweMessage(params: {
  address: `0x${string}`;
  nonce: string;
  chainId: number;
}): string {
  const issuedAt = new Date();
  const expirationTime = new Date(issuedAt.getTime() + 5 * 60 * 1000);

  return createSiweMessage({
    domain: DOMAIN,
    address: params.address,
    statement: "Inicia sesión en CryptoDuels",
    uri: window.location.origin,
    version: "1",
    chainId: params.chainId,
    nonce: params.nonce,
    issuedAt,
    expirationTime,
  });
}
```

Signing with tanto-widget:

```typescript
// apps/web/src/auth/use-siwe-auth.ts (client component)
// wagmi v2: message is passed to signMessageAsync() at call time, NOT to the hook
"use client";
import { useAccount, useSignMessage } from "wagmi";
import { buildSiweMessage } from "./create-siwe-message";

export function useSiweAuth() {
  const { address, chain } = useAccount();
  // wagmi v2 — do NOT pass message to useSignMessage (v1 pattern, breaking change)
  const { signMessageAsync } = useSignMessage();

  async function signIn(): Promise<string> {
    if (!address || !chain) throw new Error("Wallet not connected");

    // 1. Fetch nonce from backend (pre-fetching on render is best practice for WalletConnect iOS)
    const res = await fetch("/api/auth/nonce");
    const { nonce, sessionId } = await res.json();

    // 2. Build SIWE message
    const message = buildSiweMessage({
      address,
      nonce,
      chainId: chain.id,
    });

    // 3. Sign via tanto-widget (personal_sign / EIP-191) — wagmi v2 call-site API
    const signature = await signMessageAsync({ message });

    // 4. Verify on backend, receive access token
    const authRes = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, signature, sessionId }),
      credentials: "include", // include refresh token cookie
    });

    const { accessToken } = await authRes.json();
    return accessToken; // store in React state, NOT localStorage
  }

  return { signIn };
}
```
