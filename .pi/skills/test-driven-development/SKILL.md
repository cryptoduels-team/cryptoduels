---
name: test-driven-development
description: Use when implementing any feature or bugfix, before writing implementation code. Repo-bound TDD (RED→GREEN→break-by-hand) with Vitest 5.1 (apps/web, apps/worker), Hardhat+Foundry (contracts), Cucumber (specs/), the `pnpm ci:local` gate, mutation gate ≥75% on financial logic (GGA), fast-check 4.10 property tests, AI-assisted TDD.
verified: 2026-11-24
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

> Verificado: 2026-11-24 — Vitest 5.1.1 (17 Nov 2026; repo `^5.1.0`), Stryker 10.1.1 (2026-10-23; repo `^10.1.1`), fast-check 4.11.0 stable / repo pin `^4.10.2`, Biome 2.6.8 última / repo pin 2.6.6.
> Método: `docs/testing/TESTING-GUIDELINES.md` (clase N, T1-T12) + `rules/testing.md` (GGA). Si esta skill y esos documentos discrepan, esos documentos ganan.

# Test-Driven Development (TDD)

## Norma vinculante (anti-slop)

La norma del repo es `docs/testing/TESTING-GUIDELINES.md` (reglas T1-T12) y la operativa es `.pi/skills/writing-tests/SKILL.md`; esta skill no las contradice. El ciclo TDD del repo añade estas exigencias:

- **Tier antes de escribir**: el nivel del test lo decide el código, no la costumbre (§4 de `TESTING-GUIDELINES.md`; "dos tiers candidatos ⇒ el más alto"). Ver §"Tiers del repo".
- **RED**: al escribir el test que falla, hay que poder nombrar la edición de producción que lo hará fallar (archivo y edición, T8). Si no se puede nombrar, el test es un change detector y no debe escribirse.
- **GREEN**: se implementa lo mínimo, sin mocks de storage, de chain ni de módulos propios para "hacerlo pasar" (T1, `biome.json` no lo salva).
- **Después de GREEN**: se rompe el código a mano (T9) y se comprueba que el test se pone rojo; revertir. Un test que nunca se vio rojo no prueba nada.
- **Antes de cerrar**: `pnpm test:hygiene` sin violaciones nuevas, y el gate completo `pnpm ci:local` (lint, type-check, hygiene, web/worker/property tests, `hardhat test`, `forge test`). Ver `scripts/ci-local.mjs:328-432`.
- **Umbral de mutación del repo: ≥75%** en lógica financiera crítica (Vault, GameResolver) — `rules/testing.md`, `REQUIRE`. No existe un umbral de 80% en este repo.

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

### Por qué el ciclo se demuestra, no se declara

- **El test es la especificación que el LLM no puede negociar.** Sin test que falle primero, el agente implementa lo que cree que pediste y el reviewer solo puede opinar sobre el estilo. Norma: [`docs/testing/TESTING-GUIDELINES.md`](../../../docs/testing/TESTING-GUIDELINES.md) §2.
- **Un test que no puede fallar no es un test** (T12, `TESTING-GUIDELINES.md:154`). La prueba es romper el código y verlo rojo — no razonar sobre el test. Ver §"Tests que no pueden fallar".
- **Coverage no prueba nada.** El gate de mutación existe precisamente porque un test verde puede no matar ni un mutante (`rules/testing.md`).
- **La pirámide no manda aquí.** El repo no reparte "unit many / integration some": elige el nivel **más alto** que observe el comportamiento con **menos mocks** (§2 y §4). A 10k concurrentes los fallos son orden, duplicación y backpressure: nada de eso lo ve un unit test.

Base externa del método: Kent C. Dodds, [Write tests](https://kentcdodds.com/blog/write-tests); Guillermo Rauch, *"Write tests. Not too many. Mostly integration."*

### Anti-patrones que esta skill bloquea

| Anti-pattern | Impacto | Regla del repo |
|---|---|---|
| Escribir tests DESPUÉS de código | Valida bugs existentes, no especificaciones | `rules/testing.md` REJECT · T8 |
| Over-mocking módulos propios | El test pasa con el producto roto | T1 (`TESTING-GUIDELINES.md:54`) |
| `toHaveBeenCalled*` como única aserción | Change detector: rompe en cualquier refactor legal | T2 · gate `call-only-assertions` |
| **Test tautológico** | La aserción recalcula el esperado igual que el código, así que pasa por construcción y **nunca puede contradecir al código** | T12 |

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

Reparto de responsabilidades: **esta skill es el ciclo** (qué exige cada fase y cómo se verifica); la técnica de escritura (tiers, clases de equivalencia, filtrado) es `writing-tests`; los patrones de mocking y la infraestructura son `testing-patterns`. Si chocan, gana `docs/testing/TESTING-GUIDELINES.md`.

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

**MANDATORY. Never skip.** El comando es por paquete — no hay `pnpm vitest` en la raíz del monorepo (`AGENTS.md` §Verificación):

```bash
# apps/worker — un archivo (el filtro de nombre vive en el runner, no en pnpm)
pnpm --filter worker exec vitest run src/matchmaking/queue.test.ts
# apps/web
pnpm --filter web exec vitest run src/lib/money.test.ts
# contracts — `hardhat test` corre node:test y mocha en el mismo árbol; forge para `.t.sol`
pnpm --filter contracts exec hardhat test test/CryptoDuelsVault.test.ts
pnpm --filter contracts exec forge test --match-path 'test/Matchmaker.t.sol' -vvv
# BDD (Cucumber 13, specs/) — el runner filtra por tag o módulo
pnpm test:bdd -- --tags @duel
```

Iteración corta en una suite ya verde: `vitest run --lastFailed` (o `--sinceLastRun`, ver §Vitest 5.1) antes que correr los ~200 tests del worker.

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
- `MatchmakingQueue`, `NonceQueue`, resolvers, `packages/shared` money → Chicago (objetos reales, determinista)
- WS handlers, saga, event processor → **London solo para diseñar desde el borde**: el doble va en el transporte (EIP-1193 fake, `undici` MockAgent, Redis real), nunca en un módulo propio (T1)
- Smart contracts → Chicago sobre EVM real (Hardhat/Foundry)
- React reducer → Chicago (función pura)

**Límite duro de London aquí**: `vi.mock('ioredis')`, `vi.mock('viem')`, `vi.mock('../logger.js')` o cualquier id que resuelva dentro de `apps/*/src` / `packages/*/src` es REJECT (`TESTING-GUIDELINES.md:54-62`). Si necesitas aislar estado, abre un seam en producción (cliente/clock/logger inyectados), no un fake en el test.

**Chicago preferida en el worker** — evidencia del Q2: PR-A/B/C (#388/389/390) migró los tests WS a un real WS harness (`ws-test-harness.ts`) usando `SessionManager` y `MatchmakingQueue` reales, con mock solo en I/O externo (`duelCreator`, `publicClient`). Cross-ref: `vitest-worker-testing` §4.1 Harness compartido.

Detalle de Double-Loop TDD, Transformation Priority Premise, Three GREEN Strategies, Walking Skeleton: ver `references/tdd-per-layer.md`.

## Tiers del repo + AI-Assisted TDD

### Tiers — el ciclo empieza eligiendo nivel (T6)

No hay pirámide. `TESTING-GUIDELINES.md` §4 da una matriz: lees qué cambias (lógica pura / estado / protocolo / worker+chain / dinero / UI / money path / load / Solidity) y la fila decide el tier y su infra. La matriz completa y cómo escribir cada tier vive en `.pi/skills/writing-tests`; aquí solo importan las dos consecuencias para el ciclo:

- **Dos tiers candidatos ⇒ el más alto.** Un test en el nivel alto cubre routing, validación, transición y persistencia a la vez; cinco unit tests cubren cinco funciones y rompen en cinco refactors.
- **La chain nunca se mockea.** Contracts sobre EVM real; el worker ve la chain por el transporte (fork de anvil antes que un mock de viem).

| Gate | Cuándo | Herramienta |
|-------|--------|-------------|
| Static | commit | `pnpm lint` (Biome 2.6.6) + `pnpm type-check` |
| Hygiene | commit / CI | `pnpm test:hygiene` (`scripts/check-test-hygiene.mjs`) |
| Unit + wire | PR CI | `pnpm --filter worker test:run`, `--filter web test:run` |
| PBT | PR CI | `pnpm --filter worker test:property` (fast-check 4.10.2) |
| Mutation | CI, no pre-commit | Stryker 10.1.x → **≥75%** en lógica financiera |
| Contracts | PR CI | `hardhat test` + `forge test` + Gambit |
| E2E | Post-merge | Playwright 1.65 en el money path |

Todo junto, y eso es "terminado": `pnpm ci:local` (`scripts/ci-local.mjs:328-432`).

### Test linting — lo que realmente corre aquí

Los tests pasan `pnpm lint` (`biome check --error-on-warnings .`) como cualquier otra fuente. Pero el gate de `.only` / `.skip` / `todo` **no** es Biome:

- Las reglas de test de Biome viven en el **dominio `test`**, y `biome.json:63-68` activa solo `next`, `react`, `playwright` y `project: none` → aquí no se ejecutan.
- `noSkippedTests` es `recommended: false` en la fuente de Biome; `noFocusedTests` sí es recommended pero declara `domains: &[RuleDomain::Test]` ([`no_skipped_tests.rs`](https://github.com/biomejs/biome/blob/main/crates/biome_js_analyze/src/lint/suspicious/no_skipped_tests.rs), [`no_focused_tests.rs`](https://github.com/biomejs/biome/blob/main/crates/biome_js_analyze/src/lint/suspicious/no_focused_tests.rs)).
- `useCalledWith`, `useExpectToHaveBeenCalled`, `useSpyOn` y `useValidTestTitle` siguen en **nursery**, no estables ([árbol de reglas](https://github.com/biomejs/biome/tree/main/crates/biome_js_analyze/src/lint/nursery)).
- El gate real es `scripts/check-test-hygiene.mjs` (`.only`, `call-only-assertions`, ratchet) + `scripts/check-skip-todo-markers.mjs`, y corre en `ci:local` y en `.github/workflows/test-hygiene.yml`.

Si además quieres las reglas de test de Biome, es una decisión de config (activar `domains.test` en `biome.json`), no de método. Biome 2.6.8 es la última (2026-11-15); el repo fija 2.6.6.

### AI-Assisted TDD — Workflow formalizado de 6 pasos (2026)

El LLM puede acelerar TDD, pero NO puede saltarse el flujo. **6 pasos formales:**

1. **Prompt de especificación**: El usuario describe comportamiento Deseado. LLM genera test FAILING.
2. **Verify RED**: Se confirma que el test falla **por la razón correcta** (feature missing, no typo).
3. **Green mínimo**: LLM escribe la implementación más simple posible.
4. **Verify GREEN**: Tests pasan + otros tests no se rompieron.
5. **Refactor**: Mejorar código sin cambiar comportamiento.
6. **Gate**: si el mutation score del diff queda por debajo de **75%** en lógica financiera (Vault, GameResolver), el cambio no cierra — `rules/testing.md` REQUIRE.

> **No al "vibe coding" sin TDD**: LLM puede generar tests más rápido, pero siempre tests primero.

Fuentes: `docs/testing/TESTING-GUIDELINES.md` (método), `rules/testing.md` (umbral GGA).

## TDD by Stack Layer

| Layer | Runner | Lint | Mocks | Pattern |
|---|---|---|---|---|
| Worker | `pnpm --filter worker exec vitest run` (`pool:forks`) | Biome 2.6.6 | doble de transporte o Redis real (`*.wire.test.ts`); nunca `vi.mock` de `src` propio | harness compartido en `apps/worker/test-support/` |
| Web | `pnpm --filter web exec vitest run` (jsdom + RTL) | Biome 2.6.6 | provider tree real; MSW solo HTTP | `renderWithProviders` |
| Contracts | `pnpm --filter contracts test` (Hardhat: node:test + mocha) + `pnpm --filter contracts exec forge test` | Biome 2.6.6 | cero mocks de EVM; mocks de Solidity solo como contrato adversario | `loadFixture()` (REQUIRE en GGA) |
| BDD | `pnpm test:bdd` (Cucumber 13, `specs/`) | Biome 2.6.6 | stack real o Saigon | `BDDWorld` + step definitions |

Setup, fixtures, gaps por layer: ver `references/tdd-per-layer.md`.

## Vitest 5.1 — nuevas features para CryptoDuels

Vitest 5.1.0 agrega features relevantes para el workflow TDD:

- **`--lastFailed`**: solo los tests que fallaron la última vez. Es el comando del loop cuando tocas un archivo en una suite grande [CLI](https://github.com/vitest-dev/vitest/blob/main/packages/vitest/src/node/cli/cli-config.ts)
- **`--sinceLastRun`**: tests cuyas dependencias grabadas cambiaron desde la última corrida **más** los que fallaron. Ojo: activa `--changed`, `experimental.recordDependencies` y el provider `mtime` — no es gratis, y sin cache de dependencias no filtra nada [CLI](https://github.com/vitest-dev/vitest/blob/main/packages/vitest/src/node/cli/cli-config.ts)
- **`testCase.attempts()`** (5.1.0): devuelve un `TestAttempt` por intento, así un test con `retry` puede comprobar qué corrida produjo cada error [docs](https://github.com/vitest-dev/vitest/blob/main/docs/api/advanced/test-case.md)
- **`vi.waitFor` con `message`**: el mensaje prefija el error y nombra el paso en la traza — úsalo en toda espera async de VRF o evento on-chain [docs](https://github.com/vitest-dev/vitest/blob/main/docs/api/vi.md)
- **Fake timers para `node:timers` y `node:timers/promise`**: los módulos nativos de Node 24, no solo los nombres `timers`/`timers/promise` [release v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0)
- **5.1.1 (17 Nov 2026)** es la stable actual; no hay 5.2 ni 6.0 [registry](https://registry.npmjs.org/vitest/latest). El pin del repo (`^5.1.0`) resuelve sobre ella y queda por encima del fix de [GHSA-82fw-gwwq-j7x9](https://github.com/advisories/GHSA-82fw-gwwq-j7x9) (mocker, medio 5.9, fix en 4.1.11 / 5.0.0-rc.2): no hay acción pendiente.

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

**Stack actual**: `fast-check` **4.10.2** (2026-09-19; repo: `^4.10.2` en worker/web, `^4.10.1` en contracts), `@fast-check/vitest` **0.5.0** (Vitest 5 compatible).

**4.11.0 (21 Nov 2026) — `noDefaultPlugins` / `noGlobalPlugins`** ([release v4.11.0](https://github.com/dubzzz/fast-check/releases/tag/v4.11.0)): flag para desactivar los plugins globales por defecto, pensado para facilitar la migración a v5 (en preparación). El repo se queda en `^4.10.2` (no arrastra 4.11.0); solo es relevante si se decide migrar.

**4.10.0 (2026-09-11) — plugin API y deprecaciones antes de v5** ([CHANGELOG](https://github.com/dubzzz/fast-check/blob/main/packages/fast-check/CHANGELOG.md#4100)): se deprecan los métodos de ciclo de vida, `timeout` como parámetro, `reporter`/`asyncReporter` y los parámetros que ahora cubren plugins. No es breaking todavía; escribir PBT nuevo con plugins (`beforeEach`, `afterEach`, `timeout`) evita migrar dos veces.

## Stryker 10.1.x — lo que cambió

### 10.1.0 / 10.1.1 (2026-10-23) — el runner que usa el repo
- **Vitest v5 soportado** ([#6214](https://github.com/stryker-mutator/stryker-js/pull/6214)): requisito para el pin `vitest ^5.1.0`.
- **`duration` por mutante en el report** ([#6252](https://github.com/stryker-mutator/stryker-js/pull/6252)) y diagnóstico opt-in de timing por fase con sidecar reporter ([#5866](https://github.com/stryker-mutator/stryker-js/pull/5866)).
- **Vitest pool options** ([#6268](https://github.com/stryker-mutator/stryker-js/pull/6268)), test locations ([#6188](https://github.com/stryker-mutator/stryker-js/pull/6188)), un fallo de recolección ya no se reporta como mutante superviviente ([#6269](https://github.com/stryker-mutator/stryker-js/pull/6269)), el filtro por nombre ya no selecciona tests cuyo nombre solo empieza igual ([#6246](https://github.com/stryker-mutator/stryker-js/pull/6246)).
- 10.1.1 es solo bump de versión ([CHANGELOG](https://github.com/stryker-mutator/stryker-js/blob/master/CHANGELOG.md)).

### 10.0.0 — breaking changes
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

### Umbral del repo (GGA)

> **≥75%** de mutation score en lógica financiera crítica (Vault, GameResolver), como gate de CI y no pre-commit — `rules/testing.md`. Si un mutante de lógica sobrevive, el test no estaba probando esa rama: se arregla el test, no el umbral.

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


> Última sincronización (2026-11-24):
>
> - **Vitest 5.1.1** (17 Nov 2026) — stable; el pin del repo `^5.1.0` la resuelve. Features del ciclo 5.1.0 (`--lastFailed`, `--sinceLastRun`, `vi.waitFor({ message })`, `testCase.attempts()`, fake timers `node:timers`) — [release v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0); parcheado por GHSA-82fw-gwwq-j7x9.
> - **Stryker 10.1.1** (2026-10-23) — runner de Vitest v5, duración por mutante, sidecar de timing. [CHANGELOG](https://github.com/stryker-mutator/stryker-js/blob/master/CHANGELOG.md)
> - **fast-check 4.10.2 (repo pin) / 4.11.0 stable** — 4.10.0 introduce plugin API y depreca `timeout`, `reporter`/`asyncReporter` y métodos de ciclo de vida; 4.11.0 añade `noDefaultPlugins`/`noGlobalPlugins` para migrar a v5. [CHANGELOG](https://github.com/dubzzz/fast-check/blob/main/packages/fast-check/CHANGELOG.md#4100), [release v4.11.0](https://github.com/dubzzz/fast-check/releases/tag/v4.11.0)
> - **Biome 2.6.8** (2026-11-15) — la última; el repo fija 2.6.6. Las reglas de test viven en el dominio `test` (no activo aquí) y varias siguen en nursery.
> - **Playwright 1.65** — 7 breaking changes; catálogo en `references/playwright-breaking-1.65.md`. [release v1.65.0](https://github.com/microsoft/playwright/releases)


## Verification Checklist

Before marking work complete:

- [ ] Every new function/method has a test
- [ ] Watched each test fail before implementing
- [ ] Each test failed for expected reason (feature missing, not typo)
- [ ] Wrote minimal code to pass each test
- [ ] All tests pass
- [ ] Output pristine (no errors, warnings)
- [ ] Tests usan código real; cualquier doble está en el transporte, no en un módulo propio (T1)
- [ ] Edge cases and errors covered
- [ ] Roto el código a mano (T9) y vi el test en rojo antes de revertir
- [ ] `pnpm test:hygiene` sin violaciones nuevas
- [ ] `pnpm ci:local` verde (o el subconjunto justificado en el reporte)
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
