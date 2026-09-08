---
name: ws-security-testing
description: >
  Comprehensive security testing for WebSocket infrastructure in CryptoDuels.
  Covers origin validation, SIWE auth, rate limiting, message validation,
  DoS mitigation, compression attacks, close code handling, backpressure,
  WS-specific fuzzing, and OWASP GenAI LLM Top 10:2026.
  Load when: writing WS security tests, auditing WS security, implementing
  WS auth/rate-limiting, reviewing WS handlers, or testing WS attack vectors.
  Triggers on: ws security, websocket test, origin validation, SIWE test,
  rate limit test, WS DoS, compression attack, WS fuzzing, WS security audit.
scope: backend
auto_invoke:
  - "testing WS security"
  - "auditing WS security"
  - "implementing WS auth/rate-limiting"
  - "reviewing WS handlers"
  - "testing WS attack vectors"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "apps/worker/src/ws/**/*"
    - "apps/worker/**/*.test.ts"
    - "apps/web/src/**/*ws*"
    - "apps/web/src/**/*socket*"
    - "rules/security-ws.md"
    - ".opencode/skills/ws-protocol/**/*"
  bashPattern:
    - "ws|websocket|security.*test"
  priority: 85
---

# WebSocket Security Testing — CryptoDuels

> Verificado: 2026-09-08. `ws` latest: **8.21.3** (permessage-deflate hardening, fragment flood fix, `maxBufferedChunks`+`maxFragments` DoS protection). `zod` **4.5.4** (`^4.5` — `__proto__` stripped, Unicode code points, `z.compile()`/`z.validate()`). OWASP GenAI LLM Top 10:2026, MCP stateless ([SEP-2575](https://github.com/modelcontextprotocol/specification/blob/main/seps/2575-stateless-mcp.md)).

## Test Frameworks

| Layer | Framework | Purpose |
|-------|-----------|---------|
| Unit tests (worker) | Vitest 4.1+ (`pool:forks`) | Handler logic, validation, rate limiting |
| Integration (worker) | `ws` mock + `ioredis-mock` | Full WS flow, auth, session map |
| E2E (browser) | Playwright + `@anthropic-ai/playwright` | Client WS flow, SIWE auth, reconnect |
| Fuzz | `fast-check` + vitest adapter | Message schema edge cases, property-based |
| Mutation | Stryker (diff-scoped) | Handler resilience to malformed input |

**WS mocking in Vitest**: Use `ws` library's `Server` mock or `mock-socket`. For viem RPC mocking, use `vi.mock('viem')` with `walletClient`, `publicClient`, `watchContractEvent`. See `vitest-worker-testing` skill.

---

## 1. Origin Validation Tests

### 1.1 CSWSH (Cross-Site WebSocket Hijacking)

**BLOCKER per `rules/security-ws.md`**: Origin must be validated against explicit allow-list on upgrade.

```typescript
// Test: rejected origins
describe("Origin validation", () => {
  it("rejects missing Origin header", async () => {
    const res = await upgradeRequest({ headers: {} });
    expect(res.statusCode).toBe(403);
  });

  it("rejects non-allowed origin", async () => {
    const res = await upgradeRequest({ origin: "https://evil.com" });
    expect(res.statusCode).toBe(403);
  });

  it("allows exact match origin", async () => {
    const res = await upgradeRequest({ origin: "https://app.cryptoduels.com" });
    expect(res.statusCode).toBe(101); // WebSocket upgrade
  });

  it("allows wildcard subdomain origin", async () => {
    const res = await upgradeRequest({ origin: "https://project-42.cryptoduels-teams-projects.vercel.app" });
    expect(res.statusCode).toBe(101);
  });

  it("rejects case-different origin", async () => {
    const res = await upgradeRequest({ origin: "https://APP.CRYPTODUELS.COM" });
    expect(res.statusCode).toBe(403);
  });
});
```

**CVE-2026-34403** (nginx-ui critical RCE) y **CVE-2026-22689** (Mailpit) confirman que `CheckOrigin` faltante o que retorna `true` ciegamente sigue siendo vector #1 en 2026.

### 1.2 Sub-Protocol Verification

```typescript
it("rejects wrong sub-protocol", async () => {
  const res = await upgradeRequest({
    headers: { "sec-websocket-protocol": "cryptoduels-v0" }
  });
  expect(res.statusCode).toBe(426); // Upgrade Required
});

it("accepts supported sub-protocol", async () => {
  const res = await upgradeRequest({
    headers: { "sec-websocket-protocol": "cryptoduels-v1" }
  });
  expect(res.statusCode).toBe(101);
});
```

### 1.3 IP Connection Limits

```typescript
it("rejects 4th connection from same IP", async () => {
  await upgradeRequest({ ip: "1.2.3.4" }); // 1st
  await upgradeRequest({ ip: "1.2.3.4" }); // 2nd
  await upgradeRequest({ ip: "1.2.3.4" }); // 3rd
  const res = await upgradeRequest({ ip: "1.2.3.4" }); // 4th
  expect(res.statusCode).toBe(429);
});
```

---

## 2. SIWE Authentication Tests

### 2.1 Auth Flow

```typescript
describe("SIWE authentication", () => {
  let ws: WebSocket;

  beforeEach(() => {
    ws = new WebSocket("wss://localhost:3001", {
      headers: { Origin: "https://app.cryptoduels.com" }
    });
  });

  afterEach(() => ws.close());

  it("receives nonce as first message", async () => {
    const msg = await firstMessage(ws);
    expect(JSON.parse(msg)).toMatchObject({ type: "nonce" });
  });

  it("authenticates with valid SIWE signature", async () => {
    const nonceMsg = await firstMessage(ws);
    const nonce = JSON.parse(nonceMsg).nonce;
    const siweMsg = buildSiweMessage(nonce);
    const signature = await signWithWallet(siweMsg);

    ws.send(JSON.stringify({
      type: "auth",
      message: siweMsg,
      signature
    }));

    const authMsg = await nextMessage(ws);
    expect(JSON.parse(authMsg)).toHaveProperty("type", "auth_success");
  });

  it("rejects invalid signature", async () => {
    const nonceMsg = await firstMessage(ws);
    const nonce = JSON.parse(nonceMsg).nonce;
    const siweMsg = buildSiweMessage(nonce);

    ws.send(JSON.stringify({
      type: "auth",
      message: siweMsg,
      signature: "0x" + "ff".repeat(64) // invalid
    }));

    const closeEvent = await closeEvent(ws);
    expect(closeEvent.code).toBe(4001);
  });

  it("rejects wrong chainId", async () => {
    const nonceMsg = await firstMessage(ws);
    const nonce = JSON.parse(noneMsg).nonce;
    const siweMsg = buildSiweMessage(nonce, { chainId: 1 }); // Ethereum mainnet, not Ronin

    ws.send(JSON.stringify({
      type: "auth",
      message: siweMsg,
      signature: await signWithWallet(siweMsg)
    }));

    const closeEvent = await closeEvent(ws);
    expect(closeEvent.code).toBe(4001);
  });

  it("rejects auth timeout (10s)", async () => {
    // Wait without sending auth
    await sleep(11000);
    const closeEvent = await closeEvent(ws);
    expect(closeEvent.code).toBe(4001);
  });

  it("rejects reused nonce (replay attack)", async () => {
    const nonceMsg = await firstMessage(ws);
    const nonce = JSON.parse(nonceMsg).nonce;
    const siweMsg = buildSiweMessage(nonce);
    const signature = await signWithWallet(siweMsg);

    // First auth succeeds
    ws.send(JSON.stringify({ type: "auth", message: siweMsg, signature }));
    await nextMessage(ws); // auth_success

    // New connection, same nonce
    const ws2 = new WebSocket("wss://localhost:3001", {
      headers: { Origin: "https://app.cryptoduels.com" }
    });
    const nonceMsg2 = await firstMessage(ws2);
    const nonce2 = JSON.parse(nonceMsg2).nonce;

    // Attacker uses old nonce (should fail — nonce consumed)
    ws2.send(JSON.stringify({
      type: "auth",
      message: siweMsg, // old message with old nonce
      signature
    }));

    const closeEvent = await closeEvent(ws2);
    expect(closeEvent.code).toBe(4001);
  });
});
```

### 2.2 Timing Attack Tests

```typescript
describe("Timing attack resistance", () => {
  it("all auth failures return same error", async () => {
    // Different failure modes should all return 4001
    // with message "Authentication failed" — no leakage
  });

  it("nonce comparison uses constant-time", async () => {
    // Verify crypto.timingSafeEqual is used
    // NOT === or localeCompare
  });

  it("auth pipeline does not short-circuit", async () => {
    // Even when nonce is invalid, full SIWE verify pipeline runs
    // Response time should be within tolerance of valid auth time
  });
});
```

### 2.3 Nonce Security

```typescript
describe("Nonce security", () => {
  it("nonce is server-generated (not client-side)", () => {
    // Verify nonce comes from crypto.randomBytes(32)
  });

  it("nonce is consumed on first use (GETDEL pattern)", () => {
    // Verify Redis uses GETDEL, not GET+DEL (race condition)
  });

  it("nonce has TTL and expires", () => {
    // Verify nonce TTL is set (e.g., 5 min)
  });

  it("nonce invalidated on disconnect", () => {
    // Verify Redis key deleted when socket closes
  });
});
```

---

## 3. Message Validation Tests

### 3.1 Zod Schema Validation

```typescript
describe("Message validation", () => {
  it("rejects malformed JSON", async () => {
    ws.send("not-json");
    const closeEvent = await closeEvent(ws);
    expect(closeEvent.code).toBe(4003);
  });

  it("rejects unknown message types", async () => {
    ws.send(JSON.stringify({ type: "unknown_type" }));
    // Should log warning, close with 4003 or send error
  });

  it("rejects missing required fields", async () => {
    ws.send(JSON.stringify({ type: "join_queue" })); // missing gameType, tierId
    const closeEvent = await closeEvent(ws);
    expect(closeEvent.code).toBe(4003);
  });

  it("rejects out-of-range values", async () => {
    ws.send(JSON.stringify({
      type: "join_queue",
      gameType: 999, // max is 2
      tierId: 99 // max is 3
    }));
    const closeEvent = await closeEvent(ws);
    expect(closeEvent.code).toBe(4003);
  });

  it("rejects BigInt-as-string in wrong field", async () => {
    ws.send(JSON.stringify({
      type: "join_queue",
      gameType: "0x067FBFf8990c58Ab90cE3c97241C5d736053F77", // address where number expected
      tierId: 1
    }));
    const closeEvent = await closeEvent(ws);
    expect(closeEvent.code).toBe(4003);
  });

  it("strips unknown keys (not passthrough)", async () => {
    ws.send(JSON.stringify({
      type: "join_queue",
      gameType: 0,
      tierId: 1,
      extra_field: "should be stripped"
    }));
    // Should succeed (unknown keys stripped) but NOT be processed
  });

  it("rejects oversized message (maxPayload)", async () => {
    const oversized = JSON.stringify({
      type: "join_queue",
      gameType: 0,
      tierId: 1,
      payload: "x".repeat(5000) // exceeds 4KB maxPayload
    });
    ws.send(oversized);
    // ws library should reject at transport level
  });
});
```

### 3.2 Server Authority Tests

```typescript
describe("Server authority", () => {
  it("ignores client-sent tier value", async () => {
    // Send { gameType: 0, tierId: 99 }
    // Server should derive amount from TIER_CONFIG, not trust tierId
  });

  it("ignores client-sent amount value", async () => {
    // Send { gameType: 0, tierId: 1, amount: "999999999999" }
    // Server should use TIER_CONFIG[1].entryAmount
  });

  it("ignores client-sent duelId", async () => {
    // Server should assign/derive duelId, not trust client value
  });

  it("rejects semantic violations", async () => {
    // Player with insufficient balance tries to join
    // Server checks Redis balance, rejects even if Zod passes
  });
});
```

### 3.3 Response Sanitization Tests

```typescript
describe("Response sanitization", () => {
  it("never echoes client data in errors", async () => {
    ws.send(JSON.stringify({
      type: "join_queue",
      gameType: 999, // invalid
      tierId: 1
    }));

    // Should receive error code, NOT "Invalid game: 999"
    const msg = await nextMessage(ws);
    const parsed = JSON.parse(msg);
    expect(parsed).toHaveProperty("code", "INVALID_GAME_TYPE");
    expect(parsed).not.toHaveProperty("detail"); // no client echo
  });

  it("sanitizes error messages from stack traces", async () => {
    // Inject error in handler, verify response doesn't leak stack
  });
});
```

### 3.4 Zod 4.5.x Security for WS

> Detailed guide: `references/zod-45-ws-security.md`. Sources: [Zod 4.5.0](https://github.com/colinhacks/zod/releases/tag/v4.5.0), [Zod 4.5.4](https://github.com/colinhacks/zod/releases/tag/v4.5.4).

| Feature | WS Security Impact | CryptoDuels Action |
|---------|-------------------|-------------------|
| `__proto__` stripped | Prototype pollution safe by default in `z.object()`/`z.record()` | No explicit test needed for 4.5.x schemas |
| Unicode code points | `.min()/.max()` count code points, not UTF-16 (`"🎮".length === 1`) | Test player names with astral chars in WS message validation |
| `z.compile()` | 3-9x faster pre-compiled schemas | Compile `ClientMessageSchema`/`AuthMessageSchema` at module load |
| `z.validate()` | 16x faster boolean pre-gate | Use before `.safeParse()` in `handlers.ts` message router |
| `.exactPartial()` | Rejects `undefined` on optional fields | Use for WS fields where `undefined` must be treated as missing |

---

## 4. Rate Limiting Tests

### 4.1 Token Bucket

```typescript
describe("Rate limiting", () => {
  it("enforces per-type limits", async () => {
    // Send 4x join_queue (capacity: 3) — 4th should fail
  });

  it("enforces global 60 msg/min limit", async () => {
    // Fill per-type buckets but exceed global cap
  });

  it("resets after refill period", async () => {
    // Exhaust bucket, wait, verify tokens refill
  });

  it("closes after 3 violations", async () => {
    // Trigger 3 rate-limit violations → ws.close(4003)
  });

  it("uses WeakMap for auto-cleanup", async () => {
    // Verify bucket removed when socket GC'd
  });
});
```

### 4.2 Multi-Instance Rate Limiting

```typescript
describe("Multi-instance rate limiting", () => {
  it("enforces cross-replica limits via Redis", async () => {
    // Test with multiple worker processes
    // Rate limit state must be in Redis, not WeakMap
  });
});
```

---

## 5. DoS Mitigation Tests

### 5.1 Fragment Flood (ws 8.21.1+)

```typescript
describe("Fragment flood protection", () => {
  it("rejects excessive fragments (maxFragments: 4)", async () => {
    // Send message with >4 fragments — should be rejected
  });

  it("counts empty fragments toward limit", async () => {
    // Empty fragments now counted (ws 8.21.1+)
  });

  it("rejects excessive buffered chunks (maxBufferedChunks: 5)", async () => {
    // Accumulate >5 buffered chunks — should reject
  });
});
```

### 5.2 Compression DoS (CRIME)

```typescript
describe("Compression security", () => {
  it("perMessageDeflate is disabled", async () => {
    // Verify WebSocketServer config has perMessageDeflate: false
  });

  it("rejects compression negotiation", async () => {
    // If perMessageDeflate were enabled, verify client_max_window_bits
    // is constrained (ws 8.21.3 fix)
  });

  it("no compression overhead for small messages", async () => {
    // Verify ~200 byte messages don't benefit from compression
  });
});
```

### 5.3 Memory Exhaustion

```typescript
describe("Memory exhaustion prevention", () => {
  it("maxPayload limits message size (4KB)", async () => {
    // Send 10KB message — should be rejected by ws library
  });

  it("bufferedAmount backpressure check", async () => {
    // Verify send is paused when ws.bufferedAmount > 64KB
  });

  it("clientTracking disabled (own Map)", async () => {
    // Verify WebSocketServer config has clientTracking: false
  });
});
```

### 5.4 Connection Exhaustion

```typescript
describe("Connection exhaustion", () => {
  it("max 3 connections per IP", async () => {
    // Open 4 connections from same IP — 4th rejected with 429
  });

  it("max 1 connection per address", async () => {
    // Connect with same address twice — 2nd closes 1st with 4002
  });

  it("auth timeout prevents unauthenticated connections", async () => {
    // Open 100 unauthenticated connections — all timeout at 10s
  });

  it("heartbeat drops stale connections", async () => {
    // Miss pong → terminate() — prevents zombie accumulation
  });
});
```

---

## 6. Close Code Handling Tests

```typescript
describe("Close code handling", () => {
  it("sends 4001 on auth failure", async () => { /* ... */ });
  it("sends 4002 on session replacement", async () => { /* ... */ });
  it("sends 4003 on rate-limit violation", async () => { /* ... */ });
  it("sends 4008 on policy violation", async () => { /* ... */ });
  it("sends 4009 on server shutdown", async () => { /* ... */ });
  it("sends 1012 on service restart", async () => { /* ... */ });
  it("sends 1013 on overload", async () => { /* ... */ });

  it("never sends 1005 (No Status Received)", async () => {
    // 1005 is assigned by runtime — never send manually
  });

  it("never sends 1006 (Abnormal Closure)", async () => {
    // 1006 is assigned by runtime — never send manually
  });

  it("never sends 1015 (TLS Handshake Failure)", async () => {
    // 1015 is assigned by TLS layer — never reaches application
  });
});
```

---

## 7. WS-Specific Fuzzing

### 7.1 Property-Based Testing with fast-check

```typescript
import { fc } from "fast-check";
import { test } from "vitest";

test("WS message schema handles edge cases", () => {
  fc.assert(
    fc.property(
      fc.record({
        type: fc.constant("join_queue"),
        gameType: fc.integer(), // arbitrary int — schema should reject
        tierId: fc.integer(),   // arbitrary int — schema should reject
      }),
      (msg) => {
        const result = ClientMessage.safeParse(msg);
        // Invalid messages should fail validation
        if (msg.gameType < 0 || msg.gameType > 2 || msg.tierId < 1 || msg.tierId > 3) {
          expect(result.success).toBe(false);
        }
      }
    )
  );
});

test("SIWE message format is always valid", () => {
  fc.assert(
    fc.property(
      fc.webUrl(),          // domain
      fc.webUrl(),          // uri
      fc.integer({ min: 1 }), // chainId
      fc.hexaString({ minLength: 64, maxLength: 66 }), // signature
      fc.string(),          // nonce
      fc.date(),            // issuedAt
      (domain, uri, chainId, signature, nonce, issuedAt) => {
        const result = AuthMessage.safeParse({
          type: "auth",
          message: `cryptoduels.com wants you to sign in with your Ethereum account:...\nchainId: ${chainId}\nnonce: ${nonce}`,
          signature
        });
        // Signature length check should pass, domain/chainId validation depends on SIWE lib
      }
    )
  );
});
```

### 7.2 WS Message Fuzzing

```typescript
describe("WS message fuzzing", () => {
  it("handles oversized strings and binary data", () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ maxLength: 100000 }), fc.hexaString(), fc.base64()), (data) => {
        // Test with very long strings and binary-looking data
      })
    );
  });

  it("handles nested objects in flat schema", () => {
    fc.assert(fc.property(fc.object(), (obj) => {
      // Test with unexpected object types in flat schema
    }));
  });

  it("handles null/undefined in required fields", () => {
    fc.assert(fc.property(fc.nullable(fc.string()), (val) => {
      // Test null in required string field
    }));
  });
});
```

---

## 8. Reconnection & Recovery Tests

```typescript
describe("Reconnection security", () => {
  it("requires re-authentication on reconnect", async () => {
    // After reconnect, server sends new nonce — old session invalid
  });

  it("closes previous session on reconnect (4002)", async () => {
    // Connect with same address → previous connection gets 4002
  });

  it("queues messages during disconnect", async () => {
    // Messages sent during disconnect should be queued or rejected
  });

  it("handles reconnect storm", async () => {
    // 100 clients reconnect simultaneously — server handles gracefully
  });

  it("does not retry on 4009 (server shutdown)", async () => {
    // Client should not auto-reconnect after server shutdown code
  });
});
```

---

## 9. OWASP GenAI LLM Top 10:2026 Relevance

| # | Category | WS Impact |
|---|----------|-----------|
| 1 | Prompt Injection | Validate WS content for injection before processing |
| 2 | Supply Chain | Audit `ws` dependencies for transitive vulns |
| 3 | Schema Validation | Zod: `.strip()`, not `.passthrough()` |
| 4 | Sensitive Info | Never log payloads, signatures, nonces (CWE-532) |
| 5 | Model Theft | Protect model endpoints behind auth + rate limiting |
| 6 | Insecure Plugin | Validate plugin contracts if WS connects to AI plugins |
| 7 | Overreliance | Server authority — never trust AI-assisted client decisions |
| 8 | Insecure Eval | Test AI-assisted WS handlers with adversarial inputs |
| 9 | Excessive Agency | Limit fund-moving WS actions (duel creation, withdrawals) |
| 10 | Improper Resilience | Circuit breaker for WS → AI service calls |

**MCP Stateless** ([SEP-2575](https://github.com/modelcontextprotocol/specification/blob/main/seps/2575-stateless-mcp.md)): `initialize` eliminado. XSS → proxy auth token → command execution. Confused deputy via OAuth consent cookie.

---

## 10. Test Fixtures & Helpers

```typescript
// apps/worker/test/fixtures/ws.ts
import { WebSocket } from "ws";

export function createTestWs(origin = "https://app.cryptoduels.com"): WebSocket {
  return new WebSocket("wss://localhost:3001", {
    headers: { Origin: origin }
  });
}
export function buildSiweMessage(nonce: string): string {
  return `cryptoduels.com wants you to sign in with your Ethereum account:\n0x1234567890123456789012345678901234567890\nChain ID: 2020\nNonce: ${nonce}\nURI: https://app.cryptoduels.com\nIssued At: ${new Date().toISOString()}`;
}

export function firstMessage(ws: WebSocket): Promise<string> {
  return new Promise((resolve) => {
    ws.once("message", (data) => resolve(data.toString()));
  });
}

export function nextMessage(ws: WebSocket): Promise<string> {
  return new Promise((resolve) => {
    ws.once("message", (data) => resolve(data.toString()));
  });
}

export function closeEvent(ws: WebSocket): Promise<{ code: number; reason: string }> {
  return new Promise((resolve) => {
    ws.once("close", (code, reason) => resolve({ code, reason: reason.toString() }));
  });
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
```

---

## 11. CI Integration

```yaml
# .github/workflows/ws-security-tests.yml
name: WS Security Tests
on:
  pull_request:
    paths: ["apps/worker/src/ws/**", "rules/security-ws.md", ".opencode/skills/ws-protocol/**"]
jobs:
  ws-security:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - run: pnpm install
      - run: pnpm --filter worker test:ws-security
      - run: pnpm --filter worker test:mutation -- --diff
```

**Categorías CI**: `test:ws-security` (seguridad completa), `test:mutation --diff` (Stryker), `test:property` (fast-check), `test:e2e-ws` (Playwright, opcional/lento).

---

## 12. Anti-Patterns in WS Security Tests

| Anti-Pattern | Correct Approach |
|-------------|-----------------|
| Using `console.log` for assertions | Use Vitest assertions (`expect()`) |
| Testing auth without timing | Verify constant-time comparison, uniform error responses |
| Ignoring close codes | Verify correct close code for EACH failure mode |
| No replay attack test | Test nonce reuse, session reuse |
| Testing rate limit with 1 request | Test exhaustion, refill, cross-replica |
| Hardcoding test data | Use fixtures with random values (fast-check) |
| Skipping unauthenticated flow | Test pre-auth message rejection |
| No backpressure test | Test `bufferedAmount` threshold behavior |
| Testing only unit, no integration | Test full WS lifecycle: connect → auth → message → disconnect |

---

## 13. Verification Checklist

Before committing WS security changes, verify:

- [ ] Origin validation against allow-list (not reflect, not `*`)
- [ ] `maxPayload` set (4KB recommended)
- [ ] `perMessageDeflate: false`
- [ ] `clientTracking: false`
- [ ] `maxBufferedChunks` and `maxFragments` set (ws 8.21+)
- [ ] Rate limiting per connection (token bucket)
- [ ] SIWE nonce server-generated, consumed (GETDEL), TTL'd
- [ ] Auth timeout (10s) with `ws.close(4001)`
- [ ] Constant-time nonce comparison
- [ ] Uniform auth error responses
- [ ] Zod `safeParse` on all inbound messages (`.strip()`, not `.passthrough()`)
- [ ] Zod 4.5.x: `__proto__` stripped by default (no explicit prototype pollution test needed)
- [ ] Zod 4.5.x: `.min()/.max()` tests include astral/emoji characters for player names
- [ ] Zod 4.5.x: `z.compile()` for hot-path schemas (`ClientMessageSchema`, `AuthMessageSchema`)
- [ ] Server authority: no trust of client tier/amount/duelId
- [ ] Response sanitization: no client echo in errors
- [ ] Close codes in valid range (4000-4999 custom, never 1005/1006/1015)
- [ ] Heartbeat ping/pong every 30s with `terminate()` on miss
- [ ] `ws.on('error')` handler registered FIRST
- [ ] No logging of payloads, signatures, nonces
- [ ] IP connection limit (max 3)
- [ ] One session per address (max 1)
- [ ] Re-auth on reconnect required
- [ ] Graceful shutdown with `ws.close(4009)` to all clients

---

## Reference Map

| Reference | Content | When to read |
|-----------|---------|-------------|
| `ws-protocol` skill | Full WS protocol, auth flow, rate limiting, graceful shutdown | Implementing WS features |
| `rules/security-ws.md` | GGA security rules for WS (REJECT/REQUIRE) | Reviewing WS security |
| `ws-protocol/references/security-hardening.md` | Message injection, timing attacks, server authority | Hardening WS handlers |
| `ws-protocol/references/rate-limiting.md` | Token bucket, upgrade handler, multi-instance | Implementing rate limits |
| `ws-protocol/references/connection-lifecycle.md` | Session map, heartbeat, auth handler | Connection management |
| `siwe-authentication` skill | Full SIWE implementation, Redis nonce, JWT | Auth implementation |
| `vitest-worker-testing` skill | WS mocking, viem mocking, fake timers | Writing WS tests |
| `data-validation-patterns` skill | Zod schemas, boundary validation | Message validation |
| `zod-4` skill | `treeifyError`/`flattenError`, breaking changes | Zod migration |
| `references/zod-45-ws-security.md` | Zod 4.5.x prototype pollution, Unicode, `z.compile()`/`z.validate()` | WS message validation perf + security |
| `resilience-patterns` skill | Circuit breaker, graceful shutdown | Worker resilience |
| `blockchain-game-security` skill | Full-stack security rules, CVE catalog | Security review |