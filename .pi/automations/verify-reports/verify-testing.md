# Verify-skills — Grupo testing (2026-10-06)

> **Resolución 2026-09-30:** ver docs/verify-resolution-2026-09-30.md — items resueltos marcados [x]; los pendientes quedan deferred con referencia.
> **Nota 2026-10-06:** la skill `expect-cli` fue desinstalada del proyecto (enterprise-review v3.2.0); su fila en este reporte corresponde a esta corrida, previa al merge de la desinstalación, y queda como registro histórico.
- [x] Run completado: 13 skills del grupo `testing` verificadas con verify-skills inline (--no-agents), 3 sub-agentes read-only.
- [x] La fecha de este run es la declarada en el H1. Este reporte SOBRESCRIBE el anterior en cada run.

## Resumen consolidado

Columnas: **OK** = reglas cumplidas · **Viol** = anti-patrones presentes en código · **NImpl** = patrones/config documentados no implementados aún · **Drift** = config que difiere de la regla · **Unk** = no verificable (QUEDA FUERA de la fórmula de coverage) · **Coverage** = OK / (OK + Viol + NImpl + Drift), redondeado · **Estado** = veredicto por skill.

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| agent-browser | 2 | 0 | 2 | 0 | 1 | 50% | Parcial |
| bdd-gherkin | 11 | 0 | 1 | 0 | 0 | 92% | Completo |
| contract-invariant-testing | 15 | 0 | 5 | 0 | 0 | 75% | Parcial |
| e2e-testing-patterns | 11 | 0 | 0 | 1 | 0 | 92% | Completo |
| expect-cli | 2 | 0 | 6 | 0 | 1 | 25% | Pre-impl |
| foundry-fuzz-testing | 18 | 0 | 8 | 0 | 0 | 69% | Parcial |
| playwright-best-practices | 9 | 0 | 0 | 1 | 0 | 90% | Completo |
| qa-visual | 8 | 0 | 2 | 0 | 0 | 80% | Completo |
| react-component-testing | 19 | 2 | 1 | 0 | 0 | 86% | Violation! |
| solidity-testing | 13 | 0 | 4 | 0 | 0 | 76% | Completo |
| test-driven-development | 8 | 0 | 1 | 0 | 0 | 89% | Completo |
| testing-patterns | 10 | 0 | 1 | 0 | 0 | 91% | Completo |
| vitest-worker-testing | 14 | 2 | 2 | 1 | 0 | 74% | Violation! |
| **Totales** | **140** | **4** | **33** | **3** | **2** | — | **182 reglas** |

**182 reglas evaluadas** (incluye las 2 Unk; suma de las filas por skill) — 0 violaciones bloqueantes nuevas introducidas por este PR; las violaciones listadas son pre-existentes en el código (no en skills) y se documentan como deuda de verificación.

### Metodología y reproducibilidad

- Este resumen NO es salida directa de una sola ejecución del verificador: los conteos provienen de la verificación manual regla-a-regla realizada por 3 sub-agentes read-only (uno por porción de skills), que verificaron cada regla contra el código real con grep/lectura y descartaron falsos positivos (ver "Falsos positivos descartados").
- Para reproducir: ejecutar `verify-skills --no-agents --group testing` (skill: `.pi/skills/verify-skills/SKILL.md`) y comparar por skill.
- Las filas de Coverage usan UNICAMENTE la fórmula de la leyenda: `round(100 × OK / (OK + Viol + NImpl + Drift))` (redondeo al entero más cercano, Unk excluido); la fila **Totales** es la suma columna a columna de las filas por skill (182 = 140+4+33+3+2, incluidas las 2 Unk); su celda de Coverage es `—` (no vacía) porque la fórmula no se agrega entre skills, y su última celda no es un Estado sino la etiqueta del total (`182 reglas`).
- La columna **Estado** sigue los umbrales de verify-skills (0-25% `Pre-impl`, 26-75% `Parcial`, 76-100% `Completo`; ≥1 Violation fuerza `Violation!` — ver `.pi/skills/verify-skills/SKILL.md`, sección "Coverage y Estado"); este reporte la calcula a partir de coverage/Viol por skill, no la inventa.

## VIOLATION (evidencia exacta)

> Nota de alcance: todos los items de esta sección son deuda de CÓDIGO de producción/tests, fuera del alcance skills-layer. No son defectos del contenido de las skills ni de este PR: se documentan aquí como seguimiento verificado (con evidencia archivo:línea) y su remediación pertenece a issues de código, no a este PR.

### react-component-testing

- [ ] `anti-pattern-single-queryclient` (severity: error) — `apps/web/src/ws/WebSocketProvider.test.tsx:62` y `apps/web/src/ws/WebSocketProvider.handle-message.test.tsx:72` crean `new QueryClient` a nivel de módulo compartido entre tests en lugar de por-test. Deuda de tests, no relacionada con este PR de skills.
- [ ] `anti-pattern-assert-tailwind` (severity: info) — 60+ test files usan `toHaveClass` para aserciones visuales secundarias (p. ej. `apps/web/src/shared/ui/button.test.tsx:41`). Aserciones primarias sí usan `getByRole`. Violación blanda, no bloqueante.

### vitest-worker-testing

- [ ] `viem-mock-factory` (severity: error) — `apps/worker/src/auth/siwe.test.ts:38-43` y `apps/worker/src/auth/siwe.property.test.ts:33-34` usan `vi.mock('viem', ...)` directo en vez de factories (`createMockPublicClient`/`createMockWalletClient` usados correctamente en `creator-vrf-lock.test.ts:48,55`).
- [ ] `fake-timers-cleanup` (severity: error) — 9 archivos con `vi.useFakeTimers()` sin `vi.useRealTimers()` correspondiente (16 activaciones): `apps/worker/src/games/pong/resolver-resilience.test.ts:86,223,327,358`, `apps/worker/src/games/pong/pong-resolver-tiebreak-randomness.test.ts:80`, `apps/worker/src/chess/clock-ticker.test.ts:32`, `apps/worker/src/chess/game-manager.test.ts:40`, `apps/worker/src/chess/resolver.test.ts:72`, `apps/worker/src/chess/game-manager.branches.test.ts:34`, `apps/worker/src/chess/orphan-handler.test.ts:48`, `apps/worker/src/chess/game-resolution.test.ts:48`, `apps/worker/src/chess/game-manager-clock-validation.test.ts:53,85,117,162,189`.

## NOT_IMPL (verificados contra código real, falsos positivos descartados)

- [ ] agent-browser/screenshot-in-tests — no `toHaveScreenshot`/`screenshot` en `apps/web/**/*.test.{ts,tsx}` (los `.spec.ts` e2e quedan fuera del scope del patrón).
- [ ] agent-browser/responsive-breakpoints — no cobertura de viewports en tests unitarios web.
- [ ] bdd-gherkin/config/parallel — `specs/cucumber.json` sin campo `parallel` (documentado en la nota de la regla).
- [ ] contract-invariant-testing/expectemit-preserve-reverts — sin `expectEmit` en `contracts/test/**/*.sol` (tests en `.test.ts`; invariantes viven en `contracts/foundry/invariant/`).
- [ ] contract-invariant-testing/expectrevert-evm-errors — ídem.
- [ ] contract-invariant-testing/slither-version — sin referencia a Slither >= 0.11.6 en `.github/workflows/*.yml` (pre-impl).
- [ ] contract-invariant-testing/echidna-version — sin referencia a Echidna >= 2.3.3 en CI (pre-impl).
- [ ] expect-cli: 6 reglas pre-impl (versión, `--ci`, `EXPECT_BASE_URL`, `-y`, token cap, `no-cookies`) — herramienta no instalada aún en el repo.
- [ ] foundry-fuzz-testing: 8 reglas — `vrf-late-callback-test` (sin patrón lateCallback en `contracts/foundry/**/*.sol`), `err-keyword` (base pre-0.8.35), `expect-and-mock-call` (forge-std 1.16+ no adoptado), `coverage-fuzz-seed`, `cast-events`, `expect-delegate-call` (UUPS tests usan `vm.expectRevert`, ver `ProxiableUUID.t.sol:57`), `ffi-typed-outputs` (FFI tests excluidos vía `skip` en `foundry.toml:18`), `storage-hooks-stable` (feature nightly).
- [ ] qa-visual/captureBeyondViewport — el contenido vive en `.pi/skills/qa-visual/references/track-b-automated-visual-regression-play.md:418`, fuera del target `**/references/*.md` evaluado por la regla; posible target de regla a corregir en un PR futuro.
- [ ] qa-visual/axe-core — `@axe-core/playwright` presente en package.json pero no cableado en `playwright.config.ts`.
- [ ] react-component-testing/test-tags — tags de Vitest 5 no adoptados (pre-impl según nota).
- [ ] solidity-testing: 4 reglas — `reentrancy-attacker` (`contracts/test/**/ReentrancyAttacker.sol` no existe), `gas-budgets` y `coverage-target` (sin config en `hardhat.config.ts`; coverage vive en scripts de package.json), `invariant-helper` (sin `contracts/test/**/assertions.ts`).
- [ ] test-driven-development/reverify-red — sin patrón explícito de fase roja TDD en tests.
- [ ] testing-patterns/contract-testing-zod — sin archivos `*.contract.test.ts` en el repo.
- [ ] vitest-worker-testing/biome-no-unused — `biome.json:15-16` usa `"warn"` (no `"error"`); adopción documentada como "no yet enforced" en la nota de la regla.

## DRIFT (decisiones documentadas, no bloqueantes)

- [ ] e2e-testing-patterns/trace-on-first-retry — regla espera `on-first-retry`, repo usa `retain-on-failure` (`apps/web/playwright.config.ts:48`). La propia regla lo registra: "DECISION — repo uses retain-on-failure". Severity: warn.
- [ ] playwright-best-practices/config/trace-viewer — mismo drift, misma decisión documentada. Severity: warn.
- [ ] vitest-worker-testing/biome-no-unused — severidad `warn` vs `error` esperada (ver NOT_IMPL).

## Falsos positivos descartados

- [x] react-component-testing/anti-pattern-fire-event: `fireEvent.change` en `AmountInput.test.tsx:19` está dentro de un comentario JSDoc; el test real usa `userEvent.setup()` (línea 206).
- [x] qa-visual/no-casino-terminology: todos los hits (`bet/gamble/wager`) están en archivos de test (`.test.ts`) o documentación de tipos; cero hits en UI productiva `.tsx`.
- [x] test-driven-development/as-any-mocks: los 6 hits (`handlers.test.ts:430,619,734,752,763,787`, `logger.test.ts:72`, `matchmaking-stress.test.ts:143`) son acceso a utilidades internas de test (`__resetWideEvent`, `__wideEventInstance`) e inspección de mocks, no mocks de interfaces de producción.

## Notas del run

- [x] `node .pi/skills/skill-sync/assets/sync.mjs` → "AGENTS.md is in sync" (126/127 skills procesadas, 1 auto_invoke=false).
- [x] `pnpm run validate:skills` → 1 fallo pre-existente no relacionado con este grupo: `next-upgrade/config-typegen` apunta a `apps/web/next-env.d.ts` (archivo generado por Next, ausente sin build). Este PR no toca `next-upgrade`.
- [x] Este run solo modificó `testing-patterns` y `vitest-worker-testing`; las demás 11 skills del grupo quedaron sin cambios (idempotencia: actualizadas en los últimos 7 días y sin deltas nuevos verificados).
- [x] CORRECCIÓN post-review (2026-10-06, findings R3 del native review del PR #1389): las claims de versión resuelta eran incorrectas. El lockfile resuelve `vitest@5.0.1` (no 5.0.2) y `jsdom@30.1.0` (no 30.1.1); última estable upstream es 5.0.3 (2026-09-30). El score 100/100 de testing-patterns se calculó sobre esa premisa falsa y queda invalidado por esta corrección. Aplicado y verificado por las reviews nativas de los commits siguientes: SKILL.md, references/vitest-v5-config.md (pin + tabla de patches marcados NO activos) y references/rules.yaml (expect `vitest@^5.0.1`, alineado con package.json). Fuentes: [v5.0.3](https://github.com/vitest-dev/vitest/releases/tag/v5.0.3), [v5.0.2](https://github.com/vitest-dev/vitest/releases/tag/v5.0.2), [v5.0.1](https://github.com/vitest-dev/vitest/releases/tag/v5.0.1) y lockfile local.
