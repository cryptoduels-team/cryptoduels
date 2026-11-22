# ELO Rating Engine — ODD task

Header: rating feature, director-authorized 2026-11-22 ("el motor ELO que
activa las ventanas de emparejamiento"). Provides the rating source that the
already-shipped dynamic rating windows consume (ratingSource hook in
RedisMatchmakingQueue, fallback 1500 today). Design follows the
lichess-pool-study recommendation (Glicko-2 considered; see S2).

## Specs

S1 (director, verbatim): "el motor ELO que activa las ventanas de
emparejamiento."

S2 (design source, binding): `odd/rea-intelligence/matchmaking/
lichess-pool-study.md` — the rating feeds the pairing window via the
ratingSource hook (player hash `rating` field, written on join). The study
recommends Glicko-2 (rating + RD/uncertainty) as the target; v1 MAY ship
plain ELO if Glicko-2's per-player volatility state is not yet justified —
the decision is recorded in the implementation with the cost of the later
upgrade.

S3 (product shape): ratings are per player (global first — per-game ratings
are a separate decision if the director asks); updated when a duel settles
(win/loss/draw), read when a player joins the queue. New players start at
1500.

## Boundary conditions

- The rating module must NEVER block the join path: a failing rating read
  falls back to 1500 silently (window stays inert for that player) — same
  best-effort contract the ratingSource hook documents.
- Ratings are Redis-backed (hash per player), consistent with the keyspace
  conventions (docs/product/REDIS-KEYSPACE.md must gain the new keys).
- No migration: no ratings exist yet; the field is written lazily.
- The pairing window activation is config-gated as already shipped
  (MM_WIDEN_RATE / MM_WIDEN_CAP; kill switch = 0).

## Tasks

| ID | Spec | Route | Commit |
|---|---|---|---|
| T1 | S2-S3 | Worker: rating engine module (update on settle, read on join, Redis persistence) + property/unit tests pinning the formula | feat branch |
| T2 | S3 | Parent inline: wire ratingSource into the queue construction site + REDIS-KEYSPACE doc row | feat branch |
| T3 | S1 | Verify window activation end-to-end in tests (join with ratings → pairing respects distance) | feat branch |

## Log

L1 (2026-11-22, director): "procede con merge de la rama y — Siguiente
sesión natural: T2-T5 del settlement (el diseño ya está en los docs REA, no
hay que inventar nada) y el motor ELO que activa las ventanas de
emparejamiento."

L2 (2026-11-22, execution): T1 done by worker mwrtrvxn-9 — plain ELO v1
(expected = 1/(1+10^((Rb-Ra)/400)), K=32, new=1500, clamp [100,3000],
zero-sum by construction; Glicko-2 deferred with upgrade cost recorded in
rating-engine.ts header). T2 wired by parent: bootstrap-runtime constructs
RedisRatingStore + ratingSource into the queue; bootstrap registers
onDuelResolved with the isSkill filter; slowlog block extracted to
infra/slowlog-bootstrap.ts to keep bootstrap at 399 LoC. T3 verified by
elo-activation.wire.test.ts (2/2, real Redis): settled duel moves ratings
(1500→1516/1484), distance gates pairing, 10s wait widens the window and
the pair forms. Redis keys documented in REDIS-KEYSPACE.md (3.1 timeout
counter row, 3.4 rating + settlement consensus rows). Gates: rating+duels
344/344, events regression 268/268, infra+settlement+rating+duels 761/761,
wire 2/2, type-check clean.
