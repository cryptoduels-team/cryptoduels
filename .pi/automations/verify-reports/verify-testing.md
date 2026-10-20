# Verify-skills — Grupo testing (2026-10-20)

## Reporte consolidado (porcion 1/2 + 2/2)

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| agent-browser | 4 | 0 | 2 | 0 | 0 | 67% | Parcial |
| bdd-gherkin | 6 | 0 | 1 | 1 | 0 | 86% | Completo |
| e2e-testing-patterns | 5 | 2 | 2 | 1 | 0 | 56% | **Violation!** |
| playwright-best-practices | 6 | 2 | 0 | 1 | 0 | 75% | **Violation!** |
| qa-visual | 4 | 0 | 1 | 0 | 0 | 80% | Completo |
| vitest-worker-testing | 6 | 0 | 2 | 0 | 0 | 75% | Completo |
| contract-invariant-testing | 10 | 0 | 3 | 2 | 2 | 71% | Parcial |
| foundry-fuzz-testing | 4 | 0 | 6 | 3 | 9 | 25% | Pre-impl |
| react-component-testing | 9 | 2 | 1 | 0 | 0 | 75% | **Violation!** |
| solidity-testing | 6 | 1 | 4 | 0 | 0 | 60% | **Violation!** |
| test-driven-development | 6 | 1 | 0 | 0 | 0 | 86% | Completo |
| testing-patterns | 3 | 0 | 2 | 0 | 0 | 60% | Parcial |

## 🔴 Violations (severity error — deben resolverse)

| Skill | Regla | Archivo | Línea | Severidad |
|-------|-------|---------|-------|-----------|
| e2e-testing-patterns | anti-pattern/wait-for-timeout | `apps/web/e2e/cls-measurement.spec.ts` | 125,131,135 | error |
| playwright-best-practices | anti-pattern/wait-for-timeout | `apps/web/e2e/cls-measurement.spec.ts` | 125,131,135 | error |
| react-component-testing | anti-pattern-single-queryclient | `apps/web/src/ws/WebSocketProvider.test.tsx` | 62 | error |
| react-component-testing | anti-pattern-single-queryclient | `apps/web/src/ws/WebSocketProvider.handle-message.test.tsx` | 72 | error |
| react-component-testing | anti-pattern-assert-tailwind | 60+ test files | var. | info |
| solidity-testing | no-magic-indices | `contracts/test/duel-join.test.ts` | 149,155,590 | warn |
| test-driven-development | anti-pattern-as-any-mocks | 15+ worker test files | var. | error |

## 📋 Drifts

| Skill | Regla | Expect | Instalado |
|-------|-------|--------|-----------|
| bdd-gherkin | version/cucumber | `@cucumber/cucumber@^13.3.0` | `^13.2.1` (root package.json) |
| e2e-testing-patterns | version | `@playwright/test@^1.64.0` | `^1.63.0` (apps/web/package.json) |
| playwright-best-practices | version | `@playwright/test@^1.64.0` | `^1.63.0` (apps/web/package.json) |

## ✅ Checks OK

- **bdd-gherkin**: 86% coverage, pattern world-type correcto, BDDWorld usada correctamente, sin anti-patrones pending/arrow steps
- **qa-visual**: 80% coverage, toHaveScreenshot configurado, animations disabled, reduced motion, zero hex literals, axe-core presente
- **vitest-worker-testing**: 75% coverage, pool:forks, detectAsyncLeaks, fake timers cleanup, bigint assertions, viem mocks, stryker version OK
- **contract-invariant-testing**: 10 invariant tests verificados (accountingBalance, inDuelConsistency, feeExactness, vrfIdempotency), handler pattern correcto, corpus dir config, depth=100
- **test-driven-development**: 86% coverage, fast-check y stryker versions OK, typed mocks pattern, no vague test names
- **testing-patterns**: AAA pattern pre-impl, factory pattern verificado, fake timers 100+ instancias, contract-testing-zod 15+ instancias

## 📝 NOT_IMPL destacados

| Skill | Regla | Evidencia |
|-------|-------|-----------|
| agent-browser | screenshot-in-tests | No hay tests .test.ts con visual regression |
| agent-browser | responsive-breakpoints | Solo toast.test.ts y TrustSection.test.tsx sin viewport |
| e2e-testing-patterns | anti-pattern/wallet-real-funds-ci | Solo fixtures/web3.ts con seed determinístico |
| foundry-fuzz-testing | fuzz-bound-pattern | No se encontró bound() en foundry/fuzz tests |
| foundry-fuzz-testing | last-frame-gas | Hardhat 3.20.0 lastFrameGas no documentado en tests (nuevo cheatcode) |
| solidity-testing | gas-budgets | Hardhat config sin gas-stats (delegado a Foundry forge coverage) |
| testing-patterns | pattern/aaa-pattern | No se encontró // Arrange // Act // Assert en .test.ts files |

## 🔍 Veredicto

**7 skills con violation/drift** que requieren atencion:
- `waitForTimeout` en cls-measurement.spec.ts → reemplazar por assertions semanticas (playwright locator timeouts)
- `QueryClient` a nivel de modulo en WebSocketProvider tests → mover a dentro de cada test
- `as any` en 15+ worker tests → usar `as unknown as` o typed mocks
- Drift de Playwright 1.63→1.64 y Cucumber 13.2.1→13.3.0 → actualizar en package.json

**2 skills pre-impl** (encuentran poco codigo):
- `foundry-fuzz-testing` (25% coverage) — el repo usa foundry/fuzz/ y foundry/invariant/ fuera del target contracts/test/
- `contract-invariant-testing` (71% coverage) — los invariant tests estan en foundry/invariant/ fuera del target contracts/test/

Esto es esperado: las rules.yaml apuntan a `contracts/test/**` pero las pruebas foundry viven en `contracts/foundry/**`.