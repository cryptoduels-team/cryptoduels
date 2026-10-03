# Feature: Pong collision robustness + bot re-prediction

## Context

Player reports (production duel vs worker bot):
1. Ball visually touches the paddle and continues without bouncing ("hitbox falls a bit").
2. Bot makes ~2 static movements then stays still for the rest of the match.

## Root causes

- **RC1 (tunnelling, normal play):** worker `step.ts` and client `usePongGameLoop.ts`
  call `updateBall(ball, dt)` without `opts.paddles`, then run a single
  end-of-tick `checkPaddleCollision`. `tryBouncePaddle` requires
  `ballEdge <= paddleFace`; a ball that crosses the face plane mid-tick
  (~11.7 u/frame at 700 u/s) is never bounced. Sub-stepping exists in
  `physics.ts` but is only enabled for sudden death. MDN recommends continuous
  collision detection for paddle collisions (2D breakout tutorial).
- **RC2 (Y-overlap ignores ball radius):** `tryBouncePaddle` tests ball CENTER
  against `paddleY ± halfH`; ball edge can visually overlap the paddle tip by
  up to 5 u without bouncing. Also `offset` can exceed [-1, 1] on edge hits,
  producing bounce angles above MAX_BOUNCE_ANGLE.
- **RC3 (bot freezes):** `PongBot.computeInput` re-predicts only when
  `sign(ball.vx)` changes. After a bot miss, re-serve keeps the same vx sign →
  no re-prediction → zero inputs forever (ball never travels back). Prediction
  also ignores wall bounces, so it aims wrong and compounds the freeze.
- **RC4 (client mock loop):** `usePongGameLoop` serving branch never reschedules
  rAF (loop dies at serve); client `resetBall` serve direction is opposite to
  the worker's (`scorer === 'p1' ? 'left' : 'right'` vs `'right' : 'left'`).

## Constraints

- `packages/shared` physics must stay pure and byte-identical client/worker.
- No divergence between worker `step.ts` and client `usePongGameLoop.ts` simulation.
- TDD where runnable deterministic tests apply (shared/worker/client hooks: vitest).

## Tasks

- [x] T1. Diagnosis + web research (MDN continuous collision detection). Evidence in session.
- [x] T2. RED→GREEN: normal-play paddle collision is swept (paddles passed to
      `updateBall` in worker `step.ts` and client `usePongGameLoop.ts`); remove
      separate end-of-tick checks. Tests: `step.test.ts` (S.13),
      `usePongGameLoop.test.tsx` (sweep parity).
- [x] T3. RED→GREEN: edge-based Y overlap (ball radius) + clamp bounce offset to
      [-1, 1] in `tryBouncePaddle` (PP.H1–H4) + back-edge goal-zone bound so
      `checkScore` stays reachable behind a missed paddle.
- [x] T4. RED→GREEN: bot re-predicts on a throttled cadence (100 ms, only when
      the ball moved) while approaching, and prediction reflects wall bounces.
      Tests: `bot.test.ts` (freeze regression + static-ball stability).
- [x] T5. Fix mock loop: serving branch reschedules rAF (UGL.S1/S2); align
      client re-serve direction with worker (UGL.S3).
- [x] T6. Suites: shared 48/48, worker pong 130 passed, web pong 105/105;
      tsc clean; biome clean. Extra: sub-step velocity scaling guard when the
      MAX_SUB_STEPS cap binds (S.10/S.11 regression caught during GREEN).

## Evidence

- (commits recorded here per task)

## Non-goals

- No protocol changes, no anticheat changes, no visual redesign.
- Bot difficulty tuning unchanged (reaction delay / sigma preserved).
