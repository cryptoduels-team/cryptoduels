---
name: data-validation-patterns
description: >-
  Data validation patterns with Zod for CryptoDuels. WebSocket message
  schemas (inbound/outbound), boundary validation (API input, blockchain
  events, user input), shared schemas in packages/shared/, discriminated
  unions for message types, z.coerce for BigInt/hex addresses, error
  formatting, schema versioning for backward compatibility, and runtime
  type narrowing from unknown to typed.
  Triggers on Zod, schema, validate, parse, z.object, z.discriminatedUnion,
  message type, input validation, boundary, coerce, safeParse.
trigger: "cuando se validan datos en fronteras del sistema (WS, API, blockchain)"
scope: shared
auto_invoke:
  - "Defining WebSocket message schemas"
  - "Validating API input or blockchain event data"
  - "Creating shared validation schemas"
  - "Handling validation errors for clients"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/schemas/**"
    - "**/*schema*"
    - "**/*validation*"
    - "**/packages/shared/**"
  priority: 85
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/schema-examples.md` — load only when needing concrete Zod schema examples for WebSocket messages or API boundaries
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-04-02. Zod 4 disponible (ver skill `zod-4` para breaking changes v3→v4). Patrones de validacion vigentes.

# Data Validation Patterns — CryptoDuels

## 1. Validation Boundaries

Validate at EVERY boundary where data crosses trust zones.

```
Browser / Client
      |
      | (raw WS Buffer)
      v
[InboundMessageSchema.safeParse()]   <-- BOUNDARY 1: WS input
      |
      | (typed InboundMessage)
      v
  Worker Business Logic
      |
      | (on-chain event)
      v
[BlockchainEventSchema.safeParse()]  <-- BOUNDARY 2: chain event
      |
      | (typed event)
      v
  State / DB / Matchmaking

  Worker → Frontend
      |
      | (outbound WS send)
      v
[OutboundMessageSchema.parse()]      <-- BOUNDARY 3: output shape
```

**Rule**: Never pass `unknown` or unvalidated data into business logic. Never pass typed data out without ensuring it matches the outbound schema shape.

---

## 2. Zod Quick Reference

| API | Usage |
|-----|-------|
| `z.object({})` | Object schema with known keys (strips unknowns by default) |
| `z.looseObject({})` | Object schema — unknown keys pass through (v4 preferred over `.passthrough()`) |
| `z.strictObject({})` | Object schema — throws on unknown keys |
| `z.string()` | String. Chainable: `.min()`, `.max()`, `.regex()`, `.email()` |
| `z.number()` | Number. Chainable: `.int()`, `.min()`, `.max()`, `.positive()` |
| `z.bigint()` | BigInt. Chainable: `.positive()`, `.nonnegative()`, `.gt(n)`, `.lte(n)` |
| `z.boolean()` | Boolean |
| `z.enum(["A","B"])` | Enum from literal array |
| `z.literal("value")` | Exact value match |
| `z.union([a, b])` | Union — checks each option sequentially |
| `z.discriminatedUnion("key", [...])` | Union with discriminator — O(1) lookup, better errors |
| `z.array(schema)` | Array. Chainable: `.min()`, `.max()`, `.nonempty()` |
| `z.tuple([a, b])` | Fixed-length tuple |
| `z.record(key, val)` | Record/map type |
| `z.coerce.bigint()` | Coerce input via `BigInt()` — throws on invalid, use `.transform()` for safety |
| `z.transform(fn)` | Transform output type — unidirectional |
| `z.preprocess(fn, schema)` | Transform input before validation |
| `z.refine(fn, msg)` | Custom predicate |
| `z.superRefine(fn)` | Add multiple issues in one refinement |
| `.pipe(schema)` | Chain schema → transform → schema |
| `z.infer<typeof S>` | Extract TypeScript type from schema |
| `z.input<typeof S>` | TypeScript type of schema input (before transforms) |
| `z.output<typeof S>` | TypeScript type of schema output (after transforms) |
| `schema.optional()` | Allow `undefined` |
| `schema.nullable()` | Allow `null` |
| `schema.default(v)` | Return `v` when input is `undefined` |
| `schema.catch(v)` | Return `v` on any parse failure |
| `schema.brand<"T">()` | Nominal typing (Opaque type) |

---

## 3. Discriminated Union for WS Messages

The primary pattern for routing WS messages. Zod looks up the discriminator field in O(1) and skips irrelevant branches — fast and produces precise errors.

```typescript
// packages/shared/src/schemas/ws-messages.ts

// --- Inbound (Frontend → Worker) ---
const JoinQueueSchema = z.object({
  type: z.literal("join_queue"),
  gameType: z.enum(["coin_flip", "dice", "higher_lower"]),
  tier: z.enum(["micro", "standard", "pro"]),
});

const LeaveQueueSchema = z.object({
  type: z.literal("leave_queue"),
});

const AuthSchema = z.object({
  type: z.literal("auth"),
  message: z.string(),
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/),
  address: AddressSchema,
});

const PingSchema = z.object({
  type: z.literal("ping"),
});

export const InboundMessageSchema = z.discriminatedUnion("type", [
  JoinQueueSchema,
  LeaveQueueSchema,
  AuthSchema,
  PingSchema,
]);

export type InboundMessage = z.infer<typeof InboundMessageSchema>;

// --- Outbound (Worker → Frontend) ---
export const OutboundMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("auth_ok"), address: AddressSchema }),
  z.object({ type: z.literal("matched"), duelId: Bytes32Schema, opponent: AddressSchema }),
  z.object({ type: z.literal("duel_result"), duelId: Bytes32Schema, winner: AddressSchema, prize: UsdcAmountSchema }),
  z.object({ type: z.literal("error"), code: z.string(), message: z.string() }),
  z.object({ type: z.literal("pong") }),
]);

export type OutboundMessage = z.infer<typeof OutboundMessageSchema>;
```

Routing in the worker:
```typescript
const result = InboundMessageSchema.safeParse(JSON.parse(rawMessage));
if (!result.success) { sendError(ws, result.error); return; }

switch (result.data.type) {
  case "join_queue":  handleJoinQueue(ws, result.data); break;
  case "auth":        handleAuth(ws, result.data); break;
  // TypeScript narrows type per branch
}
```

---

## 4. Blockchain Data Validation

```typescript
// packages/shared/src/schemas/blockchain.ts

// Ethereum/Ronin address (checksummed or lowercase)
export const AddressSchema = z.string()
  .regex(/^0x[0-9a-fA-F]{40}$/, "Invalid address");
export type Address = z.infer<typeof AddressSchema>;

// Bytes32 (duel ID, tx hash)
export const Bytes32Schema = z.string()
  .regex(/^0x[0-9a-fA-F]{64}$/, "Invalid bytes32");
export type Bytes32 = z.infer<typeof Bytes32Schema>;

// USDC amount as bigint — JSON always delivers strings for large ints
export const UsdcAmountSchema = z.string()
  .regex(/^\d+$/, "Invalid USDC amount")
  .transform((s) => BigInt(s));
export type UsdcAmount = z.infer<typeof UsdcAmountSchema>;  // bigint

// Chain ID
export const ChainIdSchema = z.union([z.literal(2020), z.literal(202601)]);
export type ChainId = z.infer<typeof ChainIdSchema>;

// Duel status enum
export const DuelStatusSchema = z.enum(["PENDING", "ACTIVE", "RESOLVED", "CANCELLED"]);
export type DuelStatus = z.infer<typeof DuelStatusSchema>;
```

**Why `.transform()` not `z.coerce.bigint()` for USDC**: `BigInt(undefined)` throws a `TypeError` (not a `ZodError`), breaking `safeParse`. Using `.transform()` gives you a proper `ZodError` and full `safeParse` safety.

---

## 5. Shared Schemas in packages/shared/

```
packages/shared/
  src/
    schemas/
      ws-messages.ts      # InboundMessageSchema, OutboundMessageSchema
      blockchain.ts       # Address, Bytes32, UsdcAmount, ChainId
      duel.ts             # DuelSchema, DuelResultSchema
    types/
      (re-export inferred types if needed separately)
  package.json
```

**Export rules:**
- Export schemas AND their inferred types from the same file
- Use `type` keyword for type-only exports
- NO barrel `index.ts` — import from source file directly

```typescript
// CORRECT: explicit source import
import { InboundMessageSchema } from "@cryptoduels/shared/src/schemas/ws-messages"
import type { InboundMessage } from "@cryptoduels/shared/src/schemas/ws-messages"

// WRONG: barrel import
import { InboundMessageSchema, InboundMessage } from "@cryptoduels/shared"
```

Both `apps/web` and `apps/worker` import the same schemas — single source of truth, no duplication.

---

## 6. safeParse vs parse

| Method | Throws? | Returns | When to use |
|--------|---------|---------|-------------|
| `.parse(data)` | Yes — `ZodError` | Typed data | Internal data you already trust |
| `.safeParse(data)` | No | `{ success, data } \| { success: false, error }` | Untrusted input (WS, HTTP, events) |
| `.parseAsync(data)` | Yes | `Promise<typed>` | When schema has async refinements |
| `.safeParseAsync(data)` | No | `Promise<result>` | Async + untrusted |

**Rule**: NEVER use `.parse()` on raw WS input — it throws and crashes the handler. Always use `.safeParse()` at system boundaries.

```typescript
// WRONG — throws on bad client input
const msg = InboundMessageSchema.parse(JSON.parse(raw));

// CORRECT — handles gracefully
const result = InboundMessageSchema.safeParse(JSON.parse(raw));
if (!result.success) { /* send error, return */ }
const msg = result.data; // typed
```

---

## 7. Error Formatting

Zod v4 error formatting methods:

| Method | Output | Best for |
|--------|--------|----------|
| `error.flatten()` | `{ formErrors: string[], fieldErrors: Record<string, string[]> }` | Flat schemas, form fields |
| `error.format()` | Nested object with `_errors` arrays | Nested schemas |
| `z.prettifyError(error)` | Human-readable multi-line string | Logging, debugging |
| `error.issues` | Raw `ZodIssue[]` | Custom processing |

**WS error response pattern:**
```typescript
function sendValidationError(ws: WebSocket, error: z.ZodError): void {
  const flat = error.flatten();
  const payload: OutboundMessage = {
    type: "error",
    code: "VALIDATION_ERROR",
    message: Object.entries(flat.fieldErrors)
      .map(([field, msgs]) => `${field}: ${msgs?.join(", ")}`)
      .join("; ") || flat.formErrors.join("; "),
  };
  ws.send(JSON.stringify(payload));
}
```

**Custom error messages inline** (Zod v4 — use `error` param, not `message`):
```typescript
z.string().min(1, { error: "Address required" })
z.enum(["coin_flip", "dice"], { error: (iss) => `Unknown game: ${iss.input}` })
```

---

## 8. Coercion Patterns

| Pattern | Code | Use when |
|---------|------|----------|
| Coerce number from string | `z.coerce.number()` | Form inputs, query params |
| Safe BigInt from string | `z.string().regex(/^\d+$/).transform(BigInt)` | USDC amounts from JSON |
| Safe BigInt (any input) | `z.any().transform(v => { try { return BigInt(v) } catch { return v } }).pipe(z.bigint())` | Unknown input type |
| Hex string to Buffer | `z.string().regex(/^0x[0-9a-fA-F]+$/).transform(s => Buffer.from(s.slice(2), "hex"))` | Blockchain data |
| String to enum | `z.preprocess(v => String(v).toLowerCase(), z.enum(["a","b"]))` | Case-insensitive enum |

**USDC amounts from JSON** — JSON cannot represent `bigint`. Amounts transit as decimal strings:
```typescript
// Wire format: { "amount": "1000000" }   (1 USDC = 1_000_000 micro)
// Schema transforms to bigint at boundary
export const UsdcAmountSchema = z
  .string()
  .regex(/^\d+$/, "Amount must be a non-negative integer string")
  .transform((s) => BigInt(s));
```

---

## 9. Schema Versioning

Strategy: **optional new fields with defaults** for minor changes; **discriminated union on version field** for breaking changes.

```typescript
// Minor backward-compatible addition (new field optional)
const DuelMessageV1 = z.object({
  type: z.literal("duel_result"),
  duelId: Bytes32Schema,
  winner: AddressSchema,
  // v2 adds prize — optional with default so old clients still parse
  prize: UsdcAmountSchema.optional().default("0"),
});

// Breaking change: version discriminator
const MessageEnvelope = z.discriminatedUnion("version", [
  z.object({ version: z.literal(1), payload: DuelMessageV1Schema }),
  z.object({ version: z.literal(2), payload: DuelMessageV2Schema }),
]);
```

**Unknown future fields** — use `z.looseObject()` (v4) instead of `.passthrough()`:
```typescript
// Allow new server fields to pass through without breaking old clients
const DuelSchema = z.looseObject({
  id: Bytes32Schema,
  status: DuelStatusSchema,
  entryAmount: UsdcAmountSchema,
});
```

**z.looseObject vs z.object** (v4):

| | `z.object` | `z.looseObject` | `z.strictObject` |
|-|-----------|-----------------|------------------|
| Unknown keys | Stripped | Passed through | Error |
| v3 equivalent | `.strip()` | `.passthrough()` | `.strict()` |

---

## 10. Runtime Type Narrowing Pipeline

Full flow from raw WS `Buffer` to typed domain object:

```typescript
// apps/worker/src/ws/messageHandler.ts
import { WebSocket } from "ws";
import { InboundMessageSchema } from "@cryptoduels/shared/src/schemas/ws-messages";

export function handleRawMessage(ws: WebSocket, raw: Buffer | string): void {
  // Step 1: Parse JSON — raw is unknown after this
  let json: unknown;
  try {
    json = JSON.parse(raw.toString());
  } catch {
    ws.send(JSON.stringify({ type: "error", code: "INVALID_JSON", message: "Malformed message" }));
    return;
  }

  // Step 2: Validate schema — narrows from unknown to InboundMessage
  const result = InboundMessageSchema.safeParse(json);
  if (!result.success) {
    sendValidationError(ws, result.error);
    return;
  }

  // Step 3: Route — TypeScript narrows per branch
  const msg = result.data; // type: InboundMessage
  switch (msg.type) {
    case "join_queue":  return handleJoinQueue(ws, msg);  // msg: { type, gameType, tier }
    case "leave_queue": return handleLeaveQueue(ws, msg);
    case "auth":        return handleAuth(ws, msg);       // msg: { type, message, signature, address }
    case "ping":        return handlePing(ws, msg);
  }
}
```

---

## 11. Validation in packages/shared/

Export schemas AND inferred types. Both worker and frontend import identically.

```typescript
// packages/shared/src/schemas/duel.ts

import { z } from "zod";
import { AddressSchema, Bytes32Schema, UsdcAmountSchema, DuelStatusSchema }
  from "./blockchain";

export const DuelSchema = z.object({
  id: Bytes32Schema,
  playerA: AddressSchema,
  playerB: AddressSchema,
  entryAmount: UsdcAmountSchema,
  status: DuelStatusSchema,
  createdAt: z.number().int().positive(),
});

export type Duel = z.infer<typeof DuelSchema>;
export type DuelInput = z.input<typeof DuelSchema>;  // entryAmount as string (before transform)

export const DuelResultSchema = DuelSchema.extend({
  winner: AddressSchema,
  prize: UsdcAmountSchema,
  resolvedAt: z.number().int().positive(),
});

export type DuelResult = z.infer<typeof DuelResultSchema>;
```

`z.input<>` vs `z.output<>` — critical for schemas with transforms:
- `z.input<typeof DuelSchema>` = `{ entryAmount: string, ... }` (wire format)
- `z.infer<typeof DuelSchema>` = `z.output<typeof DuelSchema>` = `{ entryAmount: bigint, ... }` (parsed)

---

## 12. Anti-Patterns

| Anti-Pattern | Problem | Fix |
|-------------|---------|-----|
| `.parse()` on raw WS input | Uncaught `ZodError` crashes handler | `.safeParse()` always |
| `any` / `unknown` passed into business logic | No type safety, runtime errors | Validate at boundary first |
| Validation inside domain services | Leaks validation concerns, hard to test | Validate at controller/handler layer |
| Duplicate schemas in `web/` and `worker/` | Drift over time, inconsistent rules | Single schema in `packages/shared/` |
| Barrel `index.ts` re-exporting all schemas | Forces full rebuild on any schema change | Direct file imports |
| `z.coerce.bigint()` on untrusted input | `BigInt(undefined)` throws `TypeError`, breaks `safeParse` | `.string().regex().transform(BigInt)` |
| `z.object()` where unknown keys should pass through | Silently strips new server fields | `z.looseObject()` for forward-compatible parsing |
| Hardcoding `message:` in Zod v4 | Deprecated — still works but will be removed | Use `error:` param |
| Validating outbound messages in tests only | Ships malformed messages to real clients | Always `.parse()` before `ws.send()` |
| Missing `z.input<>` type for schemas with transforms | Consumers pass wrong wire type | Export both `z.infer<>` and `z.input<>` |
| Schema defined inline in handler | Schema re-created every call, hard to share | Define at module level, export from `shared/` |

---

## 13. Reference Map

| Topic | Skill / Reference |
|-------|-------------------|
| WS protocol structure | `.claude/skills/ws-protocol` |
| USDC decimal handling | `.claude/skills/money-decimal-handling` |
| TypeScript advanced types | `.claude/skills/typescript-expert` |
| Full schema code examples | `references/schema-examples.md` |
| Zod v4 docs | https://zod.dev/v4 |
| Zod API reference | https://zod.dev/api |
| Error formatting | https://zod.dev/error-formatting |
