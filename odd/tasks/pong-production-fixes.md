# Feature: Pong production fixes (VRF copy, bot wiring, serve direction)

Source: user production playtest 2026-09-22. Three confirmed bugs.

## Task 1 — Web: conditional VRF row in matchmaking FoundState

**Bug**: `apps/web/src/matchmaking/ui/FoundState.tsx` renders
"VRF generando resultado on-chain…" unconditionally for every matched game.
Pong is a skill game (deterministic engine, no VRF) — VRF only applies to
instant deterministic games (CoinFlip/Dice/HigherLower).

**Fix**: make the row game-type aware. Skill games show neutral copy
("Preparando duelo…") without VRF wording; VRF games keep the current copy.
Game type must flow from the matchmaking state (LiveMatchmaking /
MatchmakingContentInner already hold assigned game data) into FoundState.
Update FoundState tests; check render sites for the prop.

## Task 2 — Worker: wire PongBot into the game loop

**Bug**: `apps/worker/src/games/pong/bot.ts` (`PongBot`, reaction-delay AI,
slot 2, `computeInput(game, nowNs)`, `fromEnv(PONG_BOT_DIFFICULTY)`) is never
instantiated by `game-manager.ts` or `loop.ts` — bot duels have a static
paddle. Code exists, tests pass, zero integration.

**Fix**: instantiate the bot (constructor injection into PongGameManager or
PongLoop, configured via `PongBot.fromEnv`), and on each loop wake for bot
games call `computeInput` and feed the returned `PongInput` into the game's
input queue (same path as `queueInput` for player input). Call
`forgetGame(duelId)` when the game is removed. Keep bot PRNG separation from
the physics rng. Preserve existing tests; add integration coverage: bot
paddle moves when ball travels toward slot 2.

## Task 3 — Worker: random initial serve direction

**Bug**: `apps/worker/src/games/pong/game-manager.ts` line ~166 hardcodes
`resetBall('right', rng)` for the first serve — always toward the right
side. Post-point serves in `step.ts` are already standard (toward the
player who was scored on).

**Fix**: derive initial direction from the duel rng (random left/right).
Update game-manager tests asserting serve behavior.

## Status

All three tasks implemented (2026-09-22, branch `fix/pong-production-playtest`):
- Task 1: commit `5bcb70ee` (web FoundState game-type aware row, tests FS.5–FS.7 + LM.14)
- Tasks 2+3: commit `64a5323f` (bot wiring bootstrap/loop/game-manager + random initial serve, tests PGM.6/PGM.7)
- Evidence: worker 2454 tests passed, web 2363 passed, tsc clean both packages.

## Verification

- `pnpm --filter worker test` (vitest, pool:forks)
- `pnpm --filter web test` (FoundState tests)
- Typecheck affected packages.
- Work-unit commit per task (Conventional Commits; scopes: web, worker).

---

## Round 2 (2026-09-22, production re-test)

### Task 4 — Bot can occupy slot 1 (bot static in production)
Evidence: pong:game_created duelId=218 p1=<bot wallet 0x257c..> isBot=true.
PongBot.computeInput hardcodes slot 2 (comment admits P1b unsupported);
production matchmaking placed the bot at p1 → its inputs went to slot 2
(the human's queue) and the bot paddle (slot 1) never moved.
Fix: add botSlot to PongGameState (derive at createGame: p1Ws===null → 1
else 2); generalize computeInput + predictBallY symmetrically for slot 1
(P1_PADDLE_X = PADDLE_MARGIN + 6 mirror, predict when vx<0, return p1Y
when ball moving away); parametrize PGM.7 for both slots.

### Task 5 — PONG_GAME_NOT_FOUND toast at game end
Client keeps streaming 30Hz paddle inputs after server ended the game;
worker answers sendError PONG_GAME_NOT_FOUND; WebSocketProvider toasts it
(CHESS_GAME_NOT_FOUND already filtered for the same race).
Fix: worker pong-input.ts treats missing game as benign (log, no error
frame — fire-and-forget path); web WebSocketProvider adds
PONG_GAME_NOT_FOUND to the benign filter.

---

## Round 3 (2026-09-22, duel 219 forensics)

### Task 6 — Remove redundant speed-clamp from anticheat (gameplay-breaking)
Evidence: duel 219 = five aces in 7s; `pong:anticheat:speed_clamp playerSlot=1`
requestedDelta=213→15 decay at 30Hz. The clamp caps per INPUT (10 units),
not per elapsed time: a 30Hz client gets 300 u/s effective (half design).
`interpolatePaddle` (physics.ts) ALREADY enforces ≤600 u/s toward any
target — the clamp is redundant and only shrinks the target so the server
paddle crawls in 10-unit pulses and lags the client-rendered paddle →
human cannot return → bot never needs to move.
Also: two `ws.close(4004)` paths remain in anticheat.ts (lines ~144/~197)
despite the drop-only agreement.
Fix: delete the speed-clamp block and both 4004 close paths; keep
duplicate/gap detection as logging; physics interpolation is the sole
speed authority. Add `pong:bot_input` diagnostic log in feedBotInput
(slot, seq, delta) to prove bot movement in production logs.

---

## Round 4 (2026-09-22, duel 220 — bot still static, 5-4)

**Diagnosis**: the bot emits ONE input per ball approach; `applyQueuedInput`
only interpolates while the queue is non-empty, so the paddle advances one
tick (≤10 units at 600 u/s) and then freezes when the queue empties. A human
client streams absolute targets at 30Hz → continuous interpolation → visible
pursuit. The bot looked static (10 units ≈ 2% of field height).
PGM.7 only asserted `p2Y !== startY` — a 10-unit move passes, so the weak test
hid the defect.

**Task 7**: PongBot emits its committed target repeatedly at ~30Hz while the
ball approaches (reaction delay elapsed, direction unchanged), incrementing
sequenceNumber per emission and keeping the SAME targetY (predict once per
approach — no extra PRNG draws, difficulty calibration unchanged). Clear on
direction flip. Add an INFO `pong:bot_approach` log (first emission of each
approach: duelId, slot, targetY, currentY, delta) for production evidence;
per-emission stays debug.

**Task 8**: strengthen the regression test to assert CONVERGENCE — after N
steps toward the target, `|paddleY - committedTargetY|` shrinks to ≤ a small
tolerance (not merely "changed").

---

## Round 5 (2026-09-22, playtest: "the ball never detects my block")

**Symptom**: user positions their paddle correctly and the ball still scores.

**Diagnosis (arithmetic, not collision logic)**: `applyQueuedInput` interpolates
toward the queued target ONLY on ticks where the queue is non-empty, moving at
most `MAX_PADDLE_SPEED * dt` = 10 units per such tick. A 30Hz client therefore
gets ~300 u/s of real paddle speed, while the ball can reach
`MAX_BALL_SPEED` 700 u/s at `MAX_BOUNCE_ANGLE` 60° → 606 u/s of vertical demand.
Blocking fast diagonal balls is therefore physically impossible server-side; the
client renders its own paddle at the raw target (`reconcile` → last buffered
targetY), so the user sees a block the server never had. Round 4 made the bot
move and predict accurately, driving rallies to max speed — which is why the
defect became user-visible now.

**Task 9 — persistent paddle target (design intent)**
`types.ts` documents "interpolates current Y toward target at ≤
MAX_PADDLE_SPEED * dt per tick"; the implementation only does so while the
queue is non-empty. Fix:
- Add a persistent per-slot target to `PongGameState` (init FIELD_HEIGHT/2;
  update in `createGame` and every fixture/factory).
- `applyQueuedInput`: when the queue is non-empty, keep the current replay
  semantics (log all entries, `lastProcessedSeq`, clear queue) AND set the
  slot's persistent target to `clampPaddleY(latest.paddleY)`; then ALWAYS
  return `interpolatePaddle(currentY, persistentTarget, dtMs)`.
- Result: one command produces continuous pursuit at up to 600 u/s for humans
  and bots alike; the 30Hz refresh is just target refinement.
- Tests: (a) a far target is reached in ~distance/600 s (not 10 units per
  input); (b) regression — a 700 u/s / 60° ball is blockable when the player
  commands the intercept; (c) update golden/step expectations that assumed
  one-tick-per-input movement.
