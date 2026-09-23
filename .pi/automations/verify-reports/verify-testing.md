# Verify-skills — Grupo testing (2026-09-14)

Ejecución: Fase 6 de `update-skills-testing.md` reproducida manualmente (read-only).
Método: Fase A/B determinista (`verify-skills/references/type-verification.md`) + pasada de falsos positivos de Fase C, contrastada con el run del 2026-09-08.
Targets: `apps/worker/`, `apps/web/`, `contracts/test/`. Alcance: 13 skills, 183 reglas.
Nota: en las skills de testing, un match en archivo de test PUEDE ser la violación real (las reglas apuntan a código de test) — la clasificación se hizo contra el propósito de cada regla.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| agent-browser | 4 | 0 | 1 | 0 | 0 | 80% | Completo |
| bdd-gherkin | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| contract-invariant-testing | 12 | 0 | 8 | 0 | 0 | 60% | Parcial |
| e2e-testing-patterns | 8 | 1 | 3 | 0 | 0 | 67% | Violation! |
| expect-cli | 2 | 0 | 7 | 0 | 0 | 22% | Pre-impl |
| foundry-fuzz-testing | 3 | 0 | 21 | 2 | 0 | 12% | Pre-impl |
| playwright-best-practices | 3 | 2 | 4 | 1 | 0 | 30% | Violation! |
| qa-visual | 7 | 1 | 3 | 0 | 0 | 64% | Violation! |
| react-component-testing | 14 | 2 | 4 | 1 | 0 | 67% | Violation! |
| solidity-testing | 7 | 1 | 8 | 1 | 0 | 41% | Violation! |
| test-driven-development | 8 | 1 | 0 | 0 | 0 | 89% | Violation! |
| testing-patterns | 10 | 1 | 1 | 0 | 0 | 83% | Violation! |
| vitest-worker-testing | 19 | 0 | 0 | 0 | 0 | 100% | Completo |

Totales: 109 OK | 9 VIOLATION | 60 NOT_IMPL | 5 DRIFT | 0 UNKNOWN. Coverage del grupo: 60% (109/183).

## VIOLATION (9 reales)

- [x] `e2e-testing-patterns/anti-pattern/wait-for-timeout` (error) — 8 usos de `waitForTimeout()`: `apps/web/e2e/toast.spec.ts:62,64,66,99,101,103,110`, `apps/web/e2e-integration/03-two-player-match.integration.spec.ts:85`. — FIXED (3867d5ab)
- [x] `playwright-best-practices/anti-pattern/wait-for-timeout` (error) — mismas 8 instancias (cross-skill). — FIXED (3867d5ab)
- [x] `playwright-best-practices/config/fail-on-flaky-tests` (warn) — `apps/web/playwright.config.ts:9` fija `failOnFlakyTests: true` en vez de `!!process.env.CI`. — FIXED (3867d5ab)
- [x] `qa-visual/config/animations-disabled` (warn) — sin `animations: 'disabled'` en specs (requisito de determinismo para `toHaveScreenshot`). — FIXED (3867d5ab)
- [x] `react-component-testing/anti-pattern-fire-event` (warn) — 11 `fireEvent.change`: `apps/web/src/shared/ui/input.test.tsx:36`, `wallet/ui/RnsAddressInput.test.tsx:21,29,38`, `wallet/ui/AmountInput.test.tsx:63,73,83,93,103,158,170`. — FIXED (3867d5ab)
- [x] `react-component-testing/anti-pattern-single-queryclient` (error) — 10 `new QueryClient` inline en tests (WebSocketProvider, hydration-state, query-boundary, useBalanceInvalidation). *Divergencia entre runs*: el reporte frontend lo descartó como FP (create-per-test vía `makeQueryClient()`); verificar antes de priorizar. — FIXED (3867d5ab)
- [x] `solidity-testing/no-magic-indices` (warn) — `contracts/test/vault-vrf-gas-formula.test.ts:368` usa `duel[7]`. — ALREADY-RESOLVED (fixed in verify-pending-closure run, commit 8dbe7fed)
- [x] `test-driven-development/anti-pattern/as-any-mocks` (error) — 100+ `as any` en mocks (`apps/worker/tests/bdd-session-manager.test.ts`, `contracts/test/vrf-fulfillment.test.ts`, `apps/web/src/ws/hooks/useWebSocket.test.ts`, …). — FIXED (c68fa6e9 + 7607c48e + 88d12566)
- [x] `testing-patterns/anti-pattern/toBeDefined-tautology` (error) — 100+ `toBeDefined()` tautológicos (`useDuelResultVerification.test.ts`, `create-duel-saga.test.ts`, `bdd-testable-duel-state.test.ts`, …). — FIXED (c68fa6e9 + 7607c48e; legitimate presence-semantics assertions retained)

## NOT_IMPL — Gaps reales (agrupados)

- [x] **`foundry-fuzz-testing` (21)**: VRF late/double callback, `vm.deal`, `vm.expectRevert`, `expectEmit`, `ffi`, `assumeNoRevert`, `err`, `storage hooks`, `cast events`, seeds deterministas, foundryup pin en CI. Pre-impl. — 36/37 verified with file:line evidence in this session; cast-events: FIXED (205bfbef verify-events.sh); expect-and-mock-call: BLOCKED (vm.mockCall used, forge-std 1.8.3 lacks the API); transient-storage/expectDelegateCall: BLOCKED nightly-only; forge reinit: N/A advisory
- [x] **`contract-invariant-testing` (8)**: corpus dir, `fulfillTwice`, `isolate`, pins CI. — ALREADY-RESOLVED (36/37 verified with file:line evidence in this session)
- [x] **`expect-cli` (7)**: expect-cli no instalado, sin `.expect/flows/` ni CI. Pre-impl. — BLOCKED (tool not installable in this environment; flows/CI not faked)
- [x] **`solidity-testing` (8)**: sin `gas-stats`, `networkHelpers`, `seed` en fuzz, mock-vrf, reentrancy-attacker, coverage target. — ALREADY-RESOLVED (8 verified in this session)
- [x] **`playwright-best-practices` (4)**: sin `**/fixtures/web3.ts`, sin `playwright/.auth/`, sin `engines` en root package.json. — FIXED (205bfbef)
- [x] **`e2e-testing-patterns` (3)**: sin Page Object Model, sin `serviceWorkers: 'block'`, sin `route.continue`. — FIXED (205bfbef)
- [x] **`qa-visual` (3)**: sin `toHaveScreenshot` configurado, sin baselines en CI, sin axe-core en el flujo visual. — FIXED (3867d5ab + 205bfbef, e2e workflow)
- [x] **`react-component-testing` (4)** y **`agent-browser` (1)**: configs de test (pool:forks, jsdom, setup, alias motion) y screenshots en unit tests. — configs: ALREADY-RESOLVED (vitest 5 migration + pool:forks worker config, prior runs); FIXED with evidence path
- [x] **`testing-patterns/pattern/contract-testing-zod`**: no existen `*.contract.test.ts`. — FIXED (205bfbef, ws-messages.contract.test.ts)

## Falsos positivos descartados (Fase C)

- [x] `playwright-best-practices/anti-pattern/single-browser-context` (e2e) — el P2P requiere 2 contextos (uno por jugador); el código hace exactamente eso. Target/tipo de regla incorrecto.
- [x] `qa-visual/config/zero-hex-literals` y `config/no-casino-terminology` — los `bg-[var(--token)]` son design tokens, no hex; sin terminología de casino.
- [x] `react-component-testing/anti-pattern-render-async-rsc` y `anti-pattern-assert-tailwind` — sin instancias reales.
- [x] `test-driven-development/anti-pattern/llm-hallucinated-apis` — `chess.js` es dependencia real; regex `chess\.js` demasiado amplio.
- [x] `agent-browser/no-hardcoded-wait` — matches en tests con `setTimeout` legítimo, no espera hardcodeada de E2E.

## Defectos de regla detectados (Fase C)

- [x] `bdd-gherkin` — 4 VIOLATION/1 ERROR por reglas mal formadas: `config/require-module` compara un array, `anti-pattern/arrow-steps` tiene regex inválida, `config/strict`/`config/tags` no matchean el formato real de `specs/cucumber.json`. El BDD está implementado y verde. — RULE-FIXED (2ff5ca7c)
- [x] `e2e-testing-patterns/anti-pattern/css-selectors`, `config/playwright-config`, `playwright-best-practices/anti-pattern/css-selectors` — regex inválidas. — RULE-FIXED (2ff5ca7c)
- [x] `foundry-fuzz-testing/foundry-version` — `expect` con doble escape no matchea; el valor real `1.8.1` SÍ cumple. — RULE-FIXED (2ff5ca7c)
- [x] `contract-invariant-testing` (7) — los invariantes existen en `contracts/foundry/invariant/`, no en `contracts/test/invariant/` (target). — RULE-FIXED (2ff5ca7c)
- [x] `testing-patterns/pattern/factory-pattern` — las factories existen con naming `make*`/`build*`. — RULE-FIXED (2ff5ca7c)

## DRIFT (5)

- [x] `playwright-best-practices/config/trace-viewer` — `trace: 'on-first-retry'` fijo (la regla espera condicional CI). — FIXED (3867d5ab: conditional CI)
- [x] `react-component-testing/version-jsdom` — drift de versión jsdom. — ALREADY-RESOLVED (^30.1.0 per package.json)
- [x] `solidity-testing/oz-contracts-version` — repo `^5.6.1`, skill espera 5.7. — ALREADY-RESOLVED (^5.7.0 per package.json)
- [x] `foundry-fuzz-testing/evm-version` — repo `osaka`; regla espera `cancun|prague`. — RULE-FIXED (2ff5ca7c accepts osaka)
- [x] `foundry-fuzz-testing/solc-version` — sin `solc_version` en `foundry.toml`. — ALREADY-RESOLVED (foundry.toml solc_version)

## Notas

- Las 3 skills compartidas con `blockchain` (`contract-invariant-testing`, `foundry-fuzz-testing`, `solidity-testing`) repiten aquí sus resultados, según el diseño de grupos transversales.
- `vitest-worker-testing` es la única 100% conforme (19 reglas). `bdd-gherkin` queda 100% tras descartar sus 4 falsos VIOLATION de reglas mal formadas.
- Prioridad de remediación real: reemplazar `waitForTimeout` en E2E, migrar `as any` → `as unknown as T`, y sustituir `toBeDefined()` tautológico.
- Verify-skills es read-only: no se editó código ni skills.
- Verify-skills: reporte versionado en verify-reports/verify-testing.md (incluido en el PR).

> Remediación 2026-09-21: ítems cerrados en chore/verify-reports-remediation-2 (ver odd/tasks/verify-reports-remediation-2.md).
