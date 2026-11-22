# Dynamic Rating Windows — ODD task

Header: matchmaking quality feature, director-authorized 2026-11-22. Implements
the proposal from `odd/rea-intelligence/matchmaking/lichess-pool-study.md`
(derived from lila commit 1f25f6ae — patterns described, no AGPL code copied).
Production code changes in apps/worker matchmaking only.

## Specs

S1 (director, verbatim): "Implementar las ventanas dinámicas de
emparejamiento — la propuesta está lista para convertirse en feature ODD
cuando digas go."

S2 (director, this turn): "Emplea mejores prácticas y estándares de 2026"

S3 (design source, binding): the proposal section of
`odd/rea-intelligence/matchmaking/lichess-pool-study.md` — per-anchor rating
window inside the existing per-tier+game ZSET; rating read from the player
hash (NOT the ZSET score, which stays FIFO-ordered join time);
`widen = min(WIDEN_CAP, waitSec × RATE)`; defaults RATE=2 pts/s, WIDEN_CAP=300
(±100 under ELO-1000, ±150 for timeout-repeat offenders per the study);
atomic-pair.lua modified to pop a bounded batch and filter by window;
WIDEN_CAP=0 acts as kill-switch restoring today's pure-FIFO behavior.

## Boundary conditions

- Tier crossing must remain impossible by construction (one ZSET key = one
  stake; the window filters within the key only).
- Kill-switch: config `WIDEN_CAP=0` must be observably identical to today's
  pairing (a test pins this).
- The widening formula is pinned by tests (mutating RATE or CAP breaks them).
- No new Redis structures beyond what the proposal names; the max-wait
  sweeper and 15s disconnect grace interact as the study describes.
- AGPL boundary: no lila code enters this repo.

## Tasks

| ID | Spec | Route | Commit |
|---|---|---|---|
| T1 | S3 | Worker: widen atomic-pair.lua (pop-bounded-batch + window filter), config plumb (RATE, WIDEN_CAP), RED→GREEN tests incl. kill-switch pin | DONE (mwrrxfs4-5, this branch) |
| T2 | S3 | Worker: sweeper/grace interaction tests + operator docs note (env vars in .env.example) | DONE (mwrrxfs4-5: sweep counter wired + .env.example snippet applied by parent) |

## Log

L1 (2026-11-22, director): "procede con lo que queda: 1. Implementar las
ventanas dinámicas de emparejamiento…" (this turn, after the research program
completed).

L2 (2026-11-22, execution): T1+T2 done by worker mwrrxfs4-5. RED: 8 wire + 7
config tests failing pre-implementation; GREEN: rating-window.wire 16/16,
config 120/120, matchmaking unit 329/329. Kill-switch KS.2 pins pure-FIFO at
WIDEN_CAP=0. Slice boundary recorded: this feature's worker changes land as
one commit on feat/inspiration-wave1 (shared branch with settlement T1 and
cashier C1-C3 units, each its own commit). Known limits: no ELO engine yet —
ratingSource falls back to 1500 so the window is inert until ratings exist
(hook implemented and tested); the ±150 timeout-repeat cap increments only
from the stale sweep (ws timer path out of scope); in-memory queue.ts
(local-dev fallback) stays pure FIFO by design.
