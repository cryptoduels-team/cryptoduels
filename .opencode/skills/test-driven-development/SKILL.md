---
name: test-driven-development
description: Use when implementing any feature or bugfix, before writing implementation code. Covers TDD schools, Biome 2.5.12 test linting, advanced patterns, property-based testing, mutation testing, AI-assisted TDD.
trigger: "cuando implementes features o bugfixes, ANTES de escribir codigo"
scope: shared
auto_invoke:
  - "implementar feature nueva"
  - "corregir bug"
  - "escribir test primero"
  - "ciclo red-green-refactor"
  - "vibe coding"
  - "AI generated code"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Verificado: 2026-09-08 (refresh — Biome 2.5.12 latest, `noMisplacedAssertion` fast-check `test.prop()` recognition, test linting perf boost, fast-check 4.9.0 latest, Stryker 10.0.0 stable)

# Test-Driven Development (TDD)

## Overview

Write the test first. Watch it fail. Write minimal code to pass.

**Core principle:** If you didn't watch the test fail, you don't know if it tests the right thing.

**Violating the letter of the rules is violating the spirit of the rules.**

## Por quÃ© TDD es CRÃTICO en CryptoDuels

100% del cÃ³digo es AI-driven (vibe coding). El director NO escribe cÃ³digo directamente. Sin TDD:
- LLMs hallucinan APIs (chess.js methods inexistentes, viem functions que no son)
- Context contamination: si dejas cÃ³digo roto en context y pides "arregla", el LLM copia patrones rotos
- Sin spec medible, cada iteraciÃ³n del LLM "interpreta" distinto el requisito

**Tests son la Ãºnica especificaciÃ³n que el LLM no puede negociar.**

### TDD en 2026 â€” Defensa contra cÃ³digo AI-generated

- **TDD como barrera anti-hallucination**: cuando AI genera 30-40% del codebase, escribir tests ANTES de cÃ³digo es lo que define "correcto". Los tests post-cÃ³digo solo validan lo que el code hace (bugs incluidos), no lo que deberÃ­a. â€” [testfort.com, 2026-05-21](https://testfort.com/blog/test-driven-development)
- **Property-based testing revela 35% mÃ¡s defects conductuales** que code coverage solo. Tests example-based no detectan bugs en edge cases que PBT genera automÃ¡ticamente. â€” [gabogil.com, 2026-05-09](https://gabogil.com/2026/05/09/embracing-property-based-testing-for-more-robust-code/)
- **Mutation testing post-coverage**: high code coverage sin mutation testing genera false confidence. Stryker detecta logic branches no testeadas â€” boosting fault detection 50%. â€” [gabogil.com, 2026-05-09](https://gabogil.com/2026/05/09/embracing-property-based-testing-for-more-robust-code/)
- **Dip de productividad real**: equipos que adoptan TDD ven un dip de 2-4 semanas; los que lo anticipan tienen tasa de retenciÃ³n 3x mayor. â€” [testfort.com, 2026-05-21](https://testfort.com/blog/test-driven-development)
- **Human-in-the-loop obligatorio**: 76% de enterprises implementaron review humano explÃ­cito para AI outputs. Tests + revisiÃ³n = doble filtro. â€” [testmatick.com, 2026-02-10](https://testmatick.com/top-10-software-testing-trends-in-2026-the-future-of-quality-assurance/)

### Anti-patrons documentados 2026

| Anti-pattern | Impacto |
|---|---|
| Escribir tests DESPUÃ‰S de cÃ³digo | Valida bugs existentes, no especificaciones | â€” [testfort.com, 2026-05-21](https://testfort.com/blog/test-driven-development) |
| Coverage KPI tracking | Incentiva tests triviales, no meaningful tests | â€” [testfort.com, 2026-05-21](https://testfort.com/blog/test-driven-development) |
| Over-mocking dependencias propias | Tests pasan con cÃ³digo roto (mocks muy permissivos) | â€” [monday.com, what-is-tdd](https://monday.com/blog/rnd/what-is-tdd/) |
| Coverage 100% sin mutation | False confidence â€” tests "pasan" con mutantes vivos | â€” [testfort.com, 2026-05-21](https://testfort.com/blog/test-driven-development) |

Detalle completo en `references/ai-assisted-tdd.md` â€” leer ANTES de delegar feature a sub-agente o iterar con el LLM.

## When to Use

**Always:**
- New features
- Bug fixes
- Refactoring
- Behavior changes

**Exceptions (ask your human partner):**
- Throwaway prototypes
- Generated code (pero igual valida con tests post-hoc)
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

```
RED  -> Verify RED  -> GREEN -> Verify GREEN -> REFACTOR -> next test
 ^                                                              |
 +--------------------------------------------------------------+
```

### RED â€” Write Failing Test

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

### Verify RED â€” Watch It Fail

**MANDATORY. Never skip.**

```bash
pnpm vitest run path/to/test.test.ts
```

Confirm:
- Test fails (not errors)
- Failure message is expected
- Fails because feature missing (not typos)

**Test passes?** You're testing existing behavior. Fix test.
**Test errors?** Fix error, re-run until it fails correctly.

### GREEN â€” Minimal Code

Write simplest code to pass the test. Don't add features, refactor other code, or "improve" beyond the test.

<Good>
```typescript
async function retryOperation<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; i < 3; i++) {
    try { return await fn(); }
    catch (e) { if (i === 2) throw e; }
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
  options?: { maxRetries?: number; backoff?: 'linear' | 'exponential'; onRetry?: (n: number) => void; }
): Promise<T> { /* YAGNI */ }
```
Over-engineered
</Bad>

### Verify GREEN â€” Watch It Pass

**MANDATORY.** Confirm test passes, other tests still pass, output pristine.

**Test fails?** Fix code, not test.
**Other tests fail?** Fix now.

### REFACTOR â€” Clean Up

After green only: remove duplication, improve names, extract helpers. Keep tests green. Don't add behavior.

## Good Tests

| Quality | Good | Bad |
|---|---|---|
| **Minimal** | One thing. "and" in name? Split it. | `test('validates email and domain and whitespace')` |
| **Clear** | Name describes behavior | `test('test1')` |
| **Shows intent** | Demonstrates desired API | Obscures what code should do |

## Common Rationalizations

| Excuse | Reality |
|---|---|
| "Too simple to test" | Simple code breaks. Test takes 30s. |
| "I'll test after" | Tests passing immediately prove nothing. |
| "Tests after achieve same goals" | Tests-after = "what does this do?" Tests-first = "what should this do?" |
| "Already manually tested" | Ad-hoc â‰  systematic. No record, can't re-run. |
| "Deleting X hours is wasteful" | Sunk cost fallacy. Unverified code = tech debt. |
| "Keep as reference, write tests first" | You'll adapt it. That's testing after. Delete means delete. |
| "Need to explore first" | Fine. Throw away exploration, start with TDD. |
| "Test hard = design unclear" | Listen to test. Hard to test = hard to use. |
| "TDD will slow me down" | TDD faster than debugging. Pragmatic = test-first. |
| "Manual test faster" | Manual doesn't prove edge cases. You'll re-test every change. |
| "Existing code has no tests" | You're improving it. Add tests. |
| "The LLM already wrote it, why test?" | LLM hallucinates. Tests are the only spec it can't negotiate. |

## Red Flags â€” STOP and Start Over

- Code before test
- Test after implementation
- Test passes immediately
- Can't explain why test failed
- Tests added "later"
- Rationalizing "just this once"
- "I already manually tested it"
- "It's about spirit not ritual"
- "Keep as reference" or "adapt existing code"
- "Already spent X hours, deleting is wasteful"
- "TDD is dogmatic, I'm being pragmatic"
- "This is different because..."
- "The LLM is fast, just iterate"

**All of these mean: Delete code. Start over with TDD.**

## Example: Bug Fix

**Bug:** Empty email accepted

```typescript
// RED
test('rejects empty email', async () => {
  const result = await submitForm({ email: '' });
  expect(result.error).toBe('Email required');
});

// Verify RED: FAIL: expected 'Email required', got undefined âœ“

// GREEN
function submitForm(data: FormData) {
  if (!data.email?.trim()) return { error: 'Email required' };
  // ...
}

// Verify GREEN: PASS âœ“
// REFACTOR: extract validation if multiple fields
```

## TDD Schools (resumen)

| | Chicago (Inside-Out) | London (Outside-In) |
|---|---|---|
| Start from | Smallest unit, no mocks | User-facing boundary |
| Design | Emerges bottom-up | Driven top-down |
| Collaborators | Real objects | Mocked interfaces |
| Best for | Pure domain logic | I/O-heavy integration |

CryptoDuels application:
- `MatchmakingQueue`, `NonceQueue`, resolvers â†’ Chicago (in-memory, deterministic)
- WS handlers, saga, event processor â†’ London (mock I/O)
- Smart contracts â†’ Chicago (real EVM via Hardhat EDR)
- React reducer â†’ Chicago (pure function)

**Chicago preferida en el worker** â€” evidencia del Q2: PR-A/B/C (#388/389/390) migrÃ³ los tests WS a un real WS harness (`ws-test-harness.ts`) usando `SessionManager` y `MatchmakingQueue` reales, con mock solo en I/O externo (`duelCreator`, `publicClient`). Cross-ref: `vitest-worker-testing` Â§4.1 Harness compartido.

Detalle de Double-Loop TDD, Transformation Priority Premise, Three GREEN Strategies, Walking Skeleton: ver `references/tdd-per-layer.md`.

## Testing Pyramid 2026 + AI-Assisted TDD

### Pyramid 2026 â€” 6 capas (actualizaciÃ³n 2026)

```
         /\            E2E (Few)        Contract + Mutation (Nightly)
        /  \                        Layer 6 (verificaciÃ³n de calidad)
       /----\
      /      \     Integration (Some)  Layer 5 (contratos entre servicio
     /--------\      API, DB, WS, chain  y contratos on-chain)
    /          \
   /------------\   Unit (Many)          Layer 4 (unit tests)
                    /---------------\   Layer 3 (PBT â€” propiedades)
   /---------------\  \           /  /   Layer 2 (mutation score gateway)
  / Static \   \    /   \       /  /    Layer 1 (linter + tipos TS)
 /  (Lint  \   \/  /     \     /  /
 / Types)  \   \  /       \   /  /
/-----------\___\/___________\_/__/
```

| Layer | CuÃ¡ndo | Herramienta |
|-------|--------|-------------|
| **1 â€” Static** | Commit | Biome 2.5.12 (lint + nursery rules), TypeScript ~6.0.3 (type-check) |
| **2 â€” Mutation** | Nightly CI | Stryker 10.0.0+ â†’ gate **>80%** en cÃ³digo financiero |
| **3 â€” PBT** | Nightly CI | fast-check 4.9+ â†’ invariantes financieros |
| **4 â€” Unit+Integration** | PR CI | Vitest 4.1+ â†’ comportamiento unitario |
| **5 â€” Contract** | Pre-deploy | Zod schema tests â†’ fronteras consumer/provider |
| **6 â€” E2E** | Post-merge / release | Playwright 1.62+ â†’ flujos crÃ­ticos reales |

Fuente: [test-driven-development-tdd-guide-2026](https://fwctecnologia.com/blog/test-driven-development-tdd-guide-2026)

### Test Linting con Biome 2.5.12

Los tests son cÃ³digo. Deben pasar lint **antes** de pasar tests. Biome 2.5.12 (2026-09-03, latest) es el linter del stack CryptoDuels (~6.0.3 TypeScript).

```bash
# Lint de tests incluidos (no solo src/)
pnpm biome check apps/worker/src/**/*.test.ts apps/web/src/**/*.test.tsx apps/web/src/**/*.test.ts
```

**Reglas relevantes para tests en CryptoDuels:**

| Regla | Tipo | Impacto |
|---|---|---|
| `noUnknownProperty` | CSS (Tailwind v4) | Detecta clases Tailwind no validadas en test files que renderizan componentes |
| `noTailwindArbitraryValue` (nursery) | CSS (Tailwind v4) | Previene valores arbitrarios que pueden romper con actualizaciones de Tailwind [PR#10094](https://github.com/biomejs/biome/pull/10094) |
| `useTailwindShorthandClasses` (nursery) | CSS (Tailwind v4) | Sugiere clases Tailwind mÃ¡s cortas â `w-4 h-4` â `size-4`. Relevante para tests que renderizan componentes [PR#10312](https://github.com/biomejs/biome/pull/10312) |
| `noUnsafeTypeAssertion` (nursery) | TypeScript | Desaconjeta type assertions `as` en tests (permite `as const`). Ãtil para tests con fixtures tipados [PR#11221](https://github.com/biomejs/biome/pull/11221) |
| `useExpect` (Nursery) | TypeScript | Reconoce `expect.element()` de Vitest Browser Mode [PR#11333](https://github.com/biomejs/biome/pull/11333) |
| `noMisplacedAssertion` | TypeScript | Reconoce `@fast-check/vitest`'s `test.prop(...)` como test function — formato `test.prop([...])("name", fn)` ya no triggerea falso positive. Tambien aplica layout de breakable args (como `test.each`) [PR#11492](https://github.com/biomejs/biome/pull/11492) |
| `noFloatingPromises` (fix) | TypeScript | Fix para modulos ciclicos — ahora detecta Promise chains no manejadas en import cycles [PR#11555](https://github.com/biomejs/biome/pull/11555) |
| `useImportType` | TypeScript | Forzar `import type` para imports de solo-tipos en tests (mejor tree-shaking) |
| `noUnusedImports` | TypeScript | Limpia imports de mocks/fakers que ya no se usan |
| `useConsistentArrayType` | TypeScript | Consistencia en tipo de array en test fixtures |

**Performance**: Biome 2.5.12 incluye test linting rules performance boost (noSkippedTests, noExportsInTest, useTestHooksInOrder, etc.) [PR#11441](https://github.com/biomejs/biome/pull/11441) + type inference optimization evitando resolucion de miembros no usados [PR#11345](https://github.com/biomejs/biome/pull/11345). Para suites grandes de tests (CryptoDuels worker ~200 tests), estas mejoras se acumulan en CI.

**Pre-commit gate**: Biome lint DEBE pasar antes de `pnpm vitest run`. Si el linter falla con `--changed --staged`, el test no se ejecuta. Dos razones:
1. Code review del test (los tests tambiÃ©n son producciÃ³n)
2. Si el build/lint falla, los tests generados por LLM pueden tener imports rotos

```bash
# .github/workflows/test-lint.yml â€” gate antes de test execution
pnpm biome check --staged --no-errors-on-unmatched 2>&1
# Si exit == 0 â†’ run tests
pnpm vitest run path/to/test.test.ts
```

### AI-Assisted TDD â€” Workflow formalizado de 6 pasos (2026)

El LLM puede acelerar TDD, pero NO puede saltarse el flujo. **6 pasos formales:**

1. **Prompt de especificaciÃ³n**: El usuario describe comportamiento Deseado. LLM genera test FAILING.
2. **Verify RED**: Se confirma que el test falla **por la razÃ³n correcta** (feature missing, no typo).
3. **Green mÃ­nimo**: LLM escribe la implementaciÃ³n mÃ¡s simple posible.
4. **Verify GREEN**: Tests pasan + otros tests no se rompieron.
5. **Refactor**: Mejorar cÃ³digo sin cambiar comportamiento.
6. **AI gate**: Si mutation score < **80%** en cÃ³digo financiero â†’ marca como "review-required".

> **No al "vibe coding" sin TDD**: LLM puede generar tests mÃ¡s rÃ¡pido, pero siempre tests primero.

Fonte: [fwctecnologia.com/blog/test-driven-development-tdd-guide-2026](https://fwctecnologia.com/blog/test-driven-development-tdd-guide-2026)

## TDD by Stack Layer

| Layer | Runner | Lint | Mocks | Pattern |
|---|---|---|---|---|
| Worker | Vitest 4.1+ `pool:forks` | Biome 2.5.10 | `vi.fn()` on I/O, real queues | `createMockDeps()` |
| Contracts | `node:test` + Hardhat 3 EDR | Biome 2.5.10 | Solidity mock contracts | `loadFixture()` 3-tier |
| Frontend | Vitest + jsdom | Biome 2.5.10 | Almost none (pure functions) | Message builder helpers |

Setup, fixtures, gaps por layer: ver `references/tdd-per-layer.md`.

## Typed Mocks â€” No `any` from Day 1

> NUNCA `as any` en mocks. Usar `as unknown as T` o `Partial<T>`. Los `any` en tests son deuda tÃ©cnica invisible (CryptoDuels acumulÃ³ 417 antes del cleanup B4).

```typescript
// MAL
const mockDeps = { service: { call: vi.fn() } } as any;

// BIEN
const mockDeps = { service: { call: vi.fn() } } as unknown as HandlerDeps;

// MEJOR â€” Partial es explÃ­cito
const mockDeps: Partial<HandlerDeps> = { service: { call: vi.fn() } };

// Catch blocks
} catch (err: unknown) {
  expect(err).toBeInstanceOf(Error);
  expect((err as Error).message).toBe('...');
}
```

`biome-ignore` solo cuando el tipo real NO es exportado o es excesivamente complejo (3+ niveles de generics). Siempre con justificaciÃ³n explÃ­cita.

## Property-Based Testing (resumen)

Property tests generan cientos de inputs aleatorios y verifican invariantes. **Complementan** TDD example-based, no lo reemplazan.

```
RED:    Failing example test
GREEN:  Minimal implementation passes
GREEN+: Property test â€” confirma la regla general
REFACTOR: Property tests sobreviven al refactor si invariantes se mantienen
```

**Stack actual**: `@stryker-mutator/core` **10.0.0** (2026-08-14, latest). **BREAKING**: requiere Node.js 22+ (Node 20 removido [PR#6002](https://github.com/stryker-mutator/stryker-js/pull/6002)), Babel major bumped a v8 [PR#6104](https://github.com/stryker-mutator/stryker-js/pull/6104). Vitest runner improvements: noisy warnings eliminadas [PR#6098](https://github.com/stryker-mutator/stryker-js/pull/6098). Mutant filtering experimental [PR#6010](https://github.com/stryker-mutator/stryker-js/pull/6010), `empty-expression-mutator` nuevo [PR#6012](https://github.com/stryker-mutator/stryker-js/pull/6012). Experimental TypeScript@7 support [PR#6099](https://github.com/stryker-mutator/stryker-js/pull/6099).

## Stryker 10.0.0 changelog

### Breaking changes
- **Node.js 20 removido**: requiere Node.js 22+ [PR#6002](https://github.com/stryker-mutator/stryker-js/pull/6002)
- **Babel v8**: major bump de instrumentación [PR#6104](https://github.com/stryker-mutator/stryker-js/pull/6104)

### Nuevos mutantes
- **`empty-expression-mutator`** [PR#6012](https://github.com/stryker-mutator/stryker-js/pull/6012): muta expresiones vacías, captura guards ausentes en async code
- **Mutant filtering** [PR#6010](https://github.com/stryker-mutator/stryker-js/pull/6010): filtrar mutantes por categoría, tag o patrón — útil para PR gates rápidos

### Features conservados (desde versiones menores)
- **`--testFiles` flag** (v9.5.1 conservado): mutation testing diff-scoped — solo mutar tests que tocan archivos cambiados, reduce runtime CI en 70%+. PR [#5713](https://github.com/stryker-mutator/stryker-js/pull/5713)
- **Vitest fixtures** (`test.extend`) soporte nativo. PR [stryker-js/#5721](https://github.com/stryker-mutator/stryker-js/pull/5721)
- **`vitest related`** (v9.1.0 conservado): solo mutar tests relacionados con archivos cambiados — ideal para PR gates. PR [#5466](https://github.com/stryker-mutator/stryker-js/pull/5466)
- **MSP** — Mutation Server Protocol (v9.1.0 conservado): arquitectura servidor para instrumentación eficiente. PR [#5086](https://github.com/stryker-mutator/stryker-js/pull/5086)
- **Concurrency percentage-based** (v9.6.0 conservado): workers como % de CPU, no count fijo. PR [#5818](https://github.com/stryker-mutator/stryker-js/pull/5818)
- **Stryker VS Code Plugin** (2025-11 conservado): mutation testing desde editor. [stryker-mutator.io/blog/vscode-plugin/](https://stryker-mutator.io/blog/vscode-plugin/)

### AI-generated code gate

> **2026 rule**: mutation testing threshold para AI-generated code: **>80%** mutation score obligatorio. AI produces code that passes tests but lacks intent alignment â€” mutation breaks that alignment by changing logic while tests still pass. Source: [imperialis.tech/](https://imperialis.tech/)

### Critical targets en CryptoDuels
| File | Por quÃ© |
|---|---|
| `auth/origin-validator.ts` | Surviving `.endsWith()` mutant = CSWSH bypass |
| `operator/nonce-queue.ts` | Off-by-one = transacciones stuck |
| `games/*/resolver.ts` | Flip winner/loser = fondos a address equivocada |
| `matchmaking/queue.ts` | Boundary mutants = self-match o duplicados |
| `packages/shared/money.ts` | Off-by-one en decimals = pÃ©rdida de precisiÃ³n USDC |
| `CryptoDuelsVault.sol` | Fee arithmetic, `inDuel` guards (Gambit, no Stryker) |

Setup, config, CI nightly pattern, Gambit para Solidity: ver `references/mutation-testing.md`.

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
- [ ] Si cÃ³digo fue generado por LLM: tests revisados contra `testing-anti-patterns.md`

Can't check all boxes? You skipped TDD. Start over.

## When Stuck

| Problem | Solution |
|---|---|
| Don't know how to test | Write wished-for API. Write assertion first. Ask your human partner. |
| Test too complicated | Design too complicated. Simplify interface. |
| Must mock everything | Code too coupled. Use dependency injection. |
| Test setup huge | Extract helpers. Still complex? Simplify design. |
| LLM keeps generating tests that pass instantly | Verify RED skipped â€” force the LLM to show failing output before implementing |

## Debugging Integration

Bug found? Write failing test reproducing it. Follow TDD cycle. Test proves fix and prevents regression.

**Never fix bugs without a test.** Especialmente cuando el LLM "ya identificÃ³ el bug" â€” pÃ­dele el test que repro primero, sin Ã©l no hay garantÃ­a de que entendiÃ³ el problema.

## Testing Anti-Patterns

When adding mocks or test utilities, read `testing-anti-patterns.md` to avoid:
- Testing mock behavior instead of real behavior
- Adding test-only methods to production classes
- Mocking without understanding dependencies
- Over-mocking own code dependencies (use real impl)
- Incomplete mocks
- Integration tests as afterthought

CrÃ­tico cuando revisas tests generados por LLM â€” son los anti-patterns mÃ¡s comunes en cÃ³digo vibe-coded.

## Final Rule

```
Production code -> test exists and failed first
Otherwise -> not TDD
```

No exceptions without your human partner's permission.

## Cross-References

| Skill | RelaciÃ³n | CuÃ¡ndo leer |
|---|---|---|
| `testing-patterns` | AAA pattern, mocking strategies, test pyramid | Estructurar tests TDD |
| `solidity-testing` | TDD con Hardhat 3 + node:test para contratos (viem typed, HH3 EDR) | Bugs en contratos |
| `contract-invariant-testing` | Property-based TDD para invariantes del vault | Tests de contratos crÃ­ticos |
| `foundry-fuzz-testing` | Fuzz/invariant en Foundry para Solidity | Alternativa robusta a Hardhat |
| `e2e-testing-patterns` | TDD de flujos completos connectâ†’depositâ†’duel | Features full-platform |
| `vitest-worker-testing` | Vitest 4.1 setup worker, **shared WS harness** (PR-A/B/C), Chicago mock policy | Tests del worker WS |
| `react-component-testing` | Vitest + RTL React 19 para componentes Next.js 16 | Component tests frontend |
| `systematic-debugging` | Root cause antes de escribir test de regresiÃ³n | Al corregir un bug |
| `verification-before-completion` | **Failing Tests Policy** (Â§ "No `.skip` sin issue"), verificar antes de cerrar | Pre-commit/PR |
| `enforce-skills` | Pipeline TDD + SDD para tareas grandes | Features con mÃºltiples archivos |

## Mapa de Contenido

| Archivo | DescripciÃ³n | CuÃ¡ndo leer |
|---|---|---|
| `testing-anti-patterns.md` | Mock pitfalls, test-only methods, incomplete mocks | Writing/reviewing mocks, especialmente cÃ³digo generado por LLM |
| `references/ai-assisted-tdd.md` | TDD como guardrail vs LLM hallucinations, hard reset pattern, TDD prompting paradox | **CRÃTICO**: antes de iterar con LLM o delegar a sub-agente |
| `references/tdd-per-layer.md` | Per-layer test config, mocks, fixtures, gaps actuales | Setting up tests en worker/contracts/frontend |
| `references/property-based-testing.md` | fast-check 4.9+ setup, breaking changes v4, CryptoDuels invariants, `chainUntil`, `entityGraph` | Adding property tests a pure functions |
| `references/mutation-testing.md` | Stryker 10.0.0+ + Gambit config, CI nightly, targets crÃ­ticos | Measuring/improving test quality |
