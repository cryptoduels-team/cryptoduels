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
verified: 2026-12-01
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

> Verificado: 2026-12-01. **Zod 4.6.7 stable**, publicado 2026-10-12 (chore-only, sin cambios de API sobre 4.6.6) — pins del repo (verificado en package.json + lockfile): `apps/web` exacto en `4.6.7`; `apps/worker` y `packages/shared` en `^4.6.7`; floor global `zod: >=4.6.6` en `pnpm-workspace.yaml` (GHSA-mrhx-c7xc-m3w5 / CVE-2023-54404, High, publicado 2026-10-01: memory exhaustion en colecciones sobredimensionadas — 4.6.6 comprueba los bounds de array/set/map **antes** de parsear elementos, sin backport a 3.x). Fuentes: https://github.com/colinhacks/zod/releases · https://github.com/colinhacks/zod/releases/tag/v4.6.6 · https://github.com/advisories?query=colinhacks+zod. Sin Zod 5 anunciado — proyecto activo en linea v4. **Deltas Q5 (v4.6.x, release 4.6.0 el 2026-09-09)**: `.validate()`/`.validateAsync()` boolean-only, hasta 35x más rápido que `.safeParse().success` en schemas compilados — para guards internos, NO reemplaza `safeParse` en fronteras (https://github.com/colinhacks/zod/pull/6547, blog https://zod.dev/blog/zod-4-6); `z.validate(schema, data)` standalone (https://zod.dev/blog/zod-4-6); `z.withParser()` para CSP estricta sin `new Function` — **crucial para `apps/web`** si CSP bloquea `z.compile()`/`new Function` (https://github.com/colinhacks/zod/pull/6575); `z.currencyCode()` ISO 4217 (https://github.com/colinhacks/zod/pull/6595); `z.iban()` (https://github.com/colinhacks/zod/pull/6571); `z.base64()` lineal time O(n), no exponencial (https://github.com/colinhacks/zod/pull/6534); `z.base64()` rechaza whitespace — cierre `atob()` bypass (https://github.com/colinhacks/zod/pull/5888); error maps **lazy en todo `result.error`** (no solo `.validate()`) — **breaking 4.6.0**: se construyen al primer read de `result.error`, no al fallar el parse; side effects en error maps NO corren si nada lee el error, y un `z.config()` swap entre parse y read aplica la config nueva (https://github.com/colinhacks/zod/pull/6519, https://zod.dev/blog/zod-4-6); `z.email()` regex simplificado, cambia `z.regexes.email` (https://github.com/colinhacks/zod/pull/6573); numeric enum `.options` sin reverse mapping (https://github.com/colinhacks/zod/pull/6542); `fromJSONSchema()` +6 keywords (https://github.com/colinhacks/zod/pull/6535); fix de memory retention en schemas recursivos — 2.2 MB vs 10.1 MB (https://github.com/colinhacks/zod/pull/6572); `@zod/mini` standalone (https://github.com/colinhacks/zod/pull/6491). `.properties()` standalone **revertido a check-only** en 4.6.3 (https://github.com/colinhacks/zod/pull/6594). Ver skill `zod-4` para breaking changes v3→v4 y feature docs completos. **Deltas Q4 ya aplicados**: `z.undefined()` hace property required (clausula key debe existir), `.merge()` throws cuando receiver tiene refinements, `ctx.addIssue()` en transforms, `superRefine()` con `when`, prototype pollution `__proto__` hardening (catchall keys), `z.base64()` strict whitespace rejection, record key transforms aplican, tree-shaking mejorado (`/*@__PURE__*/` + `sideEffects:false` stubs), `z.codec()` + `.invert()`, empty unions no crash, Map/Set defaults cloned, tuple holes rejected. **Deltas Q3 ya aplicados**: `z.merge()` **deprecated** → usar `.extend()` o destructuring (https://zod.dev/v4/changelog?id=deprecates-merge). Seguridad criticas: `z.object({}).default()` dentro de optional fields **cambia behavior** (default se aplica incluso si key no presente), `z.stringbool()` es la solucion para env booleans (`z.coerce.boolean("false") === true` — footgun). Zod 4.3.6: prototype pollution fix (CWE-1321). En v4 los formatos de string son top-level (`z.email()`, no `z.string().email()`): usa esa forma y no añadas formatos CUID nuevos — CryptoDuels identifica con ULID/UUIDv7. **Deltas Q2 ya aplicados**: `z.overwrite()` para transforms tipo-preservantes, metadata/registries (`z.globalRegistry`, `.meta()`), boundary env vars (`packages/shared/env.ts`), `TxHashSchema` brand, cross-ref `message-protocol-design §3 Q2`. **Deltas Q1 ya aplicados**: `treeifyError`, top-level formats, `z.stringbool()`, `z.templateLiteral()`, `z.xor()`, `z.toJSONSchema()`, `ZodBranded` dropped.

# Data Validation Patterns — CryptoDuels

## 0. Security Alerts (Zod 4 — OWASP SC Top 10:2026)

| CVE / Issue | Fix | Impact |
|-------------|-----|--------|
| **CVE-2023-54404 / GHSA-mrhx-c7xc-m3w5 — memory exhaustion** (High, publicado 2026-10-01) | Fix en 4.6.6: bounds de tamano de array/set/map se comprueban **antes** de parsear elementos. Sin backport a 3.x. Floor global del repo `zod: >=4.6.6` en `pnpm-workspace.yaml` (cubre los peers `^3.22.0 \|\| ^4.0.0` de abitype/viem). Fuentes: https://github.com/colinhacks/zod/releases/tag/v4.6.6 · https://github.com/advisories?query=colinhacks+zod | Nunca bajes el floor; las colecciones sobredimensionadas en input WS/HTTP exhaustan memoria antes de rechazar |
| **Zod 4.3.6 — prototype pollution** (CWE-1321) | Actualizar a `zod@^4.3.6` — vulnerable los 4.3.x-4.3.5 | Propiedades de `Object.prototype` podian pasar validacion de objetos Zod |
| **Zod 4 — formatos string method-form deprecados** | Usar top-level `z.cuid2()` / `z.email()` / `z.uuid()` — no `z.string().cuid2()` | En v4 los formatos viven en el namespace raíz; CryptoDuels usa ULID/UUIDv7 para `requestId`/`cid`, así que no añadas formatos CUID nuevos. Ver https://zod.dev/v4/changelog |
| **Zod 4.4.0 — prototype pollution via `__proto__`** (CWE-1321) | Zod 4.4.0 #5898 skip `__proto__` keys in object catchall paths | Si usas `.catchall()` en objetos, keys como `__proto__` o `constructor` eran parseadas — ahora son skipadas. Actualizar a `zod@^4.4.0`. |
| **Supply chain — commits maliciosos revertidos** (release 4.6.6, 2026-10-11) | 6 commits pusheados con una credencial comprometida fueron revertidos/reescritos y borrados del historial de `main`; NUNCA se publicaron a npm y el provenance de npm del 4.6.6 verifica integridad. Fuente: https://github.com/colinhacks/zod/releases/tag/v4.6.6 | Verificar provenance de npm; no instalar Zod fuera de npm/pnpm. Flujo completo de supply-chain: skill `vulnerability-scanner`. |
| **Zod 4.4.x — `catch()` dentro de optional fields** | comportamiento nuevo: `catch` se aplica incluso si key no presente en input | No security, pero causa bugs silenciosos — ver https://zod.dev/v4/changelog?id=defaults-applied-within-optional-fields |

**Credenciales no se loguean**: Nunca incluir `signature`, `message`, o `nonce` de SIWE en logs de errores Zod. Las `issues` de Zod NO incluyen valores de campo — solo paths y mensajes. Pero si usas `errorMap` custom, asegurate de no incluir valores sensibles.

---

## 1. Validation Boundaries

Validate at EVERY boundary where data crosses trust zones — data flowing INTO trusted code uses `safeParse`, data flowing OUT uses `parse`:

| # | Boundary | Direction | Method | Schema |
|---|----------|-----------|--------|--------|
| 1 | Client → Worker (raw WS Buffer) | inbound | `safeParse` | `InboundMessageSchema` — ver `message-protocol-design §3 Q2` |
| 2 | Chain → Worker (event log decode) | inbound | `safeParse` | `BlockchainEventSchema` |
| 3 | HTTP body / query / params | inbound | `safeParse` | route schema |
| 4 | Worker → Client (outbound JSON) | outbound | `parse` (in tests) | `OutboundMessageSchema` |
| 5 | Worker → Redis / persistence | outbound | trusted (skip) | – |
| 6 | Process env vars at boot | inbound | `parse` (fail-fast) | `EnvSchema` — `packages/shared/src/env.ts` |

**Rule**: Never pass `unknown` or unvalidated data into business logic. Never ship outbound messages without a matching schema (validate in tests at minimum, ideally in code paths that touch real clients).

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
| `schema.brand<"T">()` | Nominal typing (Opaque type) — v4 dropped `ZodBranded` class but user-facing API unchanged; brand is now type-level only |
| `z.codec(from, to, opts)` | Bidirectional codec — encode/decode between representations (e.g. string↔number). Has `.invert()` to flip (v4.4.x) | https://zod.dev/v4/changelog |
| `.superRefine(fn, { when })` | Conditional refinement — only runs when `when` predicate returns true (v4.4.x) | Skips wasted validation on unconditionally invalid paths |
| `z.xor([a, b])` | Exclusive union — exactly one option must match (v4 new) |
| `z.stringbool()` | Env-style boolean coercion (`"true"`, `"1"`, `"yes"` → true) — useful for `process.env` |
| `z.templateLiteral([...])` | TS template literal types (e.g. `0x...`, `${number}px`) with concatenated regex (v4 new) |
| `.overwrite(fn)` | Type-preserving transform — normalization only (`.trim()`, `.toLowerCase()`). Unlike `.transform()`, doesn't change the inferred type. Tree-shakable in `zod/v4-mini`. |
| `.meta({ id, title, description })` | Attaches JSON Schema metadata (no effect on validation). Registered in `z.globalRegistry`; included in `z.toJSONSchema()` output. |
| `.extend(shape)` | Merge schema with additional fields — **replaces deprecated `.merge()`** (v4). Prefer destructuring for best tsc perf: `z.object({ ...BaseSchema.shape, ...AdditionalSchema.shape })` — ver https://zod.dev/v4/changelog?id=deprecates-merge |
| `.validate(data)` | **Boolean-only** validation — no ZodError object, just true/false. Hasta 35x más rápido que `.safeParse().success` en schemas compilados **en input inválido** — **corto-circuito en el primer issue** (no agrega un `ZodIssue[]` completo, por eso el rechazo es barato) (https://github.com/colinhacks/zod/releases/tag/v4.6.0, https://zod.dev/blog/zod-4-6). **NOT a replacement for `safeParse` at system boundaries** — boundaries must use `safeParse` to expose `ZodError` issues. **En CryptoDuels**: el hot path recomendado del worker es `z.compile()` + `.validate()/.validateAsync()` como pre-guard barato (anti-flood, ping flood, chequeos de sesión) para descartar payloads ANTES de asignar estructuras — el `safeParse` de `ClientMessageSchema` en el socket sigue siendo obligatorio (ver `apps/worker/src/ws/handlers.ts` y regla `no-validate-at-ws-boundary`). La línea de rendimiento 35x solo aplica sobre schemas compilados con `z.compile()`. |
| `.validateAsync(data)` | Async boolean-only validation — same semantics as `.validate()` for async schemas. |
| `z.compile(schema)` | **Compiler de hot path (v4.6+)** — compila el schema en una función optimizada; es el mecanismo que habilita los 35x de `.validate()` (https://github.com/colinhacks/zod/releases/tag/v4.6.0). En el worker: compilar una vez el sub-schema de descarte y llamar `.validate()` por mensaje. En `apps/web` `new Function` está bloqueada por la CSP con nonce — ahí usa `z.withParser()`; el repo desactivó el probe JIT de zod bajo CSP estricta (commit d773a196) y `apps/web` no usa `z.compile()`. |
| `z.validate(schema, data)` | **Standalone** boolean validation — no schema instance needed (v4.6+) (https://zod.dev/blog/zod-4-6). |
| `z.withParser(parser)` | **CSP-safe parser factory** — instala un parser generado externamente en vez de `new Function` (https://github.com/colinhacks/zod/pull/6575, https://zod.dev/blog/zod-4-6). Para `apps/web`, donde el CSP con nonce puede bloquear `z.compile()`. El repo ya desactivó el probe JIT de zod bajo CSP estricta (commit d773a196) y hoy `apps/web` no usa `z.compile()`: esto solo entra si algún día se compila un schema en cliente. |

### Top-level string formats (v4 — `z.string().email()` etc deprecated)

```typescript
z.email()      // replaces z.string().email()
z.uuid()       // replaces z.string().uuid()
z.url()        // replaces z.string().url()
z.cuid2()      // replaces z.string().cuid2()
z.cuid()       // CUID — CryptoDuels usa ULID/UUIDv7 para IDs, no CUID
z.ipv4()       // replaces z.string().ip({ version: "v4" })
z.ipv6()
z.cidrv4(); z.cidrv6()
z.iso.date(); z.iso.datetime(); z.iso.duration(); z.iso.time()
z.base64(); z.base64url(); z.nanoid(); z.jwt(); z.e164(); z.currencyCode(); z.iban()
```

Better tree-shaking and shorter call sites. **For CryptoDuels**: `AddressSchema` and `Bytes32Schema` stay as `z.string().regex(...)` because Zod has no built-in `eth_address` format yet. If a future v4.x ships one, swap then.

> **v4.6.x**: `z.base64()` is now O(n) linear — no exponential backtracking (https://github.com/colinhacks/zod/pull/6534); la misma línea lineal aplica a `z.base64url()` (https://zod.dev/blog/zod-4-6). `z.base64()` rejects whitespace — closes `atob()` bypass (https://github.com/colinhacks/zod/pull/5888). `z.email()` regex simplified — check `z.regexes.email` if your code relies on exact regex behavior (https://github.com/colinhacks/zod/pull/6573). JSON Schema: los bounds encadenados min/max ya no los sobre-escriben los format checks — se derivan plegando checks (#6553/#6554); si emites `z.toJSONSchema()` de un schema con cadenas `.min()/.max()`, verifica los bounds resultantes.

> **v4.4.x `ctx.addIssue()` en transforms**: Transform callbacks ahora soportan `ctx.addIssue()` (https://github.com/colinhacks/zod/issues/5678). Si necesitas validacion condicional DENTRO de un `.transform()`, usa `ctx.addIssue()` en vez de throw.

---

## 3. Discriminated Union for WS Messages

The primary pattern for routing WS messages. Zod looks up the discriminator field in O(1) and skips irrelevant branches — fast and produces precise errors.

### Message Envelope (CryptoDuels convention)

Every WS message wraps a payload in a versioned envelope. This belongs at the boundary so old/new clients and servers stay compatible.

```typescript
// packages/shared/src/schemas/envelope.ts
import { z } from "zod";

export const ProtocolVersionSchema = z.literal(1);

// Stable envelope for ALL WS traffic (inbound + outbound)
export const EnvelopeSchema = z.object({
  v: ProtocolVersionSchema,                       // protocol version
  ts: z.number().int().nonnegative(),             // ms epoch (server-trusted on outbound)
  cid: z.string().min(8).max(64).optional(),      // correlationId for request/response
  // payload validated by the discriminated union below
});
export type Envelope = z.infer<typeof EnvelopeSchema>;

// Wire shape: envelope + payload.type discriminates
export const InboundEnvelopedSchema = EnvelopeSchema.extend({
  payload: InboundMessageSchema,
});
```

`cid` allows the worker to correlate a `join_queue` request with its `matched`/`error` reply, even with concurrent requests on the same socket.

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

### Branded types for CryptoDuels primitives (recommended)

Same shape, different domain meaning — branding prevents accidental mixing (e.g. `Address` vs `OperatorAddress`, `DuelId` vs `RequestId`):

```typescript
// packages/shared/src/schemas/blockchain.ts
export const PlayerAddressSchema = AddressSchema.brand<"PlayerAddress">();
export type PlayerAddress = z.infer<typeof PlayerAddressSchema>;

export const OperatorAddressSchema = AddressSchema.brand<"OperatorAddress">();
export type OperatorAddress = z.infer<typeof OperatorAddressSchema>;

export const DuelIdSchema = Bytes32Schema.brand<"DuelId">();
export type DuelId = z.infer<typeof DuelIdSchema>;

// Bytes32 on-chain — DuelId and TxHash share the same regex but are distinct domains
export const TxHashSchema = Bytes32Schema.brand<"TxHash">();
export type TxHash = z.infer<typeof TxHashSchema>;

export const VrfRequestIdSchema = Bytes32Schema.brand<"VrfRequestId">();
export type VrfRequestId = z.infer<typeof VrfRequestIdSchema>;

// At call site, accidental mixing is a compile-time error:
function settleDuel(id: DuelId, winner: PlayerAddress) { /* ... */ }
const reqId: VrfRequestId = ...;
// settleDuel(reqId, ...);  // ❌ TS error — RequestId is not DuelId
```

> **v4 note**: `ZodBranded` class was dropped — branding is now applied directly to the inferred type. User-facing `.brand<"T">()` API is unchanged. Brands are erased at runtime — they only exist in TypeScript's type system.

---

## 5. Shared Schemas in packages/shared/

Layout: `packages/shared/src/schemas/{ws-messages,blockchain,envelope,duel}.ts`.

**Estado real (medido 2026-11-06) — no es lo que este documento decía antes:**

- El catálogo WS **vivo** es `apps/worker/src/ws/schemas.ts` (237 líneas, 20 exports). Es el que valida el tráfico entrante de verdad. `apps/web` **no importa** `schemas/ws-messages.ts` en ningún sitio: usa los tipos de `types/message.ts`.
- `packages/shared/src/schemas/ws-messages.ts` (332 líneas, 27 exports) casi no se usa: el worker importa de ahí solo `CorrelationId`, `SiweAuthPayloadSchema` y `SKILL_GAME_TYPE`.
- Los dos catálogos **no son el mismo protocolo** y no se pueden unificar a ciegas: shared valida `DuelChooseSchema.requestId` con `ulidField` (26 chars Crockford), mientras el worker acepta UUIDv7 y cadenas opacas de hasta 64. Mover el worker a shared **rechazaría mensajes que hoy son válidos**.

Regla mientras esto no se decida: quien añada un mensaje WS nuevo lo añade **en el worker** y refleja el tipo en `packages/shared/src/types/message.ts`. No dupliques en `schemas/ws-messages.ts` sin comprobar antes cuál de los dos consume el cliente.

**Export rules:**
- Export schemas AND inferred types from the same file (use `type` keyword for type-only)
- NO barrel `index.ts` — import from source file directly: `import { Schema } from "@cryptoduels/shared/src/schemas/ws-messages"` (NEVER `from "@cryptoduels/shared"`)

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

Zod v4 error formatting methods (2026-05-01 update):

| Method | Output | Status | Best for |
|--------|--------|--------|----------|
| `z.treeifyError(error)` | Nested object mirroring schema shape — `{ errors: [], properties: { field: { errors } } }` | **Preferred (v4)** | Nested schemas, structured client errors |
| `z.prettifyError(error)` | Human-readable multi-line string | **Preferred (v4)** | Logging, debugging, server-side reporting |
| `z.flattenError(error)` | `{ formErrors: string[], fieldErrors: Record<string, string[]> }` | OK (top-level helper, recommended over method form) | Flat schemas, form fields |
| `error.flatten()` | Same as above | **Deprecated** — kept for compat, removed in next major | migrate to `z.flattenError()` |
| `error.format()` | Nested object with `_errors` arrays | **Deprecated** — replaced by `z.treeifyError()` | migrate ASAP |
| `error.issues` | Raw `ZodIssue[]` | Stable | Custom processing, error tracking integration |

**WS error response pattern (preferred, v4):**
```typescript
import { z } from "zod";

function sendValidationError(ws: WebSocket, error: z.ZodError): void {
  const tree = z.treeifyError(error);
  const payload: OutboundMessage = {
    type: "error",
    code: "VALIDATION_ERROR",
    // Compact human readable for client toast/log
    message: z.prettifyError(error).split("\n").slice(0, 3).join(" | "),
  };
  ws.send(JSON.stringify(payload));
  // Optional: send the full tree under details for advanced clients
  // payload.details = tree;
}
```

`z.prettifyError()` output:
```
✖ Invalid input: expected string, received number
  → at username
✖ Too small: expected number to be >=0
  → at favoriteNumbers[1]
```

**Custom error messages inline** (Zod v4 — use unified `error` param, not `message`/`required_error`/`invalid_type_error`/`errorMap`):
```typescript
z.string().min(1, { error: "Address required" })
z.enum(["coin_flip", "dice"], { error: (iss) => `Unknown game: ${iss.input}` })

// Conditional, replacing v3's required_error + invalid_type_error
z.string({
  error: (iss) => iss.input === undefined ? "Field required" : "Must be a string",
})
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

Three-step boundary: parse JSON → `safeParse` schema → switch on discriminator. TS narrows per branch automatically. Catch JSON errors separately (different code than schema errors). NEVER use `.parse()` on raw WS input — it throws and crashes the handler. Full code in `references/schema-examples.md` ("Worker WS handler").

---

## 11. Validation in packages/shared/

Compose: import primitives from `blockchain.ts`, build domain schemas in their own files. Always export `z.infer<>` AND `z.input<>` for schemas with transforms — `z.input` is the wire shape (e.g. `entryAmount: string`), `z.infer` is the parsed output (e.g. `entryAmount: bigint`). Full `DuelSchema` example in `references/schema-examples.md`.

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
| Using `error.flatten()` / `error.format()` | Deprecated in v4.x; removed next major | Use `z.treeifyError(error)` or `z.flattenError(error)` |
| Using `z.string().email()`, `.uuid()`, `.url()` | Method-form deprecated in v4 (worse tree-shaking) | Use top-level `z.email()`, `z.uuid()`, `z.url()` |
| Reusing `Address` for both player and operator | Brand-less `string` lets you swap them by mistake | `.brand<"PlayerAddress">()` and `.brand<"OperatorAddress">()` |
| Using `.merge()` on ZodObject | Deprecated in v4 — breaks strictness inheritance, worse tsc perf | `.extend()` or destructuring: `z.object({ ...BaseSchema.shape, ...Add.shape })` |
| Assuming `.default()` inside optional fields skips missing keys | v4: default IS applied even if key absent in input (`{}` → `{ a: "default" }`), v3: skipped | No code fix — just understand the behavioral shift (https://zod.dev/v4/changelog?id=defaults-applied-within-optional-fields) |
| `z.coerce.boolean()` on env vars | Returns `true` for `"false"`, `"0"`, `"no"` | Use `z.stringbool()` for env-style coercion |
| Using `.pick()` / `.omit()` on schema with refinements | Throws in v4 (silently dropped in v3) | Restructure: refine the picked subset, or use `.partial()` + manual refine |
| Validating outbound messages in tests only | Ships malformed messages to real clients | Always `.parse()` before `ws.send()` |
| Missing `z.input<>` type for schemas with transforms | Consumers pass wrong wire type | Export both `z.infer<>` and `z.input<>` |
| Schema defined inline in handler | Schema re-created every call, hard to share | Define at module level, export from `shared/` |
| `.transform()` for normalization (trim, lowercase) | Changes inferred type unnecessarily — confuses `z.input<>` vs `z.infer<>` callers | `.overwrite(v => v.trim())` — preserves type, better tree-shaking in `zod/v4-mini` |
| Using `z.undefined()` expecting optional key | Zod 4.4.x `z.undefined()` makes key REQUIRED — must be present with value `undefined` | If key should be optional, use `z.undefined().optional()` — ver https://zod.dev/v4/changelog |
| Tuple holes `[..., , z.number()]` with required defaults | Zod 4.4.1 rejects tuple holes before required defaults — throws at schema construction | No positional holes in tuples with required defaults |
| Using `z.base64()` on user-provided data | Zod 4.4.x rejects whitespace (`Zm 9v` → false) — closes `atob()` bypass | Sanitize base64 strings before validation or use z.string().regex for lenient base64 |
| Using `z.httpUrl()` on user input | Zod 4.4.x rejects malformed URLs with missing slash (`https:/example.com` → false) | Explicit check in tests before relying on strict URL validation |
| Relying on `z.record()` key transform not running | Zod 4.4.x #5891 record key transforms NOW run — `{ foo: 1 }` → `{ FOO: 1 }` if key schema has transform | Update dependent code that assumed keys were preserved |
| Assuming `.merge()` works silently on refined schemas | Zod 4.4.x #5856 `.merge()` throws when receiver has refinements | Use `.extend()` instead — merge refinements from second schema preserved |
| Using default with Map/Set — shared state across parses | Zod 4.4.x #5855 Map/Set defaults are cloned, no longer shared — behavioral change from reference identity | If code relies on shared instance identity, update to use factory pattern |
| `superRefine` running on every path even when skipped | `superRefine({ when: ... })` only runs when condition met — prevents wasted validation | Use `when: (val, ctx) => val.someCondition === true` to skip refinement |
| `.catchall()` accepting `__proto__` / `constructor` keys | Zod 4.4.0 #5898 skip `__proto__` keys in catchall — prototype pollution vector closed | If using `.catchall()`, ensure caught values are never spread into objects |
| Zod Mini bundle includes unused validators | `/*@__PURE__*/` annotations + `sideEffects:false` stubs enable better tree-shaking | Import from `zod/v4-mini` for smaller bundle in Next.js/Turbopack projects |
| Using `.validate()` at system boundaries (WS/API) | `.validate()` returns boolean only — no `ZodError`, no issues. Boundaries must expose errors for WS error responses and client feedback | Use `safeParse` at boundaries, `.validate()` only for internal domain guards (https://github.com/colinhacks/zod/pull/6547) |
| Using `z.compile()` under strict CSP in browser | `new Function` blocked by CSP — causes errors in `apps/web` | Use `z.withParser(parser)` for CSP-safe parser creation (https://github.com/colinhacks/zod/pull/6575). The repo disabled the zod JIT probe under strict CSP (commit d773a196). |

> **Library choice (senior):** Zod 4 stays. `zod/v4-mini` (~6.88 KB gzip) mitigates bundle weight. v4.4.x tree-shaking improvements (`/*@__PURE__*/` annotations + `sideEffects:false` stubs) give bundlers more room to eliminate unused validators — especially beneficial for Next.js/Turbopack projects like CryptoDuels. If `apps/web` shows a measurable LCP regression, isolate that boundary to Valibot (1.37 KB) — don't migrate the monorepo. Alternatives: ArkType (cyclic types), Standard Schema spec (cross-library interop).

---

## Reference material

El contenido de profundidad de este documento vive en [`references/14-env-var-validation-boundary-6.md`](references/14-env-var-validation-boundary-6.md): 14. Env Var Validation (Boundary #6), 15. Reference Map.
