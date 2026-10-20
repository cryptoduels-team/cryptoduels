# Test quality program — anti AI-slop testing

Status: in progress. Owner: parent session. Branch: `test/anti-slop-testing-program`.
Source of the methodology: https://www.primo.la/blog/como-evitamos-que-el-ai-slop-arruine-nuestros-tests (2026-08-21).

## Specs

- **S1** — "Hay que aplicar esta metodología a todos nuestros tests".
- **S2** — "integrar esa filosofía en nuestras skills de tests".
- **S3** — "Probablemente, esto implique modificar muchos tests que ya tenemos, pero si procede es lo que hay".
- **S4** — "Sigue también las skills de crear skills que tenemos".
- **S5** — "todo lo que produzcas debe tener calidad de producción, no de prototipo ni demo".
- **S6** — "el proyecto debe estar diseñado para soportar miles y decenas de miles de jugadores activos diarios con miles de concurrentes en picos".
- **S7** — "debes justificar las decisiones de arquitectura bajo esa carga, siempre hablando en términos simples hacia mí".
- **S8** — "Usa las versiones y prácticas vigentes de cada tecnología (best practices y mejores estándares de 2026 de cualquier área), sin nada deprecado ni legacy".
- **S9** — "aplica tanto estándares del gaming clásico como del gaming web3".
- **S10** — "Antes de responder, haz una autocrítica de tu solución buscando errores, vulnerabilidades y casos límite".
- **S11** — "incluye tests automatizados para cada feature (unitarios, de integración y E2E/golden tests cuando aplique) con instrucciones para ejecutarlos".
- **S12** — "lista los casos de uso y casos límite cubiertos, priorizados por riesgo, junto con los que quedan fuera".
- **S13** — "cierra indicando las decisiones clave con sus trade-offs, los riesgos de seguridad y qué falta para llegar a producción".
- **S14** — "Si falta información crítica (stack, cadena, presupuesto), pregunta antes de asumir".

Normative interpretation adopted (from the article, verbatim where it matters):
- "Los tests deberían estar ejercitados desde el nivel más alto y con la mínima cantidad de mocks que sea posible".
- "Nunca mockear el storage: o usás una DB de verdad, o reescribís la función para que sea pura".
- "Los tests deberían ser cortos. Apuntar a 30-45 líneas".
- "Change detector tests considered harmful".
- "Los tests deberían ser DAMP y no DRY".
- "Usar table driven tests solo cuando el cuerpo del test es exactamente igual y solo varía el input y el output".
- "Particionar el universo de inputs en clases de equivalencia... Un test por clase".
- "Filtrar: Buscar razones para no escribir cada test... para los que sobreviven, nombrar la edición del código que los haría fallar... romper el código a mano para ver que falla".

## Tasks

| ID | Specs | Route | Outcome | Commit |
|---|---|---|---|---|
| T1 | S1,S5,S7,S8 | parent (inline) | `docs/testing/TESTING-GUIDELINES.md` — normative rule set T1–T12, zone decision matrix, seam taxonomy, measured baseline of this repo | this slice |
| T2 | S2,S4 | parent (inline) | `.pi/skills/writing-tests/` meta-skill (SKILL.md + references/rules.yaml + examples) valid under `pnpm test:skills` | `4ef07084` |
| T4 | S2 | parent | Six test skills open with `## Norma vinculante (anti-slop)`; three contradicting passages corrected (`vi.mock('viem', importOriginal)`, the neutral mock table, the next/link recipe) | `454ff963` |
| T3 | S1,S5 | parent (inline) | `scripts/check-test-hygiene.mjs` + baseline ratchet + `node --test` unit tests + `pnpm test:hygiene` + CI job | this slice |
| T4 | S2 | parent | Propagate the standard into `testing-patterns`, `vitest-worker-testing`, `react-component-testing`, `solidity-testing`, `test-driven-development`, `playwright-best-practices`; fix the guidance that contradicts T3/T4 (mocks allowed by default) | pending |
| T5 | S1,S3 | parent (inline) | Slice A — remove the logger mock from worker test files that mock nothing else: **55 of 97 migrated**, suite green (2949 passed), baseline tightened (forbidden-mock 523 → 468) | `bc126b82` |
| T5b | S1,S3,S10 | parent (inline) | Wide-event seam (`observeWideEvents`) + `captureWideEvents` factory + 12 unit tests; 4 held files migrated (wide-logger, dlq, nonce-queue.resilience, listener-strict = 32 tests) | `affae370` |
| T5c | S1,S3 | parent (inline), partial | 9 of 38 held files migrated (4 in `affae370`, 5 in `d6ccb48c`). 33 held for per-file work: 7 need an `afterEach` hook, the rest are expression-bodied tests, mock-call introspection (`logger.warn.mock.calls`) or aliased logger modules. The rewriter now refuses any change that reduces test/expect counts — it caught its own earlier version dropping 4 of 7 tests | `d6ccb48c` |
| T5d | S6,S11 | parent (inline) | `integration-tests.yml`: real-Redis wire tier (redis:8.8-alpine pinned by digest), TCP preflight, and `scripts/assert-wire-tier-ran.mjs` refusing a skipped run; 11 unit tests; actionlint clean | `93acd9a8` |
| T6 | S1,S3,S6 | worker subagent (bounded) | Slice B — retire the 1,483-line hand-written Redis fake (29 importers) in favour of the existing real-Redis `*.wire.test.ts` tier | pending |
| T7 | S1,S3,S6 | worker subagent (bounded) | Slice C — raise money-path worker tests from unit+mocks to wire-level integration (deposit, withdraw, duel create/resolve, fee split, nonce queue, idempotency) | pending |
| T8 | S1,S3,S5 | worker subagent (bounded) | Slice D — web: replace module mocks of our own source with a real provider tree / MSW boundary; keep wallet mocks only as EIP-1193 transport fakes | pending |
| T9 | S1,S3 | worker subagent (bounded) | Slice E — contracts: remove remaining contract-level mocks where a real deployment fixture is cheaper, and pin accounting invariants | pending |
| T10 | S1,S6,S12 | parent | KPI report (`--report`): mock ratio, storage mocks, tests > 45 lines, integration share, per zone | pending |

## Log

- **L1** (user, verbatim): "Lee esto: "https://www.primo.la/blog/como-evitamos-que-el-ai-slop-arruine-nuestros-tests". Hay que aplicar esta metodología a todos nuestros tests, e integrar esa filosofía en nuestras skills de tests. Probablemente, esto implique modificar muchos tests que ya tenemos, pero si procede es lo que hay. Todo en pro de tener algo mejor para el proyecto. Sigue también las skills de crear skills que tenemos. Contexto: CryptoDuels es una plataforma web3 profesional, un proyecto serio y de largo plazo, el proyecto de mi vida; todo lo que produzcas debe tener calidad de producción, no de prototipo ni demo, y aunque la previsión inicial es suave con pocos jugadores, el proyecto debe estar diseñado para soportar miles y decenas de miles de jugadores activos diarios con miles de concurrentes en picos gracias a un trabajo expecional de ingeniería, por lo que debes justificar las decisiones de arquitectura bajo esa carga, siempre hablando en términos simples hacia mí. Usa las versiones y prácticas vigentes de cada tecnología (best practices y mejores estándares de 2026 de cualquier área), sin nada deprecado ni legacy, y aplica tanto estándares del gaming clásico como del gaming web3. Tienes acceso a búsqueda web, así que puedes buscar en internet lo que quieras, priorizando siempre la documentación oficial sobre cualquier otra fuente. Antes de responder, haz una autocrítica de tu solución buscando errores, vulnerabilidades y casos límite; incluye tests automatizados para cada feature (unitarios, de integración y E2E/golden tests cuando aplique) con instrucciones para ejecutarlos; lista los casos de uso y casos límite cubiertos, priorizados por riesgo, junto con los que quedan fuera; y cierra indicando las decisiones clave con sus trade-offs, los riesgos de seguridad y qué falta para llegar a producción. Si falta información crítica (stack, cadena, presupuesto), pregunta antes de asumir, y si existen varias alternativas válidas, compáralas brevemente y recomienda una."
- **L2** (measurement, evidence): 739 test files (web 310, worker 321, shared 36, contracts 69, subgraph 3); ~144.5k lines of test code; 596 `vi.mock` calls across 287 files (38.8% of files); top mocked modules: worker `logger` 152, `@/shared/lib/env` 26, `wagmi` 23, `@/contracts/addresses` 20, `next/navigation` 17; hand-written Redis fake `apps/worker/tests/bdd-mock-redis*.ts` + `apps/worker/src/testing/mock-redis-store.ts` = 1,483 lines with 29 importers (16 test files); 68 worker test files mock the logger and nothing else.
- **L3** (decision): the stack is TypeScript + React 19/Next 16, Node worker + Redis, Solidity + Hardhat on Ronin. Primo's Go/Postgres rules are translated as: "never mock storage" → never fake Redis/chain/DB semantics; stub only at the transport boundary (TCP/HTTP/EIP-1193), never at our own module boundary.
- **L4** (decision): adoption through a ratchet, not a big bang. A deterministic gate with a committed baseline fails on any new violation while the 739 existing files are migrated by risk-ordered slices. Rationale: a prose-only standard does not survive contact with agents (the article's own lesson: "the code is the prompt").
- **L5** (decision): production code may gain seams (injectable logger/clock/id-generator/Redis client) when a test needs them, but each seam is its own reviewable commit with the test that justifies it.
- **L6** (incident, S10): a writer subagent was asked to do Slice A and produced 103 files of corrupt edits in minutes — lines cut mid-statement, a helper function left without its signature (`git diff` showed 21 deletions per file). The director cancelled it; the corrupt tree was preserved in `stash@{0}` for audit and reverted, and the slice was redone inline with a TypeScript-AST migration script whose every uncertainty resolves to HOLD instead of delete. Lesson recorded: mechanical mass edits need an AST and a fail-closed default, not a line-slicing heuristic, and 55 migrated + 42 held beats 103 broken.
- **L7** (decision): logger assertions come in two kinds. Incidental (noise suppression) → removable. Contract (the log line or its absence is what the test proves) → not removable: deleting it would weaken the test, so those 42 files waited for a real wide-event sink seam (T5b) instead of a later bulk delete.
- **L8** (decision): the held files needed a sink, not a deletion. `observeWideEvents` is production code with one `Set.size` read per log call (empty set in production), notifies before the level filter so `WORKER_LOG_LEVEL=off` cannot hide an event from an observer, and swallows a throwing observer because those call sites move funds. Observers receive the post-redaction payload, so a test asserts the bytes that actually ship.
- **L9** (decision, S6): a wire suite that skips itself is worse than no suite — it reports green while proving nothing. The CI job therefore fails on a TCP preflight and again if the JSON report shows zero passing or any skipped test. Verified locally: without Redis the guard prints `0 passed, 0 failed, 11 skipped` and exits 1.
- **L10** (scope): the remaining 38 files are not mechanical. Most hold an expression-bodied test (`it('…', () => expect(logger.warn)…)`) or assert silence, so each needs its body restructured around the capture — a per-test judgement that belongs to its own unit, not to the tail of a long session.
- **L11** (blocker, S10): this machine has no Redis of any kind — no `redis-server`, no Memurai, no Docker. The wire tier therefore skips locally, which means Slice B (retire the 1,483-line Redis fake) and Slice C (money paths to wire level) cannot be verified before landing. Migrating them blind and hoping CI catches it 4 days later is exactly the false confidence this program exists to remove. Decision needed from the director: install Memurai (native, matches the documented local setup) or Docker Desktop (also runs the CI image) — with either one, `pnpm --filter worker test:integration` becomes the local proof for B and C.
- **L12** (method): three rewrite attempts produced structurally damaged files. The fix was not a better heuristic but an invariant: a rewrite may replace assertions one-for-one and must never reduce the number of `it`, `test` or `expect` occurrences. Every destructive bug found in this program was caught by comparing those counts, not by reading the diff.
- **L13** (decision, T12): the no-assertion rule had 48 findings and most were the gate's own blindness — a `pattern.test(line)` read as a test block, `expectTypeOf<T>().toEqualTypeOf<U>()` invisible, `fc.assert(...)` invisible, and assertion helpers (`checkInvariant`, `expectZeroAddressRevert`) invisible. A gate that cries wolf gets ignored, so the detector now recognises all four, under a documented helper-naming convention (`expect*|assert*|check*|ensure*|verify*`) that became part of T12. Five tests genuinely could not fail and now assert their contract; 11 findings remain (Playwright specs and one script test) and are a per-flow unit.
- **L14** (measurement, Slice D): 92 of 310 web test files mock our own source. Top modules: `@/shared/lib/env` 26, `@/contracts/addresses` 20, `@/wallet/context/WalletContext` 10, `@/ws/WebSocketProvider` 10, `@/shared/lib/random` 9, `@/wallet/hooks/usePlayerBalance` 9. The first two are configuration, not behaviour: mocking them means a changed address or a changed env contract fails no test at all. That is the next verifiable unit (jsdom runs locally; no Redis needed).
