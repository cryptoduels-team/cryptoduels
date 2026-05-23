# Tasks: pong-end-to-end

## Status: DRAFT
## Date: 2026-05-23
## Delivery strategy: chained PRs — 5 phases, each ships as a separate branch from `main`

> **Branch hygiene**: Each phase ships on its own branch from `main`:
> - `feature/pong-p0-h3-keepalive`
> - `feature/pong-p1-shared-protocol`
> - `feature/pong-p2-server-game`
> - `feature/pong-p3-frontend-prod`
> - `feature/pong-p4-onchain-e2e`
>
> The current branch `feature/pong-end-to-end` carries SDD artifacts ONLY. No production code accumulates here.
> sdd-apply MUST create each phase branch from `main`, not from `feature/pong-end-to-end`.

---

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~2 500–3 500 total (500–900 per phase) |
| 400-line budget risk | **High** (all 5 phases individually exceed 400 lines) |
| Chained PRs recommended | **Yes** |
| Suggested split | PR P0 → PR P1 → PR P2 → PR P3 → PR P4 (stacked, each to main) |
| Delivery strategy | `auto-chain` (confirmed in proposal §3.9) |
| Chain strategy | `stacked-to-main` |

Decision needed before apply: No
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: High

### Suggested Work Units

| Unit | Goal | Likely PR | Notes |
|------|------|-----------|-------|
| P0 | H3 keepalive bug fixed, backpressure cascade eliminated | PR 1 | Base: main; gate for P2 (not P1) |
| P1 | Shared package built, WS protocol extended, Zod + rate-limiter ready | PR 2 | Base: main; parallel with P0 |
| P2 | Server-side PongGameManager live, 60Hz loop, bot, resolver wired | PR 3 | Base: main; requires both P0 + P1 merged |
| P3 | Frontend production mode, prediction, touch input, disconnect banner | PR 4 | Base: main; requires P2 merged |
| P4 | Admin tx, on-chain verify, E2E + load tests green | PR 5 | Base: main; requires P3 merged |

---

## PHASE 0: H3 keepalive fix (PRE-REQUISITE — gate for Phase 2)

> Note: P0 addresses the H3 heartbeat race and backpressure cascade identified in explore §3.
> These are infrastructure bugs that pre-date the pong spec. P0 tasks reference explore/proposal sections
> because the 44 spec REQs are scoped to the pong feature, not pre-existing infra bugs.
> P0 can be developed in parallel with P1; it MUST be merged before P2.

---

### T1: Diagnose and reproduce H3 keepalive race condition

REQs: explore §3 (heartbeat race), proposal §H3
Files:
  - MODIFY: `apps/worker/src/ws/sessions.ts` (add reproduction test hook / logging)
  - NEW: `apps/worker/src/ws/sessions.test.ts` (if not already present)
Depends on: none
Estimate: S (1-3h)
Description:
  1. Read `apps/worker/src/ws/sessions.ts` in full; identify the ping/pong heartbeat timer path.
  2. Locate the H3 upgrade handshake code and the `ws.ping()` call site.
  3. Write a failing unit test that simulates: client connects over H3, heartbeat fires at t<handshake-complete, socket state = `CONNECTING` → assertion that socket is NOT pinged before `open` event.
  4. Confirm test is RED with current code.
Tests:
  - `should NOT send ping before socket reaches OPEN state` (RED → GREEN expected)
  - `should NOT increment unresponsive-client counter on CONNECTING socket` (RED → GREEN expected)

---

### T2: Fix heartbeat guard — skip ping on non-OPEN sockets

REQs: explore §3, proposal §H3
Files:
  - MODIFY: `apps/worker/src/ws/sessions.ts` (add `ws.readyState === ws.OPEN` guard before ping)
Depends on: T1
Estimate: S (1-3h)
Description:
  1. Wrap `ws.ping()` calls with `if (ws.readyState === WebSocket.OPEN)` guard.
  2. Ensure the per-connection heartbeat interval is started only after the `open` event.
  3. Run T1 tests → GREEN.
  4. Confirm existing heartbeat integration tests still pass.
Tests:
  - T1 tests now GREEN
  - `should send ping only when socket is OPEN` (RED first, GREEN after fix)

---

### T3: Fix backpressure cascade — guard snapshot drop on non-OPEN sockets

REQs: explore §3, proposal §H3, REQ-W11
Files:
  - MODIFY: `apps/worker/src/ws/sessions.ts` (add readyState guard before bufferedAmount check)
  - NEW: `apps/worker/src/ws/backpressure.test.ts`
Depends on: T2
Estimate: S (1-3h)
Description:
  1. Identify where `ws.bufferedAmount` is read to decide backpressure drop.
  2. Add guard: if `ws.readyState !== ws.OPEN`, skip backpressure check entirely.
  3. Ensure `backpressure_drop` log entry is only emitted when socket is OPEN.
  4. Write test: socket in CONNECTING state does NOT trigger `backpressure_drop`.
Tests:
  - `CONNECTING socket should not trigger backpressure drop` (RED → GREEN expected)
  - `OPEN socket above threshold SHOULD trigger backpressure drop` (regression guard)

---

### T4: Regression test — 2 concurrent WS clients survive H3 upgrade + heartbeat cycle

REQs: explore §3, proposal §H3
Files:
  - NEW: `apps/worker/src/ws/h3-regression.test.ts`
Depends on: T3
Estimate: M (3-8h)
Description:
  1. Write integration test spinning up 2 mock WS clients, each going through open → game-start → heartbeat × 3 → clean close lifecycle.
  2. Assert: no unhandled promise rejections, no `CONNECTING`-state pings, no spurious backpressure drops.
  3. Test must be run with `--pool=forks` (Vitest).
Tests:
  - `2 concurrent clients survive 3 heartbeat cycles without errors` (RED → GREEN expected)
  - `H3 upgrade handshake completes before first ping` (RED → GREEN expected)

---

## PHASE 1: WS protocol extension + shared package refactor

> P1 is independent of P0. Both can be developed in parallel. P2 requires both P0 and P1 merged to main.

---

### T5: Create packages/shared/src/games/pong/constants.ts

REQs: REQ-S4
Files:
  - NEW: `packages/shared/src/games/pong/constants.ts`
Depends on: none
Estimate: S (1-3h)
Description:
  1. Export all constants: `FIXED_DT_NS = 16_666_667n` (bigint), `SNAPSHOT_EVERY_N_TICKS = 2`, `PONG_BACKPRESSURE_THRESHOLD = 8192`, `PONG_MAX_CONCURRENT_GAMES = 20`, `SEQUENCE_GAP_TOLERANCE = 5`, `RATE_LIMITER_CAPACITY = 40`, `RATE_LIMITER_REFILL = 30`, `GRACE_PERIOD_MS = 5000`.
  2. `MAX_PADDLE_SPEED` imported from physics (temporary; defined there, re-exported here).
  3. All `export const`, no `export default`, no barrel re-export from index.
  4. Write unit test asserting exact bigint type and numeric values.
Tests:
  - `FIXED_DT_NS should be bigint literal 16_666_667n` (RED → GREEN expected)
  - `PONG_BACKPRESSURE_THRESHOLD should equal 8192` (RED → GREEN expected)

---

### T6: Create packages/shared/src/games/pong/rng.ts (mulberry32)

REQs: REQ-S2, REQ-T7
Files:
  - NEW: `packages/shared/src/games/pong/rng.ts`
  - NEW: `packages/shared/src/games/pong/rng.test.ts`
Depends on: none
Estimate: S (1-3h)
Description:
  1. Implement `mulberry32(seed: number): () => number` — standard 32-bit xorshift variant.
  2. 32-bit arithmetic via `>>> 0` to handle overflow without BigInt.
  3. Output clamped to `[0, 1)` via `/ 0x100000000`.
  4. Write unit test with hardcoded reference vectors for `mulberry32(1337)` first 5 values.
  5. Test 32-bit overflow: `mulberry32(0xFFFFFFFF)` — no NaN, no Infinity, no negative.
  6. fast-check property: 1000 seeds, output always in `[0, 1)`.
Tests:
  - `mulberry32(1337) first 5 values match reference` (RED → GREEN expected)
  - `mulberry32(0xFFFFFFFF) produces no NaN/Infinity/negative` (RED → GREEN expected)
  - `fast-check: any seed → output ∈ [0,1)` (RED → GREEN expected)

---

### T7: Migrate PongPhysics to packages/shared + update resetBall signature

REQs: REQ-S1, REQ-T1, REQ-AC1
Files:
  - NEW: `packages/shared/src/games/pong/physics.ts` (moved + modified)
  - DELETE: `apps/web/src/games/pong/PongPhysics.ts`
  - MODIFY: `packages/shared/package.json` (add `"./src/games/*": "./src/games/*"` export)
Depends on: T6
Estimate: M (3-8h)
Description:
  1. Copy `PongPhysics.ts` to `packages/shared/src/games/pong/physics.ts`.
  2. Change `resetBall` signature to `resetBall(serveTowards: 'left'|'right', rng: () => number): BallState`.
  3. Remove `import { cryptoRandomSignedFloat } from '@/shared/lib/random'` from physics.
  4. Add paddle interpolation clamp: `newY = clamp(currentY + sign(target-currentY) * min(|target-currentY|, MAX_PADDLE_SPEED*dt), bounds)` — tolerance 1.0 (design §7).
  5. Add `"./src/games/*": "./src/games/*"` to `packages/shared/package.json` exports.
  6. Delete original `PongPhysics.ts`.
  7. Write determinism property test: fixed seed + 100 steps → snapshot matches reference; fast-check 1000 runs.
Tests:
  - `stepPhysics(seed, inputs) deepEqual stepPhysics(seed, inputs) for 1000 fast-check runs` (RED → GREEN expected)
  - `resetBall(side, rng) returns valid BallState without importing cryptoRandomSignedFloat` (RED → GREEN expected)
  - `paddle interpolation: full-field teleport input → gradual movement, never jump` (RED → GREEN expected)

---

### T8: Create packages/shared/src/games/pong/types.ts (PongStateSnapshot + shared types)

REQs: REQ-S3 (partial — shared types), REQ-W1
Files:
  - NEW: `packages/shared/src/games/pong/types.ts`
Depends on: T5
Estimate: S (1-3h)
Description:
  1. Export `PongStateSnapshot`, `PongInput`, `PongReplayEntry` interfaces matching design §6 field list.
  2. All fields match exactly: `{duelId, tick, lastProcessedSequenceNumber: {p1,p2}, ball:{x,y,vx,vy}, p1Y, p2Y, score:{p1,p2}, timeRemainingMs, serving}`.
  3. No barrel index; explicit imports only.
  4. `duelId` typed as `string` (JSON serialisation-safe).
Tests:
  - `PongStateSnapshot satisfies TypeScript structural check` (compile-time type test via `expectTypeOf`)

---

### T9: Extend packages/shared/src/types/message.ts with pong:* message types

REQs: REQ-S3
Files:
  - MODIFY: `packages/shared/src/types/message.ts`
Depends on: T8
Estimate: M (3-8h)
Description:
  1. Add to `ClientMessage` union: `pong:paddle_input` `{type, duelId:string, sequenceNumber:number, paddleY:number}` and `pong:resign` `{type, duelId:string}`.
  2. Add to `ServerMessage` union: `pong:game_start` (all fields from REQ-S3 §3), `pong:state_snapshot` (no correlationId — REQ-S3 §4), `pong:score_update`, `pong:opponent_disconnected`, `pong:opponent_reconnected`, `pong:game_over`.
  3. `pong:game_start` includes: `correlationId`, `duelId:string`, `side:'left'|'right'`, `opponentAddress`, `seed:number`, `fieldDimensions:{width:800,height:500}`, `paddleConfig`, `ballConfig`, `pointsToWin:5`, `gameDurationMs:60000`, `snapshotRateHz:30`, `serverTimeMs`.
  4. `pong:game_over` includes `replayHash` typed as `\`0x${string}\``.
  5. All chess union members unchanged; additive diff only.
  6. `pnpm --filter @cryptoduels/web type-check` and `pnpm --filter @cryptoduels/worker type-check` both pass.
Tests:
  - `pong:state_snapshot has no correlationId field` (TypeScript `// @ts-expect-error` guard)
  - `pong:game_start has seed typed as number` (compile-time)

---

### T10: Add pong:paddle_input Zod schemas + rate-limiter bucket in worker

REQs: REQ-W10, REQ-AC4, REQ-WR1
Files:
  - MODIFY: `apps/worker/src/ws/schemas.ts` (add pong:paddle_input and pong:resign Zod schemas)
  - MODIFY: `apps/worker/src/ws/rate-limiter.ts` (add `'pong:paddle_input': {capacity:40, refillRate:30}`)
Depends on: T9
Estimate: M (3-8h)
Description:
  1. Add `pongPaddleInputSchema = z.object({duelId: z.string(), sequenceNumber: z.number().int().nonneg(), paddleY: z.number()})`.
  2. Add `pongResignSchema = z.object({duelId: z.string()})`.
  3. Add token-bucket entry for `'pong:paddle_input'` with capacity=40, refillRate=30 per second.
  4. Global 60 msg/min bucket does NOT apply to messages with own bucket entry.
  5. Rate-exceeded count triggers `ws.close(4003)` at 3 violations (existing policy).
Tests:
  - `pongPaddleInputSchema rejects negative sequenceNumber` (RED → GREEN expected)
  - `rate-limiter: 41st pong:paddle_input in <1s increments violation counter` (RED → GREEN expected)
  - `rate-limiter: 3 violations → ws.close(4003)` (RED → GREEN expected)

---

### T11: 19-file import refactor in apps/web/src/games/pong/

REQs: REQ-F6, REQ-S1
Files:
  - MODIFY: `apps/web/src/games/pong/**/*.{ts,tsx}` (19 files — import path only)
Depends on: T7
Estimate: S (1-3h)
Description:
  1. Run: `sd "from '@/games/pong/PongPhysics'" "from '@cryptoduels/shared/src/games/pong/physics'" apps/web/src/games/pong/**/*.{ts,tsx}` (per design §10).
  2. Update all `resetBall(side)` call sites to `resetBall(side, () => (cryptoRandomSignedFloat() + 1) / 2)` for mock callers.
  3. Prod callers (predictor.ts) will pass `mulberry32(seed)` — handled in T15.
  4. Verify zero files still import from `@/games/pong/PongPhysics` via: `rg "PongPhysics" apps/web/src/games/pong/`.
  5. Run `pnpm --filter @cryptoduels/web type-check` — must pass.
  6. Run existing mock-path Vitest tests — must pass without logic changes.
Tests:
  - `pnpm --filter @cryptoduels/web type-check exits 0` (compile-time gate)
  - Existing mock-path Vitest test suite passes (regression guard)

---

## PHASE 2: Server-side Pong (requires P0 + P1 merged to main)

---

### T12: Create apps/worker/src/games/pong/types.ts (worker-side PongGameState)

REQs: REQ-W1
Files:
  - NEW: `apps/worker/src/games/pong/types.ts`
Depends on: T8 (shared types merged via P1)
Estimate: S (1-3h)
Description:
  1. Define `PongGameState` interface: `{duelId:bigint, seed:number, status:'active'|'ended', inputQueues:{p1:PongInput[], p2:PongInput[]}, lastProcessedSeq:{p1:number,p2:number}, replayLog:PongReplayEntry[], disconnectedSince:bigint|null, p1Address:\`0x${string}\`, p2Address:\`0x${string}\`, startedAtNs:bigint, isBot:boolean}`.
  2. Define `PongGame` interface wrapping `PongGameState` with WS socket refs.
  3. Types derived from but not re-exporting shared types — separate namespace.
Tests:
  - Compile-time structural check via `expectTypeOf` in a `.d.test.ts` file

---

### T13: Create apps/worker/src/games/pong/game-manager.ts (PongGameManager core)

REQs: REQ-W1, REQ-W4, REQ-W9, REQ-WR3
Files:
  - NEW: `apps/worker/src/games/pong/game-manager.ts`
Depends on: T12, T5
Estimate: L (8-16h)
Description:
  1. `games: Map<bigint, PongGame>`, `playerToGame: Map<\`0x${string}\`, bigint>`.
  2. `createGame(duelId, seed, p1, p2, sockets, isBot?)` — throws `QUEUE_FULL` error if `games.size >= 20`.
  3. `stepAllGames(dtNs: bigint)` — drains inputQueues then calls `stepPhysics` from shared physics.
  4. `broadcastSnapshots(tick)` — every even tick; skip socket not `OPEN`; skip if `ws.bufferedAmount > PONG_BACKPRESSURE_THRESHOLD`; log `backpressure_drop` on skip.
  5. `handleInput(address, input)` — look up game, delegate to anticheat (T14), enqueue.
  6. `handleDisconnect(address)` — freeze paddle, set `disconnectedSince = hrtime.bigint()`, broadcast `pong:opponent_disconnected`.
  7. `handleReconnect(address, newSocket)` — clear `disconnectedSince`, broadcast `pong:opponent_reconnected`.
  8. `removeGame(duelId)` — remove from both maps.
Tests:
  - `createGame at capacity 20 throws QUEUE_FULL` (RED → GREEN expected)
  - `stepAllGames with empty games map is no-op` (RED → GREEN expected)
  - `broadcastSnapshots skips socket above PONG_BACKPRESSURE_THRESHOLD and logs backpressure_drop` (RED → GREEN expected)

---

### T14: Create apps/worker/src/games/pong/anticheat.ts

REQs: REQ-W3, REQ-AC1, REQ-AC2, REQ-AC3, REQ-T3
Files:
  - NEW: `apps/worker/src/games/pong/anticheat.ts`
  - NEW: `apps/worker/src/games/pong/anticheat.test.ts`
Depends on: T12, T7
Estimate: M (3-8h)
Description:
  1. `validateInput(game, input, ws)` → returns `ValidatedInput | 'drop' | 'close'`.
  2. Sequence validation (REQ-AC2): backwards → drop+log; duplicate ≥3 in 5s → `ws.close(4004)`; gap ≤5 → accept; gap >5 → accept+log `large_gap`.
  3. Speed clamp (REQ-AC1): `newY = clamp(currentY + sign * min(|delta|, MAX_PADDLE_SPEED*dt), bounds)`; tolerance 1.0.
  4. Speed-clamp ≥5 in rolling 10s → `ws.close(4004, 'anticheat_violation')`.
  5. All counters per-player; rolling windows (sliding, not fixed bucket).
  6. Structured log: `{action:'pong:anticheat:speed_clamp', duelId, playerSlot, requestedDelta, clampedDelta, timestamp}`.
  7. Close events logged: `{action:'anticheat:close', duelId, playerSlot, reason, violationCount, timestamp}`.
Tests:
  - `teleport input → resulting delta ≤ MAX_PADDLE_SPEED*dt` (RED → GREEN expected)
  - `backwards seq → drop; violation counter unchanged` (RED → GREEN expected)
  - `duplicate seq × 3 in 5s → ws.close(4004)` (RED → GREEN expected)
  - `gap=5 → accept, no log; gap=6 → accept + large_gap log` (RED → GREEN expected)
  - `speed-clamp × 5 in 10s → ws.close(4004)` (RED → GREEN expected)

---

### T15: Create apps/worker/src/games/pong/loop.ts (60Hz fixed-timestep accumulator)

REQs: REQ-W2, REQ-W4, REQ-P1, REQ-P2
Files:
  - NEW: `apps/worker/src/games/pong/loop.ts`
  - NEW: `apps/worker/src/games/pong/loop.test.ts`
Depends on: T13
Estimate: M (3-8h)
Description:
  1. `setInterval(8)` wake; accumulator using `process.hrtime.bigint()`.
  2. `accumulatorNs += clamp(frameNs, 0n, 250_000_000n)` on each wake.
  3. Inner loop: `while accumulatorNs >= FIXED_DT_NS` → `manager.stepAllGames(FIXED_DT_NS)`, `accumulatorNs -= FIXED_DT_NS`, `tick++`.
  4. `if tick % 2 === 0` → `manager.broadcastSnapshots(tick)`.
  5. `start()` / `stop()` lifecycle; `stop()` clears interval.
  6. Drift test: run 60s simulated loop, assert cumulative drift ≤ 100ms.
Tests:
  - `accumulatorNs: 300ms GC pause → capped at 250ms, no spiral-of-death` (RED → GREEN expected)
  - `60s simulated loop: cumulative drift ≤ 100ms` (RED → GREEN expected)
  - `snapshot broadcast occurs only on even ticks` (RED → GREEN expected)

---

### T16: Create apps/worker/src/games/pong/bot.ts (PongBot server-side)

REQs: REQ-W8, REQ-T5
Files:
  - NEW: `apps/worker/src/games/pong/bot.ts`
  - NEW: `apps/worker/src/games/pong/bot.test.ts`
Depends on: T13, T14
Estimate: M (3-8h)
Description:
  1. `PongBot.computeTarget(state: PongGameState, dtMs: number, difficulty: 'easy'|'normal'|'hard'): number`.
  2. Difficulty params: easy=280ms/±40jitter/70%; normal=140ms/±20jitter/90%; hard=60ms/±8jitter/99%.
  3. Bot input pushed to bot input queue with server-assigned `seq` (monotonic, independent from human seq).
  4. Bot input traverses same `anticheat.validateInput` path as human input.
  5. `isBot=true` games skip disconnect grace timer path.
  6. `PONG_BOT_DIFFICULTY` env var; missing → `'normal'`.
Tests:
  - `easy bot: average react delay ~280ms (±30ms), accuracy ~70% of rally shots returned` (RED → GREEN expected)
  - `normal bot: average react delay ~140ms (±30ms), accuracy ~90%` (RED → GREEN expected)
  - `hard bot: average react delay ~60ms (±30ms), accuracy ~99%` (RED → GREEN expected)
  - `bot input traverses anticheat path` (RED → GREEN expected)

---

### T17: Create apps/worker/src/games/pong/resolver.ts (replayHash + on-chain call)

REQs: REQ-W6, REQ-W7, REQ-T4, REQ-T6
Files:
  - NEW: `apps/worker/src/games/pong/resolver.ts`
Depends on: T13, T9 (pong:game_over type)
Estimate: M (3-8h)
Description:
  1. `computeReplayHash(seed, inputs: PongReplayEntry[]): \`0x${string}\`` — `keccak256(toBytes(JSON.stringify({seed, inputs})))`.
  2. Empty inputs → valid hash of `{seed, inputs:[]}`.
  3. `resolve(game, winner: 'p1'|'p2'|null)` — winner → `resolveSkillDuel(BigInt(duelId), 0|1, replayHash)`, draw → `resolveSkillDuelDraw(BigInt(duelId), replayHash)`.
  4. winnerIndex: player1=0, player2=1.
  5. Uses existing `apps/worker/src/operator/` nonce queue.
  6. Tx failure → retry via queue; exhausted → CRITICAL log; game held for manual intervention.
  7. `NotSkillGame` revert → CRITICAL + no retry; `DuelNotActive` revert → WARNING + `removeGame`.
  8. Sudden-death sub-state: `timeRemainingMs <= 0 && tied && SUDDEN_DEATH_MAX_MS(30s) exceeded` → deterministic winner from `mulberry32(seed)` + audit log.
  9. Replay log discarded after resolve completes.
  10. Structured log: `{action:'pong:resolved', duelId, winner, replayHash, txHash, timestamp}`.
Tests:
  - `computeReplayHash with empty inputs returns deterministic 0x hex` (RED → GREEN expected)
  - `two identical seed+inputs produce identical replayHash` (RED → GREEN expected)
  - `NotSkillGame revert → CRITICAL log, no retry, game NOT removed automatically` (RED → GREEN expected)

---

### T18: Wire pong:* WS routing — handlers.ts + HandlerDeps + index.ts

REQs: REQ-WR1, REQ-WR2, REQ-WR3, REQ-WR4, REQ-W5
Files:
  - MODIFY: `apps/worker/src/ws/handlers.ts` (add HandlerDeps.pongManager, route pong:paddle_input, pong:resign)
  - MODIFY: `apps/worker/src/index.ts` (instantiate PongGameManager, pass to deps)
  - MODIFY: `apps/worker/src/ws/saga/create-duel-saga.ts` (extend SKILL_GAME_TYPES to include 4)
  - MODIFY: `apps/worker/src/events/processor.ts` (handle DuelCreated for gameType=4)
Depends on: T13, T14, T10, T17
Estimate: L (8-16h)
Description:
  1. `HandlerDeps.pongManager?: PongGameManager`.
  2. `PongGameManager` instantiated in `index.ts` alongside `chessManager`; passed to `HandlerDeps`.
  3. Handlers guard: `if (!deps.pongManager) → INTERNAL_ERROR`.
  4. Route `pong:paddle_input`: Zod parse → participant check (`playerToGame.get(ws.address) === duelId`) → `pongManager.handleInput`.
  5. Route `pong:resign`: Zod parse → participant check → forfeit resolution via `resolver.resolve(game, opponent)`.
  6. Unknown `pong:*` types → `UNKNOWN_MESSAGE_TYPE` error.
  7. `SKILL_GAME_TYPES` includes `3` and `4`; Pong path → `pongManager.createGame` + emit `pong:game_start`.
  8. `DuelCreated` for gameType=4: generate 32-bit seed via `crypto.getRandomValues(new Uint32Array(1))[0]`; emit `pong:game_start` to both players; playerSlot=1 → `'left'`, playerSlot=2 → `'right'`.
  9. Manager at capacity → CRITICAL log + cancel on-chain.
  10. Chess `DuelCreated` handling unchanged.
Tests:
  - `pong:paddle_input from non-participant → game-not-found error` (RED → GREEN expected)
  - `pong:resign triggers forfeit resolution` (RED → GREEN expected)
  - `DuelCreated gameType=4 creates PongGame and emits pong:game_start` (RED → GREEN expected)

---

### T19: Apply pong-specific backpressure threshold in sessions.ts

REQs: REQ-W11
Files:
  - MODIFY: `apps/worker/src/ws/sessions.ts` (per-game-type threshold override)
Depends on: T13, T5
Estimate: S (1-3h)
Description:
  1. After `pong:game_start` is sent to a session, mark session as `gameType: 'pong'`.
  2. Session reads `PONG_BACKPRESSURE_THRESHOLD` (8192) when `gameType === 'pong'`, default chess threshold otherwise.
  3. Stalled socket detected in ≤1.5s at 30Hz × 280B per snapshot.
  4. Lobby sessions (not yet in a game) use default threshold.
Tests:
  - `pong session uses 8192B threshold; chess session keeps default` (RED → GREEN expected)
  - `lobby session uses default threshold` (RED → GREEN expected)

---

### T20: PongGameManager integration test — full 5-point game with 2 mock clients

REQs: REQ-T4, REQ-T8 (partial — coverage), REQ-W1, REQ-W2, REQ-W4, REQ-W9
Files:
  - NEW: `apps/worker/src/games/pong/game-manager.test.ts`
  - NEW: `apps/worker/src/games/pong/loop.test.ts` (drift assertion)
Depends on: T13, T14, T15, T17, T18
Estimate: L (8-16h)
Description:
  1. Two mock WS clients complete a 5-point game (simulate 60Hz inputs via fake timers).
  2. Assert `resolveSkillDuel` called exactly once with correct `winnerIndex` and valid `replayHash`.
  3. Verify 60s loop drift ≤ 100ms using fake `process.hrtime.bigint()` injection.
  4. Verify seq gap policy table: all rows from REQ-AC2 (backwards/duplicate/gap≤5/gap>5).
  5. Verify snapshot broadcast at every even tick.
  6. Disconnect at t=10s → `pong:opponent_disconnected` emitted; no reconnect within 5s → forfeit at t=15s.
  7. Vitest `--pool=forks`.
Tests:
  - `full 5-point game: resolveSkillDuel called exactly once` (RED → GREEN expected)
  - `loop drift: 60s simulation ≤ 100ms cumulative` (RED → GREEN expected)
  - `disconnect → grace 5s → forfeit: resolveSkillDuel(winner=opponent)` (RED → GREEN expected)
  - Seq gap policy table: 4 rows verified

---

## PHASE 3: Frontend production mode (requires Phase 2 merged to main)

---

### T21: Create apps/web/src/games/pong/predictor.ts (input buffer + reconciliation)

REQs: REQ-F2, REQ-F3, REQ-T2
Files:
  - NEW: `apps/web/src/games/pong/predictor.ts`
  - NEW: `apps/web/src/games/pong/predictor.test.ts`
Depends on: T7, T11 (physics and rng from shared)
Estimate: M (3-8h)
Description:
  1. `onLocalInput(targetY)` — seq=`++nextSeq`, push to ring buffer (cap 64), `applyInputLocally(localState, targetY)`, dispatch `pong:paddle_input`.
  2. Network dispatch throttled to 30Hz: coalesce inputs in 33ms window, send only latest targetY.
  3. `onSnapshot(snap)` — `ackSeq = snap.lastProcessedSequenceNumber[mySide]`; prune `buffer` entries with `seq <= ackSeq`; `localState = adoptSnapshot(snap)`; replay remaining buffer in ascending seq order.
  4. Ball and opponent paddle taken directly from snapshot (never locally predicted).
  5. `adoptSnapshot` sets ALL physics fields: ball, paddles, score, timeRemainingMs.
  6. Buffer overflow (65th entry) → evict oldest.
Tests:
  - `ackSeq=5, buffer=[4,5,6,7] → post-reconcile buffer=[6,7]; state=snapshot+replay(6,7)` (RED → GREEN expected)
  - `65th input evicts oldest entry; buffer length stays at 64` (RED → GREEN expected)
  - `ackSeq > lastSentSeq → buffer fully drained, no panic` (RED → GREEN expected)

---

### T22: Modify PongGame.tsx — production mode WS switch + pong:game_start init

REQs: REQ-F1, REQ-F4
Files:
  - MODIFY: `apps/web/src/games/pong/PongGame.tsx`
Depends on: T21, T9 (pong:* types)
Estimate: M (3-8h)
Description:
  1. `IS_MOCK_MODE = process.env.NEXT_PUBLIC_PONG_MOCK === 'true'` gate (preserves existing mock bot path).
  2. Prod path: mount WS event listeners for `pong:game_start`, `pong:state_snapshot`, `pong:score_update`, `pong:game_over`, `pong:opponent_disconnected`, `pong:opponent_reconnected`.
  3. On `pong:game_start`: `mulberry32(seed)` instance stored, `side`/`duelId`/`fieldDimensions` stored; inputs buffered before game_start are flushed.
  4. On `pong:state_snapshot`: delegate to `predictor.onSnapshot(snap)`.
  5. On `pong:game_over`: call `onGameOver` with server-authoritative result; ignore local physics state.
  6. All listeners cleaned up in `useEffect` teardown.
  7. No `useMemo`/`useCallback` — React Compiler active.
Tests:
  - `pong:game_start initializes mulberry32(seed) instance and stores side` (RED → GREEN expected)
  - `pong:game_over calls onGameOver with server result, ignoring local state` (RED → GREEN expected)
  - `listeners cleaned up on unmount before game_over` (RED → GREEN expected)

---

### T23: Modify apps/web/src/games/pong/usePongInput.ts — touch input at 30Hz

REQs: REQ-F5
Files:
  - MODIFY: `apps/web/src/games/pong/usePongInput.ts`
Depends on: T22
Estimate: S (1-3h)
Description:
  1. Add `touchmove` listener with `e.preventDefault()` to suppress scroll.
  2. `touches[0].clientY` mapped to game-field Y coords (same math as `mousemove`).
  3. Throttled to 30Hz with 33ms coalescing — same mechanism as predictor dispatch.
  4. Multi-touch: only `touches[0]` used.
  5. Cleanup on unmount via returned cleanup function from `useEffect`.
Tests:
  - `touchmove fires onPaddleInput with correct field Y` (RED → GREEN expected)
  - `rapid touchmove events within 33ms window: only last value dispatched` (RED → GREEN expected)
  - `multi-touch: only first touch point used` (RED → GREEN expected)

---

### T24: Disconnect banner UI in PongGame.tsx

REQs: REQ-F4, REQ-T6 (partial)
Files:
  - MODIFY: `apps/web/src/games/pong/PongGame.tsx`
Depends on: T22
Estimate: S (1-3h)
Description:
  1. On `pong:opponent_disconnected`: show banner `"Esperando oponente — {N}s"` (Spanish RAE); fade-in 200ms.
  2. Banner: centered horizontal, 24px below score row.
  3. `setInterval(1000)` decrements N from 5→0; cleared on reconnect or game-over.
  4. Duplicate `pong:opponent_disconnected` → reset to 5s, no duplicate interval.
  5. Accessibility: `role="status"`, `aria-live="polite"`, focus NOT moved.
  6. On `pong:opponent_reconnected`: fade-out 200ms, banner removed.
  7. On `pong:game_over`: banner replaced by existing game-over modal.
  8. NOT rendered when `isBot=true`.
  9. Colors via CSS tokens only — no hex literals; no `h-screen` — use `min-h-[100dvh]`.
Tests:
  - `pong:opponent_disconnected renders banner with countdown 5→0` (RED → GREEN expected)
  - `duplicate pong:opponent_disconnected resets to 5s without duplicate interval` (RED → GREEN expected)
  - `pong:opponent_reconnected removes banner with fade-out` (RED → GREEN expected)
  - `isBot=true: banner never shown` (RED → GREEN expected)

---

### T25: Extend WebSocketProvider to expose pong:* events

REQs: REQ-F1, REQ-WR1
Files:
  - MODIFY: `apps/web/src/ws/WebSocketProvider.tsx` (or equivalent WS provider)
Depends on: T9, T22
Estimate: S (1-3h)
Description:
  1. Locate the existing WebSocketProvider; confirm it dispatches typed events.
  2. Add subscriptions for all `pong:*` server → client message types from T9.
  3. Expose `subscribe(type: 'pong:game_start'|..., cb)` pattern matching existing chess event subscriptions.
  4. No global handler for pong:* — listeners registered per-game-component mount.
Tests:
  - `subscribe('pong:game_start', cb) receives message when server sends pong:game_start` (RED → GREEN expected)
  - `unsubscribe removes listener; no stale callbacks after unmount` (RED → GREEN expected)

---

## PHASE 4: On-chain integration + E2E (requires Phase 3 merged to main)

---

### T26: Admin tx script — setSkillGameType(4, true) on Saigon

REQs: REQ-C1
Files:
  - NEW: `scripts/set-skill-game-type.ts` (deployment op script)
Depends on: none (can be written ahead of time)
Estimate: S (1-3h)
Description:
  1. Script calls `setSkillGameType(4, true)` via admin wallet on Saigon.
  2. Waits for tx confirmation; logs `{action:'admin:setSkillGameType', gameType:4, txHash, timestamp}`.
  3. Verifies `isSkillGameType[4]` returns `true` post-tx via read call.
  4. Script exits non-zero if post-tx verification fails.
  5. Add npm script: `pnpm --filter @cryptoduels/worker exec:set-skill-game-type`.
Tests:
  - `post-tx read: isSkillGameType[4] === true` (deployment verification, not unit test)

---

### T27: Integration test — resolveSkillDuel accepts gameType=4 on Saigon

REQs: REQ-C2, REQ-W7
Files:
  - NEW: `apps/worker/src/games/pong/resolver.integration.test.ts`
Depends on: T26 (admin tx must be executed first), T17
Estimate: M (3-8h)
Description:
  1. Fork Saigon state (or use live Saigon testnet).
  2. Create a gameType=4 duel, resolve via `resolveSkillDuel(duelId, 0, replayHash)`.
  3. Assert `SkillDuelResolved` event emitted with `gameType=4`.
  4. Assert USDC balance invariant holds: `sum(balances[]) + totalEscrow == USDC.balanceOf(contract)`.
  5. Assert `NotSkillGame` revert when `isSkillGameType[4]=false`.
Tests:
  - `resolveSkillDuel(gameType=4) emits SkillDuelResolved event` (RED → GREEN expected)
  - `NotSkillGame revert when isSkillGameType[4]=false` (RED → GREEN expected)
  - `USDC invariant holds post-resolution` (RED → GREEN expected)

---

### T28: E2E Playwright — two-tab Pong duel from lobby to resolution

REQs: REQ-T6, REQ-F1, REQ-F4, REQ-C1, REQ-C2
Files:
  - NEW: `apps/web/e2e/pong-duel.spec.ts`
Depends on: T26, T22, T24, T25, T18
Estimate: L (8-16h)
Description:
  1. Two browser tabs; both sign in (SIWE) and reach Pong lobby.
  2. Both tabs reach Pong game screen after `pong:game_start`.
  3. Simulate game until 5 points scored (drive inputs via Playwright).
  4. Both tabs receive `pong:game_over`; winner UI modal shown.
  5. Assert `resolveSkillDuel` confirmed in Saigon explorer (tx receipt + event).
  6. Assert winner USDC balance reflects prize (read contract balance before + after).
  7. Measure P95 input→snapshot RTT < 100ms over game duration.
  8. Assert no `h-screen` in viewport — only `min-h-[100dvh]` (WCAG viewport fix).
Tests:
  - `two tabs complete 5-point game; pong:game_over received by both` (RED → GREEN expected)
  - `resolveSkillDuel confirmed on Saigon; winner USDC balance updated` (RED → GREEN expected)
  - `P95 input→snapshot RTT < 100ms` (RED → GREEN expected)
  - `viewport uses min-h-[100dvh], not h-screen` (RED → GREEN expected)

---

### T29: Load test — 20 concurrent Pong games sustained 60s

REQs: REQ-T8, REQ-P1, REQ-P2, REQ-P3
Files:
  - NEW: `apps/worker/src/games/pong/load.test.ts` (gated via `pnpm test:load`)
Depends on: T20, T15
Estimate: L (8-16h)
Description:
  1. Spin up 20 concurrent `PongGame` instances in-process with mock WS sockets.
  2. Simulate 30Hz inputs from both players for 60s.
  3. Assert: no crash, no `QUEUE_FULL` during run.
  4. Assert cumulative drift ≤ 100ms.
  5. Assert JSON serialisation ≤ 4ms/sec/duel median; ≤ 8ms/sec/duel p99.
  6. Assert heap peak ≤ 5MB (20 × 250KB).
  7. Gate under `pnpm test:load` script (not included in default `pnpm test` run).
  8. Upgrade gate documented: drift<50ms AND JSON ser<4ms/sec/duel AND Railway egress <50% plan cap.
Tests:
  - `20 concurrent games × 30Hz × 60s: no crash, no QUEUE_FULL` (RED → GREEN expected)
  - `cumulative drift ≤ 100ms` (RED → GREEN expected)
  - `JSON ser median ≤ 4ms/sec/duel` (RED → GREEN expected)
  - `heap peak ≤ 5MB` (RED → GREEN expected)

---

### T30: mulberry32 cross-engine determinism property test

REQs: REQ-T7, REQ-S2
Files:
  - NEW: `packages/shared/src/games/pong/rng.property.test.ts`
Depends on: T6
Estimate: S (1-3h)
Description:
  1. fast-check property: 1000 seeds, `mulberry32(seed)` called N=100 times → all values in `[0, 1)`.
  2. Reference vector test: `mulberry32(1337)` first 5 values hardcoded.
  3. 32-bit overflow: `mulberry32(0xFFFFFFFF)` first 10 values — no NaN, no Infinity, no negative.
  4. Cross-engine reproducibility note: server-only determinism is sufficient for hash (V8 only); this test runs under Node/V8.
Tests:
  - `fast-check 1000 seeds: all outputs ∈ [0,1)` (RED → GREEN expected)
  - `mulberry32(0xFFFFFFFF): no degenerate output in first 10 values` (RED → GREEN expected)

---

## DAG / Critical path

```
T1 → T2 → T3 → T4          (P0 branch, gates P2)
T5                            (P1, independent)
T6                            (P1, independent)
T6 → T7 → T11               (P1 physics migration)
T5 → T8                      (P1 types)
T8 → T9 → T10               (P1 protocol)
                              ↓ (both P0 + P1 merged)
T8 → T12 → T13 → T14 → T15 → T16 → T17 → T18 → T19 → T20   (P2 sequential core)
                              ↓ (P2 merged)
T7 + T11 → T21 → T22 → T23 → T24 → T25   (P3 frontend)
                              ↓ (P3 merged)
T26 → T27 → T28              (P4 on-chain + E2E)
T20 → T29                    (P4 load test — can start from P2)
T6 → T30                     (P4 property test — can start from P1)
```

**Critical path**: T1→T2→T3→T4 (P0) ‖ T5→T6→T7→T8→T9→T10→T11 (P1) → T12→T13→T14→T15→T16→T17→T18→T19→T20 (P2) → T21→T22→T23→T24→T25 (P3) → T26→T27→T28 (P4)

---

## Parallelizable groups

**Within Phase 0:**
- T1, T2, T3 are sequential. T4 is the regression gate.

**Between Phase 0 and Phase 1:**
- P0 (T1–T4) and P1 (T5–T11) are fully parallel.

**Within Phase 1:**
- T5, T6 — fully parallel (constants and RNG — no deps).
- T7 depends on T6; T8 depends on T5; T9 depends on T8; T10 depends on T9.
- T11 depends on T7 (physics moved first).

**Within Phase 2:**
- T12 starts immediately once P1 types are merged.
- T13 + T15 can overlap (game-manager core vs loop scaffold), but T15 calls T13.
- T14 can be written in parallel with T13 once T12 is done.
- T16 (bot) can be developed in parallel with T15 (loop) once T13 is done.
- T17 (resolver) can be developed in parallel with T15/T16 once T13 is done.
- T18 depends on T13, T14, T10, T17 — final wiring task.

**Within Phase 3:**
- T21 (predictor) and T25 (WS provider) can be written in parallel.
- T22 depends on T21; T23 and T24 depend on T22 but are parallel to each other.

**Within Phase 4:**
- T26 (admin tx script) can be written from day 1.
- T30 (mulberry32 property test) can be run once T6 is merged.
- T29 (load test) can be run once T20 is merged (P2).

---

## REQ Coverage

All 44 spec REQs referenced at least once:

| REQ | Covered by |
|-----|------------|
| REQ-S1 | T7, T11 |
| REQ-S2 | T6, T30 |
| REQ-S3 | T9 (all 7 sub-criteria) |
| REQ-S4 | T5 |
| REQ-W1 | T12, T13 |
| REQ-W2 | T15 |
| REQ-W3 | T14 |
| REQ-W4 | T13, T15 |
| REQ-W5 | T18 |
| REQ-W6 | T17 |
| REQ-W7 | T17 |
| REQ-W8 | T16 |
| REQ-W9 | T13 |
| REQ-W10 | T10 |
| REQ-W11 | T19 |
| REQ-WR1 | T10, T18 |
| REQ-WR2 | T18 |
| REQ-WR3 | T18 |
| REQ-WR4 | T18 |
| REQ-F1 | T22, T28 |
| REQ-F2 | T21 |
| REQ-F3 | T21 |
| REQ-F4 | T22, T24, T28 |
| REQ-F5 | T23 |
| REQ-F6 | T11 |
| REQ-AC1 | T7, T14 |
| REQ-AC2 | T14 |
| REQ-AC3 | T14 |
| REQ-AC4 | T10 |
| REQ-C1 | T26, T28 |
| REQ-C2 | T27, T28 |
| REQ-T1 | T7, T11 |
| REQ-T2 | T21 |
| REQ-T3 | T14, T10 |
| REQ-T4 | T13, T15, T17, T18, T20 |
| REQ-T5 | T16 |
| REQ-T6 | T17, T22, T24, T28 |
| REQ-T7 | T6, T30 |
| REQ-T8 | T20, T29 |
| REQ-P1 | T15, T29 |
| REQ-P2 | T15, T29 |
| REQ-P3 | T29 |
| REQ-P4 | T21 (prediction within rAF frame — no async yield) |
| REQ-P5 | T28 |

> **Orphan analysis**: REQ-P4 (client input-to-visual ≤16ms) is cross-cutting and enforced by the architecture of T21 (synchronous `applyInputLocally` in rAF, no async yield in prediction path). No dedicated test task — the constraint is structural; violation would require explicit async in T21 which is prohibited by the description. Documented here; not an oversight.

---

## Total summary

- **Total tasks**: 30
- **Phase breakdown**: P0=4 | P1=7 | P2=9 | P3=5 | P4=5
- **Estimated effort**:
  - S (1-3h): T1, T2, T3, T5, T6, T8, T11, T12, T19, T23, T24, T25, T26, T30 = 14 tasks × avg 2h = ~28h
  - M (3-8h): T4, T7, T9, T10, T14, T15, T16, T17, T21, T22, T27 = 11 tasks × avg 5.5h = ~60h
  - L (8-16h): T13, T18, T20, T28, T29 = 5 tasks × avg 12h = ~60h
  - **Total estimate: ~95–175 hours**
- **Critical path length**: ~70-100h (sequential backbone T1→...→T28)
- **Parallelizable savings**: ~25-40h (P0 ‖ P1, bot ‖ resolver ‖ loop in P2, predictor ‖ WS provider in P3)
