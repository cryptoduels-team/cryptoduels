---
name: message-protocol-design
description: >-
  WebSocket message protocol design for CryptoDuels. Message envelope
  (type, version, timestamp, correlationId), request/response over WS
  with correlation matching, full message catalog (inbound/outbound),
  versioning for backward compatibility, message size limits, heartbeat
  protocol (ping/pong), error message format, and JSON serialization
  rules (BigInt handling).
  Triggers on message protocol, envelope, correlationId, message type,
  message version, WS message, message catalog, request response WS.
trigger: "cuando se diseña o extiende el protocolo de mensajes WebSocket"
scope: shared
auto_invoke:
  - "Designing WebSocket message format"
  - "Adding new message types to the protocol"
  - "Implementing request/response over WebSocket"
  - "Versioning message protocol for compatibility"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/messages/**"
    - "**/*message*"
    - "**/*protocol*"
    - "**/schemas/ws*"
  priority: 70
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/protocol-catalog.md` — load only when looking up existing message types or designing new ones for the full catalog
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-04-01. Zod 4 disponible para validacion de mensajes (ver skill `zod-4`). ws 8.20.0. Protocolo de mensajes vigente.

# WebSocket Message Protocol Design

## Protocol Overview

CryptoDuels uses **JSON over WSS** for all frontend ↔ worker communication. No Socket.IO — raw `ws` library. Every message follows a standard envelope; the `type` field is the discriminator for routing.

```
Client                          Worker
  │──── JSON text frame ────────▶│
  │     { type, v, ts, cid?, data }
  │                               │ parse → route by type → handler
  │◀─── JSON text frame ─────────│
  │     { type, v, ts, cid?, data }
```

**Why JSON over binary (MessagePack/Protobuf):** CryptoDuels messages are small (< 4KB), low-frequency (human-paced duels), and need human-readable debugging. JSON adds < 1ms overhead per message — irrelevant at this scale. Binary formats add schema complexity without measurable benefit.

## Message Envelope

Every message — inbound or outbound — uses this envelope:

```typescript
interface Envelope<T = unknown> {
  type: string;   // discriminator — routes to handler
  v: 1;           // protocol version integer (bump on breaking change)
  ts: number;     // Unix ms timestamp (Date.now()) — set by sender
  cid?: string;   // correlationId — UUID v4, present on requests and their responses
  data: T;        // payload — shape varies by type
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `type` | `string` | Yes | Message type identifier (snake_case) |
| `v` | `number` | Yes | Protocol version. Currently `1` |
| `ts` | `number` | Yes | Unix timestamp in milliseconds |
| `cid` | `string` | No | Correlation ID (UUID). Present for request/response pairs |
| `data` | `object` | Yes | Payload. `{}` for empty messages |

## Message Catalog — Inbound (Client → Server)

| Type | `data` shape | Response | Pattern |
|------|--------------|----------|---------|
| `auth` | `{ token: string }` | `auth_ok` \| `error` | Request/Response |
| `join_queue` | `{ gameType: GameType, tier: Tier }` | `queued` \| `error` | Request/Response |
| `leave_queue` | `{}` | `queue_left` \| `error` | Request/Response |
| `ping` | `{}` | `pong` | Request/Response |

`GameType`: `"coin_flip" | "dice" | "higher_lower"`
`Tier`: `"1" | "5" | "10" | "25" | "100"` (USDC entry amount)

## Message Catalog — Outbound (Server → Client)

| Type | `data` shape | Trigger |
|------|--------------|---------|
| `auth_ok` | `{ address: string, sessionId: string }` | Successful SIWE auth |
| `auth_error` | `{ code: number, message: string }` | Failed auth |
| `queued` | `{ position: number, gameType: GameType, tier: Tier }` | Joined matchmaking queue |
| `queue_left` | `{}` | Left queue successfully |
| `matched` | `{ duelId: string, opponent: string, gameType: GameType, tier: Tier, entryAmount: string }` | Two players matched |
| `duel_created` | `{ duelId: string, txHash: string }` | Operator submitted `createDuel` tx |
| `duel_pending_vrf` | `{ duelId: string }` | On-chain tx confirmed, VRF requested |
| `duel_result` | `{ duelId: string, winner: string, loser: string, prize: string, fee: string, seed: string, gameOutcome: GameOutcome }` | VRF fulfilled, duel resolved |
| `duel_cancelled` | `{ duelId: string, reason: string }` | Duel cancelled (timeout, error) |
| `balance_updated` | `{ balance: string }` | Player vault balance changed |
| `error` | `{ code: number, message: string, cid?: string }` | Error (generic or in response to request) |
| `pong` | `{}` | Response to client `ping` |

`entryAmount`, `prize`, `fee`, `balance`: always `string` (USDC in 6-decimal raw units as string — see Serialization Rules).

Full TypeScript types and factory functions: see `references/protocol-catalog.md`.

## Request/Response Pattern

Client sends a message with `cid` set to a UUID v4. Server echoes the same `cid` in its response. Client matches response to pending request via the `cid` map.

```
Client                           Worker
  │─── { type:"join_queue",        │
  │      cid:"abc-123", ... } ────▶│
  │                                 │ process...
  │◀─── { type:"queued",           │
  │       cid:"abc-123", ... } ────│
```

Rules:
- Client sets a **10-second timeout** per request. No response → reject promise → show error.
- Server **always** echoes `cid` on direct responses. Never on unsolicited push events.
- `error` message includes `cid` when it is responding to a specific request.
- Implementation: `references/protocol-catalog.md` → `CorrelationManager`.

## Fire-and-Forget vs Request/Response

| Pattern | Messages |
|---------|----------|
| **Request/Response** (client sends `cid`) | `auth`, `join_queue`, `leave_queue`, `ping` |
| **Server push** (no `cid`, unsolicited) | `matched`, `duel_created`, `duel_pending_vrf`, `duel_result`, `duel_cancelled`, `balance_updated` |
| **Response only** (server echoes `cid`) | `auth_ok`, `queued`, `queue_left`, `pong`, `error` (when replying to request) |

Server-initiated events are always fire-and-forget. The client must handle them via event listeners, not awaited promises.

## Versioning Strategy

The `v` field in the envelope is an integer, currently `1`.

| Change type | Action | Rationale |
|-------------|--------|-----------|
| Add optional field to existing `data` | No version bump | Tolerant reader — clients ignore unknown fields |
| Add new `type` value | No version bump | Unknown types are silently ignored by old clients |
| Change existing field type or name | Bump `v` to `2` | Breaking — old clients cannot parse correctly |
| Remove existing field | Bump `v` to `2` | Breaking — old clients may depend on it |
| Remove existing `type` | Bump `v` to `2` | Breaking — old clients may send it |

**Migration window:** During `v1 → v2` rollout, the worker accepts both `v:1` and `v:2` simultaneously for 30+ days. After migration, `v:1` messages receive an `error` with code `4010`.

**Client upgrade detection:** On `error` with code `4010` ("version mismatch"), client shows "Please refresh the page" banner.

## Error Message Format

```typescript
// error message data shape
{ code: number; message: string; cid?: string }
```

| Code | Name | Description |
|------|------|-------------|
| `4001` | `auth_failed` | Invalid or expired SIWE token |
| `4003` | `forbidden` | Action not permitted for this address |
| `4004` | `not_found` | Referenced duel or resource does not exist |
| `4008` | `heartbeat_timeout` | No ping received within 60s — connection closed |
| `4010` | `invalid_message` | Malformed JSON, missing fields, or unknown `v` |
| `4011` | `rate_limited` | Too many messages from this client |
| `4020` | `already_in_queue` | Client attempted to join queue while already queued |
| `4021` | `already_in_duel` | Client attempted to join queue while in active duel |
| `4022` | `not_in_queue` | `leave_queue` called when not queued |
| `5000` | `internal_error` | Unexpected server error |
| `5001` | `rpc_unavailable` | Ronin RPC unreachable — cannot submit or read tx |

Error `cid` is populated when the error is a direct response to a client request with a `cid`.

## JSON Serialization Rules

WebSocket JSON cannot natively carry `BigInt`. All on-chain numeric values MUST be serialized as strings.

| Value type | Wire format | Example |
|------------|-------------|---------|
| USDC amount (6 decimals) | `string` raw units | `"10000000"` (= 10 USDC) |
| Ethereum address | `string` checksum | `"0xABCD...ef01"` |
| Transaction hash | `string` hex | `"0xabc123..."` |
| Duel ID (`bytes32`) | `string` hex | `"0x000...001"` |
| VRF seed | `string` hex | `"0xdeadbeef..."` |
| Unix timestamp | `number` ms | `1710000000000` |
| Protocol version | `number` integer | `1` |
| Queue position | `number` integer | `3` |

**BigInt guard (worker):**
```typescript
JSON.stringify(msg, (_, v) => typeof v === 'bigint' ? v.toString() : v)
```

**BigInt guard (frontend):**
Parse USDC strings back to `bigint` only when passing to viem/wagmi. Never store as `number` — precision loss above 2^53.

## Message Size Limits

| Direction | Limit | Enforcement |
|-----------|-------|-------------|
| Inbound (client → server) | 1 KB | Worker closes with code `1009` on oversized frame |
| Outbound (server → client) | 4 KB | Architectural limit — `duel_result` is the largest message |

Exceeding 1KB inbound is a protocol violation. Legitimate client messages (auth token, game selection) are < 200 bytes.

## Heartbeat Protocol

```
Client (every 30s)              Worker
  │──── { type:"ping", ... } ──▶│
  │◀─── { type:"pong", ... } ───│

  No ping for 60s:
                                 │── close(4008, "heartbeat_timeout")
  No pong for 60s:
  │── close + reconnect
```

- **Client** sends `ping` every 30s via `setInterval`.
- **Worker** resets a 60s inactivity timer on every received message (not just pings).
- On timer expiry: worker sends close frame `4008`, then terminates the socket.
- **Client reconnect** on any unexpected close: exponential backoff starting at 1s, cap at 30s.

## Anti-Patterns

| Anti-Pattern | Why Wrong | Correct Approach |
|--------------|-----------|-----------------|
| Send raw strings without envelope | No routing, no versioning | Always use `{ type, v, ts, data }` |
| Use `number` for USDC amounts | Precision loss > 2^53 | Use `string` for all on-chain values |
| Send addresses lowercase | Chain indexers are case-sensitive | Always checksum with `getAddress()` |
| Omit `cid` on requests | Cannot correlate responses | Always attach UUID `cid` on requests |
| Await WS message without timeout | Hangs forever on server failure | 10s timeout, reject + show error |
| Poll with rapid messages | Wastes connection, hits rate limit | Use server push for state changes |
| Skip validation on inbound messages | Type confusion, injection risk | Validate with Zod/schema before handler |
| Broadcast duel state to all clients | Leaks opponent's private data | Send personalized messages per player |
| Use `JSON.parse` without try/catch | Crashes on malformed frame | Wrap in try/catch, close `4010` on error |
| Hardcode `v:1` check in handlers | Breaks when `v` bumps | Route by `type`, validate `v` separately |
| Use session-level auth only | Auth bypassed after handshake | Re-validate auth on sensitive operations |
| Send `duel_result` before tx confirmed | Client shows unconfirmed outcome | Wait for on-chain event before pushing |

## Reference Map

| File | Contents |
|------|----------|
| `references/protocol-catalog.md` | Full TypeScript types, factory functions, CorrelationManager, message router |
| `.claude/skills/ws-protocol/SKILL.md` | Worker WebSocket server setup, SIWE auth flow, connection lifecycle |
| `.claude/skills/siwe-authentication/SKILL.md` | SIWE token generation and validation |
| `.claude/skills/data-validation-patterns/SKILL.md` | Zod schemas, inbound message validation |
| `docs/SPEC.md` | Authoritative spec — matchmaking flow, duel lifecycle |
