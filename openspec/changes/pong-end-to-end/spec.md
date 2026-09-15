# Spec: pong-end-to-end

## Status: DRAFT
## Change: pong-end-to-end
## Date: 2026-05-23
## Artifact store: hybrid (engram `sdd/pong-end-to-end/spec` + this file)
## Inputs: Design Engram #2034 + `openspec/changes/pong-end-to-end/design.md`
## Next phase: sdd-tasks

---

> **Design-brief reconciliations (3):**
>
> 1. **Tolerance / REQ-AC1**: brief stated `tolerance=1.1`. Design §7 states `dy ≤ MAX_PADDLE_SPEED * dt * 1.0` — no tolerance, interpolation smooths. This spec uses **1.0**.
> 2. **Drift budget / REQ-P1**: brief stated `<50ms`. Design §13 budget is `<100ms cumulative over 60s`. The 50ms figure is the upgrade-gate criterion (§8 row 7) for bumping `PONG_MAX_CONCURRENT_GAMES` beyond 20. This spec encodes **<100ms** as the acceptance bound and adds a separate clause for the upgrade gate.
> 3. **Teleport detection / REQ-AC3**: brief framed it as "Δy > paddleHeight reject". Design has **silent speed-clamp during interpolation + violation counter**; there is no reject-by-paddle-height threshold. REQ-AC3 is reframed to match design §7.

---

> **Implementation reconciliations for REQ-T6 (E2E), 2026-09-14.** The mock suite
> (`apps/web/e2e/pong-duel.spec.ts`, T28.1–T28.4) and the live suite
> (`apps/web/e2e-integration/06-pong-duel.saigon.integration.spec.ts`, T28-live) together
> do not satisfy REQ-T6 as written. Recorded here so the gap is not silent:
>
> 1. **AC2 (drive the game to 5-point completion)** — not implemented. The mock suite
>    forfeits instead, which is the fast deterministic path the live spec also chose.
>    No Pong E2E currently plays to 5 points.
> 2. **AC6 / REQ-P5 (P95 input → snapshot RTT < 100ms, over a real network)** — not
>    implemented as written. T28.3 measures input dispatch → next rAF callback in mock
>    mode against a 200ms budget: a different quantity, a 2× looser bound, and no real
>    round trip. `playwright.live.config.ts` exists as the intended home for the real
>    measurement but no live spec currently asserts it.
> 3. **AC4 / AC5 (on-chain `resolveSkillDuel` tx asserted via viem event watch; winner's
>    USDC balance reflects the prize)** — not asserted by any Pong-specific spec. T28-live
>    declares them delegated to `T27 resolver.integration.test.ts` and to
>    `03-two-player-match.saigon`, and it is itself skipped unless
>    `PRIVATE_KEY_PLAYER_A/B` are present in `.env.integration.saigon.secrets`, so in CI
>    neither the delegation nor the delegation target runs for the Pong flow.
>
> Consequence: REQ-T6 must not be cited as satisfied. Either the criteria are
> implemented or this spec is updated to the scope actually delivered.

---

## SHARED PACKAGE REQUIREMENTS

### REQ-S1: PongPhysics migration to shared package

**Description**: `apps/web/src/games/pong/PongPhysics.ts` MUST be moved to `packages/shared/src/games/pong/physics.ts` as the single source of truth for both client prediction and server-authoritative physics. The original file MUST be deleted.

**Files affected**:
- `packages/shared/src/games/pong/physics.ts` (NEW — moved from web)
- `apps/web/src/games/pong/PongPhysics.ts` (DELETE)
- `packages/shared/package.json` (MODIFY — add `./src/games/*` export)

**Acceptance criteria**:
1. `packages/shared/src/games/pong/physics.ts` exists and exports all symbols previously exported by `PongPhysics.ts`
2. `import { cryptoRandomSignedFloat } from '@/shared/lib/random'` is removed from the physics module; `resetBall` signature becomes `resetBall(serveTowards: 'left' | 'right', rng: () => number): BallState`
3. `packages/shared/package.json` includes `"./src/games/*": "./src/games/*"` in its `exports` map
4. `pnpm --filter @cryptoduels/web type-check` passes
5. `pnpm --filter @cryptoduels/worker type-check` passes
6. All 19 frontend callers import from `@cryptoduels/shared/src/games/pong/physics`; no caller still imports from `@/games/pong/PongPhysics`
7. Mock callers wrap: `resetBall(side, () => (cryptoRandomSignedFloat() + 1) / 2)` preserving existing distribution
8. Existing mock-path tests (`PongPhysics.test.ts`, `MockPongBot.test.ts`) pass without modification to test logic

**Edge cases**:
- A caller imports `PongPhysics.ts` from a path not covered by the `sd` batch → type-check fails, caught pre-merge
- `packages/shared` is not listed as a workspace dependency in `apps/worker/package.json` → `pnpm --filter @cryptoduels/worker type-check` fails, caught pre-merge

**Test requirements**: REQ-T1, REQ-T7

---

### REQ-S2: mulberry32 seedable PRNG

**Description**: `packages/shared/src/games/pong/rng.ts` MUST export a `mulberry32(seed: number): () => number` factory. The returned function MUST produce a deterministic `[0, 1)` sequence and correctly handle 32-bit unsigned overflow.

**Files affected**:
- `packages/shared/src/games/pong/rng.ts` (NEW)

**Acceptance criteria**:
1. `mulberry32(0)` produces a stable reference sequence matching known test vectors
2. `mulberry32(seed)()` always returns a number in `[0, 1)`
3. 32-bit overflow wraps correctly (no NaN, no Infinity, no negative output)
4. Two independent instances seeded identically produce identical sequences
5. Property test: for 1000 randomly generated (seed, N) pairs, `run1(seed, N) === run2(seed, N)` under V8

**Edge cases**:
- Seed `0` and seed `0xFFFFFFFF` both produce valid, non-degenerate sequences
- Calling the returned function more than `2^32` times wraps without error

**Test requirements**: REQ-T7

---

### REQ-S3: pong:* message types in shared package

**Description**: `packages/shared/src/types/message.ts` MUST be extended with additive `pong:*` union members in `ClientMessage` and `ServerMessage`. All fields listed in design §5 MUST be present.

**Files affected**:
- `packages/shared/src/types/message.ts` (MODIFY — additive)

**Acceptance criteria**:
1. `ClientMessage` union includes `pong:paddle_input` and `pong:resign` variants
2. `ServerMessage` union includes: `pong:game_start`, `pong:state_snapshot`, `pong:score_update`, `pong:opponent_disconnected`, `pong:opponent_reconnected`, `pong:game_over`
3. `pong:game_start` payload includes: `correlationId`, `duelId` (decimal-string bigint), `side: 'left' | 'right'`, `opponentAddress: \`0x${string}\``, `seed: number`, `fieldDimensions: { width: 800; height: 500 }`, `paddleConfig`, `ballConfig`, `pointsToWin: 5`, `gameDurationMs: 60000`, `snapshotRateHz: 30`, `serverTimeMs: number`
4. `pong:state_snapshot` payload includes: `duelId`, `tick`, `lastProcessedSequenceNumber: { p1: number; p2: number }`, `ball: { x, y, vx, vy }`, `p1Y`, `p2Y`, `score: { p1, p2 }`, `timeRemainingMs`, `serving: boolean` — NO `correlationId`
5. `pong:game_over` payload includes: `correlationId`, `duelId`, `winner: 'p1' | 'p2' | null`, `reason: 'points' | 'time' | 'forfeit' | 'sudden_death' | 'draw'`, `replayHash: string` (0x-prefixed 32-byte hex), `finalScore: { p1, p2 }`, `finalReason: string`
6. `pong:paddle_input` payload includes: `duelId`, `sequenceNumber: number`, `paddleY: number`
7. All existing chess message variants remain unchanged

**Edge cases**:
- `duelId` typed as `string` (not `bigint`) to allow JSON serialisation
- `seed` typed as `number` (uint32 fits in JS Number)

**Test requirements**: REQ-T3

---

### REQ-S4: Pong constants

**Description**: `packages/shared/src/games/pong/constants.ts` MUST define all Pong-specific numeric constants. Values are locked by design Engram #2034.

**Files affected**:
- `packages/shared/src/games/pong/constants.ts` (NEW)

**Acceptance criteria**:
1. `FIXED_DT_NS = 16_666_667n` (bigint, 60Hz in nanoseconds)
2. `SNAPSHOT_EVERY_N_TICKS = 2` (yields 30Hz snapshot from 60Hz physics)
3. `PONG_BACKPRESSURE_THRESHOLD = 8 * 1024` (8192 bytes)
4. `PONG_MAX_CONCURRENT_GAMES = 20`
5. `MAX_PADDLE_SPEED` defined (units/ms, value from existing PongPhysics.ts)
6. `SEQUENCE_GAP_TOLERANCE = 5` (accept forward gaps ≤ 5; gap > 5 accepts + logs)
7. `RATE_LIMITER_CAPACITY = 40` (pong:paddle_input token bucket capacity)
8. `RATE_LIMITER_REFILL = 30` (pong:paddle_input refill rate tokens/s)
9. `GRACE_PERIOD_MS = 5000` (disconnect forfeit grace window)
10. All constants are exported with `export const`, not `export default`

**Edge cases**:
- `FIXED_DT_NS` must be a `bigint` literal; using `Number(16_666_667)` is a type error
- No TOLERANCE constant exported (value is 1.0, i.e. no tolerance, design §7)

**Test requirements**: REQ-T1, REQ-T4

---

## WORKER SERVER REQUIREMENTS

### REQ-W1: PongGameManager class

**Description**: `apps/worker/src/games/pong/game-manager.ts` MUST export a `PongGameManager` class managing all active Pong games. Interface mirrors `ChessGameManager` pattern.

**Files affected**:
- `apps/worker/src/games/pong/game-manager.ts` (NEW)
- `apps/worker/src/games/pong/types.ts` (NEW)

**Acceptance criteria**:
1. `games: Map<bigint, PongGame>` indexed by duelId
2. `playerToGame: Map<\`0x${string}\`, bigint>` reverse lookup
3. `createGame(duelId, p1Address, p2Address, seed, isBot)` initialises game; throws if `games.size >= PONG_MAX_CONCURRENT_GAMES` (emits `error` with `code: 'QUEUE_FULL'`)
4. `stepAllGames(dtNs: bigint)` advances physics for every active game; drains input queues first
5. `broadcastSnapshots(tick: number)` serialises and sends `pong:state_snapshot` to both players
6. `handleInput(duelId, playerSlot, input)` queues a validated `PongInput`
7. `handleDisconnect(address, gracePeriodMs)` starts orphan timer for that player
8. `handleReconnect(address)` cancels the orphan timer
9. `removeGame(duelId)` cleans up after resolution
10. `PongGameState` interface matches design §6: `duelId`, `seed`, `state`, `inputQueues`, `lastProcessedSeq`, `replayLog`, `disconnectedSince`, `p1Address`, `p2Address`, `startedAtNs`, `status`, `isBot`

**Edge cases**:
- `createGame` called when `games.size === 20` → QUEUE_FULL error emitted to requestor; no game created
- `stepAllGames` called with no active games → no-op, no error

**Test requirements**: REQ-T4, REQ-T5, REQ-T8

---

### REQ-W2: 60Hz fixed-timestep loop with hrtime.bigint drift correction

**Description**: `apps/worker/src/games/pong/loop.ts` MUST implement the fixed-timestep accumulator described in design §3.1. The loop MUST self-correct against `process.hrtime.bigint()`.

**Files affected**:
- `apps/worker/src/games/pong/loop.ts` (NEW)

**Acceptance criteria**:
1. `setInterval` wake interval is **8ms** (not 16ms)
2. Each wake: `accumulatorNs += clamp(frameNs, 0, 250_000_000n)`
3. Inner loop: while `accumulatorNs >= FIXED_DT_NS`: call `manager.stepAllGames(FIXED_DT_NS)`, decrement accumulator, increment `physicsTick`
4. Snapshot broadcast: when `physicsTick % SNAPSHOT_EVERY_N_TICKS === 0`, call `manager.broadcastSnapshots(physicsTick)`
5. `lastTimeNs` updated with `process.hrtime.bigint()` on each wake, NOT with `Date.now()`
6. Loop exposes `start()` and `stop()` for lifecycle management; `stop()` calls `clearInterval`
7. Cumulative drift ≤ 100ms over 60 seconds under normal Node.js scheduling conditions

**Edge cases**:
- Node GC pause causes a single frame of 300ms → accumulator hard-caps at 250ms, loop catches up over next several ticks rather than spiral-of-death
- `stop()` called during active tick → interval cleared; any in-progress `stepAllGames` completes before next wake

**Test requirements**: REQ-T4, REQ-T8

---

### REQ-W3: pong:paddle_input handler with anti-cheat validation

**Description**: When a `pong:paddle_input` message arrives, the worker MUST validate it against anti-cheat rules (design §7) before queuing. Validation failures MUST apply the escalation policy.

**Files affected**:
- `apps/worker/src/games/pong/anticheat.ts` (NEW)
- `apps/worker/src/ws/handlers.ts` (MODIFY — add routing case)

**Acceptance criteria**:
1. Backwards/duplicate `sequenceNumber` input is dropped silently; logged
2. Duplicate `sequenceNumber` counter: ≥3 duplicates in 5s → `ws.close(4004, 'anticheat_violation')`
3. Forward gap ≤ `SEQUENCE_GAP_TOLERANCE` (5): input accepted, `lastProcessedSeq` updated
4. Forward gap > 5: input accepted, `pong:anticheat:large_gap` logged with `{duelId, seq, gap}`
5. Target paddleY clamped to `[PADDLE_HEIGHT/2, FIELD_HEIGHT - PADDLE_HEIGHT/2]` before queuing
6. Speed interpolation in physics: `dy ≤ MAX_PADDLE_SPEED * dt * 1.0`; excess → silent clamp + `pong:anticheat:speed_clamp` log with `{duelId, playerSlot, requestedDelta, clampedDelta}`
7. Speed-clamp violation counter: ≥5 violations in 10s → `ws.close(4004, 'anticheat_violation')`
8. All logs are structured JSON (action, duelId, playerSlot, timestamp)

**Edge cases**:
- Packet reordering delivers seq 10 after seq 12 was processed → drop seq 10 (backwards), no counter increment
- First input after reconnect has seq higher than pre-disconnect last → treated as forward gap, policy applies

**Test requirements**: REQ-T3

---

### REQ-W4: pong:state_snapshot broadcast at 30Hz

**Description**: Every second physics tick (`physicsTick % 2 === 0`) the server MUST broadcast a `pong:state_snapshot` to both players of each active game.

**Files affected**:
- `apps/worker/src/games/pong/game-manager.ts` (NEW — broadcastSnapshots method)

**Acceptance criteria**:
1. Snapshot includes all fields from `PongStateSnapshot` (design §6): `duelId`, `tick`, `lastProcessedSequenceNumber: {p1, p2}`, `ball: {x,y,vx,vy}`, `p1Y`, `p2Y`, `score: {p1,p2}`, `timeRemainingMs`, `serving`
2. Snapshot has NO `correlationId` (fire-and-forget per design §5)
3. Message type is `pong:state_snapshot`
4. Both players of the game receive the same snapshot payload
5. If a player's socket is over `PONG_BACKPRESSURE_THRESHOLD` (8KB), snapshot is dropped for that player and `pong:anticheat:backpressure_drop` is logged

**Edge cases**:
- Game in `ended` status → `broadcastSnapshots` skips it
- One player disconnected (grace window active) → still send snapshot to the connected player; skip disconnected socket

**Test requirements**: REQ-T4

---

### REQ-W5: pong:game_start emission on DuelCreated for gameType=4

**Description**: When a `DuelCreated` on-chain event fires for `gameType=4`, the worker MUST create a `PongGame` and emit `pong:game_start` to both players.

**Files affected**:
- `apps/worker/src/ws/saga/create-duel-saga.ts` (MODIFY — extend skill branch to gameType=4)
- `apps/worker/src/events/processor.ts` (MODIFY — add Pong branch in DuelCreated handler)

**Acceptance criteria**:
1. `SKILL_GAME_TYPES` constant (or equivalent) includes gameType `4`
2. For gameType=4, `createDuelSaga` calls `duelCreator.createDuel()` with `msg.value = 0`
3. On `DuelCreated` event for gameType=4: generate 32-bit seed via Node `crypto.getRandomValues`, call `PongGameManager.createGame(...)`, send `pong:game_start` to both players
4. `pong:game_start` includes all fields from design §5.1 including `seed`, `side`, `fieldDimensions: {width:800, height:500}`, `pointsToWin:5`, `gameDurationMs:60000`, `snapshotRateHz:30`
5. Player with `playerSlot=1` receives `side:'left'`; player with `playerSlot=2` receives `side:'right'`
6. On `DuelCreated` event for gameType=3 (Chess): existing behavior unchanged

**Edge cases**:
- `createDuel` tx fails for gameType=4 → same compensation path as VRF games (re-queue both players)
- `PongGameManager` is at capacity when `DuelCreated` fires → log CRITICAL, cancel duel on-chain, compensate players

**Test requirements**: REQ-T4

---

### REQ-W6: pong:game_over emission and replayHash computation

**Description**: When a game ends (points, time, forfeit, sudden-death), the server MUST compute `replayHash` from the input log, emit `pong:game_over`, and trigger on-chain resolution.

**Files affected**:
- `apps/worker/src/games/pong/resolver.ts` (NEW)

**Acceptance criteria**:
1. `replayHash = keccak256(toBytes(JSON.stringify({ seed, inputs })))` where `inputs` is the ordered `PongReplayEntry[]` of server-clamped, accepted inputs
2. `replayHash` is a 0x-prefixed 32-byte hex string
3. `pong:game_over` emitted to both players with: `correlationId`, `duelId`, `winner`, `reason`, `replayHash`, `finalScore`, `finalReason` (Spanish RAE)
4. On timer expiry with tied score: sudden-death sub-state activates; if `SUDDEN_DEATH_MAX_MS = 30s` elapses with no resolution, server picks winner deterministically from `mulberry32` and logs an audit event
5. Replay log is discarded from memory after `resolveSkillDuel` / `resolveSkillDuelDraw` completes
6. Structured log emitted: `{ action: 'pong:resolved', duelId, winner, replayHash, txHash, timestamp }`

**Edge cases**:
- Both players disconnect simultaneously before game ends → orphan handler (REQ-W9) resolves as forfeit for last-to-disconnect or draw if simultaneous
- `replayHash` computation called with empty `inputs` (game ended before first input) → valid hash of `{seed, inputs:[]}` is accepted

**Test requirements**: REQ-T4, REQ-T6

---

### REQ-W7: PongResolver on-chain calls

**Description**: `apps/worker/src/games/pong/resolver.ts` MUST call `resolveSkillDuel` or `resolveSkillDuelDraw` on-chain using the existing operator nonce queue.

**Files affected**:
- `apps/worker/src/games/pong/resolver.ts` (NEW)

**Acceptance criteria**:
1. Winner game: calls `resolveSkillDuel(BigInt(duelId), winnerIndex: 0 | 1, replayHash: bytes32)`
2. Draw game: calls `resolveSkillDuelDraw(BigInt(duelId), replayHash: bytes32)`
3. `winnerIndex` is `0` for player1 and `1` for player2 (same convention as chess resolver)
4. Uses existing `apps/worker/src/operator/` nonce queue — no new infra
5. On tx failure: retry via nonce queue; if retry exhausted, log CRITICAL; game stays in manager for manual intervention

**Edge cases**:
- `resolveSkillDuel` reverts with `NotSkillGame` → `isSkillGameType[4]` was not set on-chain; log CRITICAL, do not retry
- `resolveSkillDuel` reverts with `DuelNotActive` → duel was already resolved (duplicate call); log WARNING, remove game

**Test requirements**: REQ-T6

---

### REQ-W8: PongBot server-side

**Description**: `apps/worker/src/games/pong/bot.ts` MUST implement a server-side Pong bot that runs inside the `PongGameManager` loop, matching the pattern of `apps/worker/src/chess/bot.ts`.

**Files affected**:
- `apps/worker/src/games/pong/bot.ts` (NEW)

**Acceptance criteria**:
1. Bot identified by `BOT_ADDRESS` env var; `PongGame.isBot = true` at `createGame` when one address matches
2. Each tick: `PongBot.computeTarget(state, dtMs)` is called for the bot side and result is pushed to bot's input queue with server-assigned sequenceNumber — same code path as human input
3. Difficulty controlled by `PONG_BOT_DIFFICULTY=easy|normal|hard` env var (MVP default: `normal`)
4. Difficulty parameters:

| Level  | Reaction delay | Target jitter | Tracking accuracy |
|--------|----------------|---------------|-------------------|
| easy   | 280ms          | ±40 units     | 70%               |
| normal | 140ms          | ±20 units     | 90%               |
| hard   | 60ms           | ±8 units      | 99%               |

5. Bot inputs go through the same anti-cheat path as human inputs (clamp applies)
6. `PongGame.isBot` gate prevents bot code from running in human-vs-human games

**Edge cases**:
- `PONG_BOT_DIFFICULTY` env var not set → default to `normal`
- Bot side disconnects are not possible (bot is local); `isBot=true` games skip disconnect grace timer

**Test requirements**: REQ-T5

---

### REQ-W9: Disconnect handler — 5s grace + countdown + auto-forfeit

**Description**: When a player's WebSocket disconnects during an active Pong game, the server MUST freeze that player's paddle, continue ball physics, broadcast `pong:opponent_disconnected`, and trigger forfeit after `GRACE_PERIOD_MS = 5000`.

**Files affected**:
- `apps/worker/src/games/pong/game-manager.ts` (NEW — handleDisconnect, handleReconnect)
- `apps/worker/src/ws/handlers.ts` (MODIFY — on WS close, call pongManager.handleDisconnect)

**Acceptance criteria**:
1. On disconnect: dropped player's `inputQueue` is frozen (no new inputs accepted); ball physics CONTINUES; opponent receives `pong:opponent_disconnected { duelId, graceMs: 5000 }`
2. If dropped player reconnects within 5s: server emits `pong:opponent_reconnected { duelId }`; game resumes normally
3. If 5s elapses without reconnect: server forfeits the disconnected player; calls `resolveSkillDuel(winner=opponent)`
4. `disconnectedSince` timestamp recorded as `process.hrtime.bigint()` for accurate interval
5. `pong:opponent_disconnected` has NO `correlationId`; `pong:opponent_reconnected` has NO `correlationId`

**Edge cases**:
- Player reconnects at exactly 5.0s → implementation MUST use `>= GRACE_PERIOD_MS` (inclusive) to close; sub-5s is reconnect
- Bot game (`isBot=true`) → bot side never disconnects; only human side can trigger this path

**Test requirements**: REQ-T4

---

### REQ-W10: Rate limiter bucket for pong:paddle_input

**Description**: `apps/worker/src/ws/rate-limiter.ts` MUST include a dedicated token-bucket entry for `pong:paddle_input` with `capacity=40` and `refillRate=30`.

**Files affected**:
- `apps/worker/src/ws/rate-limiter.ts` (MODIFY — add pong:paddle_input entry)

**Acceptance criteria**:
1. `RATE_LIMITS` map includes `'pong:paddle_input': { capacity: 40, refillRate: 30 }`
2. Sustains 30Hz steady-state dispatch without triggering violations
3. Burst of 40 inputs (reconnect catchup) is absorbed without violation
4. Exceeding the bucket: existing 3-violations-then-`ws.close(4003)` policy applies
5. Global rate limit (60 msg/min) does NOT apply to messages with their own bucket

**Edge cases**:
- Player sends 41 inputs in one burst → 41st is dropped; first violation logged
- All other `pong:*` messages are server→client; they are NOT subject to this client-input bucket

**Test requirements**: REQ-T3

---

### REQ-W11: Pong-specific backpressure threshold in sessions.ts

**Description**: Pong sessions MUST use `PONG_BACKPRESSURE_THRESHOLD = 8192` bytes instead of the chess-tuned 64KB default. Detection MUST occur within 1.5s of socket stall.

**Files affected**:
- `apps/worker/src/ws/sessions.ts` (MODIFY — per-game-type threshold override)

**Acceptance criteria**:
1. When a session is associated with an active Pong game, the buffered-bytes check uses 8192 as the threshold
2. Chess sessions keep the existing 64KB threshold — no regression
3. At 30Hz × ~280B/snapshot = ~8.4KB/s, a stalled socket triggers backpressure detection in ≤ 1.5s
4. On threshold exceeded: snapshot dropped for that player; `pong:anticheat:backpressure_drop` logged

**Edge cases**:
- Session transitions from lobby to Pong mid-flight → threshold switch applies from `pong:game_start` onward
- Session not yet associated with any game → default threshold applies

**Test requirements**: REQ-T4

---

## WORKER WS ROUTING REQUIREMENTS

### REQ-WR1: pong:paddle_input and pong:resign routing

**Description**: `apps/worker/src/ws/handlers.ts` MUST route `pong:paddle_input` and `pong:resign` to `PongGameManager`.

**Files affected**:
- `apps/worker/src/ws/handlers.ts` (MODIFY — add switch cases)
- `apps/worker/src/ws/schemas.ts` (MODIFY — add Zod schemas for pong:paddle_input, pong:resign)

**Acceptance criteria**:
1. `pong:paddle_input` case: parse with Zod, validate participant (REQ-WR4), call `pongManager.handleInput(...)`
2. `pong:resign` case: parse with Zod, validate participant, trigger forfeit resolution
3. Zod schema for `pong:paddle_input`: `{ duelId: z.string(), sequenceNumber: z.number().int().nonnegative(), paddleY: z.number() }`
4. Zod schema for `pong:resign`: `{ duelId: z.string() }`
5. Unrecognized pong:* message types from client → respond with existing `UNKNOWN_MESSAGE_TYPE` error

**Edge cases**:
- `pong:paddle_input` arrives before `pong:game_start` acknowledged → game not yet in manager; respond with `CHESS_GAME_NOT_FOUND`-equivalent error

**Test requirements**: REQ-T3, REQ-T4

---

### REQ-WR2: create-duel-saga extends skill branch to gameType=4

**Description**: The skill-game branch in `create-duel-saga.ts` already handles gameType=3 (Chess). It MUST be extended to also handle gameType=4 (Pong).

**Files affected**:
- `apps/worker/src/ws/saga/create-duel-saga.ts` (MODIFY)

**Acceptance criteria**:
1. `SKILL_GAME_TYPES` includes both `3` (Chess) and `4` (Pong)
2. Pong saga path calls `PongGameManager.createGame(...)` and sends `pong:game_start` after `DuelCreated`
3. Chess saga path unchanged
4. `msg.value = 0` for both skill types

**Edge cases**:
- gameType=4 arrives but `pongManager` is undefined in `HandlerDeps` → log CRITICAL, abort saga, do not create on-chain duel

**Test requirements**: REQ-T4, REQ-T6

---

### REQ-WR3: HandlerDeps includes pongManager

**Description**: `HandlerDeps` interface MUST include `pongManager?: PongGameManager` so command handlers can access it.

**Files affected**:
- `apps/worker/src/ws/handlers.ts` (MODIFY — HandlerDeps interface)
- `apps/worker/src/index.ts` (MODIFY — instantiate PongGameManager, pass to deps)

**Acceptance criteria**:
1. `HandlerDeps` interface: `pongManager?: PongGameManager`
2. `PongGameManager` instantiated in `index.ts` and wired into handler deps alongside `chessManager`
3. Pong command handlers guard against `deps.pongManager == null` and return `INTERNAL_ERROR` if missing
4. Existing `chessManager` field and wiring unchanged

**Edge cases**:
- Worker starts with `PONG_BOT_DIFFICULTY` unset → `PongGameManager` still initialises; bot defaults to `normal`

**Test requirements**: REQ-T4

---

### REQ-WR4: Participant validation for pong:* client messages

**Description**: Every client-originated `pong:*` message MUST be rejected if `ws.address` is not a registered participant of the referenced `duelId`.

**Files affected**:
- `apps/worker/src/ws/handlers.ts` (MODIFY)

**Acceptance criteria**:
1. Before routing any `pong:paddle_input` or `pong:resign`, verify `pongManager.playerToGame.get(ws.address) === BigInt(duelId)`
2. On mismatch: respond with `FORBIDDEN` or game-not-found error; do NOT process input
3. Validation occurs AFTER Zod parsing and BEFORE `handleInput`

**Edge cases**:
- Player address not in `playerToGame` (not in any game) → game-not-found error
- Player sends valid `duelId` but for opponent's game → mismatch detected, error returned

**Test requirements**: REQ-T3

---

## FRONTEND CLIENT REQUIREMENTS

### REQ-F1: PongGame.tsx production mode switch

**Description**: `apps/web/src/games/pong/PongGame.tsx` MUST switch between mock mode (existing bot path) and production mode (WebSocket handlers) without breaking the mock path.

**Files affected**:
- `apps/web/src/games/pong/PongGame.tsx` (MODIFY)

**Acceptance criteria**:
1. `IS_MOCK_MODE` flag gates mock bot path; mock path MUST continue to work in dev without a server
2. Production path mounts all `pong:*` WS event listeners: `pong:game_start`, `pong:state_snapshot`, `pong:score_update`, `pong:game_over`, `pong:opponent_disconnected`, `pong:opponent_reconnected`
3. Production path sends `pong:paddle_input` via WS on each user input event
4. On `pong:game_start`: initialise `mulberry32(seed)` instance and pass to physics; store `side`, `duelId`, `fieldDimensions`
5. On `pong:game_over`: call `onGameOver(result)` with server-authoritative result; do NOT use local physics state to determine winner

**Edge cases**:
- `pong:game_start` has not yet been received but user moves paddle → buffer input locally; send once game starts
- Component unmounts before `pong:game_over` received → WS listeners cleaned up in `useEffect` teardown

**Test requirements**: REQ-T2, REQ-T6

---

### REQ-F2: Client prediction loop

**Description**: `apps/web/src/games/pong/predictor.ts` MUST implement the input buffer and local prediction algorithm from design §4.2.

**Files affected**:
- `apps/web/src/games/pong/predictor.ts` (NEW)

**Acceptance criteria**:
1. `onLocalInput(targetY)`: assigns `seq = ++nextSeq`, pushes `{seq, targetY, t}` to ring buffer (cap 64), applies input locally to `localState` via shared physics, sends `pong:paddle_input` via WS
2. Network dispatch throttled to 30Hz with coalescing: if two inputs arrive within 33ms window, only the latest `targetY` is sent (idempotent; intermediate values dropped)
3. `onSnapshot(snap)`: computes `ackSeq = snap.lastProcessedSequenceNumber[mySide]`, discards buffer entries `seq <= ackSeq`, snaps `localState = adoptSnapshot(snap)`, replays all remaining buffer entries
4. Input buffer ring cap is 64 entries
5. `adoptSnapshot` sets all physics state fields from snapshot (ball, both paddle positions, score, timeRemainingMs)

**Edge cases**:
- Buffer exceeds 64 entries (RTT > 2s) → oldest entries evicted; reconciliation recovers at next snapshot
- `onSnapshot` with `ackSeq` beyond all buffer entries → buffer fully drained, state is purely server-authoritative

**Test requirements**: REQ-T2

---

### REQ-F3: Reconciliation algorithm correctness

**Description**: The reconciliation algorithm MUST correctly replay unacked inputs after snapping to the authoritative server state.

**Files affected**:
- `apps/web/src/games/pong/predictor.ts` (NEW)

**Acceptance criteria**:
1. After `onSnapshot`: `localState.p1Y` (or `p2Y` for the local player) reflects server position + replay of unacked inputs
2. Replay applies inputs in ascending `seq` order
3. Buffer entries with `seq <= ackSeq` are discarded (not replayed)
4. Ball position is taken directly from snapshot (not locally simulated — client does not predict ball on non-local physics)
5. Opponent paddle position is taken directly from snapshot

**Edge cases**:
- Snapshot arrives with `ackSeq` equal to `lastSentSeq` → buffer fully drained; state = pure snapshot
- Snapshot `lastProcessedSequenceNumber` for mySide is 0 (game just started) → all buffered inputs replayed

**Test requirements**: REQ-T2

---

### REQ-F4: Disconnect banner UI

**Description**: On `pong:opponent_disconnected`, a countdown banner MUST be shown. On `pong:opponent_reconnected` or `pong:game_over`, it MUST be dismissed.

**Files affected**:
- `apps/web/src/games/pong/PongGame.tsx` (MODIFY — add disconnect banner state)

**Acceptance criteria**:
1. Banner text: `"Esperando oponente — {N}s"` where N decrements from 5 to 0 (Spanish RAE)
2. Banner position: centered horizontally, 24px below score row
3. Fade-in: 200ms. Counter updates via `setInterval(1000)` cleared on reconnect or game-over
4. Accessibility: `role="status"`, `aria-live="polite"`, focus NOT moved
5. On `pong:opponent_reconnected`: banner fades out 200ms
6. On `pong:game_over`: banner replaced by game-over modal
7. Banner NOT shown during bot games (`isBot=true` — bot never disconnects)

**Edge cases**:
- `pong:opponent_disconnected` received when countdown is already running (network glitch resend) → reset countdown to 5s, do not duplicate interval

**Test requirements**: REQ-T6

---

### REQ-F5: Touch input handler

**Description**: `usePongInput.ts` MUST add a `touchmove` listener for direct-follow-finger paddle control, throttled to 30Hz.

**Files affected**:
- `apps/web/src/games/pong/usePongInput.ts` (MODIFY)

**Acceptance criteria**:
1. `touchmove` listener added; `e.preventDefault()` called to suppress scroll
2. `touches[0].clientY` mapped to game-field Y coordinates (same mapping as `mousemove` clientY)
3. Touch dispatch throttled to 30Hz (same 33ms coalescing as mouse input)
4. Input semantics: target-Y absolute position (consistent with REQ-F2)
5. Listener cleaned up on component unmount

**Edge cases**:
- Multi-touch: only `touches[0]` used; second finger ignored
- `touchmove` fires during tap (< 10px delta) → input sent; server clamp handles it

**Test requirements**: REQ-T6

---

### REQ-F6: 19-file import refactor

**Description**: All 19 files in `apps/web/src/games/pong/` that import from `@/games/pong/PongPhysics` MUST be updated to import from `@cryptoduels/shared/src/games/pong/physics`.

**Files affected**:
- `apps/web/src/games/pong/*.{ts,tsx}` and sub-directories (MODIFY — import path only)

**Acceptance criteria**:
1. Zero files in `apps/web/src/games/pong/` import from `@/games/pong/PongPhysics` after the refactor
2. All 19 files import from `@cryptoduels/shared/src/games/pong/physics`
3. `resetBall` call sites pass the wrapped `rng` function parameter
4. `pnpm --filter @cryptoduels/web type-check` passes
5. All existing mock-path Vitest tests pass

**Edge cases**:
- File imports `PongPhysics` for a type-only import → type import also updated to shared path

**Test requirements**: REQ-T1

---

## ANTI-CHEAT REQUIREMENTS

### REQ-AC1: Paddle velocity enforcement

**Description**: Server MUST enforce paddle speed via interpolation clamping during physics step. Tolerance is 1.0 (no tolerance — interpolation inherently smooths abrupt inputs).

**Files affected**:
- `apps/worker/src/games/pong/anticheat.ts` (NEW)
- `packages/shared/src/games/pong/physics.ts` (MODIFY — speed clamp in step)

**Acceptance criteria**:
1. Each physics tick: `newY = clamp(currentY + sign(target - currentY) * min(|target - currentY|, MAX_PADDLE_SPEED * dt), PADDLE_HEIGHT/2, FIELD_HEIGHT - PADDLE_HEIGHT/2)`
2. Tolerance factor is exactly **1.0** (not 1.1)
3. Teleport input (targetY jumping full field) results in gradual movement, never a jump
4. Violation: speed-clamp applied → log `pong:anticheat:speed_clamp { duelId, playerSlot, requestedDelta, clampedDelta }`
5. Persistent violations (≥5 in 10s) → `ws.close(4004, 'anticheat_violation')`

**Edge cases**:
- `dt` varies slightly due to accumulator granularity → clamp uses the actual `FIXED_DT_NS` converted to ms; no float variance from variable dt

**Test requirements**: REQ-T3

---

### REQ-AC2: Sequence number validation

**Description**: Server MUST enforce monotonic, gapless sequenceNumber policy per design §7 and design §8 (open question 3).

**Files affected**:
- `apps/worker/src/games/pong/anticheat.ts` (NEW)

**Acceptance criteria**:
1. `seq < lastProcessedSeq`: drop; log; no counter increment (network reorder)
2. `seq == lastProcessedSeq` (duplicate): drop; counter increments; ≥3 in 5s → `ws.close(4004)`
3. `seq == lastProcessedSeq + 1` (next expected): accept normally
4. `seq > lastProcessedSeq + 1` but gap ≤ `SEQUENCE_GAP_TOLERANCE` (5): accept; `lastProcessedSeq = seq`
5. `seq > lastProcessedSeq + 5` (gap > 5): accept; log `pong:anticheat:large_gap { duelId, seq, gap }`
6. All violation counters are per-player (p1 and p2 tracked independently)

**Edge cases**:
- Reconnect resets sequenceNumber on client → server sees large gap on first post-reconnect input; policy applies (accept + log)
- Player sends seq `0` as first input → valid; `lastProcessedSeq` starts at `0`

**Test requirements**: REQ-T3

---

### REQ-AC3: Violation counter escalation

**Description**: Persistent anti-cheat violations MUST escalate to WebSocket closure. All detections MUST produce structured JSON logs; no on-chain accusation in MVP.

**Files affected**:
- `apps/worker/src/games/pong/anticheat.ts` (NEW)

**Acceptance criteria**:
1. Speed-clamp violations: counter per player; ≥5 in a rolling 10s window → `ws.close(4004, 'anticheat_violation')`
2. Duplicate sequenceNumber violations: counter per player; ≥3 in rolling 5s window → `ws.close(4004)`
3. Violation counters reset when the rolling window expires (sliding window, not fixed)
4. All close events logged: `{ action: 'anticheat:close', duelId, playerSlot, reason, violationCount, timestamp }`
5. No on-chain accusation generated — structured logs only

**Edge cases**:
- `ws.close(4004)` triggered while resolver is mid-flight → resolver completes; game-over sent when tx confirms

**Test requirements**: REQ-T3

---

### REQ-AC4: Rate limit pong:paddle_input bucket enforcement

See REQ-W10 for bucket definition. This requirement governs the anti-cheat aspect.

**Acceptance criteria**:
1. `pong:paddle_input` bucket (capacity=40, refillRate=30) governs rate for that message type only
2. Rate-exceeded inputs are dropped; violation counter increments per existing `MAX_VIOLATIONS=3` global policy
3. 3 rate violations → `ws.close(4003, 'rate_limit_exceeded')`

**Test requirements**: REQ-T3

---

## CONTRACT REQUIREMENTS

### REQ-C1: Admin tx setSkillGameType(4, true) on Saigon

**Description**: Before P4 E2E tests run, an admin MUST execute `setSkillGameType(4, true)` on the deployed PvP contract on Saigon. This is a deployment-ops gate, not a code change.

**Files affected**: none (deployment operation)

**Acceptance criteria**:
1. `isSkillGameType[4]` returns `true` on Saigon after the tx
2. Tx hash documented in P4 deployment log
3. P4 E2E tests fail with clear error if this tx has not been executed
4. `setSkillGameType` function already deployed (from chess REQ-5 of `skill-games-chess-fix`)

**Edge cases**:
- Admin key unavailable during P4 → E2E gate blocks merge until tx confirmed; not a code blocker

**Test requirements**: REQ-T6

---

### REQ-C2: resolveSkillDuel accepts gameType=4

**Description**: The deployed `resolveSkillDuel` MUST accept a `duelId` where `duel.gameType == 4` once `isSkillGameType[4] = true`. No contract code change required — this is a verification gate.

**Files affected**: none (existing deployed contract)

**Acceptance criteria**:
1. `resolveSkillDuel(duelId, winnerIndex, replayHash)` succeeds for a gameType=4 duel when `isSkillGameType[4]=true`
2. `resolveSkillDuel` reverts with `NotSkillGame` for gameType=4 when `isSkillGameType[4]=false`
3. `SkillDuelResolved` event emitted with correct `gameType=4` field
4. USDC balance invariant: `sum(balances) + totalEscrow == USDC.balanceOf(contract)` holds post-resolution

**Edge cases**:
- `replayHash` is `bytes32(0)` → reverts `InvalidReplayHash` (existing behaviour)

**Test requirements**: REQ-T6

---

## TESTING REQUIREMENTS

### REQ-T1: PongPhysics determinism property test

**Description**: Verify that `packages/shared/src/games/pong/physics.ts` produces identical state sequences given identical seed and input log.

**Files affected**:
- `packages/shared/src/games/pong/physics.test.ts` (NEW)
- `packages/shared/src/games/pong/physics.property.test.ts` (NEW)

**Acceptance criteria**:
1. Unit: given fixed `seed` and 100 `stepPhysics` calls with fixed inputs, state snapshot at step 100 matches reference
2. Property (fast-check, 1000 runs): `run(seed, inputs) deepEqual run(seed, inputs)` (determinism)
3. Property: `stepPhysics(state, FIXED_DT_NS) deepEqual stepPhysics(clone(state), FIXED_DT_NS)` (idempotency of inputs)
4. All tests run under Vitest `--pool=forks`

**Edge cases**:
- Ball exactly at boundary on step N → same outcome on both runs

---

### REQ-T2: Reconciliation algorithm unit tests

**Description**: Verify `apps/web/src/games/pong/predictor.ts` correctly handles ack, replay, and buffer management.

**Files affected**:
- `apps/web/src/games/pong/predictor.test.ts` (NEW)

**Acceptance criteria**:
1. Given snapshot with `ackSeq=5` and buffer `[{seq:4},{seq:5},{seq:6},{seq:7}]`: after reconcile, buffer contains only `[{seq:6},{seq:7}]`
2. Local state after reconcile = snapshot state + replay of `seq:6` + replay of `seq:7`
3. Buffer cap: pushing 65th entry evicts the oldest
4. `onSnapshot` with `ackSeq > lastSentSeq` (server confirmed future seq) → buffer fully drained, no panic

---

### REQ-T3: Anti-cheat validator unit tests

**Description**: Adversarial-input table tests for all anti-cheat validators.

**Files affected**:
- `apps/worker/src/games/pong/anticheat.test.ts` (NEW)

**Acceptance criteria**:
1. Teleport input (targetY = 0 when paddle at 499) → clamp applied; resulting delta ≤ `MAX_PADDLE_SPEED * dt`
2. Backwards seq → drop; counter unchanged
3. Duplicate seq × 3 within 5s → `ws.close(4004)` called
4. Forward gap = 5 → accept; no log
5. Forward gap = 6 → accept; `large_gap` logged
6. Speed-clamp × 5 within 10s → `ws.close(4004)` called
7. Rate-limit bucket exhaustion → `ws.close(4003)` after 3 violations

---

### REQ-T4: PongGameManager integration test with timing assertions

**Description**: Full integration test of `PongGameManager` + `loop.ts` with two mock WS clients.

**Files affected**:
- `apps/worker/src/games/pong/game-manager.test.ts` (NEW)
- `apps/worker/src/games/pong/loop.test.ts` (NEW)

**Acceptance criteria**:
1. Two mock clients complete a simulated game (5 points); `resolveSkillDuel` called exactly once
2. Loop drift assertion: simulated 60s produces cumulative drift ≤ 100ms
3. Sequence gap policy table: each row from REQ-AC2 verified with crafted input stream
4. `pong:state_snapshot` broadcast at every even tick
5. Disconnect: simulate p1 disconnect at t=10s; p2 receives `pong:opponent_disconnected`; no reconnect → forfeit at t=15s

---

### REQ-T5: PongBot AI integration test per difficulty level

**Description**: Verify each difficulty level produces the expected reaction characteristics.

**Files affected**:
- `apps/worker/src/games/pong/bot.test.ts` (NEW)

**Acceptance criteria**:
1. `easy`: bot reacts after ~280ms delay (±30ms tolerance); accuracy ≈70% (misses ~30% of serves)
2. `normal`: bot reacts after ~140ms delay (±30ms tolerance); accuracy ≈90%
3. `hard`: bot reacts after ~60ms delay (±30ms tolerance); accuracy ≈99%
4. Bot input goes through anti-cheat path; speed clamp verified on rapid position change

---

### REQ-T6: E2E Playwright two-tab duel test

**Description**: Full end-to-end test covering lobby → matchmake → Pong game → 5-point resolution → on-chain balance.

**Files affected**:
- `apps/web/e2e/pong-duel.spec.ts` (NEW)

**Acceptance criteria**:
1. Two browser tabs (player1, player2) connect, both reach Pong game screen after `pong:game_start`
2. Bot or scripted inputs drive game to 5-point completion
3. `pong:game_over` received by both tabs; winner UI shown
4. `resolveSkillDuel` confirmed in Saigon explorer (tx hash asserted via viem event watch)
5. Winner's on-chain USDC balance reflects duel prize
6. P95 input → snapshot RTT < 100ms (measured via timestamp in `pong:paddle_input` + `pong:state_snapshot.serverTimeMs` delta)
7. Test uses `min-h-[100dvh]` viewport; no `h-screen` (viewport assertion)

---

### REQ-T7: mulberry32 cross-engine determinism property test

**Description**: Verify `mulberry32` produces identical output on V8, and correctness against reference vectors.

**Files affected**:
- `packages/shared/src/games/pong/rng.test.ts` (NEW)

**Acceptance criteria**:
1. `mulberry32(1337)` first 5 values match known reference output (hardcoded from spec)
2. 32-bit overflow at `N=2^32+1` iterations produces no NaN, Infinity, or negative value
3. Property (fast-check): `mulberry32(seed)()` always in `[0, 1)` for 1000 random seeds

---

### REQ-T8: Load test — 20 concurrent games, 60s sustained

**Description**: Verify server sustains 20 concurrent Pong games for 60 seconds without performance budget violations. Test is gated under `pnpm test:load`.

**Files affected**:
- `apps/worker/src/games/pong/load.test.ts` (NEW)

**Acceptance criteria**:
1. 20 concurrent games, each with simulated inputs at 30Hz for 60s, no crash
2. Cumulative tick drift ≤ 100ms over 60s (per-game measurement)
3. JSON serialisation ≤ 4ms/sec/duel median; ≤ 8ms/sec/duel p99
4. Heap at peak ≤ 20 × 250KB = 5MB for replay logs
5. No game produces `QUEUE_FULL` error during the 60s window
6. **Upgrade gate**: if all of the following hold → `PONG_MAX_CONCURRENT_GAMES` may be increased beyond 20:
   - Tick drift < **50ms** (stricter gate, not the spec acceptance bound)
   - JSON serialisation < **4ms/sec/duel** with headroom
   - Railway egress projected < **50% of plan cap**

---

## PERFORMANCE BUDGET REQUIREMENTS

### REQ-P1: Server tick drift

**Description**: The 60Hz server loop MUST maintain cumulative drift ≤ **100ms** over 60 seconds under 20 concurrent games.

**Acceptance criteria**:
1. Loop drift test (REQ-T4, REQ-T8) asserts cumulative drift ≤ 100ms
2. Per-tick drift target ≤ 2ms (informational; cumulative 100ms is the acceptance bound)
3. Upgrade gate for bumping max-concurrent games uses the stricter **50ms** bound (see REQ-T8)

---

### REQ-P2: JSON serialisation budget

**Description**: JSON serialisation for snapshot + input processing MUST stay ≤ 4ms/sec/duel median.

**Acceptance criteria**:
1. Load test (REQ-T8) measures CPU time per duel for snapshot serialisation
2. Median ≤ 4ms/sec/duel at 20 concurrent
3. P99 ≤ 8ms/sec/duel
4. Binary protocol switch is NOT justified unless measurement violates these bounds

---

### REQ-P3: Railway egress budget

**Description**: At 20 concurrent games, outbound bandwidth MUST stay ≤ 50% of Railway Hobby plan egress allowance.

**Acceptance criteria**:
1. Projected outbound ≈ 94 KB/s × 20 concurrent ≈ ~$13/mo
2. Load test (REQ-T8) measures actual outbound bytes; projection validated
3. Exceeding 50% of plan limit is a blocker for increasing `PONG_MAX_CONCURRENT_GAMES` beyond 20

---

### REQ-P4: Client input-to-visual latency

**Description**: From user input event to paddle visual update on screen MUST be ≤ 16ms (one frame at 60Hz) in prediction mode.

**Acceptance criteria**:
1. `onLocalInput` → `applyInputLocally` → render pipeline completes within one rAF frame
2. No intermediate async yield between input receipt and `localState` update
3. Prediction path uses shared physics step synchronously

---

### REQ-P5: P95 input → snapshot acknowledgement RTT

**Description**: P95 latency from client emitting `pong:paddle_input` to receiving a `pong:state_snapshot` that acknowledges it MUST be < 100ms.

**Acceptance criteria**:
1. E2E test (REQ-T6) measures RTT via timestamp delta between input send and snapshot receipt
2. P95 across a 5-point game < 100ms
3. Measurement conducted over real network (Saigon testnet, not localhost)

---

## CROSS-CUTTING REQUIREMENTS

### Invariant preservation (all REQs):
- `sum(balances[]) + totalEscrow == USDC.balanceOf(contract)` MUST hold after every `resolveSkillDuel` and `resolveSkillDuelDraw` call (inherited from `skill-games-chess-fix`, applies to gameType=4)
- `inDuel` MUST be cleared for both players on RESOLVED status
- Operator nonce queue reused — no new operator infrastructure

### Structured logging (all worker REQs):
- Every action moving funds MUST log: `{ action, duelId, player, amount?, txHash?, timestamp }`
- All anti-cheat events MUST log: `{ action: 'pong:anticheat:*', duelId, playerSlot, detail, timestamp }`

### UI language:
- All user-facing Pong strings MUST be in Spanish RAE (Spain, not Rioplatense). Game messages (`finalReason`, banner text) follow this rule.

### Test runner:
- All Vitest tests run with `--pool=forks` per worker convention
- Load test (`REQ-T8`) gated under `pnpm test:load` to avoid CI timeout
