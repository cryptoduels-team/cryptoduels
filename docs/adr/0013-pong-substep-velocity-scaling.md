# 0013 — Pong sub-step velocity scaling when the sub-step cap binds

## Context

Pong ball physics advances in sub-steps of at most `MAX_SUB_STEP_SIZE` (4 game
units) so the swept paddle-collision check cannot be skipped between samples
(continuous collision detection; see the tunnelling safety notes in
`packages/shared/src/games/pong/physics.ts`). The number of sub-steps per tick
is bounded by `MAX_SUB_STEPS` (200) to keep the hot path bounded.

During sudden death the speed ceiling is removed (`maxBallSpeed: Infinity`).
With +6% per paddle hit and no cap, an uninterrupted sudden death eventually
pushes the per-tick displacement beyond `MAX_SUB_STEPS × MAX_SUB_STEP_SIZE`
(≈ 48,000 u/s at 60 Hz). Past that point the sub-step cap binds: without
additional handling, individual sub-steps would exceed 4 units and a ball
could tunnel through a paddle — the exact defect this physics was hardened
against (PR #1371, findings S.10/S.11 and R3-substep-speed-cap).

## Decision

When the sub-step cap binds, `updateBall` scales the velocity (vx, vy and
speed by the same factor) so every sub-step moves at most
`MAX_SUB_STEP_SIZE`. This:

1. Keeps the swept collision check airtight at any speed (no tunnelling).
2. Preserves the velocity direction (the vx:vy ratio is unchanged).
3. Bounds per-tick displacement to `maxSubSteps × maxStepSize` (800 units =
   one full field span).
4. Is permanent, not a temporary shim: sudden death is an extreme-case
   escalation path by design, and the alternative behaviours are strictly
   worse (see Alternatives).

Normal play never reaches the guard: the speed ceiling (700 u/s) keeps
displacement far below the cap. The guard is covered by PP.V1/V2 (exact math
at the cap) and PP.G1 (loop bound).

## Consequences

- **Positive**: tunnelling is impossible at any speed; determinism holds
  (same state + same rng → identical results); the hot path stays bounded.
- **Positive**: the resolver's sudden-death cap (`SUDDEN_DEATH_MAX_MS`,
  VRF draw-seed flow) remains the only way sudden death ends without a
  golden goal — no fund-adjacent behaviour depends on unbounded speed.
- **Trade-off**: above the guard threshold the ball travels slower than its
  nominal speed would imply (up to 800 units/tick instead of the unscaled
  displacement). This is accepted: the regime is only reachable after ~1
  minute of uninterrupted sudden-death acceleration with zero goals.
- **Monitoring**: production logs (`pong:point_scored`, sudden-death
  duration telemetry) should be watched for duels that routinely reach the
  guard regime. If real duels get there often, revisit the sudden-death
  design (e.g. a soft speed ceiling) via a new ADR — do not remove the
  guard.

## Alternatives

1. **Raise `MAX_SUB_STEPS`** so the cap never binds — rejected: the hot path
   becomes unbounded in the worst case (the exact spiral-of-death class of
   bug `loop.ts` guards against).
2. **Clamp the ball speed** to `MAX_SUB_STEPS × MAX_SUB_STEP_SIZE / dt`
   before integrating — equivalent outcome for position, but it mutates the
   reported `speed` permanently at the state level instead of per-tick, and
   the per-tick scaling keeps normal-play semantics untouched.
3. **Accept tunnelling at extreme speeds** — rejected: a paddle pass-through
   in a fund-adjacent authoritative simulation is a correctness defect, not
   an acceptable degradation.
