# Verify-skills — Grupo testing (2026-11-10)

## Tabla consolidada

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| agent-browser | 2 | 1 | 2 | 0 | 0 | 40% | Parcial |
| bdd-gherkin | 9 | 0 | 1 | 0 | 0 | 90% | Completo |
| contract-invariant-testing | 14 | 1 | 4 | 0 | 0 | 77% | Completo |
| e2e-testing-patterns | 5 | 0 | 4 | 1 | 0 | 55% | Parcial |
| foundry-fuzz-testing | 16 | 0 | 6 | 1 | 1 | 70% | Parcial |
| playwright-best-practices | 7 | 1 | 0 | 1 | 0 | 88% | Parcial |
| qa-visual | 7 | 0 | 1 | 0 | 1 | 88% | Parcial |
| react-component-testing | 7 | 2 | 1 | 0 | 0 | 70% | Parcial |
| solidity-testing | 10 | 1 | 3 | 1 | 0 | 71% | Parcial |
| test-driven-development | 5 | 0 | 2 | 2 | 0 | 56% | Parcial |
| testing-patterns | 2 | 0 | 3 | 2 | 0 | 100% | Parcial |
| vitest-worker-testing | 11 | 0 | 2 | 1 | 0 | 85% | Parcial |
| writing-tests | 4 | 0 | 0 | 0 | 0 | 100% | Completo |

**Totales**: 90 OK | 6 Viol | 25 NImpl | 10 Drift | 2 Unk | 68% coverage

---

## NOT_IMPL — Lista completa

| Skill | ID | Regla | Razón |
|-------|-----|-------|-------|
| agent-browser | screenshot-in-tests | pattern | Solo aparece en comentario de TrustSection.test.tsx:7 |
| agent-browser | responsive-breakpoints | pattern | Solo mobile en AmountInput.test.tsx:166 (inputMode, no viewport) |
| bdd-gherkin | config/parallel | config | specs/cucumber.json no tiene parallel: 4 (documentado como nota) |
| contract-invariant-testing | vrf-mock-duplicate | pattern | No hay MockVRF ni fulfillTwice en foundry tests |
| contract-invariant-testing | expectemit-preserve-reverts | info | No se encuentra expectEmit en contracts/test/ |
| contract-invariant-testing | expectrevert-evm-errors | info | No se encuentra expectRevert con selector en foundry tests |
| contract-invariant-testing | echidna-version | config | No se encuentra echidna en workflows ni package.json |
| e2e-testing-patterns | pattern/semantic-locators | warn | No se encuentra getByRole en e2e/**/*.spec.ts |
| e2e-testing-patterns | config/trace-on-first-retry | info | Usa trace: 'retain-on-failure' (DECISION documentada) |
| foundry-fuzz-testing | vrf-late-callback-test | pattern | No late VRF callback scenario encontrado |
| foundry-fuzz-testing | vrf-double-callback-test | pattern | No doubleCallback/fulfillTwice encontrado |
| foundry-fuzz-testing | err-keyword | info | No err( usage en foundry tests |
| foundry-fuzz-testing | expect-and-mock-call | info | No expectAndMockCall en foundry tests |
| foundry-fuzz-testing | coverage-fuzz-seed | info | No --fuzz-seed en foundry.toml |
| foundry-fuzz-testing | storage-hooks-stable | info | No registerSloadHook en foundry tests |
| playwright-best-practices | (ninguno) | — | — |
| qa-visual | config/baselines-in-ci | pre-impl | No update-snapshots workflow en .github/workflows/ |
| react-component-testing | pattern-test-tags | info | No test.tags usage encontrado |
| solidity-testing | gas-budgets | config | hardhat.config no tiene sección de gas coverage |
| solidity-testing | coverage-target | config | hardhat.config no tiene coverage target config |
| solidity-testing | fixture-no-loadfixture-wrap | config | fixtures.ts usa loadFixture, no network.connect() |
| test-driven-development | pattern/reverify-red | workflow | Process habit, no artefacto verificable (nota rules.yaml) |
| testing-patterns | pattern/aaa-pattern | pattern | Patrón de comentario // Arrange/Act/Assert no usado |
| testing-patterns | pattern/fake-timers | pattern | No se usan fake timers en los tests del repo |
| testing-patterns | contract-testing-zod | pattern | Tipo *.contract.test.ts no existe en el repo |
| vitest-worker-testing | bigint-assertions | pattern | Tests usan BigInt() constructor, no literales 123n |
| writing-tests | (ninguno) | — | — |

**Nota estructural**: foundry-fuzz-testing — varias reglas usan `target: "contracts/test/**/*.sol"` pero los tests de Foundry están en `contracts/foundry/**/*.sol`. Esto afecta la precisión del coverage (6 reglas deberían ser OK).

---

## VIOLATION — Lista completa

| Skill | ID | Regla | Archivo:linea | Severidad | Detalle |
|-------|-----|-------|---------------|-----------|---------|
| agent-browser | no-hardcoded-wait | anti-pattern | apps/web/src/shared/lib/toast.test.ts:109 | error | setTimeout 6000ms — timeout > 1000ms hardcodeado |
| contract-invariant-testing | forge-reinit | anti-pattern | contracts/foundry.toml:7 | info | remappings = [...] presente — se requiere forge reinit tras forge-std upgrades |
| playwright-best-practices | anti-pattern/wait-for-timeout | anti-pattern | apps/web/e2e/cls-measurement.spec.ts:125, 131, 135 | error | await page.waitForTimeout(3000/2000/1000) |
| react-component-testing | anti-pattern-fire-event-change | anti-pattern | apps/web/src/wallet/ui/AmountInput.test.tsx:19 | info | Referencia documental, no uso activo |
| react-component-testing | anti-pattern-assert-tailwind | anti-pattern | 50+ archivos en apps/web/src/ | warn | toHaveClass() usado en 50+ tests para verificar clases Tailwind |
| solidity-testing | no-magic-indices | anti-pattern | contracts/test/duel-join.test.ts, intent-skill-games.test.ts, skill-freeze.test.ts | warn | Magic indices duel[6]/duel[7] |

---

## DRIFT — Lista completa

| Skill | ID | Actual | Esperado | Detalle |
|-------|-----|--------|----------|---------|
| e2e-testing-patterns | version | @playwright/test: ^1.64.1 | ^1.65.0 | 7 breaking changes no adoptados (inert, RFC 6265, aria snapshots) |
| foundry-fuzz-testing | fuzz-runs-minimum | runs = 500 | ≥ 1000 | El perfil default.fuzz tiene 500, no 1000 |
| playwright-best-practices | version | @playwright/test: ^1.64.1 | ^1.65.0 | (duplicado de e2e-testing-patterns) |
| react-component-testing | version-jsdom | jsdom: ^30.1.3 | ^31.0.0 | jsdom 31 tiene breaking changes (async parsing, @napi-rs/canvas) |
| solidity-testing | foundry-evm-version | evm_version: "prague" | "osaka" | (Nota: osaka no es soportado en solc 0.8.38, ver ADR-0028) |
| test-driven-development | version/vitest | vitest: ^5.0.5 | ^5.1.0 | |
| test-driven-development | version/biome | @biomejs/biome: ^2.5.14 | ^2.6.6 | 59 reglas nursery→stable |
| testing-patterns | version/playwright | playwright: 1.65 | ^1.63.0 | (la regla puede estar desactualizada) |
| testing-patterns | fast-check | fast-check: ^4.10.2 | ^4.10.1 | (semver compatible) |
| vitest-worker-testing | vitest-dep-version | vitest: ^5.0.5 | ^5.0.1 | (el repo usa ^5.0.5, la regla espera ^5.0.1 — ambos son >= 5.0.1) |

---

## Estado por skill

| Skill | ¿Al día? | Comentarios |
|-------|----------|-------------|
| agent-browser | No | 1 Violation (hardcoded wait), 2 NImpl (screenshot tests, responsive breakpoints) |
| bdd-gherkin | Sí | 9/10 OK, 1 NImpl (parallel config, documented as note) |
| contract-invariant-testing | No | 14/20 OK, 1 info Viol (forge-reinit), 4 NImpl (VRF, expectEmit, Echidna) |
| e2e-testing-patterns | No | 5/10 OK, 4 NImpl (locators, trace config), 1 Drift (Playwright ^1.64.1 → ^1.65.0) |
| foundry-fuzz-testing | No | 16/23 OK, 6 NImpl (VRF callbacks, storage hooks), 1 Drift (fuzz runs 500 vs 1000), 1 Unk (assert macros), scope issue noted (foundry tests in foundry/ not test/) |
| playwright-best-practices | No | 7/8 OK, 1 error Viol (waitForTimeout in cls-measurement.spec.ts), 1 Drift (Playwright version) |
| qa-visual | No | 7/8 OK, 1 NImpl (baselines in CI), 1 Unk (screenshot annotate) |
| react-component-testing | No | 7/10 OK, 2 Viol (fireEvent.change comment-only, 50+ toHaveClass warn), 1 NImpl (test tags), 1 Drift (jsdom 30→31) |
| solidity-testing | No | 10/15 OK, 1 warn Viol (magic indices), 3 NImpl (gas budgets, coverage, fixture), 1 Drift (EVM version — osaka not supported per ADR-0028) |
| test-driven-development | No | 5/9 OK, 2 NImpl (reverify-red is workflow habit), 2 Drift (vitest 5.0.5→5.1, biome 2.5.14→2.6.6) |
| testing-patterns | No | 2/7 OK, 3 NImpl (AAA pattern, fake timers, contract testing), 2 Drift (playwright, fast-check — both minor/compatible) |
| vitest-worker-testing | No | 11/14 OK, 2 NImpl (bigint, describe-concurrent), 1 Drift (vitest 5.0.5 vs 5.0.1 — both ≥ 5.0.1) |
| writing-tests | Sí | 4/4 OK, 0 NImpl, 0 Drift |

---

## Acciones requeridas (prioridad)

### 🔴 Alto (violaciones error)
1. **agent-browser/no-hardcoded-wait**: toast.test.ts:109 — setTimeout 6000ms → usar vi.waitFor o expect polling
2. **playwright-best-practices/wait-for-timeout**: cls-measurement.spec.ts:125, 131, 135 — waitForTimeout → usar locator.waitFor o expect polling

### 🟡 Medio (drift con impacto)
3. **Playwright ^1.64.1 → ^1.65.0**: 7 breaking changes (inert blocks clicks, RFC 6265 cookies, aria snapshots no renderizado) — actualizar package.json + fixtures

### 🟢 Bajo (advisory / info)
4. **jsdom 30→31**: async parsing, @napi-rs/canvas peer dep — documentar migración en skill
5. **magic indices** (solidity-testing warn): duel[7] → usar destructuring o named fields
6. **toHaveClass()** (react-component-testing warn): 50+ tests — documentar anti-pattern en skill