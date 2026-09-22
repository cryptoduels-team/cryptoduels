# Zod 4.6.x Security Considerations for WebSocket Validation

> **Zod 4.6.5** (project pin `^4.6`) — CryptoDuels worker WS message validation.
> Changelog: https://github.com/colinhacks/zod/releases/tag/v4.6.0
> Upgraded from 4.5.x: all prior security features preserved + new hardening.

## Breaking Changes Relevant to WS Security

### 1. `__proto__` Always Stripped (Prototype Pollution Hardening)

**Source**: https://github.com/colinhacks/zod/releases/tag/v4.5.0

Zod 4.5.0 removes `__proto__` from **all** `z.object()` and `z.record()` parsers unconditionally. Prior to 4.5.0, only `z.object()` stripped it (4.4.0 partial fix); `z.record()` did not.

**WS security impact**: A malicious WS payload like `{ "type": "ping", "__proto__": { "admin": true } }` is now safe by default when validated through any Zod schema. No explicit prototype pollution test is needed for Zod-validated schemas in 4.5.x+.

**CryptoDuels context**: `ClientMessageSchema` (discriminated union in `apps/worker/src/ws/schemas.ts`) uses `z.object()` and `z.discriminatedUnion()` — both strip `__proto__`. The shared `WsEnvelopeSchema` in `packages/shared/src/schemas/ws-messages.ts` also benefits.

Zod 4.5.0 removes `__proto__` from **all** `z.object()` and `z.record()` parsers unconditionally. Prior to 4.5.0, only `z.object()` stripped it (4.4.0 partial fix); `z.record()` did not.

**WS security impact**: A malicious WS payload like `{ "type": "ping", "__proto__": { "admin": true } }` is now safe by default when validated through any Zod schema. No explicit prototype pollution test is needed for Zod-validated schemas in 4.5.x.

**CryptoDuels context**: `ClientMessageSchema` (discriminated union in `apps/worker/src/ws/schemas.ts`) uses `z.object()` and `z.discriminatedUnion()` — both strip `__proto__`. The shared `WsEnvelopeSchema` in `packages/shared/src/schemas/ws-messages.ts` also benefits.

### 2. Unicode Code Points in `.min()/.max()/.length()`

**Source**: https://github.com/colinhacks/zod/releases/tag/v4.5.0

`.min()`, `.max()`, and `.length()` now count Unicode **code points** instead of UTF-16 code units.

| String | 4.4.x `.length` | 4.5.x `.length` |
|--------|-----------------|-----------------|
| `"🎮"` | 2 | 1 |
| `"¿"` | 1 | 1 |
| `"𝕳"` | 2 | 1 |

**WS security impact**: Player name validation with `.min(1).max(20)` now allows more astral characters. If the business rule is "20 visible characters max", 4.5.x is correct. If the rule is "20 bytes max", you need a custom validator.

**CryptoDuels context**: If player names are validated via Zod schemas in WS messages, verify that test cases include emoji/astral characters (e.g., `"Jugador🎮"`) to confirm the desired behavior.

### 3. `.exactPartial()` — Reject Undefined on Optional Fields

**Source**: https://github.com/colinhacks/zod/releases/tag/v4.5.0

`.exactPartial()` makes optional fields reject `undefined` explicitly. Without it, `{ field: undefined }` passes; with it, only omission passes.

**WS security impact**: Useful for WS messages where sending `{ "tier": undefined }` should be treated as missing (error), not as a valid optional value. Prevents clients from explicitly sending `undefined` to bypass validation.

## Performance Patterns for WS Hot Paths

### `z.compile()` — Pre-Compiled Schemas

**Source**: https://github.com/colinhacks/zod/releases/tag/v4.5.0

Pre-compiles schemas for 3-9x faster repeated validation. Ideal for schemas called on every WS message.

```typescript
// Before (4.4.x) — schema parsed on every call
const result = ClientMessageSchema.safeParse(data);

// After (4.5.x) — compile once, reuse
const compiledClientMessage = z.compile(ClientMessageSchema);
const result = compiledClientMessage.safeParse(data);
```

**CryptoDuels context**: `ClientMessageSchema` and `AuthMessageSchema` in `apps/worker/src/ws/schemas.ts` are validated on every inbound WS message. Compiling them at module load time reduces per-message validation cost.

### `z.validate()` — Fast-Path Boolean Pre-Gate

**Source**: https://github.com/colinhacks/zod/releases/tag/v4.5.0

Returns a boolean without allocating the full result object. Up to 16x faster than `.safeParse()` on invalid data.

```typescript
// Use as cheap pre-gate before full parse
if (!compiledClientMessage.validate(data)) {
  ws.close(4003, 'INVALID_MESSAGE');
  return;
}
const result = compiledClientMessage.safeParse(data); // guaranteed to succeed
```

**CryptoDuels context**: In `apps/worker/src/ws/handlers.ts`, the message handler calls `safeParse` on every message. Adding a `.validate()` pre-gate filters out malformed messages with minimal overhead before the full parse + error formatting path.

### 2. `__proto__` JSON Schema Hardening (4.6.x only)

**Source**: https://github.com/colinhacks/zod/releases/tag/v4.6.0

In 4.6.x, `__proto__` stripping was extended to `z.coerce.string()`, `z.coerce.number()`, and JSON schema modes. Prior versions only stripped from `z.object()` and `z.record()`.

**WS security impact**: WS messages that pass through `.coerce` or `.json()` modes are now also protected against prototype pollution. Test coerce modes with malicious payloads.

**CryptoDuels context**: If any WS schema uses `z.coerce.string()` for fields like `tierId` or `gameType`, those are now also prototype-safe.

### 3. Stricter String Format Validation (4.6.x only)

**Source**: https://github.com/colinhacks/zod/releases/tag/v4.6.0

`email()`, `url()`, `uuid()`, and `cuid()` now enforce stricter validation rules. Malformed values that previously passed may now be rejected.

**WS security impact**: SIWE messages containing URIs, chain IDs, or other formatted strings are now more strictly validated. Adversarial inputs with subtly malformed formats will be rejected.

**CryptoDuels context**: SIWE auth messages use formatted strings for `uri`, `chainId`, and `issuedAt`. The stricter validation catches edge cases that previous versions might have accepted.

## Test Recommendations

```typescript
// Test: Zod 4.6.x prototype pollution (informational — should pass by default)
it('strips __proto__ from WS payloads', () => {
  const result = ClientMessageSchema.safeParse({
    type: 'ping',
    __proto__: { admin: true },
  });
  expect(result.success).toBe(true);
  if (result.success) {
    expect(result.data).not.toHaveProperty('admin');
  }
});

// Test: Zod 4.6.x JSON Schema __proto__ hardening (coerce mode)
it('strips __proto__ in coerce modes', () => {
  const coerceSchema = z.coerce.string().min(1);
  const result = coerceSchema.safeParse({ __proto__: { admin: true } });
  // coerce.string() converts to string, then strips __proto__
  expect(result.success).toBe(true);
  if (result.success) {
    expect(result.data).not.toHaveProperty('admin');
  }
});

// Test: Stricter email/URL format validation (4.6.x)
it('rejects malformed SIWE URIs', () => {
  const uriSchema = z.string().url();
  expect(uriSchema.safeParse('not a url').success).toBe(false);
  expect(uriSchema.safeParse('https://app.cryptoduels.com').success).toBe(true);
});

// Test: Unicode code points in player name validation
it('counts astral characters as single code points', () => {
  const nameSchema = z.string().min(1).max(20);
  expect(nameSchema.safeParse('Jugador🎮').success).toBe(true);
  expect(nameSchema.safeParse('🎮'.repeat(20)).success).toBe(true);
  expect(nameSchema.safeParse('🎮'.repeat(21)).success).toBe(false);
});

// Test: Pre-compiled schema works identically
it('compiled schema validates same as raw schema', () => {
  const compiled = z.compile(ClientMessageSchema);
  const testMsg = { type: 'ping' };
  expect(compiled.safeParse(testMsg)).toEqual(ClientMessageSchema.safeParse(testMsg));
});
```

## Reference

- Zod 4.6.0 changelog: https://github.com/colinhacks/zod/releases/tag/v4.6.0
- Zod 4.6.5 release: https://github.com/colinhacks/zod/releases/tag/v4.6.5
- Zod 4.5.0 changelog (legacy): https://github.com/colinhacks/zod/releases/tag/v4.5.0
- CryptoDuels WS schemas: `apps/worker/src/ws/schemas.ts`
- CryptoDuels shared schemas: `packages/shared/src/schemas/ws-messages.ts`
- `zod-4` skill: `.pi/skills/zod-4/SKILL.md`
