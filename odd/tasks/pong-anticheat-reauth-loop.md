# Feature: Pong anticheat false-positive kick + WS re-auth loop

## Problem
In production, a legit Pong player gets closed with `4004 anticheat_violation` because
the anticheat counts "target far from paddle" inputs (normal fast mouse flicks at 30 Hz
absolute-target dispatch) as speed-clamp violations (5 in 10 s => close). The client
treats 4004 as retryable (not in `noRetryCodes`), reconnects every ~2 s, and because
there is no session-resumption credential, every reconnect demands a fresh SIWE wallet
signature. Result: infinite "Sign in" loop during a duel, plus RATE_LIMITED flood.

## Root cause
1. `apps/worker/src/games/pong/anticheat.ts` — speed-clamp close escalation is an
   availability bug: the server-side clamp already caps physical paddle speed at
   MAX_PADDLE_SPEED, so a "far target" grants no advantage; only the clamp matters
   for fairness. Escalating to socket close punishes legit flicks.
2. `apps/web/src/ws/hooks/useWebSocket.ts:261` — 4004 missing from `noRetryCodes`.
3. No session resumption: every WS connection requires a fresh SIWE signature
   (`ws-siwe-auth.ts`, `handlers.ts`).

## Authorized scope (user-approved, exchange-grade bar)
- Task 1 (worker): remove speed-clamp close escalation; keep silent clamp + logging;
  keep duplicate-seq close (real replay signal). Update anticheat tests.
- Task 2 (web): add 4004 to noRetryCodes; anticheat close is terminal with surfaced
  reason; no reconnect, no re-sign. Tests.
- Task 3 (full stack): session resumption token.
  - shared: `auth:resume` message schema.
  - worker: issue single-use resume token on auth:success (32 random bytes, stored
    SHA-256-hashed in Redis, TTL 15 min <= AUTH_SESSION_LIFETIME); accept `auth:resume`,
    consume token (GETDEL), rotate (issue fresh token), identical post-auth path.
    Uniform 4001 on any failure (no oracle).
  - web: token in memory only; resume on reconnect when present; fall back to full
    SIWE on resume failure; update token on each auth:success. Tests.
- Security invariants: token never logged; hashed at rest; single-use with rotation;
  memory-only client storage; SIWE remains the root of trust; funds paths unchanged.

## Verification
- worker: vitest anticheat + auth/resume tests green
- web: vitest useWebSocket tests green
- tsc --noEmit (web + worker + shared), biome clean
- prod build ok

## Commits
(recorded as tasks close)
