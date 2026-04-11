---
name: test-driven-development
description: Use when implementing any feature or bugfix, before writing implementation code. Covers TDD schools, advanced patterns, property-based testing, mutation testing.
trigger: "cuando implementes features o bugfixes, ANTES de escribir codigo"
scope: shared
auto_invoke:
  - "implementar feature nueva"
  - "corregir bug"
  - "escribir test primero"
  - "ciclo red-green-refactor"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Verificado: 2026-04-06

# Test-Driven Development (TDD)

## Overview

Write the test first. Watch it fail. Write minimal code to pass.

**Core principle:** If you didn't watch the test fail, you don't know if it tests the right thing.

**Violating the letter of the rules is violating the spirit of the rules.**

## When to Use

**Always:**
- New features
- Bug fixes
- Refactoring
- Behavior changes

**Exceptions (ask your human partner):**
- Throwaway prototypes
- Generated code
- Configuration files

Thinking "skip TDD just this once"? Stop. That's rationalization.

## The Iron Law

```
NO PRODUCTION CODE WITHOUT A FAILING TEST FIRST
```

Write code before the test? Delete it. Start over.

**No exceptions:**
- Don't keep it as "reference"
- Don't "adapt" it while writing tests
- Don't look at it
- Delete means delete

Implement fresh from tests. Period.

## Red-Green-Refactor

```dot
digraph tdd_cycle {
    rankdir=LR;
    red [label="RED\nWrite failing test", shape=box, style=filled, fillcolor="#ffcccc"];
    verify_red [label="Verify fails\ncorrectly", shape=diamond];
    green [label="GREEN\nMinimal code", shape=box, style=filled, fillcolor="#ccffcc"];
    verify_green [label="Verify passes\nAll green", shape=diamond];
    refactor [label="REFACTOR\nClean up", shape=box, style=filled, fillcolor="#ccccff"];
    next [label="Next", shape=ellipse];

    red -> verify_red;
    verify_red -> green [label="yes"];
    verify_red -> red [label="wrong\nfailure"];
    green -> verify_green;
    verify_green -> refactor [label="yes"];
    verify_green -> green [label="no"];
    refactor -> verify_green [label="stay\ngreen"];
    verify_green -> next;
    next -> red;
}
```

### RED - Write Failing Test

Write one minimal test showing what should happen.

<Good>
```typescript
test('retries failed operations 3 times', async () => {
  let attempts = 0;
  const operation = () => {
    attempts++;
    if (attempts < 3) throw new Error('fail');
    return 'success';
  };

  const result = await retryOperation(operation);

  expect(result).toBe('success');
  expect(attempts).toBe(3);
});
```
Clear name, tests real behavior, one thing
</Good>

<Bad>
```typescript
test('retry works', async () => {
  const mock = vi.fn()
    .mockRejectedValueOnce(new Error())
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce('success');
  await retryOperation(mock);
  expect(mock).toHaveBeenCalledTimes(3);
});
```
Vague name, tests mock not code
</Bad>

**Requirements:**
- One behavior
- Clear name
- Real code (no mocks unless unavoidable)

### Verify RED - Watch It Fail

**MANDATORY. Never skip.**

```bash
npm test path/to/test.test.ts
```

Confirm:
- Test fails (not errors)
- Failure message is expected
- Fails because feature missing (not typos)

**Test passes?** You're testing existing behavior. Fix test.

**Test errors?** Fix error, re-run until it fails correctly.

### GREEN - Minimal Code

Write simplest code to pass the test.

<Good>
```typescript
async function retryOperation<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; i < 3; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i === 2) throw e;
    }
  }
  throw new Error('unreachable');
}
```
Just enough to pass
</Good>

<Bad>
```typescript
async function retryOperation<T>(
  fn: () => Promise<T>,
  options?: {
    maxRetries?: number;
    backoff?: 'linear' | 'exponential';
    onRetry?: (attempt: number) => void;
  }
): Promise<T> {
  // YAGNI
}
```
Over-engineered
</Bad>

Don't add features, refactor other code, or "improve" beyond the test.

### Verify GREEN - Watch It Pass

**MANDATORY.**

```bash
npm test path/to/test.test.ts
```

Confirm:
- Test passes
- Other tests still pass
- Output pristine (no errors, warnings)

**Test fails?** Fix code, not test.

**Other tests fail?** Fix now.

### REFACTOR - Clean Up

After green only:
- Remove duplication
- Improve names
- Extract helpers

Keep tests green. Don't add behavior.

### Repeat

Next failing test for next feature.

## Good Tests

| Quality | Good | Bad |
|---------|------|-----|
| **Minimal** | One thing. "and" in name? Split it. | `test('validates email and domain and whitespace')` |
| **Clear** | Name describes behavior | `test('test1')` |
| **Shows intent** | Demonstrates desired API | Obscures what code should do |

## Common Rationalizations

| Excuse | Reality |
|--------|---------|
| "Too simple to test" | Simple code breaks. Test takes 30 seconds. |
| "I'll test after" | Tests passing immediately prove nothing. |
| "Tests after achieve same goals" | Tests-after = "what does this do?" Tests-first = "what should this do?" |
| "Already manually tested" | Ad-hoc ≠ systematic. No record, can't re-run. |
| "Deleting X hours is wasteful" | Sunk cost fallacy. Keeping unverified code is technical debt. |
| "Keep as reference, write tests first" | You'll adapt it. That's testing after. Delete means delete. |
| "Need to explore first" | Fine. Throw away exploration, start with TDD. |
| "Test hard = design unclear" | Listen to test. Hard to test = hard to use. |
| "TDD will slow me down" | TDD faster than debugging. Pragmatic = test-first. |
| "Manual test faster" | Manual doesn't prove edge cases. You'll re-test every change. |
| "Existing code has no tests" | You're improving it. Add tests for existing code. |

## Red Flags - STOP and Start Over

- Code before test
- Test after implementation
- Test passes immediately
- Can't explain why test failed
- Tests added "later"
- Rationalizing "just this once"
- "I already manually tested it"
- "Tests after achieve the same purpose"
- "It's about spirit not ritual"
- "Keep as reference" or "adapt existing code"
- "Already spent X hours, deleting is wasteful"
- "TDD is dogmatic, I'm being pragmatic"
- "This is different because..."

**All of these mean: Delete code. Start over with TDD.**

## Example: Bug Fix

**Bug:** Empty email accepted

**RED**
```typescript
test('rejects empty email', async () => {
  const result = await submitForm({ email: '' });
  expect(result.error).toBe('Email required');
});
```

**Verify RED**
```bash
$ npm test
FAIL: expected 'Email required', got undefined
```

**GREEN**
```typescript
function submitForm(data: FormData) {
  if (!data.email?.trim()) {
    return { error: 'Email required' };
  }
  // ...
}
```

**Verify GREEN**
```bash
$ npm test
PASS
```

**REFACTOR**
Extract validation for multiple fields if needed.

## TDD Schools: Chicago vs London

| | Chicago (Inside-Out) | London (Outside-In) |
|---|---|---|
| Start from | Smallest unit, no mocks | User-facing boundary |
| Design | Emerges bottom-up | Driven top-down |
| Collaborators | Real objects | Mocked interfaces |
| Tests survive | Refactoring | Protocol changes |
| Best for | Pure domain logic | I/O-heavy integration |

### When to Use Each in CryptoDuels

| Layer | School | Why |
|---|---|---|
| `MatchmakingQueue`, `NonceQueue`, resolvers | Chicago | In-memory, deterministic, design emerges from tests |
| WS handlers, saga, event processor | London | Mock I/O (duelCreator, sessions, publicClient), test wiring |
| Smart contracts | Chicago | Real EVM via Hardhat EDR, no JS mocks |
| React reducer | Chicago | Pure function, no mocks needed |

### Double-Loop TDD

```
OUTER LOOP (acceptance/integration)
  RED  -- failing acceptance test (user-observable behavior)
  ...inner loops run for each unit...
  GREEN -- acceptance test passes
  REFACTOR

INNER LOOP (unit)
  RED -> GREEN -> REFACTOR (per collaborator)
```

Example outer test: "Player joins queue, matches bot, receives duel:created"
Inner units driven by outer: queue.tryMatch, createDuelSaga, nonceQueue.enqueue

## Advanced Patterns

### Transformation Priority Premise

When making a failing test pass, prefer simpler transformations:

1. `{} -> nil` -- return nothing
2. `nil -> constant` -- return a literal
3. `constant -> scalar` -- return a variable
4. `unconditional -> if` -- split execution
5. `scalar -> collection` -- return array/map
6. `statement -> recursion/loop` -- iterate

If your GREEN jumps to step 5 when step 2 would pass, you have **under-tested**.

### Three GREEN Strategies

| Strategy | When | Risk |
|---|---|---|
| **Obvious Implementation** | Algorithm is trivially correct | Over-implements beyond tests |
| **Fake It** | Return hardcoded value, generalize via more tests | Slow if abused |
| **Triangulate** | Add 3+ examples to force the correct generalization | Verbose but safe |

Use Triangulate for boundary conditions. Use Obvious for well-understood algorithms. Use Fake It when unsure.

### Walking Skeleton

Thinnest E2E implementation exercising every layer. Build this first to validate wiring:

1. Contract: deploy + single createDuel + fulfillVRF
2. Worker: process one DuelResolved event
3. Frontend: receive WS message, render state change

Not feature-complete -- just proves the architecture works end-to-end.

## TDD by Stack Layer

Each layer has different test runners, mock patterns, and fixture conventions.

| Layer | Runner | Mocks | Key Pattern |
|---|---|---|---|
| Worker (`apps/worker/`) | Vitest `pool:forks` | `vi.fn()` on I/O, real queues | `createMockDeps()` factory |
| Contracts (`contracts/`) | `node:test` + Hardhat EDR | Solidity mock contracts | `loadFixture()` 3-tier chain |
| Frontend (`apps/web/`) | Vitest + jsdom | Almost none (pure functions) | Message builder helpers |

**Worker rule**: Real `MatchmakingQueue`/`DuelStateManager`, mock `duelCreator`/`sessions`/`publicClient`.
**Contract rule**: Real EVM always. Mock contracts in Solidity, never in JS.
**Frontend rule**: Test reducers and resolvers as pure functions. No component render tests yet.

For detailed config, fixtures, and gap analysis per layer, see `references/tdd-per-layer.md`.

## Typed Mocks — No `any` from Day 1

> **Regla**: NUNCA `as any` en mocks de test. Usar `as unknown as T` o `Partial<T>`.
> Los `any` en tests son deuda técnica invisible — biome los marca pero si no hay
> gate, se acumulan (417 en CryptoDuels antes de B4 cleanup).

### Patrones correctos

```typescript
// MAL — propaga any, pierde type safety en el uso
const mockDeps = { service: { call: vi.fn() } } as any;

// BIEN — mantiene type safety al usar mockDeps
const mockDeps = { service: { call: vi.fn() } } as unknown as HandlerDeps;

// MEJOR — Partial es explícito sobre qué se mockea
const mockDeps: Partial<HandlerDeps> = { service: { call: vi.fn() } };

// MEJOR para factories compartidas — indexed access types
const mockService = { call: vi.fn() } as unknown as HandlerDeps['service'];
```

### Catch blocks

```typescript
// MAL
} catch (err: any) { expect(err.message).toBe('...') }

// BIEN
} catch (err: unknown) {
  expect(err).toBeInstanceOf(Error);
  expect((err as Error).message).toBe('...');
}
```

### Callbacks y event handlers

```typescript
// MAL
let captured: any;
vi.mocked(emitter.on).mockImplementation((_, cb: any) => { captured = cb; });

// BIEN
let captured: ((data: unknown) => void) | undefined;
vi.mocked(emitter.on).mockImplementation((_, cb) => { captured = cb as typeof captured; });
```

### Cuándo biome-ignore es aceptable en tests

Solo cuando el tipo real NO es exportado o es excesivamente complejo (3+ niveles de generics):
```typescript
// biome-ignore lint/suspicious/noExplicitAny: chess.js Game instance lacks exported type for full mock
const mockGame = { fen: vi.fn(), move: vi.fn() } as any;
```
Siempre con justificación explícita. Nunca como "shortcut".

## Property-Based Testing

Property tests generate hundreds of random inputs and verify invariants hold for ALL of them. Complements example-based TDD -- does NOT replace it.

### Where It Fits in the Cycle

```
RED:    Write failing example test (specific input -> specific output)
GREEN:  Minimal implementation passes
GREEN+: Add property test -- confirm the general rule holds
        If property fails -> you found a bug examples missed
REFACTOR: Property tests survive refactoring if invariants hold
```

### When Property > Example

| Property tests | Example tests |
|---|---|
| Pure functions with large input space (BigInt seeds) | Named business scenarios |
| Structural guarantees (winner is always a player) | Happy path / error path docs |
| Encoding/decoding roundtrips | Integration sequencing |
| Edge case discovery | Stakeholder sign-off |

### High-Value Targets in CryptoDuels

- Game resolvers: `interpretResult(seed, players)` -- winner always one of the two players
- Fee math: `fee = (2 * entry * bps) / 10000` -- fee never exceeds pot
- MatchmakingQueue: `tryMatch` never produces (A, A) self-match
- VRF seed determinism: same seed always produces same result

Setup and examples: see `references/property-based-testing.md`.

## Mutation Testing

Measures **test quality**, not code quality. Creates mutants (small source changes like `>` to `>=`) and checks if tests catch them. If a mutant survives, your tests have a coverage hole -- even at 100% line coverage.

**Mutation score** = killed mutants / total mutants. Target: 80%+ critical paths, 70%+ overall.

### Critical Mutation Targets

| File | Why |
|---|---|
| `origin-validator.ts` | Security: surviving `.endsWith()` mutant = auth bypass |
| `nonce-queue.ts` | Off-by-one on nonce increment = stuck transactions |
| Game resolvers | Flip winner/loser = fund-critical |
| `CryptoDuelsVault.sol` | Fee arithmetic, inDuel guards |

Setup (Stryker for TS, Gambit for Solidity): see `references/mutation-testing.md`.

## Verification Checklist

Before marking work complete:

- [ ] Every new function/method has a test
- [ ] Watched each test fail before implementing
- [ ] Each test failed for expected reason (feature missing, not typo)
- [ ] Wrote minimal code to pass each test
- [ ] All tests pass
- [ ] Output pristine (no errors, warnings)
- [ ] Tests use real code (mocks only if unavoidable)
- [ ] Edge cases and errors covered

Can't check all boxes? You skipped TDD. Start over.

## When Stuck

| Problem | Solution |
|---------|----------|
| Don't know how to test | Write wished-for API. Write assertion first. Ask your human partner. |
| Test too complicated | Design too complicated. Simplify interface. |
| Must mock everything | Code too coupled. Use dependency injection. |
| Test setup huge | Extract helpers. Still complex? Simplify design. |

## Debugging Integration

Bug found? Write failing test reproducing it. Follow TDD cycle. Test proves fix and prevents regression.

Never fix bugs without a test.

## Testing Anti-Patterns

When adding mocks or test utilities, read @testing-anti-patterns.md to avoid common pitfalls:
- Testing mock behavior instead of real behavior
- Adding test-only methods to production classes
- Mocking without understanding dependencies

## Final Rule

```
Production code -> test exists and failed first
Otherwise -> not TDD
```

No exceptions without your human partner's permission.

## Cross-References

| Skill | Relacion | Cuando leer |
|-------|----------|-------------|
| `testing-patterns` | AAA pattern, mocking strategies, test pyramid | Estructurar tests TDD |
| `solidity-testing` | TDD con Hardhat+Chai para contratos Solidity | Bugs en contratos |
| `contract-invariant-testing` | Property-based TDD para invariantes del vault | Tests de contratos criticos |
| `e2e-testing-patterns` | TDD de flujos completos connect->deposit->duel | Features de plataforma completa |
| `systematic-debugging` | Root cause antes de escribir el test de regresion | Al corregir un bug |
| `verification-before-completion` | Verificar que todos los tests pasan antes de cerrar | Pre-commit/PR |
| `references/tdd-per-layer.md` | Test config, mocks, fixtures per layer | Setting up tests in a new layer |
| `references/property-based-testing.md` | fast-check setup and invariant examples | Adding property tests to pure functions |
| `references/mutation-testing.md` | Stryker/Gambit config and CI integration | Measuring test quality |

## Mapa de Contenido

| Archivo | Descripcion | Cuando leer |
|---------|-------------|-------------|
| `testing-anti-patterns.md` | Mock pitfalls, test-only methods, incomplete mocks | Writing or reviewing mocks |
| `references/tdd-per-layer.md` | Per-layer test config, patterns, and gaps | Setting up tests in worker/contracts/frontend |
| `references/property-based-testing.md` | fast-check setup, CryptoDuels invariants | Adding property tests to pure functions |
| `references/mutation-testing.md` | Stryker + Gambit config, CI, targets | Measuring and improving test quality |
