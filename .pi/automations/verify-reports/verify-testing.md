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

- [ ] `e2e-testing-patterns/anti-pattern/wait-for-timeout` (error) — 8 usos de `waitForTimeout()`: `apps/web/e2e/toast.spec.ts:62,64,66,99,101,103,110`, `apps/web/e2e-integration/03-two-player-match.integration.spec.ts:85`.
- [ ] `playwright-best-practices/anti-pattern/wait-for-timeout` (error) — mismas 8 instancias (cross-skill).
- [ ] `playwright-best-practices/config/fail-on-flaky-tests` (warn) — `apps/web/playwright.config.ts:9` fija `failOnFlakyTests: true` en vez de `!!process.env.CI`.
- [ ] `qa-visual/config/animations-disabled` (warn) — sin `animations: 'disabled'` en specs (requisito de determinismo para `toHaveScreenshot`).
- [ ] `react-component-testing/anti-pattern-fire-event` (warn) — 11 `fireEvent.change`: `apps/web/src/shared/ui/input.test.tsx:36`, `wallet/ui/RnsAddressInput.test.tsx:21,29,38`, `wallet/ui/AmountInput.test.tsx:63,73,83,93,103,158,170`.
- [ ] `react-component-testing/anti-pattern-single-queryclient` (error) — 10 `new QueryClient` inline en tests (WebSocketProvider, hydration-state, query-boundary, useBalanceInvalidation). *Divergencia entre runs*: el reporte frontend lo descartó como FP (create-per-test vía `makeQueryClient()`); verificar antes de priorizar.
- [ ] `solidity-testing/no-magic-indices` (warn) — `contracts/test/vault-vrf-gas-formula.test.ts:368` usa `duel[7]`.
- [ ] `test-driven-development/anti-pattern/as-any-mocks` (error) — 100+ `as any` en mocks (`apps/worker/tests/bdd-session-manager.test.ts`, `contracts/test/vrf-fulfillment.test.ts`, `apps/web/src/ws/hooks/useWebSocket.test.ts`, …).
- [ ] `testing-patterns/anti-pattern/toBeDefined-tautology` (error) — 100+ `toBeDefined()` tautológicos (`useDuelResultVerification.test.ts`, `create-duel-saga.test.ts`, `bdd-testable-duel-state.test.ts`, …).

## NOT_IMPL — Gaps reales (agrupados)

- [ ] **`foundry-fuzz-testing` (21)**: VRF late/double callback, `vm.deal`, `vm.expectRevert`, `expectEmit`, `ffi`, `assumeNoRevert`, `err`, `storage hooks`, `cast events`, seeds deterministas, foundryup pin en CI. Pre-impl.
- [ ] **`contract-invariant-testing` (8)**: corpus dir, `fulfillTwice`, `isolate`, pins CI.
- [ ] **`expect-cli` (7)**: expect-cli no instalado, sin `.expect/flows/` ni CI. Pre-impl.
- [ ] **`solidity-testing` (8)**: sin `gas-stats`, `networkHelpers`, `seed` en fuzz, mock-vrf, reentrancy-attacker, coverage target.
- [ ] **`playwright-best-practices` (4)**: sin `**/fixtures/web3.ts`, sin `playwright/.auth/`, sin `engines` en root package.json.
- [ ] **`e2e-testing-patterns` (3)**: sin Page Object Model, sin `serviceWorkers: 'block'`, sin `route.continue`.
- [ ] **`qa-visual` (3)**: sin `toHaveScreenshot` configurado, sin baselines en CI, sin axe-core en el flujo visual.
- [ ] **`react-component-testing` (4)** y **`agent-browser` (1)**: configs de test (pool:forks, jsdom, setup, alias motion) y screenshots en unit tests.
- [ ] **`testing-patterns/pattern/contract-testing-zod`**: no existen `*.contract.test.ts`.

## Falsos positivos descartados (Fase C)

- [x] `playwright-best-practices/anti-pattern/single-browser-context` (e2e) — el P2P requiere 2 contextos (uno por jugador); el código hace exactamente eso. Target/tipo de regla incorrecto.
- [x] `qa-visual/config/zero-hex-literals` y `config/no-casino-terminology` — los `bg-[var(--token)]` son design tokens, no hex; sin terminología de casino.
- [x] `react-component-testing/anti-pattern-render-async-rsc` y `anti-pattern-assert-tailwind` — sin instancias reales.
- [x] `test-driven-development/anti-pattern/llm-hallucinated-apis` — `chess.js` es dependencia real; regex `chess\.js` demasiado amplio.
- [x] `agent-browser/no-hardcoded-wait` — matches en tests con `setTimeout` legítimo, no espera hardcodeada de E2E.

## Defectos de regla detectados (Fase C)

- [ ] `bdd-gherkin` — 4 VIOLATION/1 ERROR por reglas mal formadas: `config/require-module` compara un array, `anti-pattern/arrow-steps` tiene regex inválida, `config/strict`/`config/tags` no matchean el formato real de `specs/cucumber.json`. El BDD está implementado y verde.
- [ ] `e2e-testing-patterns/anti-pattern/css-selectors`, `config/playwright-config`, `playwright-best-practices/anti-pattern/css-selectors` — regex inválidas.
- [ ] `foundry-fuzz-testing/foundry-version` — `expect` con doble escape no matchea; el valor real `1.8.1` SÍ cumple.
- [ ] `contract-invariant-testing` (7) — los invariantes existen en `contracts/foundry/invariant/`, no en `contracts/test/invariant/` (target).
- [ ] `testing-patterns/pattern/factory-pattern` — las factories existen con naming `make*`/`build*`.

## DRIFT (5)

- [ ] `playwright-best-practices/config/trace-viewer` — `trace: 'on-first-retry'` fijo (la regla espera condicional CI).
- [ ] `react-component-testing/version-jsdom` — drift de versión jsdom.
- [ ] `solidity-testing/oz-contracts-version` — repo `^5.6.1`, skill espera 5.7.
- [ ] `foundry-fuzz-testing/evm-version` — repo `osaka`; regla espera `cancun|prague`.
- [ ] `foundry-fuzz-testing/solc-version` — sin `solc_version` en `foundry.toml`.

## Notas

- Las 3 skills compartidas con `blockchain` (`contract-invariant-testing`, `foundry-fuzz-testing`, `solidity-testing`) repiten aquí sus resultados, según el diseño de grupos transversales.
- `vitest-worker-testing` es la única 100% conforme (19 reglas). `bdd-gherkin` queda 100% tras descartar sus 4 falsos VIOLATION de reglas mal formadas.
- Prioridad de remediación real: reemplazar `waitForTimeout` en E2E, migrar `as any` → `as unknown as T`, y sustituir `toBeDefined()` tautológico.
- Verify-skills es read-only: no se editó código ni skills.
- Verify-skills: reporte versionado en verify-reports/verify-testing.md (incluido en el PR).
