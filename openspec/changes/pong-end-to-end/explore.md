# Exploration: Pong real-time multiplayer enterprise-grade (pong-end-to-end)

> **Status**: completed
> **Date**: 2026-05-23
> **Artifact store**: hybrid (engram #2031 + this file)
> **Next phase**: `sdd-propose`

## Current State

### Frontend (95% complete — MOCK mode only)

- `apps/web/src/games/pong/` — 19 files, ~2130 LoC.
- `PongPhysics.ts` — pure deterministic physics engine (800×500 field, 300→700 game-units/sec ball, POINTS_TO_WIN=5, 60s timer, SUDDEN_DEATH_MAX_MS=30s).
- `usePongGameLoop.ts` — rAF loop at 60Hz, client-side only, uses `MockPongBot` for opponent.
- `PongGame.tsx` — orchestrator component; `IS_MOCK_MODE` gate; `duelId` prop exists but is UNUSED in prod path; `_duelId` prefix confirms this.
- `resetBall()` calls `cryptoRandomSignedFloat()` directly — non-deterministic crypto RNG, NOT seedable.
- Loop crash comment in `usePongGameLoop.ts` lines 206-211 explicitly flags: "production wiring (IS_MOCK_MODE branch + server ack handshake) tracked separately in engram tech-debt".
- `config.ts` registers pong as `resolutionMode: 'skill'` via `pongPlugin`.
- No `pong:*` WS message types exist anywhere in `packages/shared/src/types/message.ts` — only `chess:*` family present.

### Worker (0% pong)

- `apps/worker/src/games/` does NOT exist.
- Chess infrastructure exists at: `apps/worker/src/chess/` — game-manager.ts, bot.ts, clock-ticker.ts, resolver.ts, orphan-handler.ts.
- `ChessGameManager` pattern: createGame → applyMove → broadcast snapshot → onGameEnd → ChessResolver → resolveSkillDuel on-chain.
- `ClockTicker` ticks every 1 second (for chess clock). Pong needs a 60Hz loop equivalent (setInterval at 16ms) which is radically different.
- WS handler in `handlers.ts` routes chess:move / chess:resign / chess:draw_offer / chess:draw_accept; no pong cases.

### Rate Limiter — Critical gap

- `rate-limiter.ts` global limit: 60 messages/minute per connection (capacity=60, refillRate=1/s).
- Pong will produce `pong:paddle_input` at 30Hz = 1800 msg/min per player — this is 30× over the global limit and WILL disconnect players immediately.
- `_default` bucket: capacity=10, refillRate=5/s — still insufficient for 30Hz.

### Heartbeat & Backpressure — H3 Bug Impact

- Heartbeat: 30s interval ping/pong — adequate for chess (2 msg/sec), catastrophic for Pong detection latency.
- `sessions.ts` backpressure threshold: `BACKPRESSURE_THRESHOLD = 64KB`.
- At 30Hz × 80B snapshot = 2.4KB/s outbound per duel; if socket stalls (reconnect race), buffer fills in ~27s.
- Heartbeat detects dead socket only after 30s → during that window, Pong snapshots are silently dropped via backpressure guard, causing desync.
- Chess at ~160B/move × 2 moves/game-turn/min never approaches 64KB in 30s.

### Contract (on-chain Saigon `0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e`)

- `isSkillGameType[4]=false` — pong awaits admin tx before live use.
- `resolveSkillDuel` and `resolveSkillDuelDraw` already deployed — same interface as chess.
- `replayHash` pattern must be replicated for Pong.

## Architectural Fork

### Option A — Lockstep (Deterministic Simulation)

Both client and server run the SAME `PongPhysics.ts` logic. Inputs arrive with a `sequenceNumber`; both sides apply them in order and produce identical state.

- **Pros**: Low bandwidth (only paddle inputs, no snapshots); replay is trivially the input log; simpler server.
- **Cons**: FRAGILE. Any clock drift (mobile timer throttling, background tab, network jitter, Node.js setInterval ±5ms) desyncs permanently. Recovery requires full reset. Single desync = cheating accusation with USDC on the line.
- **Verdict**: Not recommended for real-money mobile.

### Option B — Server-Authoritative + Client Prediction + Reconciliation (industry standard)

Server simulates at 60Hz. Clients send `pong:paddle_input` at ~20-30Hz with `sequenceNumber`. Server broadcasts `pong:state_snapshot` at 30Hz. Client applies inputs locally for instant response (prediction), then on snapshot arrival, reconciles by replaying unacked inputs on top of server state.

- **Pros**: Server is single source of truth → anti-cheat by design; tolerates variable mobile latency; recovery is next snapshot (every 33ms); industry standard (Slither.io, Agar.io, authoritative shooters).
- **Cons**: Higher bandwidth (~480KB/s for 100 concurrent duels); client-side reconciliation logic required.
- **Verdict**: Only viable approach for real-money mobile duels. **Decision deferred to sdd-design.**

## Key Decisions for sdd-design

1. **Fork choice**: Lockstep vs Server-Authoritative+Prediction — recommendation is Option B.
2. **H3 prereq sequencing**: Confirm H3 fix as separate PR (P0) before Pong P2 server implementation.
3. **Snapshot rate**: 30Hz (default) vs 20Hz (bandwidth) vs 60Hz (smoothness).
4. **`PONG_MAX_CONCURRENT_GAMES` config**: cap analogous to `chessMaxConcurrentGames`; suggest starting at 20.
5. **Rate limiter `pong:paddle_input` bucket**: suggest capacity=40, refillRate=30.
6. **Replay log granularity**: every frame (60Hz, large log) vs every Nth frame (6Hz, ~3.6KB/min/game).
7. **Touch input**: virtual joystick vs drag zone vs out of MVP scope.

## Risks

| Severity | Risk |
|----------|------|
| CRITICAL | Rate-limiter global (60 msg/min) disconnects players sending 30Hz paddle input. Requires dedicated bucket before any multiplayer test. |
| CRITICAL | `resetBall()` uses `cryptoRandomSignedFloat()` non-seedable. Server and client diverge on every serve. Requires `mulberry32` + seed in `pong:game_start`. |
| CRITICAL | H3 keepalive race: under reconnect, 30Hz snapshots saturate backpressure (64KB in ~27s) before heartbeat detects dead socket (30s). Silent desync with USDC at stake. |
| HIGH | `PongPhysics.ts` imports from `@/shared/lib/random` (browser alias). Worker can't import without moving module to `packages/shared/` or stripping the import. |
| HIGH | `setInterval(fn, 16)` in Node.js drifts ±5ms per tick. Over 60s = ±18s drift. Loop must use `process.hrtime.bigint()` for self-correction. |
| HIGH | `isSkillGameType[4]=false` on-chain. Admin tx required before any Pong duel can resolve. Deployment gate, not code gate. |
| MEDIUM | Sudden death tiebreak (`cryptoRandomByte() < 128`) is in the client. In production, server decides — client only renders verdict. |
| MEDIUM | No `pong:*` types in shared package. Full ClientMessage/ServerMessage union extension required before type-safe code. |
| LOW | Touch input: mobile players can't control paddle without `touchmove` handler. In-scope for UX MVP but not for P2 (server wiring). |

## Bandwidth Analysis (Railway)

- 100 concurrent duels × 30Hz × 2 players × 80B = ~468 KB/s outbound
- Paddle input inbound: 100 × 2 × 20Hz × 30B = ~117 KB/s
- Total: ~585 KB/s ≈ 1.3 TB/month at 100 concurrent 24h/day
- Railway Hobby: $0.05/GB metered = ~$65/month at 100 concurrent
- **Realistic MVP** (10-20 concurrent): $6.50-$13/month — manageable

## Recommendation

Proceed to `sdd-propose` with:

1. **Architecture**: Server-authoritative + client prediction (Option B).
2. **Prerequisites**: H3 keepalive fix as standalone PR (P0) before Pong server (P2). Rate-limiter `pong:paddle_input` bucket as part of P1.
3. **RNG**: `mulberry32` seed in `pong:game_start`, `resetBall` API extended to accept PRNG function.
4. **Scale target**: 20 concurrent duels MVP. Config cap `PONG_MAX_CONCURRENT_GAMES=20`.
5. **Delivery**: 4+ phases — P0 (H3 fix), P1 (WS protocol + rate limiter), P2 (server PongGameManager + 60Hz loop), P3 (client connection, remove MockBot in prod), P4 (E2E tests).

## Sources

- mulberry32 — Emanuele Feronato — https://emanueleferonato.com/2026/01/08/understanding-how-to-use-mulberry32-to-achieve-deterministic-randomness-in-javascript/
- Railway Pricing Plans — https://docs.railway.com/pricing/plans
- Railway Cost Control — https://docs.railway.com/pricing/cost-control
