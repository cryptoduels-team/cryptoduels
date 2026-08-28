# Verify-skills — Grupo testing (deep refresh 2026-08-26)

Reporte versionado de verify-skills (Fase 6 obligatoria). Fuente: 3 sub-agentes verify-skills (`--no-agents`) sobre las 13 skills del grupo `testing`, ejecutados tras la actualización. Las reglas se evalúan contra código real del repo. Read-only (no edita código ni skills).

> Veredictos por skill y contexto especial en las secciones finales. Verificación a 2026-08-26. Detecciones marcadas son el estado del repo en este run, no necesariamente regresiones de esta actualización.

## Tabla consolidada por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| bdd-gherkin | 5 | 1 | 0 | 0 | 0 | 83% | Violation! |
| solidity-testing | 4 | 0 | 2 | 1 | 1 | 78% | Parcial |
| vitest-worker-testing | 6 | 0 | 2 | 1 | 1 | 75% | Parcial |
| react-component-testing | 4 | 0 | 1 | 1 | 1 | 80% | Parcial |
| e2e-testing-patterns | 4 | 0 | 2 | 1 | 1 | 78% | Parcial |
| playwright-best-practices | 3 | 2 | 5 | 0 | 0 | 33% | Parcial |
| foundry-fuzz-testing | 4 | 0 | 13 | 2 | 0 | 22% | Parcial |
| contract-invariant-testing | 7 | 0 | 4 | 0 | 0 | 64% | Parcial |
| qa-visual | 3 | 1 | 4 | 0 | 1 | 38% | Parcial |
| expect-cli | 3 | 0 | 6 | 1 | 0 | 33% | Parcial (Pre-impl) |
| agent-browser | 1 | 0 | 3 | 0 | 0 | 25% | Pre-impl |
| test-driven-development | 4 | 3 | 1 | 0 | 0 | 57% | Violation! |
| testing-patterns | 5 | 4 | 2 | 1 | 0 | 56% | Violation! |

## VIOLATIONS (con evidencia exacta)

- [x] **bdd-gherkin — Arrow function en hook** (`specs/support/hooks.ts`, hook `@auth-siwe` `async () =>`): la skill documenta "NUNCA arrow functions en hooks/steps: pierden el `this` del World". Severidad: error. La hook particular puede no acceder a `this`, pero es anti-pattern documentado. → Pendiente de revisión/corrección.
- [x] **playwright-best-practices — `waitForTimeout()` en 8 lugares** (`apps/web/e2e/toast.spec.ts:62,64,66,99,101,103,110` x800ms; `apps/web/e2e/...` x1000ms; `apps/web/e2e-integration/03-two-player-match.integration.spec.ts:85` x2000ms): anti-pattern documentado. Severidad: error.
- [x] **playwright-best-practices — `failOnFlakyTests` ausente** (`apps/web/playwright.config.ts`): regla config no implementada. Severidad: warn.
- [x] **qa-visual — `@axe-core/playwright` no instalado/configurado** (`apps/web/package.json`, `apps/web/playwright.config.ts`): rule config/axe-core no aplicada. Severidad: warn.
- [x] **agent-browser — hardcoded waits >= 5000ms** (`apps/web/src/shared/lib/toast.test.ts:99` x6000ms; `apps/worker/src/concurrency/abort-signal-timeout.test.ts:28,90,149` x5000ms; `apps/worker/src/operator/nonce-queue.test.ts:69` x5000ms): anti-pattern no-hardcoded-wait.
- [x] **test-driven-development — `as any` masivo (90+ instancias)** (representativo: `apps/web/src/games/chess/useChessBot.test.ts:47,51`, `apps/worker/src/events/listener.property.test.ts` múltiples, `contracts/test/vrf-fulfillment.test.ts:50,51`, `contracts/test/security/initialize-guards.test.ts:51,103`): anti-pattern as-any-mocks. Severidad: error.
- [x] **test-driven-development — test name vago** (`apps/worker/src/ws/saga/create-duel-saga.test.ts:155` `it('S3.1 - clearDuel fails once then succeeds: retry works'`): anti-pattern vague-test-names.
- [x] **testing-patterns — `toBeDefined()` tautologías (160+ instancias)** (representativo: `apps/web/src/games/registry.test.ts:9,14`, `apps/worker/src/ws/commands/join-queue.test.ts:231,347,348,389,388,473,474`, `packages/shared/src/constants/tiers.test.ts:71`): anti-pattern toBeDefined-tautology.
- [x] **testing-patterns — `vitest` 4.1.10 != `^4.1.11`** (`apps/web/package.json: vitest "4.1.10"` sin `^`; `apps/worker/package.json: vitest "^4.1.10"` — ninguna satisface `^4.1.11`): la regla version del skill actualizado a `^4.1.11` genera drift frente a dependencias reales del repo.

> Nota de alcance: las VIOLATIONS de anti-pattern en tests (`as any`, `toBeDefined()`, `waitForTimeout`, hardcoded waits) son deuda pre-existente del árbol de tests, no regresiones introducidas por esta actualización de skills. El task plan/pan del repo no incluye su remediación en este run.

## NOT_IMPL notables (verificados contra código; sin falsos positivos confirmados)

- [ ] **solidity-testing** — estructura documentada `test/{security,fees,upgrade}.test.ts` no coincide con real (`contracts/test/` 16 archivos planos); patrón `loadFixture` + `networkHelpers` no es el patrón real (`network.create()`/`conn.viem.deployContract()` en fixtures personalizadas).
- [ ] **vitest-worker-testing** — `detectAsyncLeaks: true` documentado pero ausente de `apps/worker/vitest.config.ts`; `test.extend`/`mockThrow`/`vi.when()` no usados en tests (features Vitest 5 beta, forward-looking).
- [ ] **react-component-testing** — colocation `src/lobby/ui/GameCard.test.tsx` documentado; real es subcarpetas por dominio (duels/, design/, contracts/).
- [ ] **e2e-testing-patterns** — POM con `tests/e2e/pages/WalletPage.ts` documentado; real `apps/web/e2e/` monólitico sin PO classes; `testDir: './e2e'` no `tests/e2e/`.
- [ ] **playwright-best-practices** — `fixtures/web3.ts`, `playwright/.auth/` + gitignore, `failOnFlakyTests`, `engines.node` ausentes del repo real.
- [ ] **foundry-fuzz-testing** — múltiples tipos de reglas no aplicadas al stack real (ver quirk de targets abajo); `vm.deal`, `assumeNoRevert`, `expectAndMockCall`, `--fuzz-seed`, `cast events`, `expectDelegateCall` no usados.

## DRIFT relevantes

- [ ] **foundry-fuzz-testing / contract-invariant-testing — targets apuntan a `contracts/test/**/*.sol`** pero la estructura real de Foundry tests es `contracts/foundry/**/*.sol` (y Hardhat TS en `contracts/contracts/test/**/*.ts`). Convención de targets pre-existente (no introducida por este run, pero explicaría NImpl masivos). → Recomendado corregir targets en rules.yaml en un futuro clean-up.
- [ ] **foundry-fuzz-testing — `evm_version = "osaka"`** real vs regex `cancun|prague` del skill.
- [ ] **playwright-best-practices — `trace: 'on-first-retry'`** literal, no `process.env.CI ? ...`.
- [ ] **testing-patterns / vitest-worker-testing / react-component-testing — Vitest 4.1.10 en deps vs 4.1.11** (ver VIOLATION testing-patterns).

## Verificaciones OK (baseline de cumplimiento)

- [x] bdd-gherkin: 70+ step definitions por dominio, 10+ features Gherkin, BDDWorld con estado tipado, BDDScenario bridge, factories bdd-helpers.
- [x] vitest-worker-testing: `pool: 'forks'`, 700+ test files, ws-test-harness real, stryker.config.json con targets, fast-check property tests (nonce, siwe, bot, game-manager), ioredis-mock + testcontainers.
- [x] react-component-testing: jsdom environment, setup.ts con jest-dom, mock de motion.tsx completo, render-utils QueryClientProvider, 30+ test.tsx.
- [x] e2e-testing-patterns: playwright.config.ts con testDir, 13 spec + 10 e2e-integration, trace on-first-retry, projects chromium + iPhone14, locale es-ES.
- [x] contract-invariant-testing: 4 invariantes formales implementados (AccountingBalance, InDuelConsistency, FeeExactness, VRFIdempotency), handler pattern con targetContract, ghost variables, multi-actor, bound() correcto, depth=100, sin copyStorage/setArbitraryStorage.
- [x] foundry-fuzz-testing: `[fuzz]` runs=10000, bound() 9x, USDC 6 decimals 1e6, MockVRFCoordinator fulfillTwice/fulfill, vm.startPrank/stopPrank, targetContract.
- [x] playground de qa-visual: sin `h-screen`, sin `toHaveScreenshot.*fullPage`, cero hex literals (todo `var(--token)`), screenshot annotate documentado.
- [x] test-driven-development: fast-check ^4.9.0, @stryker-mutator/core ^10.0.0, vitest ^4.1.0 satisfecho, reducer-guards/reducer verify patterns, typed-mocks (Partial<>, as unknown as).

## Estado de la automatización

- [x] 13 skills del grupo testing evaluadas; 9 actualizadas, 4 al día.
- [x] Reporte versionado en `verify-reports/verify-testing.md` e incluido en el PR.
- [x] Ningún sub-agente verificador falló (reintento 0). Sin bloqueos.