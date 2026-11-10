---
name: test-driven-development
description: Use when implementing any feature or bugfix, before writing implementation code. Covers TDD schools, Biome 2.6.6 test linting (59 nursery rules stable), Vitest 5.1 features, advanced patterns, property-based testing, mutation testing, AI-assisted TDD.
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

> Verificado: 2026-11-10 (Biome 2.6.6 latest, Vitest 5.1.0 latest, fast-check 4.10.2 latest, Stryker 10.0.0 stable)

# Test-Driven Development (TDD)

## Norma vinculante (anti-slop)

La norma del repo es `docs/testing/TESTING-GUIDELINES.md` (reglas T1-T12) y la operativa es `.pi/skills/writing-tests/SKILL.md`; esta skill no las contradice. El ciclo TDD del repo tiene tres exigencias adicionales:

- **RED**: al escribir el test que falla, hay que poder nombrar la edición de producción que lo hará fallar (archivo y línea). Si no se puede nombrar, el test es un change detector y no debe escribirse.
- **GREEN**: se implementa lo mínimo, sin mocks de storage ni de módulos propios para "hacerlo pasar".
- **Después de GREEN**: se rompe el código a mano (T9) y se comprueba que el test se pone rojo; revertir. Un test que nunca se vio rojo no prueba nada.
- Antes de cerrar: `pnpm test:hygiene` sin violaciones nuevas y el checklist de la skill `writing-tests` completo.

## Overview

Write the test first. Watch it fail. Write minimal code to pass.

**Core principle:** If you didn't watch the test fail, you don't know if it tests the right thing.

**Violating the letter of the rules is violating the spirit of the rules.**

## Por qué TDD es CRÍTICO en CryptoDuels

100% del código es AI-driven (vibe coding). El director NO escribe código directamente. Sin TDD:
- LLMs hallucinan APIs (chess.js methods inexistentes, viem functions que no son)
- Context contamination: si dejas código roto en context y pides "arregla", el LLM copia patrones rotos
- Sin spec medible, cada iteración del LLM "interpreta" distinto el requisito

**Tests son la única especificación que el LLM no puede negociar.**

### TDD en 2026 — Defensa contra código AI-generated

- **TDD como barrera anti-hallucination**: cuando AI genera 30-40% del codebase, escribir tests ANTES de código es lo que define "correcto". Los tests post-código solo validan lo que el code hace (bugs incluidos), no lo que debería. — [testfort.com, 2026-05-21](https://testfort.com/blog/test-driven-development)
- **Property-based testing revela 35% más defects conductuales** que code coverage solo. Tests example-based no detectan bugs en edge cases que PBT genera automáticamente. — [gabogil.com, 2026-05-09](https://gabogil.com/2026/05/09/embracing-property-based-testing-for-more-robust-code/)
- **Mutation testing post-coverage**: high code coverage sin mutation testing genera false confidence. Stryker detecta logic branches no testeadas — boosting fault detection 50%. — [gabogil.com, 2026-05-09](https://gabogil.com/2026/05/09/embracing-property-based-testing-for-more-robust-code/)
- **Dip de productividad real**: equipos que adoptan TDD ven un dip de 2-4 semanas; los que lo anticipan tienen tasa de retención 3x mayor. — [testfort.com, 2026-05-21](https://testfort.com/blog/test-driven-development)
- **Human-in-the-loop obligatorio**: 76% de enterprises implementaron review humano explícito para AI outputs. Tests + revisión = doble filtro. — [testmatick.com, 2026-02-10](https://testmatick.com/top-10-software-testing-trends-in-2026-the-future-of-quality-assurance/)

### Anti-patrons documentados 2026

| Anti-pattern | Impacto |
|---|---|
| Escribir tests DESPUÉS de código | Valida bugs existentes, no especificaciones | — [testfort.com, 2026-05-21](https://testfort.com/blog/test-driven-development) |
| Coverage KPI tracking | Incentiva tests triviales, no meaningful tests | — [testfort.com, 2026-05-21](https://testfort.com/blog/test-driven-development) |
| Over-mocking dependencias propias | Tests pasan con código roto (mocks muy permissivos) | — [monday.com, what-is-tdd](https://monday.com/blog/rnd/what-is-tdd/) |
| Coverage 100% sin mutation | False confidence — tests "pasan" con mutantes vivos | — [testfort.com, 2026-05-21](https://testfort.com/blog/test-driven-development) |
| **Test tautológico** | La aserción recalcula el valor esperado igual que el código (`expect(add(a,b)).toBe(a+b)`), así que pasa por construcción y **nunca puede contradecir al código**. Es un test que no puede fallar. Ver abajo. | |

Detalle completo en `references/ai-assisted-tdd.md` — leer ANTES de delegar feature a sub-agente o iterar con el LLM.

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

### RED — Write Failing Test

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

### Verify RED — Watch It Fail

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

### GREEN — Minimal Code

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

### Verify GREEN — Watch It Pass

**MANDATORY.** Confirm test passes, other tests still pass, output pristine.

**Test fails?** Fix code, not test.
**Other tests fail?** Fix now.

### REFACTOR — Clean Up

After green only: remove duplication, improve names, extract helpers. Keep tests green. Don't add behavior.

## Seams: dónde va el test

Un **seam** (costura) es el límite público donde observas comportamiento sin mirar dentro: la
interfaz del módulo. Los tests viven en costuras, nunca contra detalles internos.

**Solo se testea en costuras acordadas de antemano.** Antes de escribir el primer test, escribe la
lista de costuras bajo prueba y confírmala con el director. Ningún test se escribe en una costura sin
confirmar. No se puede testear todo, así que acordar las costuras es cómo el esfuerzo cae en los
caminos críticos y la lógica compleja en vez de en cada caso límite.

**Dónde se escribe la lista:** en el manifiesto de `enforce-skills`, bajo `Seams`. Así el director la
ve en el cierre y puede corregirla antes de que existan veinte tests en la costura equivocada. Una
lista que solo vive en la cabeza del agente no se acuerda con nadie.

Da a cada costura propuesta una línea con qué atrapa y qué se le escapa. Si la forma de esa interfaz
está en duda (profundidad del módulo, dónde va la costura), eso es `codebase-design` — ver la tabla
de workflow en `enforce-skills`.

## Tests que no pueden fallar

Un test existe para poder contradecir al código. Si no puede, no es un test: es decoración con
sintaxis de aserción.

**Tautológico** — la aserción recalcula el esperado con la misma lógica que el código:

```ts
// MAL: pasa siempre, incluso si add() está roto de la misma forma
const sum = (a: number, b: number) => a + b;
test('suma', () => assert.equal(sum(2, 3), 2 + 3));

// BIEN: el esperado viene de una fuente independiente
const sum = (a: number, b: number) => a + b;
test('suma', () => assert.equal(sum(2, 3), 5)); // literal de un ejemplo resuelto
```

El esperado debe venir de fuera del código: un literal conocido, un ejemplo trabajado a mano, la
especificación. Nunca de una segunda ejecución del mismo cálculo, ni de un snapshot generado por el
propio código.

**La prueba empírica, y es la única que vale:** rompe el código a propósito y comprueba que el test
falla. Razonar sobre el test no basta — cuatro tests que no podían fallar se encontraron en una sola
sesión de este repo, tres de ellos en código escrito el turno anterior.

Casos reales ya vistos aquí: una aserción que solo comprobaba el **orden** de la salida (pasa aunque
las piezas corran de una en una); un test que usaba un mensaje que no produce hallazgo, así que daba
igual si la regla corría; y una aserción del tipo `errors.length === 0 || errors.every(...)`, que es
verdadera por construcción.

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
| "Already manually tested" | Ad-hoc ≠ systematic. No record, can't re-run. |
| "Deleting X hours is wasteful" | Sunk cost fallacy. Unverified code = tech debt. |
| "Keep as reference, write tests first" | You'll adapt it. That's testing after. Delete means delete. |
| "Need to explore first" | Fine. Throw away exploration, start with TDD. |
| "Test hard = design unclear" | Listen to test. Hard to test = hard to use. |
| "TDD will slow me down" | TDD faster than debugging. Pragmatic = test-first. |
| "Manual test faster" | Manual doesn't prove edge cases. You'll re-test every change. |
| "Existing code has no tests" | You're improving it. Add tests. |
| "The LLM already wrote it, why test?" | LLM hallucinates. Tests are the only spec it can't negotiate. |

## Red Flags — STOP and Start Over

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

// Verify RED: FAIL: expected 'Email required', got undefined ✓

// GREEN
function submitForm(data: FormData) {
  if (!data.email?.trim()) return { error: 'Email required' };
  // ...
}

// Verify GREEN: PASS ✓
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
- `MatchmakingQueue`, `NonceQueue`, resolvers → Chicago (in-memory, deterministic)
- WS handlers, saga, event processor → London (mock I/O)
- Smart contracts → Chicago (real EVM via Hardhat EDR)
- React reducer → Chicago (pure function)

**Chicago preferida en el worker** — evidencia del Q2: PR-A/B/C (#388/389/390) migró los tests WS a un real WS harness (`ws-test-harness.ts`) usando `SessionManager` y `MatchmakingQueue` reales, con mock solo en I/O externo (`duelCreator`, `publicClient`). Cross-ref: `vitest-worker-testing` §4.1 Harness compartido.

Detalle de Double-Loop TDD, Transformation Priority Premise, Three GREEN Strategies, Walking Skeleton: ver `references/tdd-per-layer.md`.

## Testing Pyramid 2026 + AI-Assisted TDD

### Pyramid 2026 — 6 capas (actualización 2026)

```
         /\            E2E (Few)        Contract + Mutation (Nightly)
        /  \                        Layer 6 (verificación de calidad)
       /----\
      /      \     Integration (Some)  Layer 5 (contratos entre servicio
     /--------\      API, DB, WS, chain  y contratos on-chain)
    /          \
   /------------\   Unit (Many)          Layer 4 (unit tests)
                    /---------------\   Layer 3 (PBT — propiedades)
   /---------------\  \           /  /   Layer 2 (mutation score gateway)
  / Static \   \    /   \       /  /    Layer 1 (linter + tipos TS)
 /  (Lint  \   \/  /     \     /  /
 / Types)  \   \  /       \   /  /
/-----------\___\/___________\_/__/
```

| Layer | Cuándo | Herramienta |
|-------|--------|-------------|
| **1 — Static** | Commit | Biome 2.6.6 (lint + 59 nursery→stable), TypeScript ~7.0.2 (type-check) |
| **2 — Mutation** | Nightly CI | Stryker 10.0.0 → gate **>80%** en código financiero |
| **3 — PBT** | Nightly CI | fast-check 4.10.2 → invariantes financieros |
| **4 — Unit+Integration** | PR CI | Vitest 5.1+ → comportamiento unitario |
| **5 — Contract** | Pre-deploy | Zod schema tests → fronteras consumer/provider |
| **6 — E2E** | Post-merge / release | Playwright 1.65+ → flujos críticos reales |

Fuente: [test-driven-development-tdd-guide-2026](https://fwctecnologia.com/blog/test-driven-development-tdd-guide-2026)

### Test Linting con Biome 2.6.6 (59 rules nursery→stable)

Los tests son código. Deben pasar lint **antes** de pasar tests. Biome 2.6.6 (latest, [release 2.6.x](https://github.com/biomejs/biome/releases)) es el linter del stack CryptoDuels (~7.0.2 TypeScript, pnpm lock).

```bash
# Lint de tests incluidos (no solo src/)
pnpm biome check apps/worker/src/**/*.test.ts apps/web/src/**/*.test.tsx apps/web/src/**/*.test.ts
```

**Nuevas reglas de test stable en Biome 2.6.x (promovidas de nursery):**

| Regla | Impacto en CryptoDuels | Fuente |
|---|---|---|
| `useExpect` | Aserciones: promueve `expect(...).toHaveBeenCalled()` sobre `toBe(true)` [release 2.6.2](https://github.com/biomejs/biome/releases) | [`useExpect`](https://biomejs.dev/reference/rules/#useexpect) |
| `noIdenticalTestTitle` | Detecta títulos duplicados en suites vitest. CryptoDuels suites grandes (~200 tests) → fácil duplicado [release 2.6.2](https://github.com/biomejs/biome/releases) | [`noIdenticalTestTitle`](https://biomejs.dev/reference/rules/#noidenticaltesttitle) |
| `noConditionalExpect` | Prohibe condicionales dentro de `expect()` → detecta tests con lógica en aserciones [release 2.6.2](https://github.com/biomejs/biome/releases) | [`noConditionalExpect`](https://biomejs.dev/reference/rules/#noconditionalexpect) |
| `noUnusedExpectingValues` | Detecta valores de `expect` que no se usan (e.g. `expect(val)` sin matcher) [release 2.6.2](https://github.com/biomejs/biome/releases) | [`noUnusedExpectingValues`](https://biomejs.dev/reference/rules/#nousedexpectingvalues) |
| `useValidTestTitle` | Titles deben ser string literal, no expresiones [release 2.6.2](https://github.com/biomejs/biome/releases) | [`useValidTestTitle`](https://biomejs.dev/reference/rules/#usevalidtesttitle) |
| `noTestPrefix` | No prefijo "test" innecesario: `test("test login")` → `test("login")` [release 2.6.2](https://github.com/biomejs/biome/releases) | [`noTestPrefix`](https://biomejs.dev/reference/rules/#notestprefix) |
| `useConsistentTestIt` | Consistencia entre `test()` y `it()` — el repo debe elegir una [release 2.6.2](https://github.com/biomejs/biome/releases) | [`useConsistentTestIt`](https://biomejs.dev/reference/rules/#useconsistenttestit) |
| `noSkippedTests` | Prohibido `.skip` sin justificación. Refuerza `verification-before-completion` § No `.skip` sin issue [release 2.6.2](https://github.com/biomejs/biome/releases) | [`noSkippedTests`](https://biomejs.dev/reference/rules/#noskippedtests) |
| `noFocusedTests` | Prohibido `.only` sin flag explícito [release 2.6.2](https://github.com/biomejs/biome/releases) | [`noFocusedTests`](https://biomejs.dev/reference/rules/#nofocusedtests) |
| `noDuplicateTitle` | Títulos duplicados en suites — diferente a `noIdenticalTestTitle` (aborda duplicidad cross-file) [release 2.6.2](https://github.com/biomejs/biome/releases) | [`noDuplicateTitle`](https://biomejs.dev/reference/rules/#noduplicatetitle) |

**Older rules (conservadas de versiones anteriores):**

| Regla | Impacto | Fuente |
|---|---|---|
| `noUnknownProperty` | CSS (Tailwind v4) — detecta clases no validadas en test files que renderizan componentes | [PR#10094](https://github.com/biomejs/biome/pull/10094) |
| `noTailwindArbitraryValue` (nursery) | Previene valores arbitrarios que pueden romper con Tailwind updates [PR#10094](https://github.com/biomejs/biome/pull/10094) | [PR#10094](https://github.com/biomejs/biome/pull/10094) |
| `useTailwindShorthandClasses` (nursery) | Clases Tailwind más cortas — `w-4 h-4` → `size-4` [PR#10312](https://github.com/biomejs/biome/pull/10312) | [PR#10312](https://github.com/biomejs/biome/pull/10312) |
| `noUnsafeTypeAssertion` (nursery) | Desaconjeta `as` en tests (permite `as const`) [PR#11221](https://github.com/biomejs/biome/pull/11221) | [PR#11221](https://github.com/biomejs/biome/pull/11221) |
| `noMisplacedAssertion` | Reconoce `test.prop([...])("name", fn)` como test function — no falso positive con @fast-check/vitest [PR#11492](https://github.com/biomejs/biome/pull/11492) | [PR#11492](https://github.com/biomejs/biome/pull/11492) |
| `noFloatingPromises` | Detecta Promise chains no manejadas en import cycles [PR#11555](https://github.com/biomejs/biome/pull/11555) | [PR#11555](https://github.com/biomejs/biome/pull/11555) |
| `noPlaywrightNthMethods` (nursery) | `.first()`, `.last()`, `.nth()` no recomendados en Playwright — usar locators nativos [release 2.6.3](https://github.com/biomejs/biome/releases) | [release 2.6.3](https://github.com/biomejs/biome/releases) |

**Performance**: Biome continúa con las mejoras de test linting rules (noSkippedTests, noExportsInTest, useTestHooksInOrder, etc.) [PR#11441](https://github.com/biomejs/biome/pull/11441) + type inference optimization evitando resolucion de miembros no usados [PR#11345](https://github.com/biomejs/biome/pull/11345). Para suites grandes de tests (CryptoDuels worker ~200 tests), estas mejoras se acumulan en CI.

**Pre-commit gate**: Biome lint DEBE pasar antes de `pnpm vitest run`. Si el linter falla con `--changed --staged`, el test no se ejecuta. Dos razones:
1. Code review del test (los tests también son producción)
2. Si el build/lint falla, los tests generados por LLM pueden tener imports rotos

```bash
# .github/workflows/test-lint.yml — gate antes de test execution
pnpm biome check --staged --no-errors-on-unmatched 2>&1
# Si exit == 0 → run tests
pnpm vitest run path/to/test.test.ts
```

### AI-Assisted TDD — Workflow formalizado de 6 pasos (2026)

El LLM puede acelerar TDD, pero NO puede saltarse el flujo. **6 pasos formales:**

1. **Prompt de especificación**: El usuario describe comportamiento Deseado. LLM genera test FAILING.
2. **Verify RED**: Se confirma que el test falla **por la razón correcta** (feature missing, no typo).
3. **Green mínimo**: LLM escribe la implementación más simple posible.
4. **Verify GREEN**: Tests pasan + otros tests no se rompieron.
5. **Refactor**: Mejorar código sin cambiar comportamiento.
6. **AI gate**: Si mutation score < **80%** en código financiero → marca como "review-required".

> **No al "vibe coding" sin TDD**: LLM puede generar tests más rápido, pero siempre tests primero.

Fuente: [fwctecnologia.com/blog/test-driven-development-tdd-guide-2026](https://fwctecnologia.com/blog/test-driven-development-tdd-guide-2026)

## TDD by Stack Layer

| Layer | Runner | Lint | Mocks | Pattern |
|---|---|---|---|---|
| Worker | Vitest 5.1+ `pool:forks` | Biome 2.6.6 | `vi.fn()` on I/O, real queues | `createMockDeps()` |
| Contracts | `node:test` + Hardhat 3 EDR | Biome 2.6.6 | Solidity mock contracts | `loadFixture()` 3-tier |
| Frontend | Vitest 5.1+ + jsdom 30.1.0 | Biome 2.6.6 | Almost none (pure functions) | Message builder helpers |

Setup, fixtures, gaps por layer: ver `references/tdd-per-layer.md`.

## Vitest 5.1 — nuevas features para CryptoDuels

Vitest 5.1.0 agrega features relevantes para el workflow TDD:

- **`--last-failed`**: solo ejecutar tests que fallaron la última vez. Ideal para CI PR gates donde solo interesa qué se rompió [release v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0)
- **`--since-last-run`**: solo ejecutar tests relacionados con archivos cambiados desde el último commit. Complementa `--last-failed` para flujo TDD iterativo [release v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0)
- **`vi.waitFor` con `message` option**: mensajes contextuales en retries automáticos, útil para tests de aserciones async [release v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0)
- **Fake timers para `node:timers` y `node:timers/promise`**: compatibilidad completa con timers nativos de Node 24. Antes solo `timers`/`timers/promise` como strings, ahora soporta ambos módulos [release v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0)

Los fixes de 5.0.x se conservan (result.status isolation, test.fails no-retry, fsModuleCache, async-leaks, asymmetric matchers, spy stack overflow, hanging-process reporter).

## Typed Mocks — No `any` from Day 1

> NUNCA `as any` en mocks. Usar `as unknown as T` o `Partial<T>`. Los `any` en tests son deuda técnica invisible (CryptoDuels acumuló 417 antes del cleanup B4).

```typescript
// MAL
const mockDeps = { service: { call: vi.fn() } } as any;

// BIEN
const mockDeps = { service: { call: vi.fn() } } as unknown as HandlerDeps;

// MEJOR — Partial es explícito
const mockDeps: Partial<HandlerDeps> = { service: { call: vi.fn() } };

// Catch blocks
} catch (err: unknown) {
  expect(err).toBeInstanceOf(Error);
  expect((err as Error).message).toBe('...');
}
```

`biome-ignore` solo cuando el tipo real NO es exportado o es excesivamente complejo (3+ niveles de generics). Siempre con justificación explícita.

## Property-Based Testing (resumen)

Property tests generan cientos de inputs aleatorios y verifican invariantes. **Complementan** TDD example-based, no lo reemplazan.

```
RED:    Failing example test
GREEN:  Minimal implementation passes
GREEN+: Property test — confirma la regla general
REFACTOR: Property tests sobreviven al refactor si invariantes se mantienen
```

**Stack actual**: `@stryker-mutator/core` **10.0.0** (2026-08-13, latest stable), `@fast-check/vitest` **0.5.0** (Vitest 5 compatible). `fast-check` **4.10.2** (latest, repo: `^4.10.1` — patch update, no breaking). Stryker 10 BREAKING: Node 22+ [PR#6002](https://github.com/stryker-mutator/stryker-js/pull/6002), Babel v8 [PR#6104](https://github.com/stryker-mutator/stryker-js/pull/6104). Vitest runner: noisy warnings gone [PR#6098](https://github.com/stryker-mutator/stryker-js/pull/6098), mutant filtering experimental [PR#6010](https://github.com/stryker-mutator/stryker-js/pull/6010), `empty-expression-mutator` new [PR#6012](https://github.com/stryker-mutator/stryker-js/pull/6012), TypeScript@7 experimental [PR#6099](https://github.com/stryker-mutator/stryker-js/pull/6099).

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

> **2026 rule**: mutation testing threshold para AI-generated code: **>80%** mutation score obligatorio. AI produces code that passes tests but lacks intent alignment — mutation breaks that alignment by changing logic while tests still pass. Source: [imperialis.tech/](https://imperialis.tech/)

### Critical targets en CryptoDuels
| File | Por qué |
|---|---|
| `auth/origin-validator.ts` | Surviving `.endsWith()` mutant = CSWSH bypass |
| `operator/nonce-queue.ts` | Off-by-one = transacciones stuck |
| `games/*/resolver.ts` | Flip winner/loser = fondos a address equivocada |
| `matchmaking/queue.ts` | Boundary mutants = self-match o duplicados |
| `packages/shared/money.ts` | Off-by-one en decimals = pérdida de precisión USDC |
| `CryptoDuelsVault.sol` | Fee arithmetic, `inDuel` guards (Gambit, no Stryker) |

Setup, config, CI nightly pattern, Gambit para Solidity: ver `references/mutation-testing.md`.


> Biome 2.6.6 (2026-11-10) — 59 rules moved from nursery→stable incluyendo test rules completas. [release 2.6.x](https://github.com/biomejs/biome/releases)
>
> Vitest 5.1.0 (2026-11-10) — nueva version menor con features relevantes para CryptoDuels. [release v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0)
>> --last-failed / --since-last-run: solo ejecutar tests que fallaron la ultima vez o cambiaron desde el ultimo commit — ideal para PR gates rapidos.
>> vi.waitFor con message option: mensajes contextuales en retries automaticos.
>> Fake timers para node:timers y node:timers/promise: compatibilidad completa con timers nativos de Node 24.
>> Los fixes de 5.0.x se conservan (result.status isolation, test.fails no-retry, fsModuleCache, async-leaks, asymmetric matchers, spy stack overflow, hanging-process reporter).
>
> fast-check 4.10.2 — sin breaking. [npm: fast-check@4.10.2](https://registry.npmjs.org/fast-check/4.10.2)
>
> Playwright 1.65 (2026-11-10) — 7 breaking changes. Ver references/playwright-breaking-1.65.md para el catalogo completo (inert, RFC 6265 cookies, aria snapshots, etc.). [release v1.65.0](https://github.com/microsoft/playwright/releases)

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
- [ ] Si código fue generado por LLM: tests revisados contra `testing-anti-patterns.md`

Can't check all boxes? You skipped TDD. Start over.

## When Stuck

| Problem | Solution |
|---|---|
| Don't know how to test | Write wished-for API. Write assertion first. Ask your human partner. |
| Test too complicated | Design too complicated. Simplify interface. |
| Must mock everything | Code too coupled. Use dependency injection. |
| Test setup huge | Extract helpers. Still complex? Simplify design. |
| LLM keeps generating tests that pass instantly | Verify RED skipped — force the LLM to show failing output before implementing |

## Debugging Integration

Bug found? Write failing test reproducing it. Follow TDD cycle. Test proves fix and prevents regression.

**Never fix bugs without a test.** Especialmente cuando el LLM "ya identificó el bug" — pídele el test que repro primero, sin él no hay garantía de que entendió el problema.

## Testing Anti-Patterns

When adding mocks or test utilities, read `testing-anti-patterns.md` to avoid:
- Testing mock behavior instead of real behavior
- Adding test-only methods to production classes
- Mocking without understanding dependencies
- Over-mocking own code dependencies (use real impl)
- Incomplete mocks
- Integration tests as afterthought

Crítico cuando revisas tests generados por LLM — son los anti-patterns más comunes en código vibe-coded.

## Final Rule

```
Production code -> test exists and failed first
Otherwise -> not TDD
```

No exceptions without your human partner's permission.

## Material de referencia

El contenido de profundidad de este documento vive en [`references/cross-references.md`](references/cross-references.md): Cross-References, Mapa de Contenido.
