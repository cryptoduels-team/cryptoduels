## Goal
Write TDD RED-phase tests for 4 features that don't exist yet in CryptoDuels — verifying they FAIL with current code.

## Instructions
- All tests must FAIL (RED phase)
- Worker tests run with `npx vitest run --pool=forks`
- Frontend tests run with `npx vitest run`
- Use `vi.useFakeTimers()` for timer-related tests
- Source-file assertions verify wiring exists in production code

## Discoveries
- `index.ts` does NOT import or instantiate `FencingToken` — the class exists (`concurrency/fencing-token.ts`) but is never wired into the composition root
- `index.ts` does NOT have a matchmaking tick system — queues are fire-and-forget via bot.ts
- `p-limit` IS in package.json (`^7.3.0`) but is NOT imported in any production file
- `SessionManager.closeAll()` closes connections immediately despite accepting a `drainingSeconds` parameter (it's only logged, not enforced)
- Frontend `useWebSocket` hook has NO request timeout tracking or `CLIENT_REQUEST_TIMEOUT_MS` constant

## Accomplished
Created 4 RED-phase test files:

1. `apps/worker/src/matchmaking/tick.test.ts` — 5 tests
   - Tests for tick module (start/stop, configurable interval, error isolation, call order)
   - All 5 FAIL: module doesn't exist

2. `apps/worker/src/concurrency/fencing-token-wired.test.ts` — 5 tests
   - Source-file assertions verifying FencingToken wiring in index.ts and create-duel-saga.ts
   - 3 FAIL (index.ts missing FencingToken), 2 PASS (create-duel-saga.ts already uses fencingToken)
   - Note: FW.4 and FW.5 pass because create-duel-saga.ts already has the fencingToken interface — the missing piece is the index.ts wiring

3. `apps/worker/src/concurrency/p-limit-wired.test.ts` — 4 tests
   - Tests for p-limit usage in production code (import, concurrency cap, package.json, shutdown pattern)
   - 3 FAIL (no p-limit import in production code), 1 PASS (package.json check)

4. `apps/worker/src/ws/sessions-draining.test.ts` — 5 tests
   - Tests for SessionManager.closeAll() draining period
   - 3 FAIL (sessions closed immediately, not after drain), 2 PASS (close code 4009 and already-closed checks work)
   - D.3 and D.4 pass because the close code and readyState check already exist in the code

5. `apps/web/src/ws/use-websocket-timeout.test.ts` — 5 tests
   - Tests for frontend request timeout tracking
   - 4 FAIL (no CLIENT_REQUEST_TIMEOUT_MS, no pending tracking, no timeout cleanup), 1 PASS (data structure concept test)

## Next Steps
- Implement the actual features to make the RED tests turn GREEN
- Start with the simplest: SessionManager draining fix (just add a setTimeout in closeAll)
- Then add the matchmaking tick module
- Wire FencingToken into index.ts
- Add p-limit usage to operator nonce queue
- Add request timeout tracking to useWebSocket hook

## Relevant Files
- `apps/worker/src/matchmaking/tick.test.ts` — RED tests for matchmaking tick
- `apps/worker/src/concurrency/fencing-token-wired.test.ts` — RED tests for FencingToken wiring
- `apps/worker/src/concurrency/p-limit-wired.test.ts` — RED tests for p-limit production usage
- `apps/worker/src/ws/sessions-draining.test.ts` — RED tests for SessionManager draining
- `apps/web/src/ws/use-websocket-timeout.test.ts` — RED tests for frontend request timeout
