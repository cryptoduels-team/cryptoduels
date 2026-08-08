# Tasks: Capa 2 — BDD SameProcess Real Code

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | 300–450 |
| 400-line budget risk | High |
| Chained PRs recommended | Yes |
| Suggested split | PR 1 (2a) → PR 2 (2b) → PR 3 (2c) |
| Delivery strategy | ask-on-risk |
| Chain strategy | stacked-to-main |

**Decision needed before apply:** Yes
**Chained PRs recommended:** Yes
**Chain strategy:** stacked-to-main
**400-line budget risk:** High

---

## Phase 2a: EventProcessor SameProcess (Low effort)

### Task 2a-1: Export EventProcessor and wire into bootBDDWorker()

**Goal:** Instantiate EventProcessor in `bootBDDWorker()` and expose it on `BDDWorker`.

**Files:**
- `apps/worker/tests/bdd-helpers.ts` — MODIFY (add `eventProcessor` field to BDDWorker, wire constructor)
- `specs/support/bdd-world-model.ts` — MODIFY (add `eventProcessor` to extended Capa 1 interface)

**Production code called:**
- `EventProcessor` constructor from `apps/worker/src/events/processor.ts`
- Dependencies: `TestableDuelState`, `TestableSessionManager`, `TestableDeliveryManager`, `TypedEventBus`, `mockPublicClient`, matchmaking

**Steps:**
1. Import `EventProcessor` from `'../src/events/processor.js'`
2. Add `eventProcessor: EventProcessor` to BDDWorker interface
3. In `bootBDDWorker()`, instantiate: `new EventProcessor(duelState, sessionManager, matchmaking, bus, mockPublicClient(), vaultAddress, deliveryManager)`
4. Wire `eventProcessor` in the returned object
5. Include in cleanup: `eventProcessor.processedEvents?.clear()` (or a reset method)

**Verification:** `pnpm test:bdd --module auth-deposit --tags "@bdd"` — existing auth deposit scenarios should still pass

**Estimated lines:** +35 / -0

**Review risk:** Low

---

### Task 2a-2: Create step defs that call processor.processLogs()

**Goal:** Wire real event processing into BDD scenarios.

**Files:**
- `specs/step-definitions/events/event-when.ts` — NEW (step: "el worker procesa evento on-chain con logs [...]")
- `specs/step-definitions/events/event-then.ts` — NEW (step: "el evento se procesa correctamente")
- `specs/features/events/event-processing.feature` — NEW (feature file)

**Production code called:**
- `EventProcessor.processLogs(Log[])` from `src/events/processor.ts`
- `decodeEventLog` from `viem` (uses vaultAbi)
- `handleDuelCreated`, `handleDeposited`, `handleWithdrawn` handler internals

**Steps:**
1. Create `event-when.ts` with step: "el worker procesa <number> evento(s) on-chain con tipo <eventName>"
2. Build mock `Log[]` from the named event (use vaultAbi encoded topics)
3. Call `worker.eventProcessor.processLogs(logs)`
4. Record results in `this.state.eventLog` for Then assertions
5. Create `event-then.ts` with assertions on eventLog (handlerCalled++, emitWSEvent, notifiedPlayers)

**Verification:** `node scripts/run-bdd.mjs --module event-processing` — scenarios should pass with 0 undefined steps

**Estimated lines:** +60 / -0

**Review risk:** Low

---

## Phase 2b: Auth deposit/withdraw/balance (Low-Medium effort)

### Task 2b-1: Integrate TestableVault into bootBDDWorker()

**Goal:** Add vault field to BDDWorker, instantiate and seed balances.

**Files:**
- `apps/worker/tests/bdd-helpers.ts` — MODIFY (add `vault: TestableVault` field)
- `specs/support/bdd-world-model.ts` — MODIFY (add `vault` to Capa 1 testCapa1)
- `specs/support/hooks.ts` — MODIFY (seed balances in Before hook for auth scenarios)

**Production code called:**
- `TestableVault` from `src/testable-vault.ts` (constructor only)
- `TestableVault.seedUsdcBalance()`

**Steps:**
1. Import `TestableVault` (already imported at line 215)
2. Add `vault: TestableVault` to BDDWorker interface
3. In `bootBDDWorker()`: `const vault = new TestableVault();`
4. Add listener wiring: `vault.onDeposit((addr, amt) => { bus.emit('Deposited', { player: addr, amount: amt }) })`
5. Add listener wiring: `vault.onWithdraw((addr, amt) => { bus.emit('Withdrawn', { player: addr, amount: amt }) })`
6. Wire vault into returned BDDWorker object

**Verification:** TypeScript compilation `pnpm --filter @cryptoduels/worker typecheck`

**Estimated lines:** +30 / -0

**Review risk:** Low

---

### Task 2b-2: Extend TestableVault for inDuel + minWithdraw + pendingDeposits

**Goal:** Add vault methods that the withdrawal-in-duel and pending-balance scenarios need.

**Files:**
- `apps/worker/src/testable-vault.ts` — MODIFY

**Production code called:**
- Internal vault state manipulation (same class, new methods)

**Steps:**
1. Add `private activeDuels: Set<string>` field
2. Add `hasActiveDuel(address): boolean` method
3. Add `setActiveDuel(address, duration?: number)` / `clearActiveDuel(address)`
4. Add `minWithdrawAmount: bigint` field (default 0n)
5. Add `setMinWithdraw(amount: bigint)` method
6. Add `private pendingDeposits: Map<string, bigint>` field
7. Add `addPendingDeposit(player, amount)` / `removePendingDeposit(player)` / `getPendingDeposits(player)`
8. Wire `pendingDeposits` into `getBalance()` — total = vaultBalance + pendingDeposits

**Verification:** Unit test run `pnpm test --filter @cryptoduels/worker`

**Estimated lines:** +60 / -0

**Review risk:** Low

---

### Task 2b-3: Rewrite auth-when steps to call vault.deposit()/withdraw() real

**Goal:** Replace state-only mocking with production-first vault calls.

**Files:**
- `specs/step-definitions/auth/auth-when.ts` — MODIFY

**Production code called:**
- `vault.deposit(amount, playerAddress)` — real vault logic with Balance, ZeroAmount errors
- `vault.hasActiveDuel(address)` — inDuel check
- `vault.onDeposit/listeners` — event capture

**Steps:**
1. "el jugador deposita <amount> USDC via vault.deposit" → `worker.vault.seedUsdcBalance(p1.addr, needed)`, then call `vault.deposit(...)`, capture events to `this.state.wsEvents`
2. "el jugador intenta depositar <amount> USDC" → same but expect ZeroAmount/InsufficientBalance exception, record failure reason
3. "el jugador invoca vault.withdraw(<amount>)" → `vault.deposit` first, then call `vault.withdraw(...)`
4. "el jugador intenta retirar <amount> USDC del vault" → withdraw with inDuel check
5. Dual-mode pattern: production-first (vault.deposit), BDD fallback (state set) for backward compatibility

**Verification:** `node scripts/run-bdd.mjs --module auth-siwe` — auth scenarios that use deposit/withdraw should still pass

**Estimated lines:** +80 / -50

**Review risk:** Medium

---

### Task 2b-4: Rewrite auth-then steps to assert on vault state

**Goal:** Replace wsMessages-only assertions with vault-backed assertions.

**Files:**
- `specs/step-definitions/auth/auth-when.ts` — MODIFY (additional step defs for vault-specific assertions)
- `specs/support/bdd-world-model.ts` — MODIFY (add `vaultEvents: VaultEvent[]` to BDDWorldState)

**Production code called:**
- `vault.getBalance(address)` — read vault internal state
- `vault.getUsdcBalance(address)` — read USDC internal state
- `vaultEvents` capture from deposit/withdraw listeners

**Steps:**
1. When wallet connects → `vault.seedUsdcBalance(p1.addr, seedAmount)`
2. "se emiten eventos { event: 'deposit', action: 'completed' }" → assert `vaultEvents.some(e => e.type === 'Deposited' && e.player === addr)`
3. "el saldo del jugador se actualiza a <amount> USDC" → `vault.getBalance(addr) === parseUnits(amount, 6)`
4. "la transacción revert con error '<name>'" → `vault.getBalance(addr) === expectedAfterFailure`
5. "el saldo permanece en <amount> USDC (sin cambios)" → same vault.getBalance check

**Verification:** `node scripts/run-bdd.mjs --module auth-deposit --module auth-withdraw`

**Estimated lines:** +60 / -40

**Review risk:** Medium

---

### Task 2b-5: Verify auth BDD scenarios passing

**Goal:** Run all auth module scenarios and confirm no regressions.

**Files:** No file changes — verification only.

**Production code called:** Cucumber runner executing all auth features

**Steps:**
1. Run `node scripts/run-bdd.mjs --module auth` to verify all auth scenarios
2. Fix any undefined steps or assertion failures
3. Confirm all `@critical` scenarios pass

**Verification:** `pnpm test:bdd --module auth` — all pass, 0 undefined, 0 pending

**Estimated lines:** 0

**Review risk:** None (verification only)

---

## Phase 2c: WS Commands (Medium effort)

### Task 2c-1: Bridge FakeSocket → HandlerDeps for command handlers

**Goal:** Create `buildHandlerDeps()` factory that produces `HandlerDeps` from `BDDWorker` and maps FakeSocket.

**Files:**
- `apps/worker/tests/bdd-helpers.ts` — MODIFY (add `buildHandlerDeps(bddWorker, fakeSocket)` function)
- `specs/support/bdd-world-model.ts` — MODIFY (add `lastWsServerMessage` field for Then assertions)

**Production code called:**
- `HandlerDeps` type from `src/ws/handlers.ts`
- `FakeSocket` → `AuthenticatedWebSocket` bridge (structurally compatible)

**Steps:**
1. Create `buildHandlerDeps()` that builds `HandlerDeps` from BDDWorker fields
2. Map fields: `matchmaking` → `bddWorker.matchmaking`, `sessions` → `bddWorker.sessionManager`, `duelCreator` → `bddWorker.duelCreator`, `publicClient` → `mockPublicClient()`, `bus` → `bddWorker.bus`, `deliveryManager` → `bddWorker.deliveryManager`, `duelState` → `bddWorker.duelState`
3. Add `mockConfig` with minimal required fields
4. Wire FakeSocket as `ws.address` (auth state) and `ws.send`/`ws.close` pass-through
5. Expose `wsContext: { ws: fakeSocket, deps }` for Then step access

**Verification:** TypeScript compilation

**Estimated lines:** +70 / -0

**Review risk:** Medium

---

### Task 2c-2: Connect handleChoose step defs

**Goal:** Replace fake wsMessages push with real `handleChoose(fakeWs, payload, deps)`.

**Files:**
- `specs/step-definitions/ws/ws-commands-when.ts` — MODIFY

**Production code called:**
- `handleChoose` from `src/ws/commands/choose.ts` (logs choice — trivial but real)

**Steps:**
1. Replace "se une a la cola" → `handleChoose(fakeWs, { duelId, choice }, deps)`
2. For "se une a la cola" and "se separa de la cola" → same pattern with `handleJoinQueue` / `handleLeaveQueue`
3. Record `fakeWs.sentRaw` in `this.state.lastWsServerMessage` for Then assertions
4. "se realiza un movimiento" → create appropriate handler (e.g., chess:move or pong:paddle_input stub)

**Verification:** TS compilation + `node scripts/run-bdd.mjs --module client-messages`

**Estimated lines:** +20 / -30

**Review risk:** Low

---

### Task 2c-3: Connect handleLeaveQueue step defs

**Goal:** Call real `handleLeaveQueue(fakeWs, deps)` with matchmaking integration.

**Files:**
- `specs/step-definitions/ws/ws-commands-when.ts` — MODIFY (continued from 2c-2)

**Production code called:**
- `handleLeaveQueue` from `src/ws/commands/leave-queue.ts`
- `deps.matchmaking.removePlayer()`, `deps.matchmaking.getPlayerQueueInfo()`, `cancelBotMatch()`
- `sendMessage(fakeWs, { type: 'queue:left' })` — real handler logic

**Steps:**
1. "se separa de la cola" → `await handleLeaveQueue(fakeWs, deps)`
2. Verify fakeWs.sentRaw includes `{ type: "queue:left" }`
3. Verify matchmaking state: player removed, bot timer cancelled

**Verification:** Existing `leave-queue.test.ts` still passes (`pnpm test --filter @cryptoduels/worker`)

**Estimated lines:** +20 / -10

**Review risk:** Medium

---

### Task 2c-4: Create MockCreateDuelSaga

**Goal:** In-memory saga that bypasses on-chain tx but executes full saga logic.

**Files:**
- `apps/worker/tests/bdd-mock-saga.ts` — NEW

**Production code called:**
- `createDuelSaga` structure from `src/ws/saga/create-duel-saga.ts`
- `TestableDuelState.addDuel()` — registers duel in BDD state
- `bus.emit()` — emits MatchmakingUpdated
- `sessions.notifyPlayers()` — notifies via TestableSessionManager

**Steps:**
1. Create `MockCreateDuelSaga(match, gameType, tierId, deps, options)`
2. Step 1: `sessions.notifyPlayers([p1, p2], { type: 'match:pending' })`
3. Step 2: Instead of `duelCreator.createDuel()`, call `duelState.addDuel()` directly
4. Step 3: Emit `DuelCreated` event on bus with mock data
5. Step 4: Compensation path — clear inDuel, re-add players to matchmaking, call `compensate()`
6. Capture saga state (completed/failed/compensated) for BDD Then assertions

**Verification:** Unit test `pnpm test --filter @cryptoduels/worker`

**Estimated lines:** +90 / -0

**Review risk:** Medium

---

### Task 2c-5: Connect handleAcceptBot step defs with MockCreateDuelSaga

**Goal:** Wire `handleAcceptBot(fakeWs, deps)` with mock saga replacing real duel creation.

**Files:**
- `specs/step-definitions/ws/ws-commands-when.ts` — MODIFY (continued)
- `specs/support/bdd-world-model.ts` — MODIFY (extend `saga` state to track mock saga)

**Production code called:**
- `handleAcceptBot` from `src/ws/commands/accept-bot.ts`
- `acceptBotMatch()` from `src/matchmaking/bot-consent.ts`
- Mock saga replaces the `createDuelSaga()` call in join-queue flow

**Steps:**
1. Add `sagaOverride` callback to HandlerDeps (optional function replacing createDuelSaga)
2. In join-queue handler, call `sagaOverride?.(match, ...)` if present, else `createDuelSaga`
3. "se confirma listo para jugar" → `await handleAcceptBot(fakeWs, deps)`
4. Verify `fakeWs.sentRaw` includes `queue:bot_accepted`

**Verification:** `node scripts/run-bdd.mjs --module client-messages`

**Estimated lines:** +30 / -0

**Review risk:** Medium

---

### Task 2c-6: Rewrite WS-then steps to assert on FakeSocket messages

**Goal:** Replace `wsMessages` assertions with `fakeWs.sentRaw` / `fakeWs.messagesSent` inspections.

**Files:**
- `specs/step-definitions/ws/ws-then.ts` — NEW (or extend existing step defs)
- `specs/features/websocket-core/server-messages.feature` — VERIFY (features already match)

**Production code called:** No production calls — assertions only via FakeSocket state

**Steps:**
1. Create `ws-then.ts` step: "debe recibirse mensaje de confirmacion <type>" 
2. `fakeWs.sentRaw.some(s => JSON.parse(s).type === expectedType)`
3. For auth scenarios: check `fakeWs.sentRaw` for `auth:success` with correct payload
4. For join scenarios: check for `queue:joined` with tier/gameType payload
5. For ping/pong: check for `{ type: "pong" }`

**Verification:** `node scripts/run-bdd.mjs --module client-messages --module session-management`

**Estimated lines:** +40 / -20

**Review risk:** Low

---

### Task 2c-7: Verify WS command BDD scenarios passing

**Goal:** Run all WS module scenarios and confirm no regressions.

**Files:** No file changes — verification only.

**Production code called:** Cucumber runner executing all WS features

**Steps:**
1. Run `node scripts/run-bdd.mjs --module websocket-core` to verify all WS scenarios
2. Fix any undefined steps, mismatched payloads, or routing issues
3. Confirm `@critical` and `@important` scenarios pass

**Verification:** `pnpm test:bdd --module websocket-core` — all pass

**Estimated lines:** 0

**Review risk:** None (verification only)

---

## Suggested PR Split (Chain Strategy: stacked-to-main)

| PR | Base | Files Changed | Scope | Test Command |
|----|------|---------------|-------|-------------|
| PR 1 | main | bdd-helpers.ts, processor import, event-when/then (NEW), event-processing.feature (NEW) | 2a: EventProcessor | `node scripts/run-bdd.mjs --module event-processing` |
| PR 2 | PR-1 branch | bdd-helpers.ts (vault), testable-vault.ts, auth-when.ts, auth-then.ts, bdd-world-model.ts | 2b: Auth deposit/withdraw | `node scripts/run-bdd.mjs --module auth-deposit --module auth-withdraw` |
| PR 3 | PR-2 branch | bdd-helpers.ts (HandlerDeps), ws-commands-when.ts, bdd-mock-saga.ts (NEW), ws-then.ts (NEW) | 2c: WS Commands | `node scripts/run-bdd.mjs --module websocket-core` |

## Implementation Order

1. **2a-1 → 2a-2** (EventProcessor): Foundation step — adds eventProcessor to BDDWorker. No existing scenarios depend on this yet, so it's low-risk addition.
2. **2b-1 → 2b-2** (TestableVault extension): Infrastructure for auth scenarios. Must come before 2b-3/2b-4.
3. **2b-3 → 2b-4** (Auth steps rewrite): Migration of auth scenarios from state-only → vault-real. Backward-compatible with dual-mode pattern.
4. **2c-1** (HandlerDeps bridge): Foundation for all WS command integration.
5. **2c-2 → 2c-3 → 2c-5** (WS command handlers): Step-by-step handler wiring.
6. **2c-4** (MockCreateDuelSaga): Can be done in parallel with 2c-2/2c-3 (independent).
7. **2c-6** (WS-then assertions): Rewrite after commands are wired.
8. **2b-5, 2c-7** (Verification): Final pass on all affected modules.

## Key Learnings

- Capa 1 is complete (4 PRs, 49 unit tests, 40 BDD scenarios, 0 regressions)
- EventProcessor was NOT in Capa 1 (deliberate), and has 9 constructor parameters — needs careful wiring in BDDWorker
- TestableVault already exists with deposit/withdraw but lacks: hasActiveDuel(), minWithdraw, pendingDeposits — the auth-deposit.feature and auth-withdraw.feature scenarios need these
- `handleChoose()` is trivial (just logging) — no business logic to test deeply
- `handleLeaveQueue()` calls production matchmaking methods (removePlayer, quitBotMatch) — real integration point
- `createDuelSaga()` is ~360 lines with circuit-breaker, idempotency, compensation — needs a stripped "mock saga" for BDD that skips on-chain tx but keeps saga logic
- WS command handlers depend on `HandlerDeps` which has ~20 fields — many optional. For BDD, we only need the minimal set
- `FakeSocket` already implements `ws.WebSocket` structural contract — can serve as `AuthenticatedWebSocket` with added `address`, `authenticated`, `readyState`, `send` passthrough
- Auth steps test on-chain behavior (SIWE, deposit, withdraw) — BDD hooks already boot `TestableSiweVerifier` and `NonceManager` for @auth-siwe scenarios. Need to merge that with vault integration.