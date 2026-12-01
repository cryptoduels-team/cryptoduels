# Verify-skills — Grupo testing (2026-11-24)

Run de update-skills --deep --group testing (automatización semanal). Verificación con verify-skills (--no-agents, inline, read-only) en 3 porciones, contra el código real del repo tras el refresh.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| agent-browser | 6 | 0 | 2 | 0 | 0 | 75% | Parcial |
| bdd-gherkin | 16 | 0 | 0 | 0 | 0 | 100% | Completo |
| contract-invariant-testing | 22 | 0 | 2 | 0 | 0 | 92% | Completo |
| e2e-testing-patterns | 17 | 0 | 0 | 0 | 0 | 100% | Completo |
| foundry-fuzz-testing | 27 | 0 | 2 | 0 | 0 | 93% | Completo |
| playwright-best-practices | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| qa-visual | 14 | 0 | 0 | 0 | 0 | 100% | Completo |
| react-component-testing | 21 | 2 | 1 | 0 | 1 | 88% | Violation! (2× info — deuda documentada) |
| solidity-testing | 21 | 1 | 0 | 0 | 0 | 95% | Violation! (1× warn) |
| test-driven-development | 10 | 2 | 0 | 0 | 0 | 80% | Violation! (deuda ratchet-gerida) |
| testing-patterns | 20 | 1 | 0 | 0 | 0 | 95% | Violation! (regex over-broad) |
| vitest-worker-testing | 27 | 1 | 0 | 1 | 0 | 96% | Completo (1 drift de lista heredada) |
| writing-tests | 14 | 3 | 0 | 0 | 0 | 79% | Violation! (deuda ratchet-gerida) |

Gates del repo en este run: `pnpm validate:skills` OK · `pnpm test:skills` 93/93 PASS · `pnpm lint` (Biome) sin errores.

## NOT_IMPL (detallado)

1. agent-browser/screenshot-in-tests (info) — `toHaveScreenshot` vive en Playwright (`apps/web/playwright.config.ts`), fuera del target `apps/web/**/*.test.ts` de la regla. Falso negativo de scope, no deuda real.
2. agent-browser/responsive-breakpoints (info) — proyecto e2e "mobile" (iPhone 14) existe en `apps/web/playwright.config.ts`, fuera del target del grep. Idem.
3. contract-invariant-testing/expectemit-preserve-reverts (info) — 0 `expectEmit` en `contracts/test/**`; el patrón existe en `contracts/foundry/ExpectEmitRevertTest.t.sol:68-87` (fuera del target de la regla).
4. contract-invariant-testing/expectrevert-evm-errors (info) — 0 matches en `contracts/test/**`; la suite Foundry vive en `contracts/foundry/`.
5. foundry-fuzz-testing/fuzz-bound-pattern (error-severity de regla, evaluado no-defecto) — sin parámetros fuzz con rango que boundear hoy (`VRFCallback.t.sol:51` usa seed sin rango). `bound()` sería código muerto; mecánicamente no cumplida.
6. foundry-fuzz-testing/coverage-fuzz-seed (info) — sin `--fuzz-seed` en `contracts/foundry.toml`; seed fija `0x1` declarada en config.
7. react-component-testing/pattern-test-tags (info) — test tags no adoptados; la propia regla declara "pre-impl — not yet adopted".

## VIOLATION (detallado, con veredicto)

| # | Skill | Regla | Severidad | Evidencia | Veredicto |
|---|-------|-------|-----------|-----------|-----------|
| 1 | react-component-testing | anti-pattern-module-mock-wagmi | info | 21 archivos con `vi.mock('wagmi')` + 2 con `vi.mock('viem')` (p.ej. `apps/web/src/wallet/hooks/useDepositFlow.test.tsx:26`) | Deuda documentada por la propia regla; bajó de 27/10 (2026-11-17) a 21/2 |
| 2 | react-component-testing | anti-pattern-assert-tailwind | info | 9 archivos domain (`ScrollToButton.test.tsx:64`, `DiceVisual.test.tsx:31`, etc.) | "measured follow-up" declarado en la regla; exactamente los 9 esperados |
| 3 | solidity-testing | no-magic-indices | warn | `contracts/test/duel-from-queue.test.ts:64-65` (`duel[0]`, `duel[1]` sin `DUEL_FIELD`) | Real; deuda localizada, única ocurrencia |
| 4 | test-driven-development | own-module-vi-mock | error | ≥100 `vi.mock` de módulos propios (`apps/worker/src/ws/sessions.test.ts:13`, etc.) | Deuda heredada bajo ratchet (`scripts/test-hygiene-baseline.json`, forbidden-mock) |
| 5 | test-driven-development | as-any-mocks | error | ≥100 test files con `as any` | Tolerado deliberadamente (`biome.json` override `noExplicitAny: off` en tests) |
| 6 | testing-patterns | toBeDefined-tautology | error(mecánico) | ≥100 matches `toBeDefined()` — mayoría sobre valores, no la tautología RTL | Regex over-broad; parte es over-flagging |
| 7 | writing-tests | storage-mock | error | `vi.mock('viem')` ×4, `vi.mock('ioredis')` ×3, `vi.mock('wagmi')` ×5+ | En baseline `forbidden-mock`, ratchet activo |
| 8 | writing-tests | logger-mock | error | ≥10 `vi.mock('../logger.js')` en worker ws tests | Ratchet-gerido |
| 9 | writing-tests | own-source-mock | error | `vi.mock('@/...')` masivo web/worker | Ratchet-gerido |
| 10 | vitest-worker-testing | no-ioredis-module-mock (drift) | warn | Tercer archivo no listado: `apps/worker/src/ws/request-id-registry.test.ts:86` | Único drift real de este run; en baseline, no deuda nueva |

Ninguna violación fue introducida por este refresh: todas corresponden a deuda preexistente gestionada por ratchet o a regex de reglas over-broad. El delta real contra la documentación es 1 drift (lista ioredis desactualizada en vitest-worker-testing).

## Falsos positivos descartados

- e2e/wait-for-timeout: solo comentario explicando que se eliminó (`03-two-player-match.integration.spec.ts:78`)
- e2e/single-browser-context: 2 contextos para 2 jugadores = patrón prescrito (`pong-duel.spec.ts:57-58`)
- e2e/wallet-real-funds-ci: wallets efímeras desde seed, nunca fondos reales (`e2e/fixtures/web3.ts:51`)
- bdd/anti-pattern-enum: solo texto en comentario (`specs/step-definitions/shared/when-the-saga-creates-a-duel.ts:40`)
- react/fire-event: solo en comentario (`AmountInput.test.tsx:19`)
- qa-visual/zero-hex-literals: matches son `bg-[var(--…)]`, no `bg-[#…`
- qa-visual/no-casino-terminology: matches son substring de "between"/"beta"

## Preguntas abiertas para seguimiento (fuera del alcance de este run)

- [ ] Definir el flag/config exacto para desactivar snapshot fuzzing por defecto en Foundry 1.10 antes de subir el pin de CI de 1.8.3 (skills contract-invariant-testing / foundry-fuzz-testing ya documentan el riesgo)
- [ ] Evaluar bump de Solidity 0.8.38 → 0.8.39 (fix de seguridad para structs recursivos en storage; el vault uso structs planos hoy, verificado)
- [ ] Reglas con regex over-broad a afinar: testing-patterns/toBeDefined-tautology, react-component-testing/anti-pattern-render-async-rsc (needs llm-eval), qa-visual/zero-hex-literals
- [ ] Actualizar lista heredada de `no-ioredis-module-mock` en vitest-worker-testing (añadir request-id-registry.test.ts:86)
- [ ] 13 verify-skills rules target `package.json` raíz pero la dependencia vive en workspace — corregir target en rules.yaml

Verify-skills es read-only: no se editó código ni skills durante esta verificación.
