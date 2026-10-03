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

- [ ] T1 — Predictor glides like the server: integrate local paddle with
      `interpolatePaddle` per frame; reconcile adopts server Y when unacked
      buffer empty. Tests first (RED→GREEN).
- [ ] T2 — Ball snapshot interpolation: keep last two snapshots, render lerped
      ball one snapshot behind. Pure module + tests (RED→GREEN).
- [ ] T3 — Serving overlay: client-side 800 ms timer on serving flip; stop
      trusting the raw flag after the first point. Tests (RED→GREEN).
- [ ] T4 — history-query: skip fetch when API base unset. Test (RED→GREEN).
- [ ] T5 — mock-transactions: dynamic import behind IS_MOCK_MODE. Verify no
      static import remains; wallet tests green.
- [ ] T6 — Footer: remove/replace dead /docs link. Ordinary verification.
- [ ] T7 — Gates: web suite + tsc + biome; work-unit commit(s) on feature branch.

## Evidence

- Screenshot: ball embedded at left paddle face with "Sirviendo..." overlay.
- `packages/shared/src/games/pong/physics.ts` — interpolatePaddle (600 u/s clamp).
- `apps/worker/src/games/pong/step.ts` — server paddle glide; immediate re-serve.
- `apps/web/src/games/pong/predictor.ts` — instant-apply mismatch.
- `apps/web/src/games/pong/applySnapshot.ts` / `usePongRafLoop.ts` — raw 30 Hz render.
- `apps/worker/src/games/pong/snapshots.ts` — 30 Hz cadence, backpressure drops.
