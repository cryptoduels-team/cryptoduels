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
    - ".pi/skills/ws-protocol/**/*"
  bashPattern:
    - "ws|websocket|security.*test"
  priority: 85
  updated: 2026-10-06
---

# WebSocket Security Testing — CryptoDuels

> Verificado: 2026-10-06. `ws` latest: **8.22.0** (2026-09-26; `protocols` option, bugfix — **sin cambios de seguridad**). Mínimo seguro del proyecto: **8.21.3** (permessage-deflate hardening, fragment flood fix, `maxBufferedChunks`+`maxFragments` DoS protection). `zod` **4.6.5** (`^4.6` — all 4.5.x security features + JSON Schema `__proto__` hardening, stricter string format validation, `z.compile()`/`z.validate()`). `ioredis` **6.0.0** (RESP3 protocol, `ioredis-mock` deprecated). OWASP GenAI LLM Top 10:2026, MCP stateless ([SEP-2575](https://github.com/modelcontextprotocol/specification/blob/main/seps/2575-stateless-mcp.md)).

## Test Frameworks

| Layer | Framework | Purpose |
|-------|-----------|---------|
| Unit tests (worker) | Vitest 4.1+ (`pool:forks`) | Handler logic, validation, rate limiting |
| Integration (worker) | `ws` mock + `ioredis-mock` | Full WS flow, auth, session map |
| E2E (browser) | Playwright + `@anthropic-ai/playwright` | Client WS flow, SIWE auth, reconnect |
| Fuzz | `fast-check` + vitest adapter | Message schema edge cases, property-based |
| Mutation | Stryker (diff-scoped) | Handler resilience to malformed input |

**WS mocking in Vitest**: Use `ws` library's `Server` mock. For viem RPC mocking, use `vi.mock('viem')` with `walletClient`, `publicClient`, `watchContractEvent`. For Redis mocking: `vi.fn()` factories for unit tests (see `vitest-worker-testing`); `ioredis-mock` is deprecated — use `testcontainers` for integration tests. See `vitest-worker-testing` skill.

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

### 3.4 Zod 4.6.x Security for WS

> Detailed guide: `references/zod-46-ws-security.md`. Sources: [Zod 4.6.0](https://github.com/colinhacks/zod/releases/tag/v4.6.0), [Zod 4.6.5](https://github.com/colinhacks/zod/releases/tag/v4.6.5). Project pin: `^4.6`. Upgraded from 4.5.x — all prior security features preserved + new hardening.

| Feature | WS Security Impact | CryptoDuels Action |
|---------|-------------------|-------------------|
| `__proto__` stripped (4.5.x) | Prototype pollution safe by default in `z.object()`/`z.record()` | No explicit test needed |
| `__proto__` JSON Schema hardening (4.6.x) | `z.coerce.string()` and JSON schema modes now also strip `__proto__` | Test WS payloads with coerce modes |
| Stricter string formats | `email()`, `url()`, `uuid()`, `cuid()` now enforce stricter validation | Test WS auth messages with malformed SIWE URIs/dates |
| Unicode code points | `.min()/.max()` count code points, not UTF-16 (`"🎮".length === 1`) | Test player names with astral chars in WS message validation |
| `z.compile()` | 3-9x faster pre-compiled schemas | Compile `ClientMessageSchema`/`AuthMessageSchema` at module load |
| `z.validate()` | 16x faster boolean pre-gate | Use before `.safeParse()` in `handlers.ts` message router |
| `.exactPartial()` | Rejects `undefined` on optional fields | Use for WS fields where `undefined` must be treated as missing |

### 3.5 Zod 4.5.x Backward Compatibility (legacy reference)

> Superseded by 4.6.x but preserved for reference. Sources: [Zod 4.5.0](https://github.com/colinhacks/zod/releases/tag/v4.5.0), [Zod 4.5.4](https://github.com/colinhacks/zod/releases/tag/v4.5.4).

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

### 4.3 RESP3 Protocol Considerations (ioredis v6)

ioredis v6 defaults to RESP3 protocol. When testing multi-instance rate limiting:

```typescript
// RESP3 returns objects instead of arrays — test adapters must account for this
it("parses RESP3 rate-limit response correctly", async () => {
  // With RESP3, Redis returns { type: 'ok' } instead of ['OK']
  // Test that rate limiter handles both RESP2 (array) and RESP3 (object) formats
});

it("rate limit state persists across RESP3 protocol changes", async () => {
  // Test that rate limit tokens are correctly tracked even when
  // RESP3 changes response format between worker instances
});
```

---

## Reference material

El contenido de profundidad de este documento vive en [`references/5-dos-mitigation-tests.md`](references/5-dos-mitigation-tests.md): 5. DoS Mitigation Tests, 6. Close Code Handling Tests, 7. WS-Specific Fuzzing, 8. Reconnection & Recovery Tests, 9. OWASP GenAI LLM Top 10:2026 Relevance, 10. Test Fixtures & Helpers, 11. CI Integration, 12. Anti-Patterns in WS Security Tests, 13. Verification Checklist, Reference Map.
