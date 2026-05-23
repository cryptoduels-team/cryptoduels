# Design: Pong real-time multiplayer enterprise-grade (pong-end-to-end)

> **Status**: designed
> **Date**: 2026-05-23
> **Branch**: `feature/pong-end-to-end` (SDD artifacts only)
> **Artifact store**: hybrid (engram `sdd/pong-end-to-end/design` + this file)
> **Inputs**: Exploration Engram #2031, Proposal Engram #2033 + `openspec/changes/pong-end-to-end/proposal.md`
> **Next phase**: `sdd-spec` (formal Zod contracts, server APIs, test specs)
> **Word budget note**: this artifact intentionally exceeds the 800-word skill default. The task contract demanded 13 sections including diagrams, pseudocode, message catalog, and per-decision justification (≥3-4k words). The SKILL's "Architecture decisions as tables" rule is honored throughout.

---

## 1. Overview

This design closes the seven quantitative open questions from the proposal and locks the implementation algorithm so `sdd-spec` can write Zod schemas and test contracts without re-litigating architecture.

We are building **server-authoritative real-time netcode** for Pong, using **simple reconciliation with input replay** (Slither.io / Agar.io family). The server is the only physics simulation that matters; the client renders prediction for input responsiveness and reconciles on every snapshot. The choice was locked in proposal §3.1 and is NOT reopened here.

Why this design and not another: lockstep is incompatible with mobile tab throttling + Node `setInterval` drift; snapshot interpolation adds render-in-the-past latency that hurts a 60s fast-paced game; GGPO rollback is overkill complexity for a 2-paddle game where recovery is one snapshot (33ms) away. Industry references that converge on this same answer for similar workloads: Gabriel Gambetta's *Fast-Paced Multiplayer* series, Glenn Fiedler's *Networked Physics* and *Fix Your Timestep!*, and Valve's *Source Multiplayer Networking* wiki.

---

## 2. Architecture diagrams

### 2.1 Component diagram

```
┌──────────────────────────┐                  ┌────────────────────────────────────┐
│  Browser (iOS / Android) │                  │  apps/worker (Node single thread)  │
│  apps/web                │                  │                                    │
│  ┌────────────────────┐  │   pong:*  WS     │  ┌──────────────────────────────┐  │
│  │ PongGame.tsx       │◄─┼──────────────────┼─►│ ws/handlers.ts (pong cases)  │  │
│  │ usePongInput       │  │  (JSON, single   │  │ ws/schemas.ts (Zod)          │  │
│  │ usePongGameLoop    │  │   port :PORT)    │  │ ws/rate-limiter.ts           │  │
│  │ ┌────────────────┐ │  │                  │  └──────────────┬───────────────┘  │
│  │ │ Client         │ │  │                  │                 ▼                  │
│  │ │ predictor +    │ │  │                  │  ┌──────────────────────────────┐  │
│  │ │ reconciler     │ │  │                  │  │ games/pong/PongGameManager   │  │
│  │ │ + input buffer │ │  │                  │  │  - Map<duelId, PongGame>     │  │
│  │ └───────┬────────┘ │  │                  │  │  - input queues per player   │  │
│  └─────────┼──────────┘  │                  │  │  - replay log (input log)    │  │
│            │             │                  │  │  - orphan-handler 5s grace   │  │
│  ┌─────────▼──────────┐  │                  │  └──────┬────────────┬──────────┘  │
│  │ shared physics     │  │                  │         │            │             │
│  │ (mulberry32 + step)│  │                  │         ▼            ▼             │
│  └────────────────────┘  │                  │  ┌──────────────┐ ┌────────────┐   │
└──────────────────────────┘                  │  │ loop.ts 60Hz │ │ resolver   │   │
        ▲                                     │  │ fixed step + │ │ keccak256  │   │
        │ imports same module                 │  │ hrtime drift │ │ replayHash │   │
        │                                     │  └──────┬───────┘ └─────┬──────┘   │
        │                                     │         │               │          │
┌───────┴──────────────────────────┐          │         │               ▼          │
│ packages/shared                  │          │         │       ┌────────────────┐ │
│  src/games/pong/physics.ts       │◄─────────┼─────────┘       │ PvP contract   │ │
│  src/games/pong/rng.ts (mul32)   │          │                 │ resolveSkill   │ │
│  src/types/message.ts (pong:*)   │          │                 │ Duel(...)      │ │
└──────────────────────────────────┘          │                 └────────────────┘ │
                                              └────────────────────────────────────┘
```

### 2.2 Sequence — one server tick

```
loop.ts                PongGameManager        physics (shared)        SessionManager
   │                          │                       │                       │
   │ tick(now=hrtime)         │                       │                       │
   ├─────────────────────────►│                       │                       │
   │                          │ drainInputQueue       │                       │
   │                          │ (asc by seq)          │                       │
   │                          │ ───── for each input: │                       │
   │                          │       clampTarget()   │                       │
   │                          │       lastProcessed   │                       │
   │                          │       Seq[player]=seq │                       │
   │                          │                       │                       │
   │                          │ accumulator += dtReal │                       │
   │                          │ while ≥ FIXED_DT:     │                       │
   │                          │ ──► step(state, dt) ─►│ updateBall, paddles,  │
   │                          │     accumulator -=    │ collision, score      │
   │                          │     FIXED_DT          │                       │
   │                          │                       │                       │
   │                          │ if tick % 2 == 0:     │                       │
   │                          │ buildSnapshot()       │                       │
   │                          │ broadcast 30Hz ──────────────────────────────►│ notifyPlayers
   │                          │                       │                       │
   │                          │ if scored: emit       │                       │
   │                          │   pong:score_update   │                       │
   │                          │ if ended: emit        │                       │
   │                          │   pong:game_over →    │                       │
   │                          │   resolver           │                       │
```

### 2.3 Sequence — client reconciliation

```
PongGame              Predictor            InputBuffer        WS              Server
   │ user moves         │                       │             │                 │
   ├───────────────────►│ applyLocal(input)     │             │                 │
   │                    ├──────────────────────►│ push(seq,Y) │                 │
   │                    │ predictedState        │             │                 │
   │◄───────────────────┤                       │             │                 │
   │ render(predicted)  │                       │             │                 │
   │                    │ send pong:paddle_input(seq,Y)─────►│ ───────────────►│
   │                                                          │                 │
   │◄────────────── pong:state_snapshot ─────────────────────┤◄────────────────┤
   │                    │ reconcile(snapshot)   │             │                 │
   │                    ├──────────────────────►│ prune ≤ ack │                 │
   │                    │ state = snapshot      │             │                 │
   │                    │ replay buffer >ack ──►│             │                 │
   │ render(corrected)  │                       │             │                 │
```

### 2.4 State machine — game lifecycle

```
                  pong:game_start (server)
                          │
                          ▼
              ┌──────────────────────┐
              │       SERVING        │ ◄────────┐
              │ (SERVE_PAUSE_MS=800) │          │
              └──────────┬───────────┘          │
                         │ pause expired        │
                         ▼                      │ score event
              ┌──────────────────────┐          │
              │       PLAYING        │ ─────────┤
              │  60Hz loop active    │          │
              └──────┬───────────┬───┘          │
              score  │           │ disconnect   │
                     ▼           ▼              │
       ┌──────────────────┐  ┌──────────────────┐
       │     SCORED       │  │   DISCONNECTED   │
       │ (pong:score_     │  │ (5s grace, ball  │
       │  update emitted) │  │  CONTINUES)      │
       └─────────┬────────┘  └────────┬─────────┘
                 │                    │ reconnect → PLAYING
                 │ winnerReached      │ timeout 5s → forfeit
                 │ || timer expired   │
                 ▼                    ▼
              ┌──────────────────────┐
              │        ENDED         │
              │ pong:game_over +     │
              │ resolveSkillDuel(    │
              │   duelId, winner,    │
              │   replayHash)        │
              └──────────────────────┘
```

Sudden-death sub-state lives inside PLAYING after `timeRemainingMs<=0 && score.p1==score.p2`; server decides next score wins (capped at `SUDDEN_DEATH_MAX_MS=30s`, after which server picks winner deterministically from `mulberry32` and logs an audit event).

---

## 3. Server-side detailed design

### 3.1 Loop algorithm — fixed-timestep accumulator with `hrtime.bigint()` drift correction

Why fixed timestep: floating-point physics is order-and-magnitude sensitive. Variable `dt` produces a different trajectory each run from the same input log; replay determinism (and therefore `keccak256(replayHash)` consistency for on-chain dispute resolution) requires that physics steps be bit-identical given identical inputs. Reference: Glenn Fiedler, *Fix Your Timestep!* (gafferongames.com).

```ts
// apps/worker/src/games/pong/loop.ts (pseudocode)
const FIXED_DT_NS = 16_666_667n;        // 16.667ms in ns ≈ 60Hz physics
const SNAPSHOT_EVERY_N_TICKS = 2;       // 30Hz snapshot from 60Hz physics
let lastTimeNs = process.hrtime.bigint();
let accumulatorNs = 0n;
let physicsTick = 0;

const interval = setInterval(() => {
  const nowNs = process.hrtime.bigint();
  const frameNs = nowNs - lastTimeNs;
  lastTimeNs = nowNs;

  // Hard cap to defend against tab-throttled host or GC pause
  accumulatorNs += frameNs > 250_000_000n ? 250_000_000n : frameNs;

  while (accumulatorNs >= FIXED_DT_NS) {
    manager.stepAllGames(FIXED_DT_NS);          // ingest inputs, step physics
    accumulatorNs -= FIXED_DT_NS;
    physicsTick += 1;
    if (physicsTick % SNAPSHOT_EVERY_N_TICKS === 0) {
      manager.broadcastSnapshots(physicsTick);
    }
  }
}, 8);                                          // 8ms wake — physics still 60Hz via accumulator
```

Drift correction property: even if `setInterval` fires at 10ms or 22ms instead of 16ms, the accumulator catches up and physics still advances at exactly 60Hz wall-clock. P2 integration test asserts cumulative drift ≤ 100ms over 60s.

Why 8ms wake (not 16): a 16ms wake misses the next physics step if `setInterval` jitter pushes it to 18ms; 8ms guarantees `accumulatorNs >= FIXED_DT_NS` at the right moment without burning CPU. Tradeoff: 125 wakeups/sec is still negligible for one Node thread at 20 concurrent games.

Floating-point cross-platform note: only the SERVER replay hash must be deterministic. Client prediction copy doesn't need bit-exact match with server — divergence is corrected at next snapshot. Server runs only on Node (V8), so cross-engine reproducibility (V8 vs JSC vs Hermes) is a non-problem for the hash.

### 3.2 PongGameManager

| Field | Type | Purpose |
|---|---|---|
| `games` | `Map<bigint, PongGame>` | Active games by duelId |
| `playerToGame` | `Map<\`0x${string}\`, bigint>` | Reverse lookup for "is player in a game?" |
| `cfg.maxConcurrentGames` | `number` | Hard cap (= `PONG_MAX_CONCURRENT_GAMES`) |
| `cfg.snapshotRateHz` | `number` | Derived from `SNAPSHOT_EVERY_N_TICKS` |
| `onGameEnd` | `(result) => Promise<void>` | Resolver callback |

`PongGame` holds: server state (`PongState`), per-player input queue (priority queue by seq), `lastProcessedSeq[1|2]`, replay log (input-log model — see §6), `disconnectedSince[1|2]?: bigint` for orphan timer, `seed: number`, `bot?: PongBot`.

### 3.3 Anti-cheat in the loop

See §7 for full anti-cheat layer. In the loop: each input is drained in ascending seq, validated (clamp target Y, reject backwards seq, log gap), recorded into replay log if accepted, then applied. Server NEVER trusts client-side physics state.

---

## 4. Client-side detailed design

### 4.1 Input loop and dispatch rate

| Aspect | Decision | Why |
|---|---|---|
| Local prediction loop | `requestAnimationFrame` at display rate (60Hz / 120Hz on ProMotion) | Already in place; matches monitor refresh; React Compiler + rAF is the canonical browser pattern |
| Input sampling | Every rAF frame: read `mouseY` / `touchY` ref | No extra cost; ref read is O(1) |
| Network dispatch | Throttled to **30Hz** (every other frame on 60Hz displays) | Matches server snapshot rate; respects `pong:paddle_input` token bucket (capacity 40, refill 30) |
| Coalescing | If two `paddle_input` would queue within 33ms, KEEP the latest only (target-Y is idempotent so dropping intermediate is safe) | Saves 30+% inbound bandwidth when user holds finger still |

### 4.2 Prediction + reconciliation algorithm

```ts
// apps/web/src/games/pong/predictor.ts (pseudocode)
interface UnackedInput { seq: number; targetY: number; t: number }
const buffer: UnackedInput[] = [];          // ring buffer cap 64

function onLocalInput(targetY: number) {
  const seq = ++nextSeq;
  buffer.push({ seq, targetY, t: performance.now() });
  applyInputLocally(localState, targetY);   // shared physics step from local state
  ws.send({ type: 'pong:paddle_input', payload: { duelId, sequenceNumber: seq, paddleY: targetY }});
}

function onSnapshot(snap: PongStateSnapshot) {
  const ackSeq = snap.lastProcessedSequenceNumber[mySide];
  // Drop acked inputs
  while (buffer.length && buffer[0].seq <= ackSeq) buffer.shift();
  // Snap to authoritative state
  localState = adoptSnapshot(snap);
  // Replay unacked inputs on top
  for (const input of buffer) {
    applyInputLocally(localState, input.targetY);
  }
}
```

Tradeoff acknowledged: replaying N inputs on each snapshot is O(N·physicsStep). At 30Hz snapshot + 30Hz input + 100ms RTT, N is typically ≤3 inputs. Buffer cap 64 is a safety net; in practice never exceeded.

### 4.3 Disconnect banner UX

| Element | Spec |
|---|---|
| Trigger | `pong:opponent_disconnected` with `graceMs=5000` |
| Position | Centered horizontally, 24px below score row |
| Content | Spanish copy "Esperando oponente — {N}s" where N decrements each second |
| Animation | Fade-in 200ms; counter updates via `setInterval(1000)` cleared on `pong:opponent_reconnected` or `pong:game_over` |
| Accessibility | `role="status"`, `aria-live="polite"`, focus NOT moved |
| Dismissal | On reconnect: banner fades out 200ms. On forfeit: replaced by game-over modal. |

---

## 5. Message protocol catalog

`sdd-spec` writes Zod schemas. This section names every field and constrains every type so the spec phase is mechanical.

### 5.1 Server → Client

| Message | Fields | Notes |
|---|---|---|
| `pong:game_start` | `correlationId: string`, `duelId: string` (decimal-stringified bigint), `side: 'left' \| 'right'`, `opponentAddress: \`0x${string}\``, `seed: number` (uint32), `fieldDimensions: { width: 800, height: 500 }`, `paddleConfig: { width, height, margin, maxSpeed }`, `ballConfig: { size, initialSpeed, maxSpeed, speedIncrement }`, `pointsToWin: 5`, `gameDurationMs: 60000`, `snapshotRateHz: 30`, `serverTimeMs: number` | Client uses `serverTimeMs` to compute clock offset for snapshot smoothing |
| `pong:state_snapshot` | `duelId: string`, `tick: number`, `lastProcessedSequenceNumber: { p1: number, p2: number }`, `ball: { x, y, vx, vy }`, `p1Y: number`, `p2Y: number`, `score: { p1, p2 }`, `timeRemainingMs: number`, `serving: boolean` | 30Hz broadcast; NO correlationId (fire-and-forget) |
| `pong:score_update` | `correlationId: string`, `duelId: string`, `scorer: 'p1' \| 'p2'`, `newScore: { p1, p2 }`, `nextServeTowards: 'left' \| 'right'`, `keyframe: PongStateSnapshot` (snapshot at score moment) | Discrete event for UI animation/sound; ack'd to defend against drop during scored→serving transition |
| `pong:opponent_disconnected` | `duelId: string`, `graceMs: 5000` | No correlationId |
| `pong:opponent_reconnected` | `duelId: string` | No correlationId |
| `pong:game_over` | `correlationId: string`, `duelId: string`, `winner: 'p1' \| 'p2' \| null`, `reason: 'points' \| 'time' \| 'forfeit' \| 'sudden_death' \| 'draw'`, `replayHash: string` (0x-prefixed 32-byte hex), `finalScore: { p1, p2 }`, `finalReason: string` (human-readable, Spanish RAE) | Triggers UI modal + resolver call |

### 5.2 Client → Server

| Message | Fields | Anti-cheat constraint |
|---|---|---|
| `pong:paddle_input` | `duelId: string`, `sequenceNumber: number` (uint32, monotonic), `paddleY: number` (target Y in game units, server clamps to `[PADDLE_HEIGHT/2, FIELD_HEIGHT - PADDLE_HEIGHT/2]`) | Rate-limited (capacity 40, refill 30). Server interpolates current Y toward target at `MAX_PADDLE_SPEED·dt`. |
| `pong:resign` | `duelId: string` | Optional; same effect as forfeit |

### 5.3 Input semantics — target-Y, NOT delta-Y

The exploration suggested `deltaY` for velocity-clamp anti-cheat. Design supersedes this: **`paddleY` is the target absolute Y**, server interpolates current Y toward target at `≤ MAX_PADDLE_SPEED · dt` per tick. Why target-Y over delta-Y:

| Concern | target-Y | delta-Y |
|---|---|---|
| Packet loss tolerance | Idempotent — losing one packet means slight delay, target still correct | Cumulative — losing one packet permanently desyncs paddle |
| Out-of-order arrival | Old input becomes irrelevant when newer target arrives | Old delta must be replayed in order or skipped |
| Anti-cheat surface | Server-side speed clamp on interpolation | Server-side delta clamp; client could send N tiny deltas summing to teleport |
| Client UX | Direct mapping: finger Y == target Y | Indirect: each input is relative |

Velocity clamp is preserved: server computes `clampedY = clamp(currentY + sign(target - currentY) * min(|target - currentY|, MAX_PADDLE_SPEED * dt), PADDLE_HEIGHT/2, FIELD_HEIGHT - PADDLE_HEIGHT/2)`.

---

## 6. Data structures (TypeScript interfaces — `sdd-spec` formalizes with Zod)

```ts
// packages/shared/src/games/pong/types.ts (NEW)
export interface PongStateSnapshot {
  readonly duelId: string;
  readonly tick: number;
  readonly lastProcessedSequenceNumber: { readonly p1: number; readonly p2: number };
  readonly ball: { readonly x: number; readonly y: number; readonly vx: number; readonly vy: number };
  readonly p1Y: number;
  readonly p2Y: number;
  readonly score: { readonly p1: number; readonly p2: number };
  readonly timeRemainingMs: number;
  readonly serving: boolean;
}

// apps/worker/src/games/pong/types.ts (NEW)
export interface PongInput {
  readonly playerSlot: 1 | 2;
  readonly sequenceNumber: number;
  readonly paddleY: number;
  readonly receivedAtNs: bigint;
}

export interface PongReplayEntry {
  readonly tick: number;
  readonly playerSlot: 1 | 2;
  readonly sequenceNumber: number;
  readonly paddleY: number;       // already clamped by server
}

export interface PongGameState {
  readonly duelId: bigint;
  readonly seed: number;
  state: PongState;                // physics state, mutable
  inputQueues: { readonly p1: PongInput[]; readonly p2: PongInput[] };
  lastProcessedSeq: { p1: number; p2: number };
  readonly replayLog: PongReplayEntry[];
  disconnectedSince: { p1: bigint | null; p2: bigint | null };
  readonly p1Address: `0x${string}`;
  readonly p2Address: `0x${string}`;
  readonly startedAtNs: bigint;
  status: 'serving' | 'playing' | 'scored' | 'ended';
  readonly isBot: boolean;
}
```

### 6.1 Replay log content — input-log model (NOT state-sample model)

Decision: `replayHash = keccak256(JSON.stringify({ seed, points, inputs }))` where `inputs` is the ordered, server-clamped, server-accepted `PongReplayEntry[]`. State samples are REDUNDANT once physics is deterministic and seed is fixed — anyone can re-simulate from `seed + inputs` and reach the same final state.

Why input-log over state-sample:

| Property | Input log | State sample (every Nth frame) |
|---|---|---|
| Memory at 60s, 30Hz input × 2 players | ~3600 entries × ~60B ≈ 216KB | Either huge (60Hz full state ≈ 180KB) or coarse (6Hz ≈ 18KB but cannot prove between-sample fidelity) |
| Cryptographic determinism | Bit-exact given seed | Floating-point drift between sample points is invisible — anti-cheat hole |
| On-chain dispute resolution | "Re-simulate from seed + log → match hash" is provable | "State at tick 600 was X" doesn't prove how we got there |
| Storage discarded post-game | Yes (only hash on-chain) | Same |

Memory budget per game: 216KB worst case (every frame both players push input). Realistic with 30Hz coalescing: ~108KB. 20 concurrent games = 2.16MB worst case. Negligible.

---

## 7. Anti-cheat layer

| Vector | Defense | Server action on detection |
|---|---|---|
| Paddle teleport (target jumps full field instantly) | Speed clamp during interpolation: `dy ≤ MAX_PADDLE_SPEED * dt * 1.0` (no tolerance — interpolation already smooths) | Silent — clamp applied, log `pong:antichear:speed_clamp` with `{duelId, requestedDelta, clampedDelta}`. Persistent (≥5 in 10s) → `ws.close(4004, 'anticheat_violation')`. |
| Paddle out of field | Target Y clamped to `[PADDLE_HEIGHT/2, FIELD_HEIGHT - PADDLE_HEIGHT/2]` before interpolation | Silent clamp. No log unless persistent. |
| Duplicate sequenceNumber | Reject — input ignored, log only on `seq == lastProcessedSeq` (clear replay attempt vs network reorder) | Drop input. Counter increments. ≥3 in 5s → `ws.close(4004)`. |
| Backwards sequenceNumber (`seq < lastProcessedSeq`) | Reject — input ignored | Drop. Log. No counter (likely network reorder). |
| Forward gap (`seq > lastProcessedSeq + 1`) | **Accept** if `gap ≤ 5`; treat skipped seq as never sent. If `gap > 5`, accept but log `pong:antichear:large_gap`. | Accept input as new `lastProcessedSeq`. Replay log records only what was sent. Industry pattern; matches Source engine behavior. |
| Inbound rate exceeds bucket | Existing rate-limiter drops, 3 violations → `ws.close(4003)` | No change — global `MAX_VIOLATIONS=3` reused |
| Snapshot omission/desync claim from client | N/A — server is sole source of truth | Client cannot make this claim; reconciliation overrides any local divergence |

Detection NEVER produces an on-chain accusation in MVP. Logged structured JSON only. Post-MVP could feed an audit trail.

---

## 8. Resolved open questions

| # | Question | Decision | Justification |
|---|---|---|---|
| 1 | Snapshot rate | **30Hz** | Bandwidth math from proposal §3.7 already sized for 30Hz (~94 KB/s outbound at 20 concurrent, ~$13/mo Railway). 60Hz doubles cost to ~$26/mo AND doubles JSON serialisation CPU (problematic at 100 concurrent aspirational). 20Hz adds ~17ms median visual lag (33ms snapshot interval → average wait 16.5ms). 30Hz is the floor of "fast enough for ball-and-paddle" per Gambetta. Diverging requires non-cost justification we don't have. |
| 2 | Replay log granularity | **Every accepted input (input-log model)** — frequency parameter is meaningless under this model | Resolves §6.1 in favor of input-log over state-sample. Determinism comes from seed + ordered inputs, not periodic state checkpoints. Storage worst case 216KB/game discarded post-resolution. State-sample model rejected: cannot prove between-sample fidelity. |
| 3 | Sequence gap server policy | **Reject backwards (`seq < lastProcessedSeq`); reject duplicate (`seq == lastProcessedSeq`); accept forward gaps with tolerance window N=5; gap > 5 accepts but logs `large_gap`** | Inputs are time-sensitive; applying stale seq is rendering yesterday's intent. Source engine and Gambetta both use forward-only with tolerance. Tolerance=5 covers realistic packet reorder on mobile networks. Persistent duplicates indicate replay attack → escalate to ws.close. |
| 4 | Rate-limiter `pong:paddle_input` bucket | **`capacity=40, refillRate=30`** (locked at proposal floor) | Sustains 30Hz steady state. Burst of 40 covers reconnect-window catchup. Raising requires measurement we cannot produce pre-P2. P2 integration test will surface if 40/30 is insufficient under realistic mobile burst patterns. |
| 5 | Touch input ergonomics | **Direct-touch follow-finger** — paddle Y tracks `touchmove.touches[0].clientY` mapped to field coords | Pong is a 1D vertical control. Virtual joystick adds indirection for no benefit (one axis). Drag zone confuses users — they expect direct manipulation. Follow-finger matches the existing `mousemove` mental model. Implementation: `usePongInput.ts` adds `touchmove` listener with `e.preventDefault()` to suppress scroll; throttled to 30Hz dispatch via §4.1. |
| 6 | Pong backpressure threshold | **`PONG_BACKPRESSURE_THRESHOLD = 8 * 1024` (8KB)** as Pong-specific override of the chess-tuned 64KB | Pong at 30Hz × ~280B per snapshot = 8.4KB/s outbound. Stall detection at 64KB threshold = ~7.6s of buffer fill ≈ 7.6s of silent desync before backpressure flips the player. With 8KB threshold, detection in ~1s → snapshot drops surface to logs within one snapshot lifetime, and the existing close-code path can fire fast enough to land within the 5s grace window. Implemented as a per-game-type override in `sessions.ts` (Pong sessions use 8KB; chess keeps 64KB). |
| 7 | `PONG_MAX_CONCURRENT_GAMES` | **`20`** (final MVP value; matches proposal floor). **Upgrade criterion**: bump only after P2 sustained 60s load test shows tick drift < 50ms AND JSON-serialisation CPU < 4ms/sec/duel headroom AND Railway egress projected < 50% of plan cap at new value. | Proposal §10 item 7 locked 20 as floor; design fixes upgrade discipline. Hard limit at creation throws `pong:max_concurrent_games_reached` → client receives `error` with `code='QUEUE_FULL'`. |

---

## 9. Migration plan — `PongPhysics.ts` → `packages/shared/src/games/pong/physics.ts`

### 9.1 Package.json subpath exports — REQUIRED CHANGE

Current `packages/shared/package.json` exports map covers `./src/constants/*`, `./src/types/*`, `./src/validation/*`, `./src/testing/*`. It does NOT include `./src/games/*`. P1 MUST add:

```json
{
  "exports": {
    ".": "./src/index.ts",
    "./src/constants/*": "./src/constants/*",
    "./src/games/*": "./src/games/*",
    "./src/types/*": "./src/types/*",
    "./src/validation/*": "./src/validation/*",
    "./src/testing/*": "./src/testing/*"
  }
}
```

Verification: `pnpm --filter @cryptoduels/web type-check && pnpm --filter @cryptoduels/worker type-check` must pass after the export change.

### 9.2 19-file frontend import refactor

Strategy: **scripted batch with `sd`** (not `sed` — repo convention). Single command, single PR.

```bash
# from repo root, on P1 branch
sd "from '@/games/pong/PongPhysics'" "from '@cryptoduels/shared/src/games/pong/physics'" apps/web/src/games/pong/*.{ts,tsx} apps/web/src/games/pong/**/*.{ts,tsx}
```

Why scripted-batch over manual:

| Option | Risk | Effort |
|---|---|---|
| Manual edit (19 files) | Typo in one file = type-check fail = lost time | Tedious |
| TS codemod (jscodeshift) | New dependency, learning curve | Overkill for find-replace |
| **`sd` batch** (chosen) | None — text replacement is unambiguous, type-checker catches any miss | One command + commit |

### 9.3 API change: `resetBall(serveTowards, rng)`

The current `resetBall(serveTowards)` calls `cryptoRandomSignedFloat()` directly (line 132 of `PongPhysics.ts`). After move:

- Strip `import { cryptoRandomSignedFloat } from '@/shared/lib/random';` from physics
- New signature: `resetBall(serveTowards: 'left' | 'right', rng: () => number): BallState` — `rng` returns `[0, 1)`, callsite multiplies to signed `[-0.6, 0.6)` for `angleVar`
- Mock callers wrap: `resetBall(side, () => (cryptoRandomSignedFloat() + 1) / 2)` — preserves existing distribution
- Prod callers (client + server): both call `mulberry32(seed)` once at `pong:game_start`, reuse instance

### 9.4 PR boundary

P1 ships exactly:
1. `packages/shared/src/games/pong/physics.ts` (moved + `rng` param + import stripped)
2. `packages/shared/src/games/pong/rng.ts` (new — `mulberry32`)
3. `packages/shared/src/games/pong/types.ts` (new — `PongStateSnapshot`)
4. `packages/shared/src/types/message.ts` (additive — `pong:*` to `ClientMessage` / `ServerMessage` unions + `ErrorCode` additions)
5. `packages/shared/package.json` (add `./src/games/*` export)
6. `apps/web/src/games/pong/*.{ts,tsx}` (19 files — import path refactor + `resetBall` call sites pass wrapped `rng`)
7. `apps/worker/src/ws/schemas.ts` (Zod schemas for `pong:paddle_input`)
8. `apps/worker/src/ws/rate-limiter.ts` (add `pong:paddle_input` entry to `RATE_LIMITS`)
9. `apps/web/src/games/pong/PongPhysics.ts` (DELETE)

Behavior unchanged: frontend mock path still runs (verified by existing `PongPhysics.test.ts`, `MockPongBot.test.ts`, etc., which now import from shared). Worker has the rate-limit bucket but no game-manager yet.

---

## 10. Bot architecture

Bot lives **inside** the same `PongGameManager` loop — it is NOT a side-channel. Pattern matches chess `apps/worker/src/chess/bot.ts`.

- Bot is identified by a registered `BOT_ADDRESS` env var matching the bot wallet known to matchmaking (same pattern chess uses; check `apps/worker/src/chess/bot.ts` and matchmaking flagging).
- `PongGame.isBot` is set true at `createGame` when one of the addresses matches the bot wallet.
- Each tick, if `isBot && playerSlot is the bot side`, `PongBot.computeTarget(state, dtMs)` is called and the result is pushed into the bot's input queue with a server-assigned sequenceNumber. Same code path as a human input — no special case downstream.
- Difficulty levels (initial set, single env: `PONG_BOT_DIFFICULTY=easy|normal|hard`):

| Level | Reaction delay | Target jitter | Tracking accuracy |
|---|---|---|---|
| `easy` | 280ms (predict ball Y at t+280ms) | ±40 units | 70% (chance to react to a serve at all) |
| `normal` | 140ms | ±20 units | 90% |
| `hard` | 60ms | ±8 units | 99% |

Difficulty per game can be set at creation (lobby choice) post-MVP; MVP uses `normal`.

---

## 11. Contract integration

| Action | When | Where | Notes |
|---|---|---|---|
| `setIsSkillGameType(4, true)` | Once, deployment-ops, P4 before E2E | Saigon explorer admin tx | One-time gate. Blocks resolution if forgotten — P4 acceptance gate. |
| `resolveSkillDuel(duelId, winnerIndex, replayHash)` | Pong game ends with single winner | `apps/worker/src/games/pong/resolver.ts` | Same signature as chess. `winnerIndex` ∈ {0, 1}. `replayHash` = `keccak256(toBytes(JSON.stringify({seed, inputs})))`. |
| `resolveSkillDuelDraw(duelId, replayHash)` | `timeRemainingMs <= 0 && score.p1 == score.p2 && sudden-death cap exceeded` (rare) | resolver | Already deployed (chess uses it). |
| Operator nonce | Per existing operator-tx nonce queue | `apps/worker/src/operator/` | Same path as chess — no new infra |

Resolver MUST call `resolveSkillDuel` / `resolveSkillDuelDraw` with `BigInt(duelId)` argument and structured log per worker rules (`{action, playerId, duelId, replayHash, txHash, timestamp}`).

---

## 12. Testing strategy

| Layer | What to test | How | File location |
|---|---|---|---|
| Unit | `PongPhysics` determinism (seed → expected state sequence) | Vitest, fixed seed, snapshot of 100 steps | `packages/shared/src/games/pong/physics.test.ts` |
| Unit | `mulberry32` 32-bit overflow correctness across V8 + JSC | Property test with known reference vectors | `packages/shared/src/games/pong/rng.test.ts` |
| Unit | Anti-cheat validators (clamp, seq policy) | Vitest table-driven | `apps/worker/src/games/pong/anticheat.test.ts` |
| Unit | Predictor reconciliation algorithm | Vitest — given snapshot+buffer, assert post-replay state | `apps/web/src/games/pong/predictor.test.ts` |
| Property | Physics step idempotency: same input from same state → same output | fast-check, 1000 runs | `packages/shared/src/games/pong/physics.property.test.ts` |
| Property | Replay determinism: `replay(seed, inputs) == replay(seed, inputs)` | fast-check across random inputs | `apps/worker/src/games/pong/replay.property.test.ts` |
| Integration | `PongGameManager` with two mock WS clients | Vitest + mock sessions, full duel simulated | `apps/worker/src/games/pong/game-manager.test.ts` |
| Integration | Loop drift assertion: 60s sim, cumulative drift ≤ 100ms | Vitest with controlled time | `apps/worker/src/games/pong/loop.test.ts` |
| Integration | Sequence gap policy table | Vitest with crafted input streams | inside game-manager.test.ts |
| Integration | Replay hash determinism: same seed + same inputs → same `keccak256` | Vitest | `apps/worker/src/games/pong/resolver.test.ts` |
| Load | 20 concurrent games sustained 60s, drift < 100ms, snapshot ser < 8ms/sec/duel | Vitest with `--pool=forks` | `apps/worker/src/games/pong/load.test.ts` (gated, `pnpm test:load`) |
| E2E | Lobby → matchmake → Pong duel → 5-point game → resolve → on-chain balance | Playwright two-tab (already pattern for chess) | `apps/web/e2e/pong-duel.spec.ts` |

---

## 13. Performance budget (final, measured-or-die)

| Resource | 20 concurrent budget | Measurement gate in P2 |
|---|---|---|
| CPU per tick | < 4ms (physics + serialisation), median; < 8ms p99 | `console.time` per tick, asserted in load test |
| Cumulative tick drift over 60s | < 100ms | Loop drift test |
| Outbound bandwidth | ~94 KB/s steady, < 150 KB/s burst | Measured in load test |
| JSON serialisation | < 4ms/sec/duel median, < 8ms/sec/duel p99 | Profile in load test |
| Memory per game | < 250KB (replay log dominates at 216KB worst case) | Heap snapshot |
| Mobile battery (60s game) | ≤ 15% drain typical at 60Hz rAF + 30Hz WS | P4 manual smoke (real device) |
| Backpressure detection latency (Pong) | ≤ 1.5s (with 8KB threshold) | Integration test simulating stalled socket |

Bandwidth scaling (per proposal §3.7, unchanged here): 20 concurrent → ~$13/mo Railway Hobby; 100 concurrent → ~$65/mo. Anything beyond 20 requires the upgrade criterion in §8 row 7.

---

## 14. Risks remaining (post-design)

| Severity | Risk | Mitigation already in design | Open mitigation |
|---|---|---|---|
| MEDIUM | Mobile Safari `touchmove` event throttling under thermal pressure could spike input dispatch latency | Direct-touch model is robust to dropped events (target-Y idempotent) | P4 smoke on iPhone with thermal stress; document if reproducible |
| MEDIUM | `mulberry32` seed leaks publicly via `pong:game_start` — players can predict serves | Authoritative server makes prediction non-exploitable (player still must move paddle correctly) | None needed; documented in proposal §3.4 |
| MEDIUM | 8KB backpressure threshold may be too aggressive under bursty CDN routing | If false positives appear, raise to 16KB; never to 64KB | P2 integration test with simulated buffer fill |
| LOW | Fixed-timestep accumulator + browser tab throttling (background tab) causes spiral of death on client only | Server is unaffected; client snapshot adoption corrects within 33ms | rAF naturally pauses background tabs; client `accumulator` has 250ms cap on resume |
| LOW | Bot difficulty `normal` may feel too easy to skilled players | Difficulty is per-game param; lobby control post-MVP | Track win rate post-launch |
| LOW | Replay log memory at 216KB × 20 concurrent = 4.3MB worst case in a 60s window | Discarded at game-over | Monitor heap in load test |

---

## 15. References

Industry sources cited (URL/name; Context7 covers libraries, not blog posts):

- Gabriel Gambetta, *Fast-Paced Multiplayer* series — Part I (Client-Server Game Architecture), Part II (Client-Side Prediction and Server Reconciliation), Part III (Entity Interpolation), Part IV (Lag Compensation). https://www.gabrielgambetta.com/client-server-game-architecture.html
- Glenn Fiedler (gafferongames.com): *Fix Your Timestep!*, *Networked Physics in Virtual Reality*, *Snapshot Compression*. https://gafferongames.com/post/fix_your_timestep/
- Valve Wiki, *Source Multiplayer Networking*. https://developer.valvesoftware.com/wiki/Source_Multiplayer_Networking
- Bret Slatkin, *mulberry32* PRNG reference implementation (de facto JS PRNG seed). https://github.com/bryc/code/blob/master/jshash/PRNGs.md#mulberry32
- Internal: Exploration Engram #2031 (`sdd/pong-end-to-end/explore`), Proposal Engram #2033 (`sdd/pong-end-to-end/proposal`), `openspec/changes/pong-end-to-end/proposal.md`, `apps/worker/src/chess/game-manager.ts` (resolver pattern reference), `apps/worker/src/ws/rate-limiter.ts`, `apps/worker/src/ws/sessions.ts` (backpressure pattern), `apps/web/src/games/pong/PongPhysics.ts` (source module being moved).

---

## 16. Decisions locked by this design (carry forward to `sdd-spec`)

1. Snapshot rate **30Hz**; physics **60Hz fixed-timestep accumulator** with `hrtime.bigint()` drift correction.
2. Replay log model is **input-log** (`seed + clamped inputs`), NOT state-sample. `replayHash = keccak256(JSON.stringify({seed, inputs}))`.
3. Sequence gap policy: reject backwards/duplicate; accept forward gaps with tolerance N=5; log `large_gap` for gap > 5.
4. Rate-limiter `pong:paddle_input`: **`capacity=40, refillRate=30`**.
5. Touch input: **direct-touch follow-finger** via `touchmove`, throttled to 30Hz dispatch with coalescing.
6. Pong backpressure threshold: **8KB** (`PONG_BACKPRESSURE_THRESHOLD`), per-game-type override.
7. `PONG_MAX_CONCURRENT_GAMES = 20` (final MVP); upgrade gated on load-test criteria in §8 row 7.
8. Input semantics: **target-Y** (`paddleY` is absolute target), server interpolates at `MAX_PADDLE_SPEED·dt`. NOT delta-Y.
9. `packages/shared/package.json` adds `./src/games/*` subpath export in P1.
10. Migration of 19 frontend imports via single `sd` batch command in P1 PR.
