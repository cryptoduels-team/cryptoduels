# Feature: harden shared bot-recovery state (atomic ops + complete reset)

Continues the recovery-counter series (`c1e92478` atomic queue removal →
`c34e5d4a` shared recovery counters → `e88ddf6c` reset on clean outcome).
Branch: `feat/engine-analysis-loop` (integration branch).

## Why

`e88ddf6c` moved the bot-recovery counters to Redis-backed shared state and
recorded, in its own message, the next owed deliverable: "the suite has
failure-counting tests but no behavioural test that a clean outcome zeroes the
shared counter". Recon of the new module found that test is not the only debt —
the shared state still carries production defects on a fund-adjacent path
(bot recovery cancels stuck duels and returns escrowed USDC).

## Findings (evidence in current HEAD)

- **F1 — race (cooldown).** `bot-recovery-shared-state.ts:checkCooldown`
  (`GETDEL` then conditional `SET`) is not atomic. Two instances can both pass
  the cooldown: instance A `GETDEL`s and holds the value, and before it re-`SET`s,
  instance B's `GETDEL` returns `null` and B proceeds. Consequence: two
  concurrent `cancelDuel` attempts for the same stuck duel.
- **F2 — crash window + wrong window (failure counter).**
  `bot-recovery-shared-state.ts:incrementFailureAndCheck` does `INCR` and sets
  `EXPIRE` **only when `failures === 1`**. (a) A crash between `INCR` and
  `EXPIRE` leaves a TTL-less counter → permanent-disabled path.
  (b) A fixed window from the *first* failure combined with a 61 s cooldown means
  the 120 s key expires before the third failure → the bot is **never disabled**.
  The documented intent (`bot-recovery-redis-keys.ts`, "sliding window … INCR
  resets TTL each time") is not what the code does.
- **F3 — fire-and-forget (disable).** `bot-recovery-shared-state.ts:setBotDisabled`
  does `void redis.set(...)`: no durability guarantee before the CRITICAL log and
  an unhandled-rejection risk.
- **F4 — incomplete reset (clean outcome).** `bot-recovery.ts:handleCancelError`
  `DuelNotActive` path deletes only `FAILURE_KEY` and calls `resetLocalState()`,
  leaving the Redis `DISABLED_KEY` (300 s TTL) and `LAST_ATTEMPT_KEY` set, so a
  second instance stays disabled after a clean outcome.
- **F5 — doc drift.** `bot-recovery-redis-keys.ts` head comment claims the
  failure counter is a sliding window; the code makes it a fixed one.

## Deliverables

Fix F1–F5 with observable, behaviour-first tests. Never auto-ban:

- F1 → cooldown acquisition is one atomic `SET key now NX PX cooldownMs`;
  `recordAttemptTimestamp` is folded into it (no read-then-write).
- F2 → failure count and TTL are issued atomically (Lua script, consistent with
  `lua/atomic-remove.lua`, **or** a `MULTI/EXEC` transaction), on **every**
  increment (sliding window, crash-safe).
- F3 → `setBotDisabled` is async and awaited; a Redis write failure is logged at
  error level with a distinct action and does not throw into the counting path.
- F4 → the clean path calls `clearBotRecoveryState(addr, redis)` (full clear).
- F5 → the doc matches the implementation.

### Tests (behaviour, not implementation detail)

- `OWED.1` clean outcome (`DuelNotActive`) zeroes the shared failure counter
  **and** clears the disabled flag, observed on a second instance sharing Redis.
- `COOLDOWN.1` a second instance is actually blocked (returns `false` and does
  not touch `readContract`/`getBlockNumber`).
- `COOLDOWN.2` the acquisition is a single `SET … NX PX` (no read-then-write):
  of two concurrent attempts, exactly one proceeds.
- `FAIL.1` three failures within the window disable the bot; the TTL is
  re-issued on every increment.
- `FAIL.2` the increment never leaves a TTL-less counter (count and TTL are one
  atomic round-trip).
- `DISABLE.1` `setBotDisabled` persists; when the Redis write rejects the local
  flag is still set and the failure is logged (no unhandled rejection).

The Redis double in `__tests__/factories/recovery-deps.ts` must model the
primitive actually used (`SET NX/PX` and the chosen atomic increment), not a
fake that hides the difference.

## Verification

- `pnpm --filter worker exec vitest run src/matchmaking` (report counts)
- `pnpm --filter worker exec tsc --noEmit`
- `pnpm exec biome check` on touched files
- Before/after proof that `FAIL.1`, `FAIL.2`, `COOLDOWN.2` fail on the
  pre-change code.

## Result — COMPLETED (commit `e5cb388b`)

- F1–F5 fixed; tests OWED.1, OWED.2 (real `DuelNotActive` path), COOLDOWN.1/2,
  FAIL.1/2, DISABLE.1 added; the Redis double models `SET NX/PX` + the Lua
  increment instead of a fake.
- Genuine RED for F4: with the pre-fix branch restored, OWED.2 fails with
  `expected '1' to be null` (the Redis `DISABLED_KEY` survived the clean outcome).
- Verification: `vitest run src/matchmaking` 40 files / 390 tests pass;
  `tsc --noEmit` clean; `biome check` clean.
- Native review (RDD): lineage `review-72288e9bd9a5bc35`, tier medium,
  1 lens (reliability), 7 files / 593 lines → **approved**, authority burned
  (`gentle-ai.review-acknowledged/v1`). Delivery under ordinary repository
  policy (not pushed, no PR).

### Informational advisories from the review (non-blocking, separate later work)

- `R3-eval-reply-type` (WARNING) — `bot-recovery-shared-state.ts:133-140`:
  the `eval` reply shape handling; the run-time guard is defensive but the
  cast path could be typed more strictly.
- `R3-lua-asset-load` (WARNING) — `bot-recovery-shared-state.ts:20-31`:
  `readFileSync` at module load; consistent with `redis-queue-lua.ts` and the
  existing `atomic-*.lua` assets, so the build already ships `.lua` files —
  worth a build-output assertion.
- `R3-lua-eof` (SUGGESTION) — `lua/atomic-failure-incr.lua:17`: trailing newline.
- `R3-mock-expire-proxy` (SUGGESTION) — `recovery-deps.ts:113-126`: the mock
  proxies TTL via a `${key}:ttl` store entry.
- `R3-removed-exports` (SUGGESTION) — `bot-recovery-redis-keys.ts:8-19`:
  `LAST_ATTEMPT_TTL_SECONDS` removed.

## Out of scope (tracked separately)

- XState matchmaking saga (director's 6c scope, not started).
- Exiting engine-detection shadow mode (threshold calibration, 2–3 weeks of data).
