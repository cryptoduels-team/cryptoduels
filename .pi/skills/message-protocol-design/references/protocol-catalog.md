# Protocol Catalog — Full TypeScript Reference

> ⚠️ **LEGACY REFERENCE — `data` field, not `payload`**
>
> This catalog documents the original protocol envelope with a `data` field, `ts` timestamp, and `cid` correlation ID. The actual codebase has evolved to use `payload` (not `data`), no `ts` field, and `correlationId` (not `cid`). The canonical Zod schemas are in `packages/shared/src/schemas/ws-messages.ts` (shared) and `apps/worker/src/ws/schemas.ts` (worker).
>
> This catalog is preserved for reference only. When implementing new features, always use the Zod schemas as the source of truth.
>
> ---

Complete TypeScript types, factory functions, correlation manager, and message router for the CryptoDuels WebSocket protocol (legacy reference).

---

## Message Type Enum

```typescript
// packages/shared/src/ws/message-types.ts

export const MessageType = {
  // Inbound (Client → Server)
  AUTH: 'auth',
  JOIN_QUEUE: 'join_queue',
  LEAVE_QUEUE: 'leave_queue',
  PING: 'ping',

  // Outbound (Server → Client)
  AUTH_OK: 'auth_ok',
  AUTH_ERROR: 'auth_error',
  QUEUED: 'queued',
  QUEUE_LEFT: 'queue_left',
  MATCHED: 'matched',
  DUEL_CREATED: 'duel_created',
  DUEL_PENDING_VRF: 'duel_pending_vrf',
  DUEL_RESULT: 'duel_result',
  DUEL_CANCELLED: 'duel_cancelled',
  BALANCE_UPDATED: 'balance_updated',
  ERROR: 'error',
  PONG: 'pong',
} as const;

export type MessageType = (typeof MessageType)[keyof typeof MessageType];
```

---

## Domain Types

```typescript
// packages/shared/src/ws/domain.ts

export type GameType = 'coin_flip' | 'dice' | 'higher_lower';
export type Tier = '1' | '5' | '10' | '25' | '100'; // USDC entry amount

export interface CoinFlipOutcome {
  side: 'heads' | 'tails';
  playerChoice: 'heads' | 'tails';
}

export interface DiceOutcome {
  playerRoll: number;
  opponentRoll: number;
}

export interface HigherLowerOutcome {
  playerCard: number;   // 1-13
  opponentCard: number;
}

export type GameOutcome = CoinFlipOutcome | DiceOutcome | HigherLowerOutcome;
```

---

## Message Envelope & All Message Types

```typescript
// packages/shared/src/ws/messages.ts

import type { GameType, GameOutcome, Tier } from './domain';

export interface Envelope<T = unknown> {
  type: string;
  v: 1;
  ts: number;
  cid?: string;
  data: T;
}

// ─── Inbound ───────────────────────────────────────────────────────────────

export interface AuthMessage extends Envelope<{ token: string }> {
  type: 'auth';
}

export interface JoinQueueMessage extends Envelope<{
  gameType: GameType;
  tier: Tier;
}> {
  type: 'join_queue';
}

export interface LeaveQueueMessage extends Envelope<Record<never, never>> {
  type: 'leave_queue';
}

export interface PingMessage extends Envelope<Record<never, never>> {
  type: 'ping';
}

export type InboundMessage =
  | AuthMessage
  | JoinQueueMessage
  | LeaveQueueMessage
  | PingMessage;

// ─── Outbound ──────────────────────────────────────────────────────────────

export interface AuthOkMessage extends Envelope<{
  address: string;
  sessionId: string;
}> {
  type: 'auth_ok';
}

export interface AuthErrorMessage extends Envelope<{
  code: number;
  message: string;
}> {
  type: 'auth_error';
}

export interface QueuedMessage extends Envelope<{
  position: number;
  gameType: GameType;
  tier: Tier;
}> {
  type: 'queued';
}

export interface QueueLeftMessage extends Envelope<Record<never, never>> {
  type: 'queue_left';
}

export interface MatchedMessage extends Envelope<{
  duelId: string;
  opponent: string;      // checksummed address
  gameType: GameType;
  tier: Tier;
  entryAmount: string;   // raw USDC units as string
}> {
  type: 'matched';
}

export interface DuelCreatedMessage extends Envelope<{
  duelId: string;
  txHash: string;
}> {
  type: 'duel_created';
}

export interface DuelPendingVrfMessage extends Envelope<{
  duelId: string;
}> {
  type: 'duel_pending_vrf';
}

export interface DuelResultMessage extends Envelope<{
  duelId: string;
  winner: string;        // checksummed address
  loser: string;         // checksummed address
  prize: string;         // raw USDC units as string (what winner receives)
  fee: string;           // raw USDC units as string (protocol fee)
  seed: string;          // VRF seed hex string
  gameOutcome: GameOutcome;
}> {
  type: 'duel_result';
}

export interface DuelCancelledMessage extends Envelope<{
  duelId: string;
  reason: string;
}> {
  type: 'duel_cancelled';
}

export interface BalanceUpdatedMessage extends Envelope<{
  balance: string;       // raw USDC units as string
}> {
  type: 'balance_updated';
}

export interface ErrorMessage extends Envelope<{
  code: number;
  message: string;
  cid?: string;
}> {
  type: 'error';
}

export interface PongMessage extends Envelope<Record<never, never>> {
  type: 'pong';
}

export type OutboundMessage =
  | AuthOkMessage
  | AuthErrorMessage
  | QueuedMessage
  | QueueLeftMessage
  | MatchedMessage
  | DuelCreatedMessage
  | DuelPendingVrfMessage
  | DuelResultMessage
  | DuelCancelledMessage
  | BalanceUpdatedMessage
  | ErrorMessage
  | PongMessage;
```

---

## Zod Schemas — Inbound (Runtime Validation)

Inbound schemas live in `packages/shared` — shared between worker and tests. Outbound messages are always constructed via factory functions (type-checked at build time), so no runtime Zod validation is needed on the outbound path.

```typescript
// packages/shared/src/ws/schemas.ts
import { z } from 'zod';

// ─── Envelope base — fields present on every message ─────────────────────────
const EnvelopeBase = z.object({
  v:   z.literal(1),
  ts:  z.number().int().positive(),
  cid: z.uuid().optional(),
});

// ─── Inbound schemas ──────────────────────────────────────────────────────────
const AuthSchema = EnvelopeBase.extend({
  type: z.literal('auth'),
  data: z.object({ token: z.string().min(1).max(2048) }),
});

const JoinQueueSchema = EnvelopeBase.extend({
  type: z.literal('join_queue'),
  data: z.object({
    gameType: z.enum(['coin_flip', 'dice', 'higher_lower']),
    tier:     z.enum(['1', '5', '10', '25', '100']),
  }),
});

const LeaveQueueSchema = EnvelopeBase.extend({
  type: z.literal('leave_queue'),
  data: z.object({}),
});

const PingSchema = EnvelopeBase.extend({
  type: z.literal('ping'),
  data: z.object({}),
});

// ─── Discriminated union — O(1) routing via type literal ─────────────────────
export const InboundMessageSchema = z.discriminatedUnion('type', [
  AuthSchema,
  JoinQueueSchema,
  LeaveQueueSchema,
  PingSchema,
]);

export type InboundMessage = z.infer<typeof InboundMessageSchema>;

// ─── Brand types for domain boundaries ───────────────────────────────────────
export const DuelIdSchema  = z.string().regex(/^0x[0-9a-f]{64}$/i).brand<'DuelId'>();
export const AddressSchema = z.string().regex(/^0x[0-9a-fA-F]{40}$/).brand<'Address'>();

export type DuelId  = z.infer<typeof DuelIdSchema>;
export type Address = z.infer<typeof AddressSchema>;
```

> Import pattern (no barrel): `import { InboundMessageSchema } from '@cryptoduels/shared/ws/schemas'`

---

## Message Factory Functions (Worker)

```typescript
// apps/worker/src/ws/message-factory.ts

import type {
  AuthOkMessage, AuthErrorMessage, QueuedMessage, QueueLeftMessage,
  MatchedMessage, DuelCreatedMessage, DuelPendingVrfMessage,
  DuelResultMessage, DuelCancelledMessage, BalanceUpdatedMessage,
  ErrorMessage, PongMessage,
} from '@cryptoduels/shared/ws/messages';
import type { GameType, GameOutcome, Tier } from '@cryptoduels/shared/ws/domain';

function base(type: string, cid?: string) {
  return { type, v: 1 as const, ts: Date.now(), ...(cid ? { cid } : {}) };
}

export function createAuthOkMessage(
  address: string,
  sessionId: string,
  cid?: string,
): AuthOkMessage {
  return { ...base('auth_ok', cid), data: { address, sessionId } };
}

export function createAuthErrorMessage(
  code: number,
  message: string,
  cid?: string,
): AuthErrorMessage {
  return { ...base('auth_error', cid), data: { code, message } };
}

export function createQueuedMessage(
  position: number,
  gameType: GameType,
  tier: Tier,
  cid?: string,
): QueuedMessage {
  return { ...base('queued', cid), data: { position, gameType, tier } };
}

export function createQueueLeftMessage(cid?: string): QueueLeftMessage {
  return { ...base('queue_left', cid), data: {} };
}

export function createMatchedMessage(
  duelId: string,
  opponent: string,
  gameType: GameType,
  tier: Tier,
  entryAmount: bigint,
): MatchedMessage {
  return {
    ...base('matched'),
    data: {
      duelId,
      opponent,
      gameType,
      tier,
      entryAmount: entryAmount.toString(),
    },
  };
}

export function createDuelCreatedMessage(
  duelId: string,
  txHash: string,
): DuelCreatedMessage {
  return { ...base('duel_created'), data: { duelId, txHash } };
}

export function createDuelPendingVrfMessage(duelId: string): DuelPendingVrfMessage {
  return { ...base('duel_pending_vrf'), data: { duelId } };
}

export function createDuelResultMessage(
  duelId: string,
  winner: string,
  loser: string,
  prize: bigint,
  fee: bigint,
  seed: string,
  gameOutcome: GameOutcome,
): DuelResultMessage {
  return {
    ...base('duel_result'),
    data: {
      duelId,
      winner,
      loser,
      prize: prize.toString(),
      fee: fee.toString(),
      seed,
      gameOutcome,
    },
  };
}

export function createDuelCancelledMessage(
  duelId: string,
  reason: string,
): DuelCancelledMessage {
  return { ...base('duel_cancelled'), data: { duelId, reason } };
}

export function createBalanceUpdatedMessage(balance: bigint): BalanceUpdatedMessage {
  return { ...base('balance_updated'), data: { balance: balance.toString() } };
}

export function createErrorMessage(
  code: number,
  message: string,
  cid?: string,
): ErrorMessage {
  return { ...base('error'), data: { code, message, ...(cid ? { cid } : {}) } };
}

export function createPongMessage(cid?: string): PongMessage {
  return { ...base('pong', cid), data: {} };
}

/** Safe JSON serializer — converts BigInt to string automatically. */
export function serialize(msg: OutboundMessage | unknown): string {
  return JSON.stringify(msg, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
}
```

---

## Correlation Manager (Client-Side)

```typescript
// apps/web/src/ws/correlation-manager.ts

import { v4 as uuidv4 } from 'uuid';
import type { InboundMessage, OutboundMessage } from '@cryptoduels/shared/ws/messages';

const REQUEST_TIMEOUT_MS = 10_000;

interface PendingRequest {
  resolve: (msg: OutboundMessage) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class CorrelationManager {
  private pending = new Map<string, PendingRequest>();

  /** Attach a new correlationId and register a pending promise. */
  register<T extends OutboundMessage>(
    msg: InboundMessage,
    send: (raw: string) => void,
  ): Promise<T> {
    const cid = uuidv4();
    (msg as { cid?: string }).cid = cid;

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(cid);
        reject(new Error(`WS request timeout (cid=${cid}, type=${msg.type})`));
      }, REQUEST_TIMEOUT_MS);

      this.pending.set(cid, {
        resolve: resolve as (msg: OutboundMessage) => void,
        reject,
        timer,
      });

      send(JSON.stringify(msg));
    });
  }

  /** Call this on every inbound message. Returns true if the message was consumed. */
  resolve(msg: OutboundMessage): boolean {
    const cid = msg.cid;
    if (!cid) return false;

    const pending = this.pending.get(cid);
    if (!pending) return false;

    clearTimeout(pending.timer);
    this.pending.delete(cid);

    if (msg.type === 'error') {
      pending.reject(new Error((msg.data as { message: string }).message));
    } else {
      pending.resolve(msg);
    }

    return true;
  }

  /** Cancel all pending requests (e.g., on disconnect). */
  cancelAll(reason = 'Connection closed'): void {
    for (const [cid, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(new Error(reason));
      this.pending.delete(cid);
    }
  }
}
```

---

## Client-Side Message Router

```typescript
// apps/web/src/ws/message-router.ts

import type { OutboundMessage } from '@cryptoduels/shared/ws/messages';
import type { CorrelationManager } from './correlation-manager';

type Handler<T extends OutboundMessage> = (msg: T) => void;
type HandlerMap = Partial<{
  [K in OutboundMessage['type']]: Handler<Extract<OutboundMessage, { type: K }>>;
}>;

export function createMessageRouter(
  correlationManager: CorrelationManager,
  handlers: HandlerMap,
) {
  return function route(raw: string): void {
    let msg: OutboundMessage;

    try {
      msg = JSON.parse(raw) as OutboundMessage;
    } catch {
      console.error('[WS] Invalid JSON frame — ignoring');
      return;
    }

    // Validate minimum envelope fields
    if (!msg.type || typeof msg.v !== 'number') {
      console.warn('[WS] Malformed envelope — missing type or v', msg);
      return;
    }

    // Let correlation manager consume request/response pairs first
    if (correlationManager.resolve(msg)) return;

    // Dispatch to event handler
    const handler = handlers[msg.type as OutboundMessage['type']];
    if (handler) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (handler as Handler<any>)(msg);
    } else {
      // Unknown type — ignore silently (forward compatibility)
      console.debug(`[WS] No handler for type="${msg.type}" — ignoring`);
    }
  };
}
```

---

## Usage Example — Frontend Auth Flow

```typescript
// apps/web/src/auth/use-ws-auth.ts (excerpt)

const corr = new CorrelationManager();
const router = createMessageRouter(corr, {
  matched: (msg) => dispatch(setMatched(msg.data)),
  duel_result: (msg) => dispatch(setDuelResult(msg.data)),
  balance_updated: (msg) => dispatch(setBalance(msg.data.balance)),
  duel_cancelled: (msg) => dispatch(setDuelCancelled(msg.data)),
});

ws.onmessage = (event) => router(event.data as string);

// Request/response auth
async function authenticate(token: string) {
  const response = await corr.register<AuthOkMessage>(
    { type: 'auth', v: 1, ts: Date.now(), data: { token } },
    (raw) => ws.send(raw),
  );
  return response.data; // { address, sessionId }
}

// Request/response join queue
async function joinQueue(gameType: GameType, tier: Tier) {
  const response = await corr.register<QueuedMessage>(
    { type: 'join_queue', v: 1, ts: Date.now(), data: { gameType, tier } },
    (raw) => ws.send(raw),
  );
  return response.data; // { position, gameType, tier }
}
```

---

## Error Codes Reference

```typescript
// packages/shared/src/ws/error-codes.ts

export const WsErrorCode = {
  AUTH_FAILED: 4001,
  FORBIDDEN: 4003,
  NOT_FOUND: 4004,
  HEARTBEAT_TIMEOUT: 4008,
  INVALID_MESSAGE: 4010,
  RATE_LIMITED: 4011,
  ALREADY_IN_QUEUE: 4020,
  ALREADY_IN_DUEL: 4021,
  NOT_IN_QUEUE: 4022,
  INTERNAL_ERROR: 5000,
  RPC_UNAVAILABLE: 5001,
} as const;

export type WsErrorCode = (typeof WsErrorCode)[keyof typeof WsErrorCode];
```
