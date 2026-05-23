# Proposal: Pong real-time multiplayer enterprise-grade (pong-end-to-end)

> **Status**: proposed
> **Date**: 2026-05-23
> **Branch**: `feature/pong-end-to-end` (SDD artifacts only; execution slices ship from separate branches off `main`)
> **Artifact store**: hybrid (engram `sdd/pong-end-to-end/proposal` + this file)
> **Exploration source**: Engram observation #2031 (`sdd/pong-end-to-end/explore`) + `openspec/changes/pong-end-to-end/explore.md`
> **Next phases**: `sdd-design` (locks open numerics) → `sdd-spec` (formal contracts)
> **Stale artifacts**: any `tasks-*` already drafted by the orchestrator are drafts and will be REPLACED by `sdd-tasks` output downstream.

---

## 1. Intent

Pong frontend already runs end-to-end against an in-browser bot (`apps/web/src/games/pong/`, 19 files, ~2130 LoC, 95% complete in MOCK mode). The promise of CryptoDuels — real 1v1 P2P duels with USDC settlement on Ronin — is broken for Pong because there is no server: no worker game-manager, no `pong:*` WebSocket protocol, no shared physics module, no on-chain `isSkillGameType[4]=true` flag, and no anti-cheat surface. Today, Pong duels cannot be played against a remote human and cannot resolve on-chain.

This proposal commits to building the missing server side as **server-authoritative real-time netcode with simple reconciliation**, integrating Pong with the existing chess-style resolution pipeline (`resolveSkillDuel(duelId, winnerIndex, replayHash)`), and shipping a mobile-playable client that swaps the MOCK bot for live WebSocket flow. Quality bar is enterprise-grade (Apple/Microsoft/Google 2026): deterministic physics, gapless input sequencing, bounded paddle velocity, replay hash on-chain, and a documented disconnect policy compatible with a 60Hz game.

Success is binary: a player on iPhone Safari and a player on Android Chrome can complete a Pong duel, the on-chain balance of the winner reflects the result, and the server log proves no client-trusted physics path was used.

---

## 2. Scope

### In scope

- **Shared physics module**: move `PongPhysics.ts` to `packages/shared/src/games/pong/physics.ts`. Single source of truth for client prediction and server authority.
- **WebSocket protocol extension**: add full `pong:*` `ClientMessage`/`ServerMessage` union to `packages/shared/src/types/message.ts` with Zod schemas in worker.
- **Worker game subsystem**: new `apps/worker/src/games/pong/` (game-manager, loop, resolver, orphan-handler). 60Hz authoritative loop using `process.hrtime.bigint()` for drift correction.
- **Client integration**: replace `IS_MOCK_MODE` prod-path branch with real WS handlers, client prediction layer, simple reconciliation with input replay.
- **Anti-cheat surface**: gapless `sequenceNumber` on paddle inputs, server-side paddle velocity clamp, replay log + `keccak256(replayHash)` on-chain via existing `resolveSkillDuel`.
- **Deterministic serve RNG**: `mulberry32` seeded from server, delivered via `pong:game_start`, identical sequence on both ends.
- **Rate-limiter extension**: dedicated `pong:paddle_input` token bucket (existing 60 msg/min global would disconnect players instantly).
- **H3 keepalive fix**: standalone prereq PR — non-panic, but blocks P2 because reconnect race + 30Hz backpressure silently desyncs Pong.
- **Disconnect policy**: 5-second grace with on-screen countdown banner, then auto-forfeit. Single, locked decision.
- **Mobile touch input**: `touchmove` paddle control in addition to existing `mousemove`.
- **On-chain enablement**: admin transaction setting `isSkillGameType[4]=true` on the deployed PvP contract.
- **E2E coverage**: Playwright two-tab duel test (bot path remains, prod path added) plus worker integration test for 60Hz loop drift, anti-cheat clamps, and replay determinism.

### Out of scope (do not extend the proposal to cover these)

- Matchmaking telemetry, ELO ranking, tournament mode, public replay viewer — explicitly excluded.
- Spectator mode (any third connection observing a duel).
- Multi-region worker deployment / geo-routing.
- Binary protocol (MessagePack / protobuf) — defer until measured CPU/bandwidth justifies it (see §3.7 budget).
- Rollback netcode / GGPO-style re-simulation — chosen reconciliation flavor is simpler and sufficient (see §3.2).
- Lockstep architecture — documented in exploration, rejected here.
- WebRTC / UDP-like transports (Geckos.io) — incompatible with current Railway WS infra.
- Replay storage on durable backend (Cloudflare R2 etc.) — replay log lives in worker memory until resolution, then discarded. Only `keccak256(replayLog)` lands on-chain.

---

## 3. Approach

### 3.1 Architecture — Server-authoritative + simple reconciliation with input replay

The server runs the only physics simulation that matters. Clients render their own prediction for input responsiveness, then reconcile when a server snapshot arrives.

- **Server**: 60Hz authoritative loop in `apps/worker/src/games/pong/loop.ts`. Each tick: ingest queued inputs in `sequenceNumber` order, advance physics by fixed `dt`, broadcast `pong:state_snapshot` at 30Hz to both players. Loop self-corrects against `process.hrtime.bigint()` rather than trusting `setInterval` cadence.
- **Client**: applies its own paddle input immediately (prediction) and tags it with a monotonic `sequenceNumber`. On every `pong:state_snapshot`, the client (a) snaps to the server's authoritative state at `serverAckedSeq`, (b) re-applies its own unacked inputs (those with `sequenceNumber > serverAckedSeq`) on top, locally.
- **Reconciliation flavor — named explicitly**: this is **simple reconciliation with input replay** (Slither.io / Agar.io family). It is NOT snapshot interpolation (no render-in-the-past) and NOT rollback netcode (no GGPO-style re-simulation of historical frames for both players). `sdd-design` must not drift into GGPO complexity; the choice is locked.
- **Why**: real-money mobile rules out lockstep (mobile tab throttling + Node `setInterval` drift = guaranteed desync). Simple reconciliation handles 50-200ms RTT cleanly, the ball is fast but predictable, and recovery is one snapshot away (every 33ms).

### 3.2 PongPhysics location — LOCKED: Option A (shared package)

Decision: move `PongPhysics.ts` to `packages/shared/src/games/pong/physics.ts` and add it to `packages/shared/package.json` exports. Both `apps/web/` and `apps/worker/` import from `@cryptoduels/shared/games/pong/physics`.

- **Why A over B (duplication + parity test)**: duplication is guaranteed technical debt. Any improvement to physics on one side (paddle curve, ball spin, edge case) drifts unless someone keeps the parity test green forever. Shared bytecode eliminates the failure mode at the cost of a one-time refactor.
- **Cost paid up front in P1**: 19 frontend files reference `PongPhysics` from `@/games/pong/PongPhysics`. They all migrate to the shared import. `PongPhysics` currently imports from `@/shared/lib/random` (browser path alias) — that import is removed; physics receives a `rng: () => number` parameter from the caller (see §3.4).
- **Side effect**: the API change `resetBall(serveTowards, rng)` is non-breaking for the mock path because mock callers wrap `cryptoRandomSignedFloat` as the function argument.

### 3.3 Disconnect policy — LOCKED: 5-second grace with visible countdown

When a player's WebSocket disconnects mid-duel:

- Server pauses inputs from the dropped side (paddle remains at last position, ball physics CONTINUES — opponent does not see a frozen world).
- Server broadcasts `pong:opponent_disconnected` with `graceMs: 5000` to the remaining player; client renders a banner "Esperando oponente — 5s..." with countdown.
- If the dropped player reconnects within 5s, server emits `pong:opponent_reconnected` and resumes normal flow.
- If 5s elapses, server triggers forfeit: opponent wins, replay log finalised, `resolveSkillDuel` called as if a regular skill win.

Rejected alternatives:

- **Instant forfeit (0s)** — too harsh for mobile network switches (LTE → WiFi typically reconnects in 1-3s).
- **Pause + 30s grace (chess-style)** — kills the real-time experience; the surviving player stares at a frozen field for 30s with USDC committed.

This is a single decision. `sdd-design` may quantify the banner UX but may NOT change the 5-second value or reintroduce pause-the-ball semantics without a new ask.

### 3.4 Deterministic serve RNG — LOCKED: mulberry32 seeded from server

- Worker generates 32-bit seed via Node `crypto.getRandomValues`, embeds it in `pong:game_start` (`{ duelId, side, seed }`).
- Both ends call `mulberry32(seed)` once and reuse the same generator instance for every `resetBall()` call.
- `resetBall(serveTowards, rng)` is the new signature in `packages/shared/src/games/pong/physics.ts`. The mock path passes a `cryptoRandomSignedFloat`-backed function; the prod path passes the `mulberry32` instance.
- Seed is public — no security implication: with an authoritative server, knowing the serve direction in advance is not exploitable.

### 3.5 H3 keepalive — LOCKED: standalone prereq PR (P0), not panic

- We are in DEV (Saigon testnet). H3 is a real bug but not a hotfix.
- The 3-file patch (heartbeat.ts, sessions.ts, AuthenticatedWebSocket type) ships in P0 as its own PR, reviewed normally, before any Pong server code lands.
- Framing in the proposal so the team does not treat this as panic: it IS a hard prerequisite for Pong P2, but it is also a normal-cadence backend fix that chess does not need today.

### 3.6 Rate limiter — dedicated `pong:paddle_input` bucket

- Existing global: 60 msg/min per connection. Pong at 30Hz input would be 1800/min — 30× over, instant disconnect.
- New per-type bucket: `pong:paddle_input` with `capacity=40, refillRate=30` (sustains 30Hz with burst headroom).
- All other `pong:*` messages (game_start, state_snapshot, opponent_disconnected, game_over) are server→client only and not subject to client-input rate limiting.
- `sdd-design` may tune capacity/refillRate with a measurement-backed argument; defaults are the floor.

### 3.7 CPU & bandwidth budget — documented, do NOT optimise prematurely

Numbers from exploration (Engram #2031), copied here so `sdd-design` does not reach for protobuf as a default:

| Concurrent duels | Outbound | Inbound | Total/month (24×7) | Railway Hobby cost |
|---|---|---|---|---|
| 20 (MVP cap) | ~94 KB/s | ~23 KB/s | ~260 GB | ~$13 |
| 100 | ~468 KB/s | ~117 KB/s | ~1.3 TB | ~$65 |

CPU at 20 concurrent on a single Node thread:

- Physics: ~µs per tick, negligible.
- JSON serialisation: ~50-200µs × 40 snapshots/sec ≈ 1-8 ms/sec budget per concurrent duel — fits comfortably at 20.

**Rule for `sdd-design`**: do NOT switch to a binary protocol on the basis of theoretical performance. Switching is justified only if measurement under realistic load shows a CPU or bandwidth violation against the budget. JSON ships in MVP.

### 3.8 Phase plan (P0 → P4, dependency-ordered)

Each phase below is one PR (or one tight stack), shipped from its own branch off `main`. This branch (`feature/pong-end-to-end`) only carries SDD artifacts.

- **P0 — H3 keepalive fix** (prereq). Files: `apps/worker/src/ws/heartbeat.ts`, `apps/worker/src/ws/sessions.ts`, AuthenticatedWebSocket type. No Pong code. Ships first, independent value.
- **P1 — Shared module + protocol contracts**. Move `PongPhysics.ts` to `packages/shared/`, refactor 19 frontend imports, add `pong:*` types to `packages/shared/src/types/message.ts`, add Zod schemas in worker, add `pong:paddle_input` rate-limiter bucket, add `mulberry32` to `packages/shared/`. Zero runtime behavior change in frontend (still MOCK mode).
- **P2 — Worker authoritative server**. New `apps/worker/src/games/pong/` (game-manager, 60Hz loop with `hrtime.bigint()` drift correction, resolver, orphan-handler with 5s grace, replay log). Wire into `apps/worker/src/index.ts` alongside `ChessGameManager`. Add WS routing in `handlers.ts`. Honors `PONG_MAX_CONCURRENT_GAMES=20`. Worker integration tests for drift, clamp, sequence gaps, replay hash determinism.
- **P3 — Client prod-path integration**. Remove `IS_MOCK_MODE` for prod, wire `pong:game_start` / `pong:state_snapshot` / `pong:game_over` / `pong:opponent_disconnected` / `pong:opponent_reconnected` handlers. Implement client prediction + simple reconciliation (input buffer, replay on snapshot). Add `touchmove` paddle handler. Add 5s disconnect banner. Mock path remains intact behind the flag.
- **P4 — On-chain enablement + E2E**. Admin tx setting `isSkillGameType[4]=true` on Saigon. Playwright two-tab duel test (real WS, real USDC mock on Saigon). On-chain balance assertion. Verify `replayHash` argument matches `keccak256` of the server's persisted replay log.

Dependencies: P0 blocks P2. P1 blocks P2 and P3. P2 blocks P3. P3 blocks P4. P4 admin tx can be queued in parallel with P3 dev work but must be executed before P4 E2E run.

---

## 4. Risks

Carried forward from exploration (Engram #2031) plus risks identified during this proposal:

| Severity | Risk | Mitigation |
|---|---|---|
| CRITICAL | Rate-limiter global (60 msg/min) disconnects Pong players immediately. | Dedicated `pong:paddle_input` bucket in P1; smoke-test in P2 before client integration. |
| CRITICAL | `resetBall()` non-seedable; server and client diverge on every serve. | `mulberry32` + seed in `pong:game_start`; locked in §3.4. |
| CRITICAL | H3 keepalive race: 30Hz backpressure saturates before 30s heartbeat detects dead socket. Silent desync. | P0 standalone PR before P2. Locked. |
| HIGH | `PongPhysics.ts` browser-path import (`@/shared/lib/random`) blocks worker reuse. | Resolved by Option A: move to shared, accept `rng` as parameter. Locked in §3.2. |
| HIGH | Node `setInterval(fn, 16)` drifts ±5ms/tick → ±18s over 60s game. | Loop uses `process.hrtime.bigint()` for self-correction; integration test in P2 asserts drift < 100ms over 60s. |
| HIGH | `isSkillGameType[4]=false` on-chain blocks resolution. | Admin tx in P4 (queued earlier, executed before E2E). Tracked as a deployment gate. |
| HIGH (NEW) | 19 frontend files import `PongPhysics` from the old path; P1 refactor surface is wide. | One PR scope. Type-check + existing mock tests must pass before P1 merges. |
| HIGH (NEW) | Reconciliation algorithm choice could drift toward GGPO complexity under "more correct" pressure during `sdd-design`. | Locked in §3.1 as "simple reconciliation with input replay". `sdd-design` cannot change flavor without a new ask. |
| MEDIUM | Sudden-death tiebreak currently computed client-side. | Server decides; client only renders verdict. Covered in P2/P3. |
| MEDIUM | No `pong:*` types in shared package. | Done in P1 before any other Pong code. |
| MEDIUM (NEW) | 5s grace may feel too short for users on flaky mobile networks; or too long for the surviving player watching a banner with USDC at stake. | Decision locked at 5s for MVP. Telemetry post-launch (`opponent_disconnected` events and reconnect-within-window ratio) informs whether to tune in a follow-up; not in scope here. |
| MEDIUM (NEW) | JSON snapshot serialisation cost could exceed budget under loads not tested. | Measure in P2 integration test (CPU profile per duel × 20 concurrent). Binary protocol only justified by measurement, not theory. |
| LOW | Touch input absent. | `touchmove` handler in P3. |

---

## 5. Success criteria

### Functional

- A player can play a complete Pong duel against the local bot (mock path preserved through P3).
- Two real browsers (iPhone Safari + Android Chrome, or two desktop Chromes during P2/P3 dev) can complete a duel via the worker, with one declared winner.
- On-chain: winner's USDC balance increases by the duel stake net of fees; loser's escrow is released to the winner. `resolveSkillDuel(duelId, winnerIndex, replayHash)` confirmed in Saigon explorer.

### Performance

- Server tick rate sustained at 60Hz under 20 concurrent duels (measured P2 integration test). Tolerance: per-tick drift ≤ 2ms; cumulative drift ≤ 100ms over 60s.
- P95 input→snapshot latency < 100ms (client emits input → server snapshot reflecting it arrives back) measured in P4 E2E.
- JSON snapshot CPU under 8ms/sec/duel at 20 concurrent (budget per §3.7). If exceeded, P2 issue surfaces; not a P3 blocker if margin remains.

### Anti-cheat

- Paddle velocity server-clamped to `MAX_PADDLE_SPEED × dt`. Test: client sends teleport input (deltaY = 10× max) → server clamps, never echoes the teleport.
- Sequence numbers gapless per player. Test: client skips a `sequenceNumber` → server logs gap and rejects or accepts per defined policy (defined in `sdd-spec`).
- Replay hash deterministic: given the same seed + same input log, two server replays produce identical `keccak256(replayLog)`. Test in P2.

### Mobile

- Playable on iPhone Safari (iOS 17+) and Android Chrome with `touchmove` paddle control. P4 manual smoke (Saigon) must include at least one mobile-vs-desktop duel.
- `min-h-[100dvh]` viewport intact; no `h-screen` regressions.

---

## 6. Out of scope (post-MVP, do not let scope creep in via spec/design)

- Ranked play / ELO ratings / leaderboards.
- Spectator mode.
- Public replay viewer (the `keccak256(replayLog)` is on-chain; a viewer that fetches and reconstructs replays is a separate product).
- Multi-region servers.
- Matchmaking telemetry beyond what the existing PvP lobby already emits.
- Tournament / bracket mode.

---

## 7. Open questions (to resolve in `sdd-design`)

The advisor closed most decisions. These remain for `sdd-design`:

1. **Snapshot rate**: 30Hz vs 20Hz vs 60Hz outbound. Default 30Hz (per exploration). Tradeoff: smoothness vs bandwidth vs server CPU.
2. **Replay log granularity**: every frame (60Hz, ~36KB/min) vs every 10th frame (6Hz, ~3.6KB/min). Affects determinism granularity vs memory footprint.
3. **Sequence gap policy**: server policy when a client sends a gap (e.g. seq 7 then seq 9) — drop seq 9, request resync, or accept and log? Choose one.
4. **Rate-limiter exact numbers**: floor is `capacity=40, refillRate=30`. `sdd-design` may raise with justification (e.g. measured burst on slow networks).
5. **Touch input ergonomics**: drag-zone vs follow-finger vs invisible-track-pad. UX call.
6. **Backpressure threshold for Pong**: current `BACKPRESSURE_THRESHOLD=64KB` is chess-tuned. Pong at 2.4KB/s saturates in ~27s if socket stalls; H3 fix mitigates but threshold may need lowering for Pong-specific early disconnect.
7. **`PONG_MAX_CONCURRENT_GAMES`**: floor 20 (Railway Hobby budget). Locked unless `sdd-design` argues for higher with bandwidth + CPU evidence.

---

## 8. Dependencies

External and cross-cutting prerequisites for this change:

- **H3 keepalive fix** (this change's own P0). Self-contained.
- **Rate-limiter extension** (this change's P1).
- **mulberry32 implementation** in `packages/shared/` (this change's P1).
- **Contract admin tx**: `setIsSkillGameType(4, true)` on the deployed PvP contract on Saigon. Requires the admin key holder to execute before P4 E2E. No code change; deployment-ops action.
- **shared package exports**: `packages/shared/package.json` must add the new entry path for `games/pong/physics` and `games/pong/rng` (mulberry32). This is part of P1.
- **No external library dependency added**: custom 60Hz loop, no Colyseus / Geckos / Lance. Locked per exploration §8.

---

## 9. Branch hygiene (operational rule)

- `feature/pong-end-to-end` is exclusively for SDD artifacts under `openspec/changes/pong-end-to-end/`.
- Execution slices (P0 H3 fix, P1 shared module + protocol, P2 server, P3 client, P4 on-chain + E2E) each ship from their own branch off `main`, with their own PR.
- NEVER accumulate execution code on `feature/pong-end-to-end`.
- The orchestrator's previously drafted task list is stale; `sdd-tasks` will replace it.

---

## 10. Decisions locked by this proposal (cannot be reverted by `sdd-design` without new ask)

1. Architecture: server-authoritative + **simple reconciliation with input replay** (not lockstep, not snapshot interpolation, not GGPO rollback).
2. `PongPhysics.ts` lives in `packages/shared/` (Option A); duplication rejected.
3. Disconnect policy: 5-second grace with on-screen countdown banner; ball physics continues; auto-forfeit at expiry.
4. Deterministic serve RNG: `mulberry32`, server-generated seed delivered in `pong:game_start`.
5. H3 keepalive fix ships as its own PR (P0) before any Pong server code (P2). Treated as normal-cadence backend fix, not panic.
6. JSON protocol in MVP; binary only on measurement-backed justification.
7. `PONG_MAX_CONCURRENT_GAMES=20` as the MVP floor.
8. No external game-networking library (no Colyseus / Geckos / Lance).
9. Phases: P0 H3 → P1 shared/protocol → P2 server → P3 client → P4 on-chain + E2E. Each in its own branch off `main`.
10. Out-of-scope set in §6 is closed; `sdd-spec` and `sdd-design` may not silently include those items.

---

## 11. Source of truth

- Exploration: Engram observation #2031 (`sdd/pong-end-to-end/explore`) and `openspec/changes/pong-end-to-end/explore.md`.
- Advisor input (this proposal): five director-relayed points integrated in §3.1, §3.2, §3.3, §3.5, §3.7.
- Codebase signals: `apps/web/src/games/pong/`, `apps/worker/src/chess/`, `apps/worker/src/ws/`, `packages/shared/src/types/message.ts`.
