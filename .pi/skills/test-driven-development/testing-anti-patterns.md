# Testing Anti-Patterns

**Load this reference when:** writing or changing tests, adding mocks, or tempted to add test-only methods to production code.

## Overview

Tests must verify real behavior, not mock behavior. Mocks are a means to isolate, not the thing being tested.

**Core principle:** Test what the code does, not what the mocks do.

**Following strict TDD prevents these anti-patterns.**

## The Iron Laws

```
1. NEVER test mock behavior
2. NEVER add test-only methods to production classes
3. NEVER mock without understanding dependencies
```

## Anti-Pattern 1: Testing Mock Behavior

**The violation:**
```typescript
// ❌ BAD: Testing that the mock exists
test('renders sidebar', () => {
  render(<Page />);
  expect(screen.getByTestId('sidebar-mock')).toBeInTheDocument();
});
```

**Why this is wrong:**
- You're verifying the mock works, not that the component works
- Test passes when mock is present, fails when it's not
- Tells you nothing about real behavior

**your human partner's correction:** "Are we testing the behavior of a mock?"

**The fix:**
```typescript
// ✅ GOOD: Test real component or don't mock it
test('renders sidebar', () => {
  render(<Page />);  // Don't mock sidebar
  expect(screen.getByRole('navigation')).toBeInTheDocument();
});

// OR if sidebar must be mocked for isolation:
// Don't assert on the mock - test Page's behavior with sidebar present
```

### Gate Function

```
BEFORE asserting on any mock element:
  Ask: "Am I testing real component behavior or just mock existence?"

  IF testing mock existence:
    STOP - Delete the assertion or unmock the component

  Test real behavior instead
```

## Anti-Pattern 2: Test-Only Methods in Production

**The violation:**
```typescript
// ❌ BAD: destroy() only used in tests
class Session {
  async destroy() {  // Looks like production API!
    await this._workspaceManager?.destroyWorkspace(this.id);
    // ... cleanup
  }
}

// In tests
afterEach(() => session.destroy());
```

**Why this is wrong:**
- Production class polluted with test-only code
- Dangerous if accidentally called in production
- Violates YAGNI and separation of concerns
- Confuses object lifecycle with entity lifecycle

**The fix:**
```typescript
// ✅ GOOD: Test utilities handle test cleanup
// Session has no destroy() - it's stateless in production

// In test-utils/
export async function cleanupSession(session: Session) {
  const workspace = session.getWorkspaceInfo();
  if (workspace) {
    await workspaceManager.destroyWorkspace(workspace.id);
  }
}

// In tests
afterEach(() => cleanupSession(session));
```

### Gate Function

```
BEFORE adding any method to production class:
  Ask: "Is this only used by tests?"

  IF yes:
    STOP - Don't add it
    Put it in test utilities instead

  Ask: "Does this class own this resource's lifecycle?"

  IF no:
    STOP - Wrong class for this method
```

## Anti-Pattern 3: Mocking Without Understanding

**The violation:**
```typescript
// ❌ BAD: Mock breaks test logic
test('detects duplicate server', () => {
  // Mock prevents config write that test depends on!
  vi.mock('ToolCatalog', () => ({
    discoverAndCacheTools: vi.fn().mockResolvedValue(undefined)
  }));

  await addServer(config);
  await addServer(config);  // Should throw - but won't!
});
```

**Why this is wrong:**
- Mocked method had side effect test depended on (writing config)
- Over-mocking to "be safe" breaks actual behavior
- Test passes for wrong reason or fails mysteriously

**The fix:**
```typescript
// ✅ GOOD: Mock at correct level
test('detects duplicate server', () => {
  // Mock the slow part, preserve behavior test needs
  vi.mock('MCPServerManager'); // Just mock slow server startup

  await addServer(config);  // Config written
  await addServer(config);  // Duplicate detected ✓
});
```

### Gate Function

```
BEFORE mocking any method:
  STOP - Don't mock yet

  1. Ask: "What side effects does the real method have?"
  2. Ask: "Does this test depend on any of those side effects?"
  3. Ask: "Do I fully understand what this test needs?"

  IF depends on side effects:
    Mock at lower level (the actual slow/external operation)
    OR use test doubles that preserve necessary behavior
    NOT the high-level method the test depends on

  IF unsure what test depends on:
    Run test with real implementation FIRST
    Observe what actually needs to happen
    THEN add minimal mocking at the right level

  Red flags:
    - "I'll mock this to be safe"
    - "This might be slow, better mock it"
    - Mocking without understanding the dependency chain
```

## Anti-Pattern 4: Over-Mocking Own Dependencies

**The violation:**
```typescript
// ❌ BAD: Mock out every dependency of your own code
vi.mock('../../services/auth-service', () => ({
  validateRequest: vi.fn().mockReturnValue(true),
  checkOrigin: vi.fn().mockReturnValue(true),
  parseToken: vi.fn().mockReturnValue(null),
}));
// Now every test that imports this module gets ALL mocks, even deps not relevant to this test
```

**Why this is wrong:**
- Over-mocking to "be safe" breaks real behavior in edge cases (2026 research confirms: over-mocked own dependencies is anti-pattern — tests pass with code that's actually broken). — [monday.com, what-is-tdd](https://monday.com/blog/rnd/what-is-tdd/)
- Masks integration errors — tests pass with fully mocked deps but fail in production
- Every test needs the SAME mock setup, creating brittle coupling to implementation details
- Makes refactoring painful — change a dependency method name? Break all dependent tests

**The fix:**
```typescript
// ✅ GOOD: Mock only at the boundary — real deps for your own code
test('rejects deposits below 1 USDC', () => {
  // auth-service is our own code — use real implementation
  // only mock truly external deps (RPC, DB, Redis)
  const result = validateDeposit(500_000n);
  expect(result).toEqual({ ok: false, error: 'MIN_AMOUNT' });
});

// ✅ GOOD: Mock at the external boundary
test('handles RPC timeout', async () => {
  vi.mock('viem', () => ({
    http: vi.fn(() => ({ request: vi.fn().mockRejectedValue(new Error('timeout')) })),
  }));
  // Test real code with broken external dependency
  await expect(deposit(amount)).rejects.toThrow('RPC timeout');
});
```

### Gate Function

```
BEFORE mocking any dependency:
  STOP - Is this OUR OWN code or an external dependency?

  IF our own code:
    Use real implementation unless:
      a) It's genuinely slow (>50ms per call)
      b) It requires external setup (DB, RPC, file system)
      c) Creating real deps is impractical for this test

  IF external:
    Mock at the external boundary (RPC, DB, network)
    NOT at the intermediate layer the test needs

  Red flag: "I'll mock this to be safe" →
    If it's our own code, the test needs the real behavior.
    Mock at a LOWER level (the actual slow/external operation).

  Red flag: Mock setup > test logic by 3x →
    You're testing too many layers at once.
    Either use real deps or mock at the right boundary.
```

## Anti-Pattern 4: Incomplete Mocks

**The violation:**
```typescript
// ❌ BAD: Partial mock - only fields you think you need
const mockResponse = {
  status: 'success',
  data: { userId: '123', name: 'Alice' }
  // Missing: metadata that downstream code uses
};

// Later: breaks when code accesses response.metadata.requestId
```

**Why this is wrong:**
- **Partial mocks hide structural assumptions** - You only mocked fields you know about
- **Downstream code may depend on fields you didn't include** - Silent failures
- **Tests pass but integration fails** - Mock incomplete, real API complete
- **False confidence** - Test proves nothing about real behavior

**The Iron Rule:** Mock the COMPLETE data structure as it exists in reality, not just fields your immediate test uses.

**The fix:**
```typescript
// ✅ GOOD: Mirror real API completeness
const mockResponse = {
  status: 'success',
  data: { userId: '123', name: 'Alice' },
  metadata: { requestId: 'req-789', timestamp: 1234567890 }
  // All fields real API returns
};
```

### Gate Function

```
BEFORE creating mock responses:
  Check: "What fields does the real API response contain?"

  Actions:
    1. Examine actual API response from docs/examples
    2. Include ALL fields system might consume downstream
    3. Verify mock matches real response schema completely

  Critical:
    If you're creating a mock, you must understand the ENTIRE structure
    Partial mocks fail silently when code depends on omitted fields

  If uncertain: Include all documented fields
```

## Anti-Pattern 5: Integration Tests as Afterthought

**The violation:**
```
✅ Implementation complete
❌ No tests written
"Ready for testing"
```

**Why this is wrong:**
- Testing is part of implementation, not optional follow-up
- TDD would have caught this
- Can't claim complete without tests

**The fix:**
```
TDD cycle:
1. Write failing test
2. Implement to pass
3. Refactor
4. THEN claim complete
```

## When Mocks Become Too Complex

**Warning signs:**
- Mock setup longer than test logic
- Mocking everything to make test pass
- Mocks missing methods real components have
- Test breaks when mock changes

**your human partner's question:** "Do we need to be using a mock here?"

**Consider:** Integration tests with real components often simpler than complex mocks

## TDD Prevents These Anti-Patterns

**Why TDD helps:**
1. **Write test first** → Forces you to think about what you're actually testing
2. **Watch it fail** → Confirms test tests real behavior, not mocks
3. **Minimal implementation** → No test-only methods creep in
4. **Real dependencies** → You see what the test actually needs before mocking

**If you're testing mock behavior, you violated TDD** - you added mocks without watching test fail against real code first.

## Anti-Pattern 7: Bare `catch {}` in test loops over fast-check outcomes

**The violation:**
```typescript
// ❌ BAD: catch swallows ANY rejection, masks unexpected bugs
for (const ok of outcomes) {
  try {
    await queue.enqueue('mixed', execute);
    successes++;
  } catch {
    // expected on the failure branches
  }
}
```

**Why this is wrong:**
- The bare `catch` absorbs unrelated errors (e.g., a regression that produces `'NonceQueue is draining'` from a mutation that flips `accepting=false` prematurely).
- The conservation invariant is then checked against `successes`, which is still consistent — so the test passes even when something else broke.
- Property tests that iterate over outcome arrays MUST classify the catch against the expected outcome.

**The fix:**
```typescript
// ✅ GOOD: classify error against expected outcome
for (const ok of outcomes) {
  try {
    await queue.enqueue('mixed', execute);
    expect(ok).toBe(true);  // sanity: success only on the success branch
    successes++;
  } catch (err) {
    expect(ok).toBe(false);  // failure only on the failure branch
    expect((err as Error).message).toBe('Insufficient funds');
  }
}
```

**Found in:** `apps/worker/src/operator/nonce-queue.property.test.ts` INV-Conservation (R1 fix). Also a recurring pattern in older property tests across `matchmaking/`.

## Anti-Pattern 8: `toHaveBeenCalled()` for spies on retry/loop paths

**The violation:**
```typescript
// ❌ BAD: passes for the wrong reason on retry-path messages
expect(syncSpy).toHaveBeenCalled();
```

**Why this is wrong:**
- For messages that trigger the retry catch path (`'nonce too low'`), `sync()` is called between EACH retry. The spy stays "hot" with multiple invocations.
- A mutation that DELETES the final-else `sync()` call (the one the test was supposed to verify) survives because the per-retry syncs make `toHaveBeenCalled()` return true regardless.
- Strict count assertions kill this class of mutation.

**The fix:**
```typescript
// ✅ GOOD: split the property by error type and assert exact counts
// Else-branch only ('replacement', 'invalid nonce; ...') — exactly 1 sync
expect(syncSpy).toHaveBeenCalledTimes(1);

// Retry path ('nonce too low') — exactly 4 syncs (3 retries + 1 final-else)
expect(syncSpy).toHaveBeenCalledTimes(4);
```

**Found in:** `apps/worker/src/operator/nonce-queue.property.test.ts` INV-ReSyncOnFailure (R1 fix). General pattern: any spy called inside a retry loop needs strict count to defeat per-iteration spam masking.

## Anti-Pattern 9: Mock that doesn't simulate state evolution

**The violation:**
```typescript
// ❌ BAD: mock returns same value forever, even after operations that
// would advance chain state in production
const mockClient = {
  getTransactionCount: vi.fn().mockResolvedValue(100),
};
```

**Why this is wrong:**
- Real `getTransactionCount('pending')` advances by 1 per confirmed broadcast.
- A static mock makes property tests pass for the wrong reason — `sync()` always reads the initial value, masking bugs where retries should observe advanced state.
- For INV-Conservation specifically, the test would fail (correctly!) when a success advances `currentNonce` to 101, then a nonce-fail-then-OK runs `sync()` which reads stale 100 — the chain effectively went backward in the simulation.

**The fix:**
```typescript
// ✅ GOOD: mock evolves state alongside production semantics
function createMockPublicClient(initial = 100) {
  let nonce = initial;
  return {
    getTransactionCount: vi.fn().mockImplementation(() => Promise.resolve(nonce)),
    _setNonce: (n: number) => { nonce = n; },
  };
}

// In the test: advance the chain when the production code "broadcasts"
const execute = vi.fn().mockImplementation(async (n) => {
  chainNonce++;
  client._setNonce(chainNonce);
  return txHashOf(n);
});
```

**Found in:** `apps/worker/src/operator/nonce-queue.regressions.test.ts` Q7 drift test + `nonce-queue.property.test.ts` INV-Conservation (R1+R2 fixes). The mock-evolution pattern is mandatory for any property test that exercises a retry path with re-sync semantics.

## Anti-Pattern 10: Sync notify call NOT wrapped in try/catch in fund-moving sagas

**The violation:**
```typescript
// ❌ BAD: notify is best-effort UX, but a sync throw kills the whole saga
async function createDuelSaga(match, ...) {
  // Step 1: notify match:pending — SYNC call, no protection
  deps.sessions.notifyPlayers([p1, p2], { type: 'match:pending', ... });

  // Step 2: on-chain createDuel
  try {
    await deps.duelCreator.createDuel(...);
  } catch (err) {
    await compensate(...);
  }
}
```

**Why this is wrong:**
- A saga that orchestrates a fund-moving operation MUST treat notification failures as best-effort. If `notifyPlayers` throws synchronously (closed sockets, OOM during `JSON.stringify`, broken impl), the saga propagates the error to the caller (`bot.ts`). The bot loop's unhandled rejection crashes the worker process.
- Property test `INV-NoCrash` for the saga MUST pass with a fully broken queue + notify + bus. A sync throw at the first notify breaks this guarantee silently — it's the only step not in a try/catch, so it looks safe but isn't.
- Detected in P1.4 grade-up via property test `INV-NoCrash`. The fast-check shrunk counterexample was `["tx reverted"]`; the actual culprit was the unprotected `notifyPlayers` call BEFORE the try block.

**The fix:**
```typescript
// ✅ GOOD: best-effort notify, saga continues even if it throws
async function createDuelSaga(match, ...) {
  try {
    deps.sessions.notifyPlayers([p1, p2], { type: 'match:pending', ... });
  } catch (err) {
    logger.warn('saga:notify:pending_failed', {
      player1, player2, error: errorMsg(err),
    });
  }

  try {
    await deps.duelCreator.createDuel(...);
  } catch (err) {
    await compensate(...);
  }
}
```

### Gate Function

```
BEFORE writing a saga that orchestrates fund-moving steps:
  Identify all SYNC calls (no await) before the first try block.
  Each one must EITHER:
    - Be guaranteed not to throw (impossible to verify in practice for IO)
    - OR be wrapped in its own try/catch with a warning log

  Property test:
    INV-NoCrash MUST pass with EVERY dependency throwing — including
    notify, bus, queue methods. If a single sync call breaks the test,
    that's the missing guard.
```

**Found in:** `apps/worker/src/ws/saga/create-duel-saga.ts` line 130-140 hardening (P1.4). Generalizes to any saga: the only `.then().catch()` substitute that holds under all dependency-failure modes is a try/catch on EVERY pre-await side-effect.

## Quick Reference

| Anti-Pattern | Fix |
|--------------|-----|
| Assert on mock elements | Test real component or unmock it |
| Test-only methods in production | Move to test utilities |
| Mock without understanding | Understand dependencies first, mock minimally |
| Over-mock own dependencies | Use real impl for own code, mock at external boundary |
| Incomplete mocks | Mirror real API completely |
| Over-mock own dependencies | Use real impl for own code, mock at external boundary |
| Tests as afterthought | TDD - tests first |
| Over-complex mocks | Consider integration tests |
| Bare catch in fc loops | Classify catch against expected outcome |
| `toHaveBeenCalled()` on retry paths | Split + assert strict counts |
| Static mock for stateful chain | Mock evolves with broadcast semantics |
| Sync notify pre-await without guard | Wrap in try/catch + warning log |
| Property test no-op (mock invoked never → vacuous pass) | Sanity assertion + strict invariant |
| Branch coverage gap (invariant on one path of multi-branch SUT) | Add 2nd it() block per branch |
| Arbitrary bootstrap collision | Set arbitrary `min` to skip sentinel values |
| Property test mock leak (spy accumulates across numRuns + shrink) | `(spy as Mock).mockClear()` as first line of property body |

## Red Flags

- Assertion checks for `*-mock` test IDs
- Methods only called in test files
- Mock setup is >50% of test
- Test fails when you remove mock
- Can't explain why mock is needed
- Mocking "just to be safe"

## The Bottom Line

**Mocks are tools to isolate, not things to test.**

If TDD reveals you're testing mock behavior, you've gone wrong.

Fix: Test real behavior or question why you're mocking at all.
