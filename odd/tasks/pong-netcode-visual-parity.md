# Feature: pong-netcode-visual-parity

## Context

Player report (production, with screenshot): the ball visibly passes through the
player's paddle and the point is lost. F12 also shows unrelated production errors
(404 `/docs`, 404 `/api/duels/history`, mock guard throwing in prod bundle).

## Root causes (verified against code)

1. **Paddle prediction does not mirror server simulation** — `predictor.onLocalInput`
   applies the input target instantly (`localPaddleY = clamped`), but the server
   glides the paddle via `interpolatePaddle` at ≤600 u/s (`step.ts applyQueuedInput`).
   On a fast flick the visual paddle is somewhere the physical paddle is not yet →
   the ball passes "through" the visual paddle and scores. Classic prediction/
   simulation mismatch (Gaffer on Games: prediction must run the SAME simulation).
2. **No ball snapshot interpolation** — production renders raw 30 Hz snapshot
   positions (`SNAPSHOT_EVERY_N_TICKS = 2` @ 60 Hz). Ball at ≤700 u/s jumps ~23 u
   per snapshot — wider than the paddle (12 u) — so the ball visually teleports
   through paddles even when the server physics is correct. Canonical fix:
   entity interpolation one snapshot behind (Gaffer on Games, Snapshot Interpolation).
3. **`serving` never cleared in production** — `tick.ts` sets `serving = true` on
   every score; only `game-manager.ts:168` (creation) sets false. After the first
   point the "Sirviendo..." overlay is stuck for the rest of the match (screenshot).
   Per step.ts the worker's immediate re-serve is accepted design; the overlay
   duration is a client presentation concern → client-side 800 ms timer on the
   false→true flip.
4. **`/api/duels/history` 404** — `history-query.ts` falls back to same-origin when
   `NEXT_PUBLIC_API_URL` is unset (default `''`); the Next app has no API routes.
   Fix: disable the query when no API base is configured.
5. **Mock code in production bundle** — `WalletOverviewInner` statically imports
   `mock-transactions`, whose module-scope `assertMockMode` guard throws at import
   evaluation in production. Fix: lazy dynamic import inside the mock branch.
6. **`/docs` 404** — Footer links to a route that does not exist.

## References

- Gaffer on Games — Snapshot Interpolation (entity interpolation, render delay).
- Gaffer on Games — prediction must mirror the authoritative simulation.
- Server remains authoritative; all fixes are presentation-layer (no funds path).

## Tasks

- [x] T1 — Predictor glides like the server (commit `74c384f9`): reconcile
      anchors to server Y, integrateLocalPaddle glides per frame. Tests
      predictor 15/15.
- [x] T2 — Ball snapshot interpolation (commit `74c384f9`): interpolation.ts
      pure module, one-interval render delay, alpha clamp. Tests 6/6.
- [x] T3 — Serving overlay client-owned 800 ms (commit `74c384f9`): armed on
      serving flip or score change; NP.1–NP.4 hook tests.
- [x] T4 — history-query degradation (commit `2449faca`): no base → no fetch;
      404 → empty history. Tests 4/4.
- [x] T5 — mock-transactions lazy import (commit `2449faca`): wallet 356/356.
- [x] T6 — Footer /docs removed; FAQ CTA → GitHub (commit `2449faca`).
- [x] T7 — Gates: web 2392/2392, tsc+biome clean; 2 work-unit commits on
      `fix/pong-netcode-visual-parity`.

## Pending (director decisions)

- Push + PR creation (after review).
- Human visual verification on the Vercel deploy: flick the paddle fast and
  confirm the ball can no longer cross a visually-present paddle; overlay
  clears 800 ms after each goal.
- Advisory (registered, not in scope): the worker never sends
  `pong:score_update` (client handles it; worker only broadcasts snapshots) —
  dead protocol path, candidate for removal or future use.

## Evidence

- Screenshot: ball embedded at left paddle face with "Sirviendo..." overlay.
- `packages/shared/src/games/pong/physics.ts` — interpolatePaddle (600 u/s clamp).
- `apps/worker/src/games/pong/step.ts` — server paddle glide; immediate re-serve.
- `apps/web/src/games/pong/predictor.ts` — instant-apply mismatch.
- `apps/web/src/games/pong/applySnapshot.ts` / `usePongRafLoop.ts` — raw 30 Hz render.
- `apps/worker/src/games/pong/snapshots.ts` — 30 Hz cadence, backpressure drops.

## R4 incident round (post-merge playtest, director report)

Three regressions/defects confirmed by code archaeology (base 67f8470b vs HEAD):

1. **Arrow keys dead in production** — `keysDownRef` was filled by
   `usePongInput` but only the MOCK loop (`usePongGameLoop`) ever consumed it.
   Latent defect (present at base), exposed by playtesting. Fix: the
   production rAF `onFrame` translates held keys into a gliding target at
   MAX_PADDLE_SPEED and dispatches through the same 30 Hz throttled path as
   pointer input (`keysDownRef` prop added to `usePongProductionState`).
2. **Paddle movement in jerks** — `reconcile` hard-anchored `localPaddleY` to
   the RTT-lagged server position on EVERY 30 Hz snapshot: during the ~100 ms
   input-flight window each snapshot erased the accumulated glide (20–60 u
   back-jumps). Fix (Gaffer on Games, snap-only-on-discontinuity): within
   `RECONCILE_SNAP_THRESHOLD` (1.5 × PADDLE_HEIGHT = 120 u ≈ 200 ms RTT lead)
   the divergence self-heals via the shared glide (same speed clamp, same
   target); beyond it, genuine desync, hard re-anchor. An alternative
   decaying-offset design was implemented first and REJECTED: it overshoots
   the render past the player's target (pinned by IT-R.1).
3. **Input alive after the 5th point** — `pong:game_over` did not gate input.
   Fix: `gameOverFiredRef` gates `onPaddleTarget` (pointer + keyboard) and
   freezes per-frame integration; the canvas keeps rendering the final state.

Tests (TDD RED→GREEN): predictor RC.1–RC.5 (threshold contract), NP.9–NP.13
(keyboard glide/throttle/cancel/clamp-bounds/game-over freeze), and a new
integration suite with the REAL predictor (`usePongProductionState.reconcile.
integration.test.tsx`): IT-R.1 no back-jump > 1 u across a full
flick→server-glide→snapshot stream; IT-R.2 convergence < 5 u after settle.

Gates: web 2410/2410 · tsc clean · biome clean · react-doctor 100/100
(ref-mirror moved to useEffect; lazy interpolator init).
