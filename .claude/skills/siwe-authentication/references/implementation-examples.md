# SIWE Authentication — Implementation Examples

All examples use TypeScript strict mode, `viem/siwe`, `ioredis`, and `jose`.

> **Estado de dependencias (verificado 2026-05-29):** El worker actual tiene `siwe` 3.0.0 instalado pero **no tiene `jose` ni `jsonwebtoken`**. `jwt-manager.ts` y `waypoint-validator.ts` son ejemplos de referencia para cuando se implemente JWT completo. La recomendación es `jose` (zero-dep, ESM-native, soporta JWKS rotation). El ejemplo `jwt-manager.ts` a continuación usa `jsonwebtoken` por compatibilidad histórica — **nuevo código debe usar `jose`**.

---

## nonce-handler.ts

Redis nonce generate / store / consume with atomic anti-replay.

```typescript
// apps/worker/src/auth/nonce-handler.ts
import { randomBytes } from "crypto";
import type { Redis } from "ioredis";

const NONCE_TTL_SECONDS = 300; // 5 minutes
const NONCE_KEY_PREFIX = "siwe:nonce:";

export function generateNonce(): string {
  return randomBytes(16).toString("hex"); // 32-char hex
}

export function generateSessionId(): string {
  return randomBytes(16).toString("hex");
}

export async function storeNonce(
  redis: Redis,
  sessionId: string,
  nonce: string,
): Promise<void> {
  await redis.set(
    `${NONCE_KEY_PREFIX}${sessionId}`,
    nonce,
    "EX",
    NONCE_TTL_SECONDS,
  );
}

/**
 * Atomically reads and deletes the nonce.
 * Returns null if expired or already used.
 */
export async function consumeNonce(
  redis: Redis,
  sessionId: string,
): Promise<string | null> {
  return redis.getdel(`${NONCE_KEY_PREFIX}${sessionId}`);
}

export async function getNonceForRequest(
  redis: Redis,
): Promise<{ nonce: string; sessionId: string }> {
  const nonce = generateNonce();
  const sessionId = generateSessionId();
  await storeNonce(redis, sessionId, nonce);
  return { nonce, sessionId };
}
```

---

## siwe-verifier.ts

Full `viem/siwe` verification flow with domain, chainId, and nonce validation.

```typescript
// apps/worker/src/auth/siwe-verifier.ts
import { parseSiweMessage, verifySiweMessage } from "viem/siwe";
import { createPublicClient, http } from "viem";
import type { Chain } from "viem";
import type { Redis } from "ioredis";
import { consumeNonce } from "./nonce-handler";

const EXPECTED_DOMAIN = process.env.SIWE_DOMAIN ?? "cryptoduels.gg";
const EXPECTED_CHAIN_ID = Number(process.env.CHAIN_ID ?? "2020");

// Minimal Ronin chain definition for viem PublicClient
const roninChain: Chain = {
  id: EXPECTED_CHAIN_ID,
  name: EXPECTED_CHAIN_ID === 2020 ? "Ronin" : "Saigon Testnet",
  nativeCurrency: { name: "RON", symbol: "RON", decimals: 18 },
  rpcUrls: { default: { http: [process.env.RONIN_RPC_URL!] } },
};

export const publicClient = createPublicClient({
  chain: roninChain,
  transport: http(process.env.RONIN_RPC_URL),
});

export class AuthError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export interface VerifiedSiwe {
  address: string; // EIP-55 checksummed
  chainId: number;
}

export async function verifySiwe(
  redis: Redis,
  params: {
    message: string;
    signature: string;
    sessionId: string;
  },
): Promise<VerifiedSiwe> {
  const { message, signature, sessionId } = params;

  // Parse before consuming nonce (parse errors should not consume the nonce)
  let parsed: ReturnType<typeof parseSiweMessage>;
  try {
    parsed = parseSiweMessage(message);
  } catch {
    throw new AuthError("invalid_message", "Failed to parse SIWE message");
  }

  // Validate domain before touching Redis
  if (parsed.domain !== EXPECTED_DOMAIN) {
    throw new AuthError(
      "wrong_domain",
      `Expected domain ${EXPECTED_DOMAIN}, got ${parsed.domain}`,
    );
  }

  if (parsed.chainId !== EXPECTED_CHAIN_ID) {
    throw new AuthError(
      "wrong_chain",
      `Expected chainId ${EXPECTED_CHAIN_ID}, got ${parsed.chainId}`,
    );
  }

  // Atomically consume nonce — prevents replay attacks
  let storedNonce: string | null;
  try {
    storedNonce = await consumeNonce(redis, sessionId);
  } catch (err) {
    // Redis unavailable → fail closed
    throw new AuthError("service_unavailable", "Auth service temporarily unavailable");
  }

  if (!storedNonce) {
    throw new AuthError("nonce_expired", "Nonce expired or already used");
  }

  if (storedNonce !== parsed.nonce) {
    throw new AuthError("nonce_mismatch", "Nonce does not match");
  }

  // verifySiweMessage handles EOA (ecrecover) and EIP-1271 (contract wallets)
  let valid: boolean;
  try {
    valid = await verifySiweMessage(publicClient, {
      message,
      signature: signature as `0x${string}`,
      domain: EXPECTED_DOMAIN,
      nonce: storedNonce,
    });
  } catch {
    throw new AuthError("verification_error", "Signature verification failed");
  }

  if (!valid) {
    throw new AuthError("invalid_signature", "Signature is not valid");
  }

  if (!parsed.address) {
    throw new AuthError("no_address", "No address in SIWE message");
  }

  return {
    address: parsed.address, // viem returns EIP-55 checksummed
    chainId: parsed.chainId!,
  };
}
```

---

## jwt-manager.ts

Issue / verify JWT access tokens and rotating refresh tokens.

```typescript
// apps/worker/src/auth/jwt-manager.ts
import jwt from "jsonwebtoken";
import { randomBytes } from "crypto";
import type { Redis } from "ioredis";
import type { Response, Request } from "express";

const JWT_SECRET = process.env.JWT_SECRET!;
const ACCESS_TOKEN_TTL = 15 * 60; // 15 minutes (seconds)
const REFRESH_TOKEN_TTL = 7 * 24 * 60 * 60; // 7 days (seconds)
const REFRESH_COOKIE_NAME = "cd_refresh";

export interface AccessTokenPayload {
  sub: string;    // EIP-55 checksummed address
  chainId: number;
  jti: string;    // unique token ID for revocation
  iat: number;
  exp: number;
}

export function issueAccessToken(address: string, chainId: number): string {
  const jti = randomBytes(8).toString("hex");
  return jwt.sign(
    { sub: address, chainId, jti },
    JWT_SECRET,
    { expiresIn: ACCESS_TOKEN_TTL, algorithm: "HS256" },
  );
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  return jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] }) as AccessTokenPayload;
}

async function isRevoked(redis: Redis, jti: string): Promise<boolean> {
  const val = await redis.get(`session:revoked:${jti}`);
  return val !== null;
}

export async function verifyAccessTokenWithRevocationCheck(
  redis: Redis,
  token: string,
): Promise<AccessTokenPayload> {
  const payload = verifyAccessToken(token);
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

  const accessToken = issueAccessToken(address, chainId);
  const payload = verifyAccessToken(accessToken);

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

WebSocket post-connect authentication with timeout and session eviction.

```typescript
// apps/worker/src/ws/ws-auth.ts
import { WebSocket, WebSocketServer } from "ws";
import type { Redis } from "ioredis";
import { verifyAccessToken } from "../auth/jwt-manager";

const AUTH_TIMEOUT_MS = 5_000;

// Close codes
export const WS_CLOSE = {
  AUTH_TIMEOUT: 4001,
  INVALID_TOKEN: 4003,
  EVICTED: 4004, // replaced by new connection from same address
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
      ws.close(WS_CLOSE.AUTH_TIMEOUT, "Authentication timeout");
    }, AUTH_TIMEOUT_MS);

    ws.on("message", (raw: Buffer) => {
      if (!authenticated) {
        let msg: unknown;
        try {
          msg = JSON.parse(raw.toString());
        } catch {
          ws.close(WS_CLOSE.INVALID_TOKEN, "Invalid message format");
          return;
        }

        if (!isAuthMessage(msg)) {
          ws.close(WS_CLOSE.INVALID_TOKEN, "Authenticate first");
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
            existing.close(WS_CLOSE.EVICTED, "Replaced by new connection");
          }
          sessions.set(address, ws);

          ws.send(JSON.stringify({ type: "auth_ok", address }));
        } catch {
          clearTimeout(authTimer);
          ws.close(WS_CLOSE.INVALID_TOKEN, "Invalid credentials");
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
    statement: "Sign in to CryptoDuels",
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
