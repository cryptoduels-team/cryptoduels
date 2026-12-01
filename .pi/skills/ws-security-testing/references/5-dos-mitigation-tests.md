# ws-security-testing — reference material

> Actualizado: 2026-11-17. Incluye GHSA-37g9-w4hg-h9qr (memory exhaustion via unbounded pong). Fuente: https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr

## 5. DoS Mitigation Tests

### 5.1 Fragment Flood (ws 8.21.1+, still valid in 8.22.2)

```typescript
describe("Fragment flood protection", () => {
  it("rejects excessive fragments (maxFragments: 4)", async () => {
    // Send message with >4 fragments — should be rejected
  });

  it("counts empty fragments toward limit", async () => {
    // Empty fragments now counted (ws 8.21.1+, still valid in 8.22.2)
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
    // is constrained (ws 8.21.3+, still valid in 8.22.2)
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

### 5.5 Memory Exhaustion — Unbounded Auto Pong Responses (GHSA-37g9-w4hg-h9qr)

> **Severity**: High (CVE-equivalent) — [GHSA-37g9-w4hg-h9qr](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr) (2026-11-12)
> **Afecta**: `ws >= 8.0.0 < 8.23.0` (CryptoDuels usa 8.22.2: **vulnerable**)
> **Parcheado**: 5.2.8, 6.2.7, 7.5.14, **8.23.0**
> **Mitigación**: Opción `maxPendingAutoPongs` (8.23.0+)

**Vector**: Un peer malicioso inunda al servidor con Ping frames y detiene la lectura. El servidor, siguiendo la especificación RFC 6455, responde automáticamente con un Pong por cada Ping. Sin límite, la memoria del worker crece hasta agotamiento (OOM).

**Configuración parcheada** (8.23.0+):
```typescript
new WebSocket.Server({
  perMessageDeflate: false,
  maxPendingAutoPongs: 100, // acota las respuestas pong automáticas
  // ... resto de config
});
```

**Test**: Discrimina vulnerable de parcheado:

```typescript
describe("Unbounded auto-pong DoS (GHSA-37g9-w4hg-h9qr)", () => {
  it("rejects ping flood when maxPendingAutoPongs set", async () => {
    // Server created with maxPendingAutoPongs: 100
    // Attacker sends 500 pings rapidly while not reading responses
    // After 100 pending pongs, server should reject further pings
    // or cap the buffer — memory stays bounded
  });

  it("does not set maxPendingAutoPongs when ws < 8.23.0", async () => {
    // Verify: this test FAILS on ws 8.22.2 because the option
    // doesn't exist. It's a gate: upgrade to 8.23.0 before prod.
    // On 8.23.0+, maxPendingAutoPongs: 100 must be set in server config.
  });

  it("server memory stays bounded under ping flood", async () => {
    // Measure RSS before and after 1000 pings
    // On patched: RSS increase ≤ maxPendingAutoPongs × pong_frame_size
    // On vulnerable (8.22.2): RSS grows unbounded → OOM
  });

  it("server accepts 8.23.0 or later", async () => {
    // Assert: ws version >= 8.23.0 before starting server
    // This is a startup gate, not a test
    const { version } = require("ws/package.json");
    const [major, minor, patch] = version.split(".").map(Number);
    const isPatch =
      major > 8 ||
      (major === 8 && minor > 23) ||
      (major === 8 && minor === 23 && patch >= 0);
    expect(isPatch).toBe(true);
  });
});
```

**Por qué aguanta miles de concurrentes**: `maxPendingAutoPongs: 100` significa que incluso con miles de pings por segundo, el buffer nunca crece más de 100 Pong frames (~36 bytes c/u + overhead del frame), manteniendo el uso de memoria en < 10 KB por conexión bajo ataque.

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

## 9. OWASP GenAI LLM Top 10 2026 + Securing Agentic Apps Relevance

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
    paths: ["apps/worker/src/ws/**", "rules/security-ws.md", ".pi/skills/ws-protocol/**"]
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
- [ ] `maxPendingAutoPongs` set to 10 (repo real; default de la librería: 60) (ws 8.23+ required — GHSA-37g9-w4hg-h9qr)
- [ ] Rate limiting per connection (token bucket)
- [ ] SIWE nonce server-generated, consumed (GETDEL), TTL'd
- [ ] Auth timeout (10s) with `ws.close(4001)`
- [ ] Constant-time nonce comparison
- [ ] Uniform auth error responses
- [ ] Zod `safeParse` on all inbound messages (`.strip()`, not `.passthrough()`)
- [ ] Zod 4.6.x: `__proto__` stripped by default (no explicit prototype pollution test needed)
- [ ] Zod 4.6.x: `__proto__` hardening in `z.coerce.string()` and JSON schema modes
- [ ] Zod 4.6.x: `.min()/.max()` tests include astral/emoji characters for player names
- [ ] Zod 4.6.x: `z.compile()` for hot-path schemas (`ClientMessageSchema`, `AuthMessageSchema`)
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
| `references/zod-46-ws-security.md` | Zod 4.6.x prototype pollution, Unicode, stricter formats, `z.compile()`/`z.validate()` | WS message validation perf + security |
| `resilience-patterns` skill | Circuit breaker, graceful shutdown | Worker resilience |
| `blockchain-game-security` skill | Full-stack security rules, CVE catalog | Security review |
