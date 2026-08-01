# ADR-007: BDD Layer Boundary — Real vs Mock Step Definitions

**Date**: 2026-08-01
**Status**: Accepted
**Deciders**: Engineering team
**Technical story**: BDD/Gherkin implementation audit — do our specs validate real system behavior?

## Context

CryptoDuels has 130 BDD scenarios across 13 feature files, running via Cucumber 13.2 + tsx. All 879 steps pass in 0.486s. The CI pipeline (`bdd.yml`) runs on every PR touching `specs/**` or `apps/worker/src/**`.

An audit revealed that the BDD setup has **two fundamentally different layers** masquerading as one:

### Layer 1: Real Integration Tests (~35 scenarios)

Matchmaking step definitions call **actual production code**:

```
Feature file → Step definition → MatchmakingQueue.addPlayer() [real]
                                → MatchmakingQueue.tryMatch()  [real]
                                → MatchmakingQueue.removePlayer() [real]
                                → assertions on real return values
```

The `bootBDDWorker()` function instantiates the real `MatchmakingQueue` class from `apps/worker/src/matchmaking/queue.ts`. Only the RPC layer (PublicClient/WalletClient) is mocked — which is correct for integration testing.

**These are genuine BDD scenarios**: the Gherkin spec describes behavior, the step exercises real code, and the assertion validates real output. If `queue.ts` breaks, these tests fail.

### Layer 2: State-Manipulation Specs (~95 scenarios)

Auth, deposit, withdraw, balance, sessions, saga, VRF, and duel lifecycle step definitions **never call real code**. They follow this pattern:

```
Feature file → Step definition → this.state.field = value  [mock]
                                → this.state.wsMessages.push(...) [mock]
                                → Then: assert this.state.field === value [tautological]
```

Example from `auth-when.ts`:
```typescript
When(/^el worker verifica la firma contra la blockchain/, function () {
  this.state.wsMessages.push({
    type: 'auth:signature_verified',
    payload: { valid: true },  // ← hardcoded, no real verification
  });
});
```

Example from `saga-when.steps.ts`:
```typescript
When(/^el jugador invoca createDuel\(\)/, function () {
  this.state.saga.completed = true;  // ← just a flag
});
```

The Then steps then verify the state that the When steps created — **tautological by construction**. These tests cannot fail unless there's a JavaScript error.

## Decision

**We accept this dual-layer architecture as a deliberate phase in the BDD roadmap, with a clear migration path.**

### What we keep

1. **Matchmaking as the gold standard** — 35 real integration scenarios that validate `queue.ts` behavior. These prove the BDD infrastructure works and provide genuine regression protection.

2. **State-manipulation specs as living documentation** — The 95 mock-based scenarios correctly describe the *intended* behavior of auth, deposit, withdraw, etc. They serve as executable specifications that document business rules in Spanish natural language. When we connect them to real code, they become integration tests without changing the `.feature` files.

3. **The Cucumber infrastructure** — hooks, world model, runner, CI pipeline, reports. All production-ready.

### What we change

1. **Rename the category** — These are not "BDD tests" but "BDD specifications" or "living documentation" until connected to real code. We stop claiming 130 passing scenarios as test coverage.

2. **Track connection status** — Each feature file gets a metadata tag indicating whether it's `@connected` (calls real code) or `@specification-only` (mock state).

3. **Prioritize connection** — The connection order follows risk and business impact:

| Priority | Domain | Scenarios | Real code to connect | Effort |
|----------|--------|-----------|---------------------|--------|
| P0 | Auth SIWE | 14 | `SIWEAuth.verify()`, nonce-queue, JWT | Medium |
| P1 | Deposit USDC | 12 | `vault.deposit()`, approval flow with mocked RPC | Medium |
| P2 | Withdraw USDC | 10 | `vault.withdraw()`, balance sync | Medium |
| P3 | Sessions | 8 | Redis session management (testcontainers or ioredis-mock) | High |
| P4 | Balance | 11 | `readContract()` balanceOf, Redis cache layer | Low |
| P5 | Duel Lifecycle | 40 | Saga orchestration, state machine, VRF handler | High |

## Consequences

### Positive

- **Honest test coverage reporting** — We know exactly what's real vs documentation
- **No wasted work** — The 95 mock scenarios are not throwaway; they become integration tests when connected
- **Matchmaking proves the model** — The 35 real scenarios demonstrate that BDD can work in this codebase
- **Feature files don't change** — Connection means rewriting step definitions, not Gherkin specs

### Negative

- **Coverage gap is visible** — Auth, deposit, withdraw have zero real BDD coverage. Unit tests (100+ Vitest files) cover these, but BDD does not.
- **Connection effort is significant** — Each domain needs: import real module, mock I/O boundaries, rewrite When/Then steps, verify assertions against real output
- **Risk of spec drift** — While specs remain unconnected, the real code may diverge from what the Gherkin describes

### Mitigations

- Unit test suite (100+ files) provides real coverage for auth, deposit, withdraw. BDD connection adds integration-level confidence, not replaces unit tests.
- Feature files are reviewed in PRs like code. Divergence is caught during spec authoring.
- `@connected` / `@specification-only` tags make the status visible in CI reports.

## Connection Plan

### Phase 1: Auth SIWE (highest risk, medium effort)

1. Import `verifySIWE()` from worker auth module
2. Mock Redis (ioredis-mock) for nonce storage
3. Rewrite `auth-when.steps.ts` to call real verification
4. Keep `bdd-auth-state.ts` for pre-conditions, but assertions check real outcomes

### Phase 2: Deposit/Withdraw (fund-moving, medium effort)

1. Import `VaultContract` with mocked PublicClient/WalletClient
2. Use real `parseUnits`/`formatUnits` for amount validation
3. Test real approval flow (approve → deposit → balance check)
4. Assertions check real return values, not mock state

### Phase 3: Sessions (Redis-dependent, high effort)

1. Use testcontainers for Redis or ioredis-mock with real commands
2. Connect to real session create/validate/destroy logic
3. Test real TTL, heartbeat extension, session invalidation

### Phase 4: Duel Lifecycle (complex orchestration, high effort)

1. Connect saga steps to real `DuelSaga` orchestrator
2. Mock only blockchain I/O (RPC, VRF callback)
3. Test real state transitions, compensation, retry logic

## References

- BDD audit report: `.opencode/bdd-audit-report.md` (score 22/100, dated 2026-07-28)
- This ADR updates the audit findings with current state (130 scenarios, 13 features)
- Matchmaking queue: `apps/worker/src/matchmaking/queue.ts` (384 lines, real integration target)
- BDD helpers bridge: `apps/worker/tests/bdd-helpers.ts` (155 lines)
- CI workflow: `.github/workflows/bdd.yml` (103 lines, production-ready)
