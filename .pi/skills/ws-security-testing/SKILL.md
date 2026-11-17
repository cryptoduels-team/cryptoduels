---
name: ws-security-testing
description: >
  Comprehensive security testing for WebSocket infrastructure in CryptoDuels.
  Covers origin validation, SIWE auth, rate limiting, message validation,
  DoS mitigation, compression attacks, close code handling, backpressure,
  WS-specific fuzzing, and OWASP GenAI LLM Top 10 2026 + Securing Agentic Applications V2.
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
  updated: 2026-11-17
---

# WebSocket Security Testing — CryptoDuels

> Verificado: 2026-11-17. `ws` **8.22.2** → **recomendado upgrade a 8.23.0**: [GHSA-37g9-w4hg-h9qr](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr) (High, 2026-11-12) — Memory exhaustion DoS via unbounded automatic pong responses (`maxPendingAutoPongs`); los CVEs de mayo (GHSA-96hv-2xvq-fx4p/fragmentos diminutos, GHSA-58qx-3vcg-4xpx/memoria no inicializada) **ya están parcheados en 8.22.2** (8.21.0 / 8.20.1), no se reportan como pendientes. Mínimo seguro del proyecto: **8.21.3** (permessage-deflate hardening, fragment flood fix, `maxBufferedChunks`+`maxFragments` DoS protection). `zod` **4.6.5** (`^4.6` — all 4.5.x security features + JSON Schema `__proto__` hardening, stricter string format validation, `z.compile()`/`z.validate()`). `ioredis` **6.0.0** (RESP3 protocol, `ioredis-mock` deprecated). OWASP WSTG v4.1 WebSocket testing, [OWASP GenAI LLM Top 10 2026](https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/) (publicada 2026-08-03), [Securing Agentic Applications V2](https://genai.owasp.org/) y [LLM Exploit Generation Guide 2.0](https://genai.owasp.org/) (2026-11-10, OWASP GenAI oficial). OWASP WS Security Cheat Sheet URLs devuelven 404 — no se citan como fuente verificada. MCP stateless ([SEP-2575](https://github.com/modelcontextprotocol/specification/blob/main/seps/2575-stateless-mcp.md)).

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

## 0. WS Security Best Practices

> Sources: [OWASP WSTG v4.1 — Testing WebSockets](https://wstg.owasp.org/v4.1/4-Web_Application_Security_Testing/11-Client_Side_Testing/10-Testing_WebSockets/). OWASP WS Security Cheat Sheet URLs devuelven 404 desde verificación actual — no se citan como fuente directa.

### 0.1 Origin Validation (CSWSH Prevention)

- **Use explicit allow-list**, never deny-list. Block missing Origin before upgrade.
- Verify Origin against a configured allow-list of exact origins + wildcard subdomains (`*.cryptoduels-teams-projects.vercel.app`).
- Origin comparison is **case-sensitive** (RFC 6455 §4.1 — origin is an HTTP Origin, scheme+host+port).
- Reject upgrade request with `403 Forbidden` when Origin is absent or not allowed.

### 0.2 Compression — Disable permessage-deflate

- **Disable `permessage-deflate`** unless strictly required. OWASP WS Cheat Sheet marks it a DoS vector.
- CRIME/BREACH-style attacks: attacker injects data in both compressed stream and HTTP body → compare response size to deduce secrets.
- CryptoDuels: `perMessageDeflate: false` in server config (verifed in `rules.yaml`).
- If compression is ever needed: limit compressed message size, cap decompression ratio.

### 0.3 Message-Level Authorization

- **Verify authorization on every message**, not just on connect.** Authentication at connect ≠ authorization for every action.**
- Each message type must re-verify the player's session is active, authenticated, and has permission for the operation.
- Do not trust client-sent values for tier, amount, gameType, or duelId — always derive from server-side config.

### 0.4 Rate Limiting & DoS Mitigation

- **Per-connection token bucket**: per-message-type limits + global cap (60 msg/min).
- **Message flood protection**: reject bursts exceeding bucket capacity (e.g., 3 `join_queue` calls → 4th rejected).
- **Connection exhaustion**: max N concurrent connections per IP (3 in CryptoDuels).
- **Auth timeout**: reject unauthenticated connections after fixed period (10s in CryptoDuels).
- **3-strike policy**: 3 rate-limit violations → `ws.close(4003)`.
- **Multi-instance**: rate limit state in Redis (not WeakMap) for horizontal scaling.

### 0.5 Message Validation & Sanitization

- **Schema validation**: all inbound messages must pass Zod schema validation before processing.
- **Max payload size**: enforce at transport level (4KB in CryptoDuels via `ws` `maxPayload`).
- **Strip unknown keys**: use `.passthrough(false)` — reject or strip extra fields.
- **Error response sanitization**: never echo client data back in error messages; never leak stack traces.
- **Use `z.compile()`** in WS hot paths: 3-9x faster than `z.schema()` runtime compilation.
- **Use `z.validate()`** for boolean pre-gate: 16x faster than `safeParse()` for known-good paths.

### 0.6 Close Code Standards

- Custom close codes: **4000–4999** only. Never use 1005/1006/1015 (reserved by ws runtime).
- Document each close code with its semantic meaning (see `close-codes.ts`).

### 0.7 Memory Exhaustion — Unbounded Auto Pong (GHSA-37g9-w4hg-h9qr)

> **High** — [GHSA-37g9-w4hg-h9qr](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr) (2026-11-12). `ws >= 8.0.0 < 8.23.0` vulnerable. CryptoDuels: **8.22.2 → upgrade a 8.23.0**.
>
> Un peer malicioso inunda al servidor con Ping frames y detiene lectura. El servidor responde automáticamente con un Pong por cada Ping (RFC 6455 §5.5.2). Sin límite, la memoria crece hasta OOM.
>
> **Mitigación**: `maxPendingAutoPongs: 100` (8.23.0+). Acota el buffer a ~3.6 KB de Pong frames bajo ataque. [Changelog](https://github.com/websockets/ws/releases/tag/8.23.0).

```typescript
describe("Unbounded auto-pong DoS (GHSA-37g9-w4hg-h9qr)", () => {
  it("rejects ping flood when maxPendingAutoPongs set", async () => {
    // Server created with maxPendingAutoPongs: 100
    // Attacker sends 500 pings rapidly while not reading responses
    // After 100 pending pongs, server rejects further pings
  });

  it("ws version >= 8.23.0 before starting server", async () => {
    // Startup gate: this FAILS on 8.22.2 (option doesn't exist)
    const { version } = await import("ws/package.json");
    const [major, minor] = version.split(".").map(Number);
    expect(major > 8 || (major === 8 && minor >= 23)).toBe(true);
  });

  it("server memory stays bounded under ping flood", async () => {
    // Measure RSS before/after 1000 pings
    // Patched: RSS increase ≤ 100 × pong_frame_size (~3.6 KB)
  });
});
```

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

---

## 5. WS-Specific Fuzzing Tools

> Tool ecosystem updated 2026-10-20. Sources: [Aretekzs — Fuzzing WebSockets](https://aretekzs.com/posts/fuzzing-ws/), OWASP WS Cheat Sheet.

| Tool | Type | Description | Use Case |
|------|------|-------------|----------|
| **Backslash Powered Scanner** | Burp Suite extension | WS fuzzing with prerequisite message sequence support | Replay authenticated messages, fuzz after login flow |
| **SocketSleuth** | Burp Suite extension | Dedicated WS request repeater and fuzzer | Manual WS message injection, response analysis |
| **WebSocket Turbo Intruder** | Python scriptable (PortSwigger) | Mass WS message injection with custom payloads | Brute-force auth, flood testing, race conditions |
| **wsrepl** | Doyensec CLI tool | Interactive REPL for WS pentesting | Ad-hoc WS exploration, message crafting, replay |

### 5.1 Property-Based Fuzzing (fast-check)

```typescript
import fc from "fast-check";

describe("WS message schema fuzzing", () => {
  it("rejects all malformed join_queue messages", () => {
    fc.assert(
      fc.property(
        fc.record({
          type: fc.constant("join_queue"),
          gameType: fc.integer(), // will include invalid values
          tierId: fc.bigInt()
        }),
        (msg) => {
          // Zod schema should reject all invalid combinations
          const result = JoinQueueSchema.safeParse(msg);
          // Valid: true; Invalid: false with proper error
        }
      )
    );
  });

  it("rejects oversized payloads", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 10000 }), (data) => {
        // Should never exceed maxPayload (4KB)
        expect(Buffer.byteLength(data, "utf8")).toBeLessThanOrEqual(4096);
      })
    );
  });
});
```

### 5.2 Fuzzing Attack Vectors to Test

| Vector | Tool | What to fuzz |
|--------|------|-------------|
| **Auth bypass** | Turbo Intruder | Replay auth messages, replay nonce, replay SIWE sig |
| **Injection** | SocketSleuth | SQL/XSS in message fields, Zod coercion bypass |
| **DoS** | Turbo Intruder + wsrepl | Flood connections, oversized payloads, rapid reconnect |
| **Compression** | Backslash Powered | CRIME-style: inject known-prefix data in compressed stream |
| **Race condition** | Turbo Intruder | Concurrent join_queue, concurrent SIWE auth on same session |
| **Session hijack** | SocketSleuth + wsrepl | Swap sessionId/correlationId between connections |

---

## 6. Case Studies

### 6.1 CVE-2018-1270 — Spring Framework RCE via STOMP Message Broker

| Field | Detail |
|-------|--------|
| **CVE** | CVE-2018-1270 |
| **Severity** | CRITICAL — RCE |
| **Affected** | Spring Framework 4.3.x < 4.3.16, 5.x < 5.0.8 (STOMP message broker) |
| **Year** | 2018 (still referenced in 2026 as canonical WS RCE) |

**What happened:**
Spring's STOMP broker relay forwards WebSocket messages to an external broker (RabbitMQ) using a configurable prefix. An attacker who can send arbitrary WS messages (no authentication) can inject Spring EL expressions via the destination field (e.g., `/topic/;payload=...;headers['spring.security']`). The broker relay evaluates these as Spring EL → remote code execution.

**Root causes:**
1. No authentication required on STOMP endpoint
2. Broker destination prefix was user-controllable → command injection
3. No input validation on message fields before relay forwarding

**Relevance to CryptoDuels:**
- Even without Spring/STOMP, the pattern applies: **never forward untrusted WS input to an internal system**
- Any WS handler that interpolates client data into command strings, queries, or config is vulnerable
- Always validate and sanitize all WS message fields before processing
- Auth must be enforced **before** any message processing (not after)

**Controls:**
```typescript
// ✅ VALIDATE before any processing
ws.on("message", (data: string) => {
  const parsed = InboundMessageSchema.safeParse(JSON.parse(data));
  if (!parsed.success) {
    ws.close(4003, "Invalid message format");
    return;
  }
  // Only now: route, process, forward
  handleMessage(parsed.data);
});
```

### 6.2 Gitpod CSWSH — Cross-Site WebSocket Hijacking (2023)

| Field | Detail |
|-------|--------|
| **Issue** | Gitpod WS origin validation allowed `https://gitpod.io` origin on internal API endpoint |
| **Severity** | HIGH — Account takeover |
| **Year** | 2023 (reported, disclosed)
| **Vector** | CSWSH via missing origin check on WS upgrade |

**What happened:**
Gitpod's WebSocket endpoint (`wss://<workspace>.gitpod.io/ws`) did not validate the Origin header on the HTTP upgrade request. An attacker who could get a victim to load their page could establish a WebSocket connection from `https://evil.com` to the victim's workspace endpoint. The WS server would accept the connection, and the attacker's JavaScript could then send commands to the victim's workspace (read/write files, execute commands, steal tokens).

**Root cause:**
Missing `Sec-WebSocket-Origin` validation at the HTTP upgrade stage. The endpoint treated all WS connections as equal regardless of who initiated them.

**Relevance to CryptoDuels:**
- This is **exactly** what section 1.1 (Origin Validation Tests) guards against
- The `CheckOrigin` equivalent in Go, `originValidator` in CryptoDuels, must validate on upgrade
- Both HTTP Origin and WS `Sec-WebSocket-Origin` headers must be checked (browsers send HTTP Origin on upgrade, but some clients may also send Sec-WebSocket-Origin)

**Controls (already implemented):**
```typescript
// ✅ Origin validated against allow-list BEFORE upgrade
server.handleUpgrade = (req, socket, head) => {
  const origin = getOrigin(req);
  if (!ALLOWED_ORIGINS.has(origin)) {
    socket.destroy(); // Reject, don't upgrade
    return;
  }
  server.emit("connection", ws, req);
};
```

---

## Reference material

El contenido de profundidad de este documento vive en [`references/5-dos-mitigation-tests.md`](references/5-dos-mitigation-tests.md): 5. DoS Mitigation Tests, 6. Close Code Handling Tests, 7. WS-Specific Fuzzing, 8. Reconnection & Recovery Tests, 9. OWASP GenAI LLM Top 10 2026 + Securing Agentic Apps Relevance, 10. Test Fixtures & Helpers, 11. CI Integration, 12. Anti-Patterns in WS Security Tests, 13. Verification Checklist, Reference Map.
