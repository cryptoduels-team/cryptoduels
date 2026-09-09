# WS Security Hardening — Message Injection & Timing Attacks

Defense-in-depth controls beyond the basic transport layer. Every inbound WebSocket message is untrusted input — treat it with the same rigor as HTTP request bodies.

## Message Injection Prevention

### Mandatory Zod Validation

EVERY inbound WS message MUST pass Zod schema validation before any processing:

```typescript
// apps/worker/src/ws/message-handler.ts
const result = ClientMessage.safeParse(parsed);
if (!result.success) {
  logger.warn({ errors: result.error.issues, address: ws.address }, 'invalid WS message');
  ws.close(4003, 'INVALID_MESSAGE');
  return;
}
```

**Key rules:**
- Parse JSON first — if `JSON.parse` throws, close with 4003 immediately
- Then validate with Zod `safeParse` — never use `.parse()` (throws, harder to handle)
- Invalid messages → log the validation errors (for debugging) + disconnect with code **4003** (INVALID_MESSAGE)
- Do NOT echo client data in error responses — an attacker could use reflection for injection or information leakage
- Use `.strip()` (Zod default) to remove unknown keys — never `.passthrough()` on untrusted input
- **Zod 4 note**: `flatten`/`format` are deprecated; for logging validation issues, prefer `treeifyError(result.error)` (compact, structured) or `flattenError(result.error)` (per-field arrays). See `zod-4` skill.

### Response Sanitization

Never construct server→client messages by echoing or interpolating client-provided data:

```typescript
// BAD — reflects client input, potential injection
ws.send(JSON.stringify({ type: 'error', detail: `Invalid game: ${msg.gameType}` }));

// GOOD — use predetermined error codes
ws.send(JSON.stringify({ type: 'error', code: 'INVALID_GAME_TYPE' }));
```

### Server Authority Principle

RULE: NEVER trust client-sent values for: tier, amount, gameType, duelId. Server MUST look up the player's actual queue entry, balance, and duel state from Redis/memory.

- Client sends intent ("I want to join tier 2"), server validates ("does this player have enough balance for tier 2?").
- Even if client sends `{ tier: 99, amount: "999999999999" }`, server rejects with validation error.
- This is defense-in-depth: even if Zod schema validation passes, semantic validation must follow.

```typescript
// BAD — trusts client amount
const amount = msg.amount; // attacker sends 999999999999

// GOOD — server derives amount from tier config
const tier = TIER_CONFIG[msg.tierId];
if (!tier) return sendError(ws, 'INVALID_TIER');
if (playerBalance < tier.entryAmount) return sendError(ws, 'INSUFFICIENT_BALANCE');
const amount = tier.entryAmount; // server-authoritative
```

### Rate Limit Reinforcement

Max **60 messages/minute** per connection (global, across all message types). Enforced via the token bucket in `references/rate-limiting.md`. Per-type limits in SKILL.md § Rate Limiting are stricter subsets within this global cap.

After 3 rate-limit violations → `ws.close(4003)` (persistent abuse, same as invalid messages).

---

## Timing Attack Mitigation

Authentication and session operations must not leak information through response timing.

### Constant-Time Nonce Comparison

SIWE verification includes checking the nonce. Use constant-time comparison to prevent timing attacks that could enumerate valid nonces:

```typescript
import { timingSafeEqual } from 'crypto';

function safeNonceCompare(provided: string, stored: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(stored);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
```

### Uniform Auth Error Responses

Do NOT reveal whether a nonce exists, is expired, or is invalid. All auth failures return the same error:

```typescript
// BAD — leaks state information
if (!nonceExists) ws.close(4001, 'Nonce not found');
if (nonceExpired) ws.close(4001, 'Nonce expired');
if (sigInvalid)   ws.close(4001, 'Invalid signature');

// GOOD — same response regardless of failure reason
ws.close(4001, 'Authentication failed');
```

**Why**: Different error messages (or different response times for each case) let an attacker enumerate valid nonces, determine if a nonce was recently issued, or distinguish between signature verification paths.

### Consistent Response Timing

Auth verification should not short-circuit early on failure. Even when the nonce check fails, run the full verification pipeline (or add a constant delay) so that response time does not vary based on which step failed:

```typescript
async function verifyAuth(message: string, signature: string): Promise<AuthResult> {
  const nonceValid = safeNonceCompare(extractedNonce, storedNonce);
  const sigValid = await verifySiweMessage(message, signature); // always run
  const domainValid = checkDomain(message);                      // always run

  if (!nonceValid || !sigValid || !domainValid) {
    return { success: false }; // no detail about which check failed
  }
  return { success: true, address: extractedAddress };
}
```

---

## Cross-references

- `siwe-authentication` skill — full SIWE implementation with Redis nonce GETDEL
- `data-validation-patterns` skill — Zod schemas for WS messages
- `zod-4` skill — `treeifyError` / `flattenError` migration from `flatten`/`format`
- `defi-security` skill — broader attack surface analysis
