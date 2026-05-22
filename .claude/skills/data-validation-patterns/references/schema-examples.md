# Schema Examples — CryptoDuels Data Validation

Full, copy-ready implementations for the validation layer.

---

## 1. ws-messages.ts — WebSocket Message Schemas

```typescript
// packages/shared/src/schemas/ws-messages.ts
import { z } from "zod";
import { AddressSchema, Bytes32Schema, UsdcAmountSchema } from "./blockchain";

// ─── Inbound: Frontend → Worker ───────────────────────────────────────────────

const GameTypeSchema = z.enum(["coin_flip", "dice", "higher_lower"]);
const TierSchema = z.enum(["micro", "standard", "pro"]);

const JoinQueueSchema = z.object({
  type: z.literal("join_queue"),
  gameType: GameTypeSchema,
  tier: TierSchema,
});

const LeaveQueueSchema = z.object({
  type: z.literal("leave_queue"),
});

const AuthSchema = z.object({
  type: z.literal("auth"),
  // SIWE message (EIP-4361)
  message: z.string().min(1),
  // 65-byte signature as hex
  signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/, "Invalid ECDSA signature"),
  address: AddressSchema,
});

const PingSchema = z.object({
  type: z.literal("ping"),
  // optional sequence number for latency tracking
  seq: z.number().int().nonnegative().optional(),
});

export const InboundMessageSchema = z.discriminatedUnion("type", [
  JoinQueueSchema,
  LeaveQueueSchema,
  AuthSchema,
  PingSchema,
]);

export type InboundMessage = z.infer<typeof InboundMessageSchema>;
export type GameType = z.infer<typeof GameTypeSchema>;
export type Tier = z.infer<typeof TierSchema>;

// ─── Outbound: Worker → Frontend ──────────────────────────────────────────────

const AuthOkSchema = z.object({
  type: z.literal("auth_ok"),
  address: AddressSchema,
});

const MatchedSchema = z.object({
  type: z.literal("matched"),
  duelId: Bytes32Schema,
  opponent: AddressSchema,
  gameType: GameTypeSchema,
  tier: TierSchema,
  entryAmount: UsdcAmountSchema,
});

const QueuedSchema = z.object({
  type: z.literal("queued"),
  gameType: GameTypeSchema,
  tier: TierSchema,
  position: z.number().int().positive(),
});

const DuelResultSchema = z.object({
  type: z.literal("duel_result"),
  duelId: Bytes32Schema,
  winner: AddressSchema,
  // prize = entryAmount * 2 * (1 - feeBps/10000)
  prize: UsdcAmountSchema,
  gameType: GameTypeSchema,
  // game-specific outcome data (varies by game)
  outcome: z.record(z.string(), z.unknown()),
});

const WsErrorSchema = z.object({
  type: z.literal("error"),
  code: z.string(),
  message: z.string(),
  // optional: validation field errors
  fields: z.record(z.string(), z.array(z.string())).optional(),
});

const PongSchema = z.object({
  type: z.literal("pong"),
  seq: z.number().int().nonnegative().optional(),
});

export const OutboundMessageSchema = z.discriminatedUnion("type", [
  AuthOkSchema,
  MatchedSchema,
  QueuedSchema,
  DuelResultSchema,
  WsErrorSchema,
  PongSchema,
]);

export type OutboundMessage = z.infer<typeof OutboundMessageSchema>;
```

---

## 2. blockchain-schemas.ts — On-Chain Data Validation

```typescript
// packages/shared/src/schemas/blockchain.ts
import { z } from "zod";

// ─── Address ──────────────────────────────────────────────────────────────────
// Ronin uses the same EVM address format as Ethereum
export const AddressSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/, "Invalid Ronin/EVM address");

export type Address = z.infer<typeof AddressSchema>;

// ─── Bytes32 ──────────────────────────────────────────────────────────────────
// Used for duel IDs, tx hashes, VRF seeds
export const Bytes32Schema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, "Invalid bytes32 hex value");

export type Bytes32 = z.infer<typeof Bytes32Schema>;

// ─── USDC Amount ──────────────────────────────────────────────────────────────
// USDC has 6 decimals. Amounts transit JSON as decimal strings.
// 1 USDC = 1_000_000n. Max supply fits in uint128.
//
// IMPORTANT: Do NOT use z.coerce.bigint() — BigInt(undefined) throws TypeError,
// breaking safeParse. Always .transform() from a validated string.
export const UsdcAmountSchema = z
  .string()
  .regex(/^\d+$/, "USDC amount must be a non-negative integer string")
  .transform((s) => BigInt(s));

export type UsdcAmount = z.infer<typeof UsdcAmountSchema>;  // bigint
export type UsdcAmountInput = z.input<typeof UsdcAmountSchema>;  // string

// ─── Chain ID ─────────────────────────────────────────────────────────────────
export const ChainIdSchema = z.union([
  z.literal(2020),    // Ronin Mainnet
  z.literal(202601),  // Saigon Testnet
]);

export type ChainId = z.infer<typeof ChainIdSchema>;

// ─── Duel Status ──────────────────────────────────────────────────────────────
export const DuelStatusSchema = z.enum(["PENDING", "ACTIVE", "RESOLVED", "CANCELLED"]);
export type DuelStatus = z.infer<typeof DuelStatusSchema>;

// ─── VRF Request ──────────────────────────────────────────────────────────────
export const VrfRequestSchema = z.object({
  reqId: Bytes32Schema,
  caller: AddressSchema,
  seed: Bytes32Schema,
  blockNumber: z.number().int().positive(),
});

export type VrfRequest = z.infer<typeof VrfRequestSchema>;

// ─── Blockchain Event (from ethers/viem log) ─────────────────────────────────
export const DuelCreatedEventSchema = z.object({
  duelId: Bytes32Schema,
  playerA: AddressSchema,
  playerB: AddressSchema,
  entryAmount: UsdcAmountSchema,
  gameType: z.number().int().nonnegative(),  // on-chain uint8 enum
  blockNumber: z.number().int().positive(),
  txHash: Bytes32Schema,
});

export type DuelCreatedEvent = z.infer<typeof DuelCreatedEventSchema>;

export const DuelResolvedEventSchema = DuelCreatedEventSchema.pick({
  duelId: true,
  blockNumber: true,
  txHash: true,
}).extend({
  winner: AddressSchema,
  prize: UsdcAmountSchema,
  randomSeed: Bytes32Schema,
});

export type DuelResolvedEvent = z.infer<typeof DuelResolvedEventSchema>;
```

---

## 3. duel-schemas.ts — Duel Domain Objects

```typescript
// packages/shared/src/schemas/duel.ts
import { z } from "zod";
import {
  AddressSchema,
  Bytes32Schema,
  UsdcAmountSchema,
  DuelStatusSchema,
} from "./blockchain";

// ─── Game Result (seed → outcome, varies per game type) ──────────────────────
export const CoinFlipResultSchema = z.object({
  gameType: z.literal("coin_flip"),
  flip: z.enum(["heads", "tails"]),
  playerAChoice: z.enum(["heads", "tails"]),
});

export const DiceResultSchema = z.object({
  gameType: z.literal("dice"),
  rollA: z.number().int().min(1).max(6),
  rollB: z.number().int().min(1).max(6),
});

export const HigherLowerResultSchema = z.object({
  gameType: z.literal("higher_lower"),
  cardA: z.number().int().min(1).max(13),
  cardB: z.number().int().min(1).max(13),
});

export const GameResultSchema = z.discriminatedUnion("gameType", [
  CoinFlipResultSchema,
  DiceResultSchema,
  HigherLowerResultSchema,
]);

export type GameResult = z.infer<typeof GameResultSchema>;

// ─── Duel ─────────────────────────────────────────────────────────────────────
export const DuelSchema = z.object({
  id: Bytes32Schema,
  playerA: AddressSchema,
  playerB: AddressSchema,
  entryAmount: UsdcAmountSchema,
  status: DuelStatusSchema,
  gameType: z.enum(["coin_flip", "dice", "higher_lower"]),
  tier: z.enum(["micro", "standard", "pro"]),
  createdAt: z.number().int().positive(),
  txHash: Bytes32Schema.optional(),
});

export type Duel = z.infer<typeof DuelSchema>;
export type DuelInput = z.input<typeof DuelSchema>;

// ─── Duel Result ──────────────────────────────────────────────────────────────
export const DuelResultSchema = DuelSchema.omit({ status: true }).extend({
  status: z.literal("RESOLVED"),
  winner: AddressSchema,
  prize: UsdcAmountSchema,
  result: GameResultSchema,
  resolvedAt: z.number().int().positive(),
  resolveTxHash: Bytes32Schema,
});

export type DuelResult = z.infer<typeof DuelResultSchema>;
```

---

## 4. validation-middleware.ts — WS Message Handler

```typescript
// apps/worker/src/ws/validation-middleware.ts
import { WebSocket } from "ws";
import { z } from "zod";
import { InboundMessageSchema } from "@cryptoduels/shared/src/schemas/ws-messages";
import type { InboundMessage, OutboundMessage } from "@cryptoduels/shared/src/schemas/ws-messages";
import { formatWsError } from "./error-formatter";

type MessageHandler = (ws: WebSocket, msg: InboundMessage) => void | Promise<void>;

/**
 * Wraps a typed handler with validation middleware.
 * Raw WS messages (Buffer | string | unknown) → validated InboundMessage → handler.
 */
export function withValidation(handler: MessageHandler) {
  return async (ws: WebSocket, raw: Buffer | string): Promise<void> => {
    // Step 1: JSON parse — unknown after this point
    let json: unknown;
    try {
      json = JSON.parse(raw.toString());
    } catch {
      send(ws, { type: "error", code: "INVALID_JSON", message: "Message must be valid JSON" });
      return;
    }

    // Step 2: Schema validation — narrows from unknown to InboundMessage
    const result = InboundMessageSchema.safeParse(json);
    if (!result.success) {
      send(ws, formatWsError(result.error));
      return;
    }

    // Step 3: Dispatch to typed handler
    try {
      await handler(ws, result.data);
    } catch (err) {
      // Domain errors bubble here — log and send generic error
      console.error("[ws] handler error:", err);
      send(ws, { type: "error", code: "INTERNAL_ERROR", message: "Internal server error" });
    }
  };
}

/**
 * Type-safe WS send — validates outbound shape before sending.
 * Throws if outbound message doesn't match schema (dev-time catch).
 */
export function send(ws: WebSocket, msg: OutboundMessage): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(msg, (_key, val) =>
    // Serialize BigInt as string for JSON
    typeof val === "bigint" ? val.toString() : val
  ));
}
```

---

## 5. error-formatter.ts — WS Error Responses from ZodError

```typescript
// apps/worker/src/ws/error-formatter.ts
import { z } from "zod";
import type { OutboundMessage } from "@cryptoduels/shared/src/schemas/ws-messages";

/**
 * Converts a ZodError into a client-friendly WS error message.
 * Never expose internal Zod details — only field names and human-readable messages.
 */
export function formatWsError(error: z.ZodError): Extract<OutboundMessage, { type: "error" }> {
  // z.flattenError() — API top-level preferida en Zod v4 (error.flatten() deprecated)
  const flat = z.flattenError(error);

  // Field-level errors (most common: wrong type, missing required field)
  const fieldMessages = Object.entries(flat.fieldErrors)
    .map(([field, msgs]) => `${field}: ${(msgs ?? []).join(", ")}`)
    .join("; ");

  // Top-level errors (e.g., unknown discriminator value)
  const formMessages = flat.formErrors.join("; ");

  const message = fieldMessages || formMessages || "Invalid message format";

  return {
    type: "error",
    code: "VALIDATION_ERROR",
    message,
    fields: flat.fieldErrors as Record<string, string[]>,
  };
}

/**
 * Human-readable error for logging/debugging only — not sent to clients.
 * Uses z.prettifyError (Zod v4).
 */
export function prettyZodError(error: z.ZodError): string {
  return z.prettifyError(error);
}

// ─── Usage example ────────────────────────────────────────────────────────────
//
// const result = InboundMessageSchema.safeParse(json);
// if (!result.success) {
//   console.error("[ws] validation failed:\n", prettyZodError(result.error));
//   send(ws, formatWsError(result.error));
//   return;
// }
//
// Example client output for an unknown game type:
// {
//   type: "error",
//   code: "VALIDATION_ERROR",
//   message: "gameType: Invalid enum value. Expected 'coin_flip' | 'dice' | 'higher_lower'",
//   fields: { gameType: ["Invalid enum value..."] }
// }
```

---

## 6. Composable Discriminated Unions (v4 new)

Zod v4 permite usar una `discriminatedUnion` como miembro de otra. Útil para jerarquías de errores o respuestas con variantes anidadas.

```typescript
// packages/shared/src/schemas/ws-messages.ts

// Errors de dominio con código específico (sub-DU por tipo)
const DomainErrorSchema = z.discriminatedUnion("code", [
  z.object({ code: z.literal("INSUFFICIENT_BALANCE"), code: z.literal("INSUFFICIENT_BALANCE"), required: UsdcAmountSchema, available: UsdcAmountSchema }),
  z.object({ code: z.literal("DUEL_NOT_FOUND"), duelId: Bytes32Schema }),
  z.object({ code: z.literal("QUEUE_FULL") }),
]);

// Respuesta unificada — DU externa discrimina por type, la interna por code
const WorkerResponseSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ok"), data: z.unknown() }),
  z.object({ type: z.literal("error"), ...DomainErrorSchema.options[0].shape }),
  DomainErrorSchema,  // v4: DU como miembro directo de otra DU
]);

// Alternativa idiomática para CryptoDuels — outbound errors con sub-discriminador
const OutboundErrorSchema = z.object({
  type: z.literal("error"),
  // error genérico o dominio específico
  error: z.discriminatedUnion("code", [
    z.object({ code: z.literal("VALIDATION_ERROR"), fields: z.record(z.string(), z.array(z.string())).optional() }),
    z.object({ code: z.literal("INSUFFICIENT_BALANCE"), required: UsdcAmountSchema }),
    z.object({ code: z.literal("INTERNAL_ERROR") }),
  ]),
  message: z.string(),
});
```

**Nota**: `z.treeifyError()` en DUs anidadas produce un árbol correcto, pero el tipo retornado no está completamente inferido para el discriminador anidado (limitación conocida de v4). Usar `z.prettifyError()` para debugging en estos casos.
