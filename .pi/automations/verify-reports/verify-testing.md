# Verify-skills — Grupo testing (2026-10-13)

Run automatización `[A] Skills — testing` (deep refresh). 12 skills verificadas en 2 porciones `--no-agents` (verificador A: agent-browser…playwright-best-practices; verificador B: qa-visual…vitest-worker-testing). Falsos positivos descartados contra codigo real. Este reporte es read-only: no se edito codigo.

## Tabla consolidada

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| agent-browser | 5 | 0 | 0 | 0 | 0 | 100% | Completo |
| bdd-gherkin | 8 | 3* | 1 | 0 | 0 | 62% | Parcial |
| contract-invariant-testing | 15 | 0 | 5 | 0 | 0 | 71% | Parcial |
| e2e-testing-patterns | 10 | 0 | 0 | 1 | 0 | 91% | Completo |
| foundry-fuzz-testing | 12 | 0 | 15 | 0 | 0 | 44% | Parcial (pre-implementacion) |
| playwright-best-practices | 11 | 0 | 0 | 0 | 0 | 100% | Completo |
| qa-visual | 7 | 0 | 1 | 0 | 0 | 88% | Parcial |
| react-component-testing | 12 | 0 | 1 | 2* | 1 | 80% | Parcial |
| solidity-testing | 8 | 0** | 1 | 0 | 0 | 89% | Parcial |
| test-driven-development | 3 | 1 | 2 | 0 | 0 | 60% | Parcial |
| testing-patterns | 5 | 0** | 2 | 0 | 0 | 71% | Parcial |
| vitest-worker-testing | 13 | 0 | 0 | 0 | 0 | 100% | Completo |

\* Ajustado por correlacion: las "violaciones" de bdd-gherkin resultaron ser drift de version de package pin (ver Drift), no contradiccion de codigo.
\** VIOLATION marcada por el verificador B y DESCARTADA como falso positivo con evidencia (ver abajo).

## VIOLATIONS reales (con evidencia archivo:linea)

- [ ] `test-driven-development/as-any-mocks` — severidad error: `apps/worker/src/logger-env.test.ts:45` (`(mockBaseLogger) as any`); `apps/worker/src/logger.test.ts:72` (`(cyclic as any).self`); `apps/worker/src/ws/handlers.test.ts:430,619,734,752,763,787` (`(_loggerMod as any).__wideEventInstance`); `apps/worker/src/ws/saga/create-duel-saga.test.ts:88,396,414,429,434,446,483` (`(_sagaLoggerMod as any).__sagaWideEvent`). — Deuda preexistente del worker, no introducida por este run; fix sugerido: tipar los mock modules.

## Falsos positivos descartados

- [x] `solidity-testing/loadfixture-pattern` — cero matches reales de `beforeEach.*deploy` en `contracts/test/**/*.ts`; el repo usa `network.create()`/deploy fixtures de hardhat-deploy.
- [x] `testing-patterns/test-file-400-lines` — el regex coincide con texto descriptivo en espanol, no con codigo.
- [x] `qa-visual/zero-hex-literals` — matches `bg-[var(--...)` (tokens CSS), cero hex literals reales.
- [x] `qa-visual/no-casino-terminology` — unico match `label: 'beta'` en DataTable.test.ts:132, cero bet/gamble/wager reales.
- [x] `react-component-testing/version-*` y demas "drift" listados por B — resultado match ✅ tras comprobacion semver.
- [x] `bdd-gherkin/version/tsx` — `^4.23.13` satisface `^4.23.9`; no es drift real.

## DRIFT version (skill latest vs pin repo) — bump de pin es decision del director

- [ ] `e2e-testing-patterns` + `playwright-best-practices` + `qa-visual`: skill documenta Playwright 1.64.0 (2026-10-07); repo pin `apps/web/package.json: "@playwright/test": "^1.63.0"`. Accion sugerida: `pnpm add -D @playwright/test@^1.64.0 -w apps/web` + regen lockfile via package manager + correr `test:e2e`.
- [ ] `bdd-gherkin`: skill documenta Cucumber 13.3.0 (2026-10-05); repo pin `@cucumber/cucumber: "^13.2.1"`. Accion sugerida: bump a ^13.3.0 (0 usos de `willBeRetried` en specs/ — deprecacion no bloquea).
- [ ] `vitest-worker-testing` + `react-component-testing` + `testing-patterns` + `test-driven-development`: skills citan Vitest 5.0.4; repo pin `vitest: "^5.0.1"` (caret resuelve 5.0.4 en reinstall — verificar lockfile con `pnpm why vitest`).
- [ ] `solidity-testing` + `contract-invariant-testing`: skills citan Hardhat 3.19.0 / Foundry v1.8.5 / forge-std v1.17.0; repo pins `hardhat ^3.17.0`, CI pin foundry v1.8.3 (ahora documentado v1.8.5), `forge-std bf647bd6`. Nota: Amsterdam (EIP-8037) solo afecta si se activa el hardfork en config de test; Ronin no afectado.

## NOT_IMPL (pre-implementacion, con evidencia)

- [ ] `qa-visual/baselines-in-ci` — ningun workflow en `.github/workflows/` ejecuta visual regression con baselines/`update-snapshots`.
- [ ] `react-component-testing/test-tags` — cero usos de `test.tag(s)` en `apps/web/src/**/*.test.{ts,tsx}`.
- [ ] `solidity-testing/invariant-helper` — helper real es `assertAccountingInvariant()` (`contracts/test/helpers/assertions.ts:27`); patron `checkInvariant*` no adoptado.
- [ ] `test-driven-development/reverify-red` — cero verificaciones explicitas de fase RED en tests.
- [ ] `testing-patterns/aaa-pattern` — cero comentarios `// Arrange|Act|Assert` en tests.
- [ ] `testing-patterns/contract-testing-zod` — cero archivos `*.contract.test.ts`.
- [ ] `testing-patterns/factory-pattern` — no existe `**/*factories*/` con convencion `makeEntity()`.
- [ ] `vitest-worker-testing/no-console-test` — `noConsole` no esta configurado en `biome.json` (regla documentada, no implementada).
- [ ] `foundry-fuzz-testing` (15 reglas) + `contract-invariant-testing` (5): patrones Foundry 1.8+ aun no adoptados (bound(), assert macros, expectAndMockCall, expectDelegateCall, storage hooks, ffi typed outputs, fuzz-seed en coverage, VRF late/double-callback tests, expectEmit preserve-revert, expectRevert selector). `contracts/foundry/fuzz/` solo contiene `SettleDuelGuards.t.sol`. No es error: la skill pre-documenta capacidades disponibles.
- [ ] `bdd-gherkin/config/parallel` — `specs/cucumber.json` sin campo `parallel` (NOT_IMPL explcito en la regla).

## Estado general

- [x] Skills con coverage 100%: agent-browser, playwright-best-practices, vitest-worker-testing.
- [x] `pnpm run validate:skills`: OK (tras asignar `agent-harness-construction`→tooling y `latency-critical-systems`→backend en groups.yaml, deuda huerfana de #1462).
- [x] `skill-sync --check`: AGENTS.md in sync.
- [ ] 1 violation real pendiente de fix en codigo (as-any mocks worker) — registrada como deuda, fuera del alcance de este PR (doc-only).
