# SDD Spec: BDD SameProcess Worker Infrastructure — Capa 1

**Change**: `audit-bdd-real-code-validation`
**Phase**: Spec
**Topic key**: `sdd/audit-bdd-real-code-validation/spec`

---

## Executive Summary

Write delta specs for Capa 1 — minimal extension infrastructure that connects BDD/Gherkin scenarios to real production worker code via SameProcess boot. Covers two layers: (A) infrastructure spec (testable wrappers: FakeWs, TestableSessionManager, TestableDeliveryManager, bootBDDWorker extension) and (B) scenario specs (five duel-lifecycle feature areas: state transitions, VRF resolution, cancellation, saga creation, inDuel lock).

---

## Layer A: Infrastructure Spec

### Spec: FakeWs — WebSocket Replacement

#### Purpose

Drop-in replacement for the `ws` library's `WebSocket` class used by BDD step definitions and production code. Enables step defs to inspect sent messages, simulate incoming events, and assert protocol behavior without a real network.

#### Requirements

- REQ-INFRA-01: FakeWs MUST implement the same public API surface as `ws.WebSocket` for all methods/readers consumed by production code in `apps/worker/src/ws/`.
- REQ-INFRA-02: FakeWs MUST record every `send(data, options?)` call with `{ type?, payload? }` from parsed JSON, the raw buffer/string, and a correlationId if present.
- REQ-INFRA-03: FakeWs MUST expose `sendRaw(data: string | Buffer)` for raw buffer simulation and `parseSentMessages()` returning an array of `{ raw: string | Buffer, type?: string, payload?: Record<string, unknown>, correlationId?: string }`.
- REQ-INFRA-04: FakeWs MUST emit `'open'`, `'message'`, `'close'`, `'error'`, `'ping'`, `'pong'`, and `'end'` events via `EventEmitter` semantics using `this.emit()`.
- REQ-INFRA-05: FakeWs MUST expose `simulateMessage(data: string | Buffer)` to push a message into the `'message'` handler as if it arrived from the network.
- REQ-INFRA-06: FakeWs MUST expose `simulateClose(code?: number, reason?: string)` to trigger the `'close'` event with optional code/reason.
- REQ-INFRA-07: FakeWs MUST expose `simulatePing()` / `simulatePong()` to trigger `'ping'` / `'pong'` events.
- REQ-INFRA-08: FakeWs MUST track `readyState` as a mutable field (`CONNECTING=0`, `OPEN=1`, `CLOSING=2`, `CLOSED=3`) and update it through transitions.
- REQ-INFRA-09: FakeWs MUST support `on(event, handler)` and `removeAllListeners()` matching EventEmitter API.
- REQ-INFRA-10: FakeWs MUST provide `addAddress(addr: string)` / `removeAddress(addr: string)` to simulate client IP/origin metadata for origin-validation and rate-limiting tests.
- REQ-INFRA-11: FakeWs MUST be constructible with an `options` object matching the `ws` constructor (`perMessageDeflate`, `verifyClient`, `handleProtocols` stubs). Unused options are silently ignored (no-op).

#### Acceptance Criteria

- [ ] FakeWs accepts constructor options matching `ws.WebSocket` without errors.
- [ ] FakeWs.send() records message in internal array with parsed type/payload and raw.
- [ ] FakeWs.simulateMessage() triggers registered `'message'` callbacks with same shape as `ws`'s raw `'message'` event.
- [ ] FakeWs.readyState updates correctly through transitions.
- [ ] Step definitions can verify specific message types were sent by calling `getSentMessagesOfType('duel:matched')`.
- [ ] FakeWs.close() triggers `'close'` event with code and reason.

#### Existing Coverage

- WS protocol tests use hand-rolled mocks for `ws`. These will be consolidated into FakeWs under `apps/worker/tests/fake-ws.ts`.

---

### Spec: TestableSessionManager

#### Purpose

Wraps the production `SessionManager` (backed by `ws`) with an in-memory store and message-recording capability for BDD scenarios. Implements the `ISessionManager` interface from `infra/interfaces.ts`.

#### Requirements

- REQ-INFRA-12: TestableSessionManager MUST implement `ISessionManager` exactly: `register(address, ws)`, `remove(address)`, `get(address)`, `notifyPlayer(address, payload) → boolean`, `notifyPlayers(addresses, payload) → void`, `onlineCount → number`, `values()`, `entries()`, `closeAll(code, reason)`.
- REQ-INFRA-13: TestableSessionManager MUST store sessions as `Map<address, FakeWs>` (using FakeWs from REQ-INFRA-01 instead of real WebSocket).
- REQ-INFRA-14: `notifyPlayer(address, message)` MUST call `FakeWs.send(JSON.stringify(message))` and record the message in an internal `sentMessages: Array<{ address, type, payload, correlationId }>` array. Returns `true` if session exists and socket is OPEN, `false` otherwise.
- REQ-INFRA-15: `notifyPlayers(addresses, payload)` MUST iterate addresses, call `notifyPlayer` for each, and record all sent messages in the same `sentMessages` array.
- REQ-INFRA-16: TestableSessionManager MUST provide `getSentMessages()` returning all recorded messages, and `getSentMessagesFor(address?)` filtering by address.
- REQ-INFRA-17: `register(address, ws)` MUST reject if a session for `address` already exists, throwing `SessionExistsError`.
- REQ-INFRA-18: `closeAll(code, reason)` MUST iterate all sessions, call `.close(code, reason)` on each, clear the map, record in `closedSessions` array.
- REQ-INFRA-19: TestableSessionManager MUST provide `reset()` to clear all state for scenario isolation in BDD hooks.

#### Acceptance Criteria

- [ ] TestableSessionManager registers a FakeWs and notifyPlayer sends the message into FakeWs internals.
- [ ] Notifying a nonexistent address returns `false` without throwing.
- [ ] notifyPlayers delivers to all addresses and records all messages.
- [ ] getSentMessagesFor returns filtered messages by address.
- [ ] closeAll clears all sessions and records each close.
- [ ] register rejects duplicate address with SessionExistsError.
- [ ] reset() clears all state producing identical initial state.

#### Existing Coverage

- Existing BDD hooks manually create plain `Map` objects for session tracking and set `this.state.wsAuth*` boolean fields. This spec consolidates that into a proper `ISessionManager` implementation.

---

### Spec: TestableDeliveryManager

#### Purpose

Wraps the production `DeliveryManager` (ACK-based retry for critical WS messages) with deterministic, timer-free testing capability.

#### Requirements

- REQ-INFRA-20: TestableDeliveryManager MUST implement all public methods of `DeliveryManager`: `trackCritical(address, message)`, `acknowledge(correlationId) → boolean`, `clear()`, read-only `pendingCount → number`.
- REQ-INFRA-21: TestableDeliveryManager MUST NOT use real `setTimeout` for retry timers. Instead, it MUST track pending deliveries in a `Map<correlationId, PendingDelivery>` and allow simulated time advancement via `advanceTime(ms)`.
- REQ-INFRA-22: `trackCritical(address, message)` MUST call `sessions.notifyPlayer(address, message)` and record the delivery in `pending` without setting a real timer. Instead, it records `scheduledRetryAt: Date.now() + ackTimeoutMs`.
- REQ-INFRA-23: `acknowledge(correlationId)` MUST find the pending delivery, remove it, and return `true`. If not found, return `false`.
- REQ-INFRA-24: `advanceTime(ms)` MUST process all pending deliveries whose `scheduledRetryAt` is exceeded, simulating retry behavior (re-call notifyPlayer, increment attempts, reschedule) until `maxRetries` is exhausted.
- REQ-INFRA-25: TestableDeliveryManager MUST provide `getPendingDeliveries()` returning all items in the pending map.
- REQ-INFRA-26: TestableDeliveryManager MUST provide `getExhaustedDeliveries()` returning deliveries that reached `maxRetries`.
- REQ-INFRA-27: TestableDeliveryManager MUST be constructible with `DeliveryManagerOptions` (ackTimeoutMs, maxRetries). Defaults: 5000ms ack timeout, 3 max retries.

#### Acceptance Criteria

- [ ] trackCritical records delivery without real timers.
- [ ] acknowledge removes a pending delivery.
- [ ] advanceTime triggers retries for overdue deliveries.
- [ ] After maxRetries, delivery moves to exhausted list.
- [ ] getPendingDeliveries returns structured pending map.
- [ ] clear() resets all state.

#### Existing Coverage

- DeliveryManager is not currently exposed in bootBDDWorker(). Step defs have no access to delivery state. This spec enables BDD scenarios for critical message delivery (match:found, duel:resolved).

---

### Spec: bootBDDWorker() Extension

#### Purpose

Extend `bootBDDWorker()` in `apps/worker/tests/bdd-helpers.ts` to return production service instances alongside existing matchmaking and duelCreator, enabling step defs to call real production code paths.

#### Requirements

- REQ-INFRA-28: bootBDDWorker() MUST return an extended type `BDDWorker` with fields:
  ```ts
  {
    matchmaking: MatchmakingQueue;          // existing
    duelCreator: DuelCreator;              // existing
    duelStateManager: DuelStateManager;    // NEW
    eventBus: TypedEventBus;               // NEW
    sessionManager: TestableSessionManager; // NEW
    deliveryManager: TestableDeliveryManager; // NEW
    cleanup: () => Promise<void>;          // extended
  }
  ```
- REQ-INFRA-29: `DuelStateManager` MUST be instantiated with no dependencies (pure in-memory like production).
- REQ-INFRA-30: `TypedEventBus` MUST be instantiated with zero listeners in the factory; step defs register listeners as needed.
- REQ-INFRA-31: `TestableSessionManager` MUST be constructed with no FakeWs registered yet; registrations happen via step defs or Before hooks.
- REQ-INFRA-32: `TestableDeliveryManager` MUST be constructed with the TestableSessionManager (REQ-INFRA-31) as its session dependency, and default options.
- REQ-INFRA-33: The `cleanup()` function MUST call all individual service cleanup methods (`matchmaking.clear()`, `eventBus.removeAllListeners()`, `deliveryManager.clear()`) in the same order as production `index.ts` shutdown.
- REQ-INFRA-34: bootBDDWorker() MUST remain backward-compatible: existing consumers accessing `.matchmaking`, `.duelCreator`, and `.cleanup()` continue to work identically.

#### Alternative: bootBDDAuthOps() helper

- REQ-INFRA-35: When auth operations (deposit/withdraw queries) are needed, step defs use a separate `bootBDDAuthOps()` function in `bdd-helpers.ts` that returns `{ testableVault: TestableVault }` alongside session/delivery managers for auth flow tests (deferred to Phase 1b).

#### Acceptance Criteria

- [ ] bootBDDWorker() returns all five new fields.
- [ ] All new fields are production class instances (not mocks).
- [ ] cleanup() resets all new services without errors.
- [ ] Existing code using bootBDDWorker() compiles without changes.
- [ ] TestableDeliveryManager uses TestableSessionManager internally (no real network).

#### Existing Coverage

- bootBDDWorker() currently returns `{ matchmaking, duelCreator, cleanup }` only. The exploration artifact (ID 3872) identifies the missing pieces as: DuelStateManager, TypedEventBus, SessionManager, DeliveryManager.

---

## Layer B: Scenario Specs

### Spec: State Transitions (02-duel-lifecycle-state.feature)

#### Requirements

- REQ-STATE-01: `DuelStateManager.addDuel(duel)` MUST store the duel in the internal `duels` Map with key `duel.duelId.toString()`.
- REQ-STATE-02: `DuelStateManager.resolveDuel(duelId, winner, seed)` MUST set status to `RESOLVED`, record winner and seed. Must ignore calls if status is not `ACTIVE` (with warning log only — no throw).
- REQ-STATE-03: `DuelStateManager.cancelDuel(duelId)` MUST set status to `CANCELLED` and record `resolvedAt`.
- REQ-STATE-04: `DuelStateManager.getDuel(duelId)` MUST return the stored `WorkerDuel` or `undefined` if not found.
- REQ-STATE-05: Calling `resolveDuel` with a `CANCELLED` duel MUST override the cancelled status to `RESOLVED` (late VRF callback behavior).
- REQ-STATE-06: `DuelStateManager.clearPlayerDuels(address)` MUST delete all ACTIVE duels where the address is player1 or player2 (case-insensitive comparison).
- REQ-STATE-07: `DuelStateManager.trackVrfRequest(requestId, duelId)` / `getDuelByVrfRequest(requestId)` / `clearVrfRequest(requestId)` MUST provide VRF tracking lookup.

#### Scenarios

```gherkin
@bdd @critical
Feature: Duel State Transitions

  As a BDD tester
  I need to verify DuelStateManager transitions
  So that lifecycle scenarios are grounded in production code

  @bdd @important
  Scenario: Add duel creates active state
    Given a fresh DuelStateManager
    When I add a duel with player "0xAAAA...0001", player "0xAAAA...0002", gameType 0, tier 1, amount 1000000n
    Then the duel is tracked with status "ACTIVE"
    And the duel has the correct player1, player2, gameType, tierId, entryAmount
    And trackedCount is 1

  @bdd @important
  Scenario: Resolve duel transitions to RESOLVED
    Given I have an ACTIVE duel "D-001" with player "0xAAAA...0001"
    When I resolve duel "D-001" with winner "0xAAAA...0001" and seed 42n
    Then the duel status is "RESOLVED"
    And the winner is "0xAAAA...0001"
    And the seed is 42n

  @bdd @important
  Scenario: Cancel duel transitions to CANCELLED
    Given I have an ACTIVE duel "D-002"
    When I cancel duel "D-002"
    Then the duel status is "CANCELLED"
    And resolvedAt is set

  @bdd
  Scenario: Resolve on cancelled duel overrides to RESOLVED
    Given I have a CANCELLED duel "D-003"
    When I resolve duel "D-003" with winner "0xAAAA...0002" and seed 99n
    Then the duel status overrides to "RESOLVED"
    And the winner is "0xAAAA...0002"

  @bdd
  Scenario: Resolve on non-active duel is a no-op
    Given I have a RESOLVED duel "D-004"
    When I attempt to resolve duel "D-004" with winner "0xAAAA...0001" and seed 7n
    Then the duel status remains "RESOLVED"
    No state is changed

  @bdd @important
  Scenario: clearPlayerDuels releases lock for player
    Given I have two ACTIVE duels with player "0xAAAA...0001" as player1 in both
    When I clear player duels for address "0xAAAA...0001"
    Then both duels are removed
    And trackedCount decreases by 2

  @bdd
  Scenario: VRF tracking and dedup
    Given I have a duel "D-005"
    When I track VRF request "req-1" for duel "D-005"
    Then getDuelByVrfRequest("req-1") returns "D-005"
    And when I track the same "req-1" again, getDuelByVrfRequest("req-1") still returns "D-005"
    When I clearVrfRequest "req-1"
    Then getDuelByVrfRequest("req-1") returns undefined
```

#### Acceptance Criteria

- [ ] All 7 scenarios pass against real `DuelStateManager` class.
- [ ] Steps call `DuelStateManager.addDuel()` / `.resolveDuel()` / `.cancelDuel()` directly — no step-internal state.
- [ ] Scenario assertions read from real `WorkerDuel` properties.

#### Existing Coverage

- `specs/step-definitions/duel-lifecycle/duel-when-worker.ts` and `then-duel-state.ts` use `BDDWorld.transitionDuel()` (pure BDD state) instead of calling real `DuelStateManager`.
- This spec REPLACES step defs that currently manipulate `this.state.duel` manually.

---

### Spec: VRF Resolution (02-duel-lifecycle-vrf.feature)

#### Requirements

- REQ-VRF-01: `handleDuelCreated(args, context, deps)` MUST call `duelStateManager.addDuel()` with the parsed `WorkerDuel` object.
- REQ-VRF-02: `handleDuelCreated(args, context, deps)` MUST emit `TypedEventBus.emit('DuelCreated', ...)` with payload matching `DomainEvents.DuelCreated`.
- REQ-VRF-03: `handleDuelCreated(args, context, deps)` MUST call `deliveryManager.trackCritical(address, message)` for the `match:found` critical message sent to both players.
- REQ-VRF-04: `handleDuelCreated(args, context, deps)` MUST call `duelStateManager.trackVrfRequest(requestId, duelId)`.
- REQ-VRF-05: `handleDuelResolved(args, context, deps)` MUST call `duelStateManager.resolveDuel(duelId, winner, seed)`.
- REQ-VRF-06: `handleDuelResolved` MUST call `matchmaking.clearDuel(player1)` and `clearDuel(player2)`.
- REQ-VRF-07: `handleDuelResolved` MUST emit `TypedEventBus.emit('DuelResolved', ...)` with winner, loser, prize, seed, gameType.
- REQ-VRF-08: `handleDuelResolved` MUST call `deliveryManager.trackCritical()` for the `duel:resolved` message to both player1 and player2.
- REQ-VRF-09: The VRF seed interpretation for `resolveCoinFlip(seed)`, `resolveDice(seed)`, `resolveHigherLower(seed)` MUST produce deterministic game results per the production algorithm.

#### Scenarios

```gherkin
@bdd @critical
Feature: VRF Resolution

  As a BDD tester
  I need to verify VRF callback paths through production code
  So that on-chain result processing is verified end-to-end

  @bdd @important
  Scenario: handleDuelCreated registers in state machine
    Given a fresh DuelStateManager and TypedEventBus
    And a test player "0xAAAA...0001" with balance 2000000n and another "0xAAAA...0002" with balance 2000000n
    When I call handleDuelCreated with players "0xAAAA...0001" and "0xAAAA...0002", gameType 0, tier 1, entry 1000000n
    Then the DuelStateManager tracks the duel with status "ACTIVE"
    And the event bus emitted a "DuelCreated" event
    And the delivery manager recorded a critical "match:found" message for player "0xAAAA...0001"
    And the delivery manager recorded a critical "match:found" message for player "0xAAAA...0002"
    And the VRF tracking has "req-abc123" mapped to the duel "D-001"

  @bdd @important
  Scenario: handleDuelResolved transitions and notifies players
    Given duel "D-001" is ACTIVE in DuelStateManager
    When I call handleDuelResolved with duelId "D-001", winner "0xAAAA...0001", loser "0xAAAA...0002", prize 1900000n, seed 42n, gameType 0
    Then the DuelStateManager resolves the duel to "RESOLVED" with winner
    And the matchmaking cleared both player duels
    And the event bus emitted a "DuelResolved" event
    And critical "duel:resolved" messages were sent to both players

  @bdd @important
  Scenario: VRF seed interpretation — coin flip
    Given the VRF produced seed 42n
    When I interpret seed 42n for CoinFlip gameType 0
    Then the result is deterministic (head or tail)
    And the result matches the production resolveCoinFlip(seed) output

  @bdd @important
  Scenario: VRF seed interpretation — dice
    Given the VRF produced seed 42n
    When I interpret seed 42n for Dice gameType 1
    Then the result is a value between 1 and 6
    And the result matches the production resolveDice(seed) output

  @bdd
  Scenario: handleDuelResolved for gameType HigherLower
    Given the VRF produced seed 99n
    When I interpret seed 99n for HigherLower gameType 2
    Then the result is "higher" or "lower" against the secret number
    And the result matches the production resolveHigherLower(seed) output
```

#### Acceptance Criteria

- [ ] handleDuelCreated step def calls real `created.handleDuelCreated()`.
- [ ] handleDuelResolved step def calls real `resolved.handleDuelResolved()`.
- [ ] Both verify side effects on DuelStateManager + TypedEventBus + DeliveryManager.
- [ ] Seed interpretation steps call real game resolver functions.

#### Existing Coverage

- `specs/features/02-duel-lifecycle-vrf.feature` has ~20 scenarios currently using `BDDWorld.recordVRFSeed()` and `BDDWorld.markVRFProcessed()` — pure state manipulation.
- The production command handlers in `src/events/commands/created.ts`, `resolved.ts`, `cancelled.ts` are tested by unit tests but NOT by BDD scenarios.

---

### Spec: Cancellation (02-duel-lifecycle-cancel.feature)

#### Requirements

- REQ-CANCEL-01: `handleDuelCancelled(args, context, deps)` MUST call `duelStateManager.cancelDuel(duelId)`.
- REQ-CANCEL-02: `handleDuelCancelled` MUST emit `TypedEventBus.emit('DuelCancelled', ...)` with player and txHash.
- REQ-CANCEL-03: `handleDuelCancelled` MUST call `deliveryManager.trackCritical()` for the `duel:cancelled` message to both players.
- REQ-CANCEL-04: `handleDuelCancelled` MUST call `matchmaking.clearDuel(player1)` and `clearDuel(player2)`.
- REQ-CANCEL-05: `handleDuelCancelled` MUST call `duelStateManager.clearVrfRequest(requestId)` for all pending VRF requests of the duel.
- REQ-CANCEL-06: Cancellation via `DuelCreator.cancelDuel(duelId)` (operator tx) MUST return a tx hash and trigger on-chain event that flows through `handleDuelCancelled`.

#### Scenarios

```gherkin
@bdd @critical
Feature: Duel Cancellation

  As a BDD tester
  I need to verify cancellation paths through production code
  So that refund and notification behavior is verified

  @bdd @important
  Scenario: Cancel duel updates state and notifies players
    Given duel "D-001" is ACTIVE in DuelStateManager with players p1 and p2
    When I call handleDuelCancelled with duelId "D-001", player "0xAAAA...0001", txHash "0xabc"
    Then the DuelStateManager cancels the duel to "CANCELLED"
    And the event bus emitted a "DuelCancelled" event
    And critical "duel:cancelled" messages were sent to both players
    And the matchmaking cleared both player duels
    And VRF tracking for the duel is cleared

  @bdd
  Scenario: Cancel non-existent duel is a no-op
    Given there is no duel "D-999" in DuelStateManager
    When I call handleDuelCancelled with duelId "D-999"
    Then no state is mutated
    And no event is emitted
    And no messages are delivered

  @bdd
  Scenario: Cancel already-cancelled duel is a no-op
    Given duel "D-002" is CANCELLED in DuelStateManager
    When I call handleDuelCancelled with duelId "D-002"
    Then the duel remains CANCELLED
    And no duplicate event is emitted
```

#### Acceptance Criteria

- [ ] handleDuelCancelled calls real production command handler.
- [ ] All side effects verified: state, event bus, delivery manager, matchmaking, VRF tracking.
- [ ] Edge cases (non-existent, already-cancelled) produce no-op behavior.

#### Existing Coverage

- `specs/features/02-duel-lifecycle-cancel.feature` — current step defs use manual `BDDSagaState` manipulation.
- `specs/step-definitions/duel-lifecycle/cancel-when.ts` — currently uses `this.state.duelState = { status: 'CANCELLED' }` directly instead of calling production code.

---

### Spec: Saga Creation (02-duel-lifecycle-saga.feature)

#### Requirements

- REQ-SAGA-01: Full path `createDuel → handleDuelCreated → (VRF trigger) → handleDuelResolved` MUST be testable end-to-end via production command handlers.
- REQ-SAGA-02: Each step in the saga MUST be verified against production state: `DuelStateManager` for status, `TypedEventBus` for events, `TestableDeliveryManager` for critical messages.
- REQ-SAGA-03: The VRF trigger between `handleDuelCreated` and `handleDuelResolved` MUST be simulated via direct `handleDuelResolved` call (no real blockchain RPC).
- REQ-SAGA-04: `DuelCreator.createDuel()` in BDD context MUST be RPC-mocked (existing mockWalletClient/mockPublicClient). Step defs assert the tx hash was returned.
- REQ-SAGA-05: Error paths (e.g., insufficient balance, game type mismatch) MUST be testable via production handler error handling.

#### Scenarios

```gherkin
@bdd @critical
Feature: Full Saga Lifecycle

  As a BDD tester
  I need to verify the complete duel lifecycle through production code
  So that the full orchestration path is validated

  @bdd @important
  Scenario: Complete duel saga — instant game
    Given player "0xAAAA...0001" with balance 2000000n and player "0xAAAA...0002" with balance 2000000n
    And the DuelStateManager is fresh
    And the TypedEventBus has listeners for "DuelCreated" and "DuelResolved"
    When I create a duel (operator) between players "0xAAAA...0001" and "0xAAAA...0002", gameType 0, tier 1
    Then the operator returns a txHash
    When I call handleDuelCreated with the created duel data
    Then the duel is ACTIVE in DuelStateManager
    And event "DuelCreated" was emitted
    And critical "match:found" messages are in delivery pending
    When I call handleDuelResolved with the VRF seed 42n, winner "0xAAAA...0001"
    Then the duel is RESOLVED in DuelStateManager
    And event "DuelResolved" was emitted
    And critical "duel:resolved" messages are in delivery pending
    And both players' matchmaking duels are cleared

  @bdd
  Scenario: Saga with skill game (no VRF)
    Given player "0xAAAA...0001" and player "0xAAAA...0002" both with sufficient balance
    When I create a skill duel (gameType 10, chess) between the players
    Then the operator returns a txHash
    And no VRF tracking is created

  @bdd
  Scenario: Saga failure — createDuel returns null
    Given player "0xAAAA...0001" has balance 500000n
    When I attempt to create a duel requiring entry 1000000n
    Then createDuel fails
```

#### Acceptance Criteria

- [ ] Full saga scenario uses production handlers for every step.
- [ ] Event bus assertions read from `TypedEventBus` (via registered listener capture in scenario).
- [ ] Delivery manager assertions use `getPendingDeliveries()` and `getSentMessages()`.
- [ ] Error path is testable.

#### Existing Coverage

- `specs/features/02-duel-lifecycle-saga.feature` — current step defs use `this.state.saga` to track saga state manually (`saga.started = true`, `saga.compensated = false`).
- The production flow in `src/events/processor.ts` and `src/duels/creator.ts` is tested by unit tests but not BDD scenarios.

---

### Spec: inDuel Lock (02-duel-lifecycle-induel.feature)

#### Requirements

- REQ-induel-01: `DuelStateManager` MUST track per-player duel membership implicitly via the stored `WorkerDuel` objects (player1 and player2 fields).
- REQ-induel-02: `clearPlayerDuels(address)` MUST delete all ACTIVE duels where the address is player1 OR player2 (case-insensitive).
- REQ-induel-03: `isInDuel(address)` via `IMatchmakingQueue` MUST check the `inDuel` map for the address.
- REQ-induel-04: Mock `PublicClient.readContract` MUST be capable of returning the on-chain `inDuel(address)` value for integration tests.
- REQ-induel-05: The duel creation flow MUST verify `inDuel` status before allowing a player to join the queue (via `IMatchmakingQueue.isInDuel()` call).

#### Scenarios

```gherkin
@bdd @critical
Feature: inDuel Lock Management

  As a BDD tester
  I need to verify the inDuel lock prevents double-entry
  So that the player-to-duel invariant is enforced

  @bdd @important
  Scenario: Player joins queue while inDuel is rejected
    Given player "0xAAAA...0001" is in an ACTIVE duel via DuelStateManager
    And the matchmaking queue reports isInDuel("0xAAAA...0001") as true
    When player "0xAAAA...0001" attempts to join queue for tier 1, gameType 0
    Then addPlayer fails with error code "PLAYER_IN_DUEL"
    And the player is NOT added to the queue

  @bdd @important
  Scenario: clearPlayerDuels releases lock
    Given player "0xAAAA...0001" has two ACTIVE duels
    When I clear player duels for "0xAAAA...0001"
    Then both duels are removed from DuelStateManager
    And trackedCount decreases by 2
    And isInDuel("0xAAAA...0001") is now false

  @bdd
  Scenario: on-chain inDuel check sync
    Given an ACTIVE duel exists for "0xAAAA...0001" in DuelStateManager
    And an on-chain mock reports inDuel("0xAAAA...0001") as true via readContract
    Then the in-memory state matches the on-chain state
    When the on-chain mock reports inDuel("0xAAAA...0001") as false
    Then clearPlayerDuels is called to reconcile
    And the stale duel entries are removed

  @bdd
  Scenario: Player not in any duel can join queue
    Given player "0xAAAA...0002" has no active duels
    And isInDuel("0xAAAA...0002") is false
    When player "0xAAAA...0002" joins queue for tier 1, gameType 0
    Then addPlayer succeeds
    And the player is added to the queue
```

#### Acceptance Criteria

- [ ] InDuel check uses production `IMatchmakingQueue.isInDuel()`.
- [ ] clearPlayerDuels uses production `DuelStateManager.clearPlayerDuels()`.
- [ ] MockPublicClient supports readContract for on-chain inDuel verification.

#### Existing Coverage

- `specs/features/02-duel-lifecycle-induel.feature` — current scenarios use `this.state.inDuel = true/false` and `this.state.inDuelState` booleans.
- Production `src/matchmaking/queue.ts` has `isInDuel()` and `clearDuel()` methods that are not called by BDD step defs.

---

## Risk & Quality Notes

- **Timer-free Design**: TestableDeliveryManager uses `advanceTime(ms)` instead of fakeTimers because fakeTimers are global and conflict with parallel scenario execution in Cucumber. This is a design constraint for `@bdd` scenarios running in parallel.
- **Event Bus Listener Registration**: Step defs that need to verify event emissions MUST register their own listener during the scenario's Given steps. The `TypedEventBus` starts with zero listeners in the factory (REQ-INFRA-30).
- **Backward Compatibility**: bootBDDWorker() extension maintains backward compatibility (REQ-INFRA-34) so existing step defs continue to work while new ones adopt the extended interface.
- **Phase 2/3 Deferred**: EventProcessor replay and EventListener blockchain subscription are explicitly excluded from this spec (Phase 2/3 artifacts).