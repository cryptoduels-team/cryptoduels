# Protocol Runtime — Correlation Manager, Router, Error Codes & Zod 4 Patterns

Runtime implementation for the CryptoDuels WebSocket protocol: client-side correlation manager, message router, usage examples, error codes reference, and Zod 4 patterns (codecs, brand types, error API migration).

> Para tipos TypeScript, interfaces de mensajes y factory functions, ver `protocol-catalog.md`.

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

---

## Zod 4 Updates (2026-05-29)

### Zod 4 — Composable `discriminatedUnion`

Zod 4 expande `z.discriminatedUnion` en dos dimensiones relevantes para el protocolo:

**1. Discriminated unions anidadas (composable):**
```typescript
// Zod 4 — un discriminatedUnion puede ser miembro de otro
const InboundError = z.discriminatedUnion('code', [
  EnvelopeBase.extend({ type: z.literal('error'), data: z.object({ code: z.literal(4001), message: z.string() }) }),
  EnvelopeBase.extend({ type: z.literal('error'), data: z.object({ code: z.literal(4010), message: z.string() }) }),
]);

const InboundMessageSchema = z.discriminatedUnion('type', [
  AuthSchema,
  JoinQueueSchema,
  LeaveQueueSchema,
  PingSchema,
  InboundError, // ← discriminatedUnion como miembro
]);
```
> En CryptoDuels este patrón aplica si los errores inbound algún día se ramifican por código. Por ahora el `InboundMessageSchema` no incluye errores; documentado para cuando escale.

**2. `.encode()` con discriminador que usa codec:**
Si el discriminador de un `discriminatedUnion` es un campo que pasa por un `z.codec()`, la llamada `.encode()` ahora funciona correctamente. Esto es relevante en schemas de salida que combinan `UsdcAmountCodec` con un `discriminatedUnion` (e.g., un mensaje unificado de resultado).

**3. Discriminador acepta `z.union` y `z.pipe`:**
```typescript
// Nuevo en Zod 4 — discriminador puede ser una unión de literales
z.object({ type: z.union([z.literal('duel_result'), z.literal('duel_result_v2')]) })
// Útil para la ventana de migración v1→v2 sin duplicar la definición del handler
```

---

### Exhaustiveness Checking en el Worker Dispatcher

El router del CLIENTE ignora tipos desconocidos a propósito (forward-compat). El dispatcher del WORKER, sin embargo, opera sobre un conjunto CERRADO de mensajes inbound — todo lo que no pase el `discriminatedUnion` ya fue rechazado en el boundary. Por eso se puede (y debe) aplicar exhaustiveness con `never`:

```typescript
// apps/worker/src/ws/dispatcher.ts
import type { InboundMessage } from '@cryptoduels/shared/ws/messages';

function assertNever(x: never): never {
  throw new Error(`Unhandled inbound message type: ${(x as { type: string }).type}`);
}

export function dispatch(msg: InboundMessage): void {
  switch (msg.type) {
    case 'auth':        return handleAuth(msg);
    case 'join_queue':  return handleJoinQueue(msg);
    case 'leave_queue': return handleLeaveQueue(msg);
    case 'ping':        return handlePing(msg);
    default:            return assertNever(msg); // TypeScript error si falta un case
  }
}
```

> `assertNever` convierte un olvido de compile-time en un error de runtime explícito — útil al añadir un nuevo `type` al `InboundMessageSchema`: el compilador señala el `default` hasta que se añada el `case` correspondiente. NO aplicar en el router del cliente (forward-compat exige `console.debug` + ignore, ver `message-router.ts`).

---

### Zod 4.1 Codecs — BigInt Serialization

Zod 4.1 introduce `z.codec()` como alternativa declarativa al replacer manual `JSON.stringify(..., bigintReplacer)`. Es bidireccional y type-safe.

```typescript
// packages/shared/src/ws/codecs.ts
import { z } from 'zod';

/** USDC raw units: bigint en lógica, string en wire. */
export const UsdcAmountCodec = z.codec(z.string(), z.bigint(), {
  decode: (str) => BigInt(str),   // string → bigint (parse from wire)
  encode: (val) => val.toString(), // bigint → string (serialize to wire)
});

export type UsdcAmount = z.infer<typeof UsdcAmountCodec>; // bigint
```

Uso en schemas de salida (outbound validation/serialization):
```typescript
const MatchedDataSchema = z.object({
  duelId:      z.string(),
  opponent:    AddressSchema,
  gameType:    z.enum(['coin_flip', 'dice', 'higher_lower']),
  tier:        z.enum(['1', '5', '10', '25', '100']),
  entryAmount: UsdcAmountCodec, // bigint ↔ string transparente
});

// encode para serializar al wire (bigint → string)
const wire = MatchedDataSchema.encode({ ..., entryAmount: 10_000_000n });
// decode para deserializar (string → bigint)
const parsed = MatchedDataSchema.decode(wireData);
```

> **Cuándo usar `z.codec()` vs replacer manual:** Para schemas nuevos, `z.codec()` es más idiomático y composable. El replacer manual en `serialize()` sigue siendo válido como capa de seguridad de último recurso ante BigInt escapado.

---

### Gotcha — `z.coerce.bigint()` lanza TypeError, no ZodError

`z.coerce.bigint()` llama `BigInt(input)` directamente. Si el input es inválido, JavaScript lanza `TypeError` nativo antes de que Zod pueda capturarlo — **incluso dentro de `safeParse`**.

```typescript
// MALO — rompe el contrato de safeParse
z.coerce.bigint().safeParse(undefined); // throws TypeError, no ZodError

// BUENO — workaround explícito
const SafeBigIntSchema = z
  .any()
  .transform((v) => {
    try { return BigInt(v); }
    catch { return v; }          // devuelve el valor original para que bigint() lo rechace
  })
  .pipe(z.bigint());

// O usa z.codec() si tienes Zod 4.1+ (ver sección anterior)
```

> NUNCA uses `z.coerce.bigint()` en el boundary de validación WS — el `safeParse` del adapter puede lanzar excepción no capturada. Usa `SafeBigIntSchema` o `z.codec()`.

---

### Error API — Migración v3 → v4

| API Zod 3 | Reemplazo Zod 4 | Notas |
|-----------|-----------------|-------|
| `err.format()` | `z.treeifyError(err)` | Devuelve árbol anidado que espeja el schema |
| `err.flatten()` | `z.flattenError(err)` | Para schemas planos: `{ formErrors, fieldErrors }` |
| `err.errors` | `err.issues` | `.errors` eliminado en v4 |
| *(nuevo)* | `z.prettifyError(err)` | String multi-línea legible para logs |
| Múltiples params de error | `error: ...` unificado | Un único parámetro, más limpio |

> **Impacto en CryptoDuels:** El error envelope `{ code, message }` no usa Zod directamente para formatear mensajes al cliente. Pero si se loguean `ZodError`s en el worker, actualizar de `err.format()` a `z.treeifyError(err)` o `z.prettifyError(err)` para Sentry/structured logs.

Paths anidados en `discriminatedUnion` ahora se preservan correctamente en `z.treeifyError()` (fix en 4.x).

---

### Brand Types — Cambios en Zod 4

El tipo inferido de un branded schema ya NO usa una clase `ZodBranded` separada. Ahora el brand se aplica directamente como intersección:

```typescript
// Zod 3: ZodBranded<ZodString, "DuelId">
// Zod 4: ZodString con tipo inferido = string & z.$brand<"DuelId">

export const DuelIdSchema  = z.string().regex(/^0x[0-9a-f]{64}$/i).brand<'DuelId'>();
export const AddressSchema = z.string().regex(/^0x[0-9a-fA-F]{40}$/).brand<'Address'>();

export type DuelId  = z.infer<typeof DuelIdSchema>;  // string & z.$brand<"DuelId">
export type Address = z.infer<typeof AddressSchema>; // string & z.$brand<"Address">
```

Zod 4.2+ añade segundo generic a `.brand()` para especificar dirección: `"out"` (default), `"in"`, o `"inout"`. En CryptoDuels usar el default `"out"` — los brands son para salida de parse, no para input.

> **Nota de rendimiento:** Zod 4 reduce las instanciaciones de TypeScript de >25.000 a ~175 en schemas equivalentes. Bundle ~57% menor. No requiere cambios de código — solo asegurarse de importar de `'zod'` (no de `'zod/v4'` directamente, que tiene un bug conocido con `ZodError.toString()`).
