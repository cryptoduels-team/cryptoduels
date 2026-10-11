# Feature: vrf-fallback-commit-block (PR 3)

## Goal
Upgrade the fallback resolution from operator-timed `prevrandao` (trust-the-operator)
to the **commit-to-future-block** pattern — the on-chain lottery standard since 2018:
neither the operator nor a validator can influence the outcome after the announcement.

## Design
- `announceFallback(duelId)` — operator after `FALLBACK_MIN_AGE` (300 blocks), anyone
  after 2×. Stores `fallbackRevealAt[duelId] = block.number + FALLBACK_REVEAL_DISTANCE (50)`
  and emits `FallbackAnnounced(duelId, revealAt)`. The duel stays ACTIVE.
- `executeFallback(duelId)` — ANYONE once `block.number > revealAt`, within the
  200-block EVM blockhash window. Seed = `keccak256(blockhash(revealAt), duelId)`.
  Deterministic, outside anyone's control after the announcement. Emits
  `DuelResolvedByFallback(duelId, seed)`.
- Window expiry (blockhash unavailable after 256 blocks): `executeFallback` reverts
  `FallbackBlockhashExpired` → `announceFallback` re-announces a fresh target
  (liveness preserved; documented EVM constraint).
- Real VRF callback arriving between announce and execute resolves the duel
  normally (real oracle data beats fallback); `executeFallback` then reverts
  `DuelNotActive` — announce becomes inert. Safe.
- Old single-step `resolveFallback` REMOVED (replaced by the two-step pair).
- Skill duels excluded. Instant player-cancel still blocked.

## Why this pattern
On-chain lotteries have used "resolve with the hash of a pre-announced future block"
since 2018. Neither party can influence `blockhash(N)` after N is announced, and
neither can back out. Eliminates the prevrandao-bias WARNINGs from the native
receipts (the operator choosing the resolving block was the last trust gap).

## Tasks
- [ ] T1 — RED: vault tests FA.1–FA.12 (announce/execute/expiry/vrf-race/skill/cancel/fees)
- [ ] T2 — GREEN: vault announceFallback + executeFallback, remove resolveFallback
- [ ] T3 — Worker: reaper two-state machine (announce → execute), operator ABI, tests
- [ ] T4 — Full verification + commits + PR + post-merge upgrade on Saigon (timelock path)
- [ ] T5 — Live smoke on Saigon: announce → execute → RESOLVED

## Evidence
(none yet)

## Commits
(none yet)
