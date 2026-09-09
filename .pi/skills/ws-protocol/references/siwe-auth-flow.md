# SIWE Authentication Flow

## SIWE Message Structure (EIP-4361)

```
cryptoduels.gg wants you to sign in with your Ethereum account:
0x1234...5678

Sign in to CryptoDuels

URI: wss://api.cryptoduels.gg
Version: 1
Chain ID: 2020
Nonce: a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6
Issued At: 2026-03-18T12:00:00Z
Expiration Time: 2026-03-18T12:05:00Z
```

Fields:
- `domain` — must match server config (`cryptoduels.gg`)
- `address` — EIP-55 checksummed Ethereum address
- `statement` — human-readable, optional but recommended
- `uri` — the WS endpoint the client is connecting to
- `chainId` — 2020 (mainnet) or 202601 (Saigon testnet)
- `nonce` — server-generated, one-time use
- `issuedAt` — ISO 8601 timestamp
- `expirationTime` — max 5 minutes from `issuedAt`

---

## Server-Side Verification

```typescript
import { SiweMessage } from "siwe";
import crypto from "crypto";

const EXPECTED_DOMAIN = process.env.SIWE_DOMAIN ?? "cryptoduels.gg";
const EXPECTED_CHAIN_ID = Number(process.env.CHAIN_ID ?? "2020");
const NONCE_TTL = 5 * 60 * 1000; // 5 minutes

const nonceStore = new Map<string, { createdAt: number }>();

function generateNonce(): string {
  const nonce = crypto.randomBytes(16).toString("hex"); // 32 hex chars
  nonceStore.set(nonce, { createdAt: Date.now() });
  return nonce;
}

function cleanExpiredNonces(): void {
  const now = Date.now();
  for (const [nonce, { createdAt }] of nonceStore) {
    if (now - createdAt > NONCE_TTL) {
      nonceStore.delete(nonce);
    }
  }
}

// Run cleanup periodically
setInterval(cleanExpiredNonces, 60_000);

async function verifySiwe(
  messageStr: string,
  signature: string,
  expectedNonce: string,
): Promise<string> {
  const message = new SiweMessage(messageStr);

  // verify() validates signature, expiration, notBefore, domain, nonce
  const { data, success, error } = await message.verify({
    signature,
    nonce: expectedNonce,
    domain: EXPECTED_DOMAIN,
  });

  if (!success) {
    throw new Error(`SIWE verification failed: ${error?.type}`);
  }

  // Additional checks
  if (!nonceStore.has(data.nonce)) {
    throw new Error("Invalid or expired nonce");
  }
  if (data.chainId !== EXPECTED_CHAIN_ID) {
    throw new Error(`Wrong chain: expected ${EXPECTED_CHAIN_ID}, got ${data.chainId}`);
  }

  // Invalidate nonce (one-time use)
  nonceStore.delete(data.nonce);

  return data.address; // Checksummed address
}
```

---

## Nonce Security Rules

- Minimum 8 alphanumeric characters (recommended: 32 hex = `crypto.randomBytes(16)`)
- Store server-side with creation timestamp
- Invalidate after successful use (one-time)
- Expire unused nonces after 5 minutes (NONCE_TTL)
- `validate()` is deprecated — ALWAYS use `verify()`
- Never accept nonces from the client — always compare against server-generated value

---

## Upgrade Handler with Origin Validation

```typescript
import { IncomingMessage } from "http";
import { Duplex } from "stream";

const ALLOWED_ORIGINS = [
  "https://cryptoduels.gg",
  "https://www.cryptoduels.gg",
  ...(process.env.NODE_ENV !== "production" ? ["http://localhost:3000"] : []),
];

server.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
  socket.on("error", console.error);

  // Origin validation (prevent Cross-Site WebSocket Hijacking)
  const origin = request.headers.origin;
  if (origin && !ALLOWED_ORIGINS.includes(origin)) {
    socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
    socket.destroy();
    return;
  }

  // IP rate limit check (see main SKILL.md for connectionsByIp)
  const ip = request.socket.remoteAddress ?? "unknown";
  if ((connectionsByIp.get(ip) ?? 0) >= MAX_CONNECTIONS_PER_IP) {
    socket.write("HTTP/1.1 429 Too Many Requests\r\n\r\n");
    socket.destroy();
    return;
  }

  connectionsByIp.set(ip, (connectionsByIp.get(ip) ?? 0) + 1);
  socket.removeListener("error", console.error);

  wss.handleUpgrade(request, socket, head, (ws) => {
    ws.on("close", () => {
      const count = connectionsByIp.get(ip) ?? 1;
      if (count <= 1) connectionsByIp.delete(ip);
      else connectionsByIp.set(ip, count - 1);
    });
    wss.emit("connection", ws, request);
  });
});
```

---

## Client-Side SIWE Construction

```typescript
import { SiweMessage } from "siwe";

function createSiweMessage(address: string, nonce: string, chainId: number): string {
  const message = new SiweMessage({
    domain: "cryptoduels.gg",
    address,
    statement: "Sign in to CryptoDuels",
    uri: "wss://api.cryptoduels.gg",
    version: "1",
    chainId,
    nonce,
    issuedAt: new Date().toISOString(),
    expirationTime: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
  });
  return message.prepareMessage();
}

// Usage with wallet
const messageStr = createSiweMessage(walletAddress, serverNonce, 2020);
const signature = await signer.signMessage(messageStr);
ws.send(JSON.stringify({ type: "auth", message: messageStr, signature }));
```

---

## Security Considerations

- **Replay attacks**: nonce one-time use + expiration prevents replaying old signatures
- **CSWSH (Cross-Site WebSocket Hijacking)**: origin validation in upgrade handler
- **Domain binding**: SIWE message domain must match server config
- **Chain binding**: chainId prevents cross-chain signature reuse
- **Timing**: expirationTime limits window of validity for signed messages
- **Address normalization**: always lowercase addresses for session map keys, use checksummed for SIWE
