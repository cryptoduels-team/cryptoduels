# Verify-skills — Grupo testing (deep refresh 2026-09-08)

Reporte versionado de verify-skills (Fase 6 obligatoria). Fuente: 3 sub-agentes verify-skills (`--no-agents`) sobre las 13 skills del grupo `testing`, ejecutados tras la actualización (PR #1158). Las reglas se evalúan contra código real del repo. Read-only (no edita código ni skills).

> Detecciones marcadas son el estado del repo en este run, no necesariamente regresiones de esta actualización de skills.

## Tabla consolidada por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| bdd-gherkin | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| solidity-testing | 11 | 1 | 4 | 0 | 0 | 73% | Violation! |
| vitest-worker-testing | 17 | 0 | 0 | 0 | 0 | 94% | Completo (drift revisado a OK) |
| react-component-testing | 14 | 2 | 2 | 0 | 3 | 82% | Violation! |
| e2e-testing-patterns | 4 | 2 | 4 | 0 | 1 | 40% | Violation! |
| playwright-best-practices | 4 | 1 | 4 | 1 | 0 | 40% | Violation! |
| foundry-fuzz-testing | 7 | 1 | 11 | 5 | 0 | 35% | Violation! |
| contract-invariant-testing | 11 | 0 | 5 | 4 | 0 | 55% | Parcial |
| qa-visual | 4 | 0 | 3 | 0 | 3 | 57% | Parcial (violación descartada como falso positivo) |
| expect-cli | 2 | 0 | 7 | 0 | 0 | 22% | Pre-impl (no hay CI/flows de expect-cli en el repo) |
| agent-browser | 4 | 0 | 1 | 0 | 0 | 80% | Completo |
| test-driven-development | 7 | 1 | 0 | 0 | 1 | 78% | Violation! (1 falso positivo descartado) |
| testing-patterns | 8 | 2 | 2 | 0 | 0 | 67% | Violation! |

## VIOLATION (con evidencia exacta y severidad)

| # | Skill | Regla | Severidad | Evidencia (archivo:linea) | Detalle |
|---|-------|-------|-----------|---------------------------|---------|
| 1 | react-component-testing | anti-pattern-single-queryclient | **error** | `WebSocketProvider.test.tsx:59`, `WebSocketProvider.handle-message.test.tsx:71`, `hydration-state.test.ts:9,75,127,137,147`, `use-pending-mutations.test.ts:18`, `query-boundary.test.tsx:8`, `useBalanceInvalidation.test.tsx:59` | 10 `new QueryClient` inline en tests en vez de `makeQueryClient()` de render-utils |
| 2 | react-component-testing | anti-pattern-fire-event | warn | `RnsAddressInput.test.tsx:21,29,38`, `AmountInput.test.tsx:63,73,83,93,103,158,170`, `input.test.tsx:36` | 11 `fireEvent.change` — debería ser `await user.type()` |
| 3 | e2e-testing-patterns | anti-pattern/wait-for-timeout | error | `apps/web/e2e/toast.spec.ts:62,64,66,99,101,103,110`; `apps/web/e2e-integration/03-two-player-match.integration.spec.ts:85` | 8 usos de `waitForTimeout()` — causa flakiness |
| 4 | e2e-testing-patterns | anti-pattern/single-browser-context | error* | `apps/web/e2e/pong-duel.spec.ts:54-55` | *Posible error de targetType en rules.yaml: la regla anti-pattern marca `browser.newContext()` pero la descripción de la propia skill REQUIERE un contexto por jugador en P2P (el código hace exactamente eso: 2 contextos para 2 jugadores). Revisar rules.yaml. |
| 5 | playwright-best-practices | anti-pattern/wait-for-timeout | error | Mismas instancias que #3 (cross-skill) | 8 `waitForTimeout()` |
| 6 | foundry-fuzz-testing | anti-pattern/remappings | error | `contracts/foundry.toml:7-10` | `remappings = [...]` presente (reproducibilidad de forge-std upgrade) |
| 7 | test-driven-development | anti-pattern/as-any-mocks | **error** | 100+ instancias: `apps/worker/tests/bdd-session-manager.test.ts:38,48,51,61...`, `contracts/test/vrf-fulfillment.test.ts:50,51,58...`, `apps/web/src/ws/hooks/useWebSocket.test.ts:165,312,335...` | `as any` en mocks — usar `as unknown as T` o `Partial<T>` |
| 8 | testing-patterns | anti-pattern/toBeDefined-tautology | **error** | 100+ instancias: `useDuelResultVerification.test.ts:85,109,120...`, `create-duel-saga.test.ts:125,126,128,275`, `bdd-testable-duel-state.test.ts:24,87` | `toBeDefined()` es tautología — usar `toBeInTheDocument()` o aserción específica |
| 9 | testing-patterns | anti-pattern/test-file-400-lines | warn | `useDuelOnChainResolver.test.ts` (648 LoC), `useWebSocket.test.ts` (599), `reducer-play-again.test.ts` (420), `reducer.property.test.ts` (408), `useWebSocket.error-paths.test.ts` (405) | 5 test files >400 LoC (límite GGA test: 800 — todos bajo 800, pero >400) |
| 10 | test-driven-development | anti-pattern/llm-hallucinated-apis | warn | `useChessActions.test.ts:19`, `MockChessBot.test.ts:9`, etc. | **FALSO POSITIVE descartado**: chess.js es dependencia real del proyecto; el regex `chess\.js` es demasiado amplio |
| 11 | solidity-testing | no-magic-indices | warn | `contracts/test/vault-vrf-gas-formula.test.ts:368` | `duel[7]` — índice mágico en struct |
| 12 | qa-visual | anti-pattern hex literals | — | `WalletOption.tsx:48`, `ConnectWalletModal.tsx:186` | **FALSO POSITIVE descartado**: todos los matches usan `var(--token)`, no hex literals |

## NOT_IMPL (verificados contra código real, falsos positivos descartados)

### solidity-testing (4)
- [ ] `reentrancy-attacker` — no existe `contracts/test/**/ReentrancyAttacker.sol` (el test de reentrancy usa `assert.rejects`, no contrato atacante dedicado)
- [ ] `gas-budgets` — `contracts/hardhat.config.ts` sin config `gas-stats`/`snapshot`
- [ ] `hardhat-network-helpers` — 0 matches de `networkHelpers` en contracts/test (solo `network.connect()`)
- [ ] `foundry-fuzz-seed` — `foundry.toml [fuzz]` tiene `runs = 10000` sin `seed` determinista

### react-component-testing (1)
- [ ] `pattern-test-tags` — Vitest 4.1+ test tags sin adoptar en web tests

### e2e-testing-patterns (4)
- [ ] `config testMatch` — `playwright.config.ts` usa `testDir` sin `testMatch` explícito
- [ ] `pattern/page-object-model` — no existe `**/pages/*.ts`
- [ ] `config/service-workers-block` — sin `serviceWorkers: 'block'`
- [ ] `pattern/route-continue-fallback` — sin `route.continue` en specs

### playwright-best-practices (4)
- [ ] `pattern/web3-fixture` (addInitScript) — no existe `**/fixtures/web3.ts`
- [ ] `config/auth-directory-gitignore` — no existe `playwright/.auth/`
- [ ] `config/node-18` — root `package.json` sin `engines` (worker sí tiene `>=22`)
- [ ] `config trace condicional CI` — `trace: 'on-first-retry'` sin condicional (drift/variante aceptable)

### foundry-fuzz-testing (11)
- [ ] `vrf-late-callback-test` — sin `lateCallback` en foundry tests
- [ ] `cheatcode-deal` — sin `vm.deal` (usa `usdc.mint()`)
- [ ] `custom-error-assertion` — sin `vm.expectRevert` en foundry tests
- [ ] `foundryup-pin` CI — sin foundryup en workflows
- [ ] `assume-no-revert` — sin uso
- [ ] `err-keyword` — sin uso
- [ ] `expect-and-mock-call` — sin uso
- [ ] `coverage-fuzz-seed` — sin `--fuzz-seed`
- [ ] `expect-emit-preserve-revert` — sin uso
- [ ] `expect-revert-evm-errors` — sin uso
- [ ] `expect-delegate-call`, `ffi-typed-outputs`, `storage-hooks-stable`, `cast-events` — sin uso

### contract-invariant-testing (5)
- [ ] `corpus-dir` — `foundry.toml` sin `corpus_dir`
- [ ] `vrf-mock-duplicate` — hardhat tests sin `fulfillTwice` (foundry sí lo tiene)
- [ ] `foundryup-version-pin` CI — sin foundryup en workflows
- [ ] `expectemit-preserve-reverts` / `expectrevert-evm-errors` — sin uso
- [ ] `slither-version` / `echidna-version` CI — sin slither/echidna en workflows

### qa-visual (3)
- [ ] `config/toHaveScreenshot` — sin configurar en `playwright.config.ts`
- [ ] `config/animations-disabled` — sin `animations: 'disabled'` en specs
- [ ] `config/baselines-in-ci` — sin `update-snapshots` en workflows

### expect-cli (7)
- [ ] Skill en estado pre-impl: expect-cli@^0.1.3 no instalado, sin `.expect/flows/`, sin workflows CI que lo usen (7 reglas NOT_IMPL)

### agent-browser (1)
- [ ] `screenshot-in-tests` — sin screenshot/toHaveScreenshot en unit tests (los screenshots viven en E2E)

### testing-patterns (2)
- [ ] `pattern/factory-pattern` — factories existen (`apps/worker/src/__tests__/factories/`, 7 archivos) pero usan naming `make*`/`build*` en vez de `create.*Fixture|create.*Builder`
- [ ] `pattern/contract-testing-zod` — no existen `*.contract.test.ts`

## Drift

| Skill | Regla | Esperado | Actual |
|-------|-------|----------|--------|
| playwright-best-practices | config/trace-viewer | `process.env.CI ? 'on-first-retry'` | `'on-first-retry'` fijo (variante aceptable) |
| foundry-fuzz-testing | evm-version | `cancun\|prague` | `osaka` |
| foundry-fuzz-testing | solc-version | `0.8.28` explícito | sin key (default) |
| foundry-fuzz-testing / contract-invariant-testing | foundryup CI pin | `foundryup --version` | ausente en CI |
| contract-invariant-testing | isolate mode | key explícito | default |

## Resumen

- Violations con severidad **error**: 4 (single-queryclient, wait-for-timeout x2 cross-skill, as-any-mocks, toBeDefined-tautology, remappings — 5 reglas, 1 posiblemente errónea por targetType en rules.yaml)
- Violations warn: 5 (fire-event, test-file-400-lines, no-magic-indices, llm-hallucinated-apis [falso positivo], hex literals [falso positivo])
- NOT_IMPL totales: 37
- Drift: 5-9 (varias son defaults o variantes aceptables)
- Falsos positivos descartados: 3 (chess.js, hex literals, single-browser-context semántica dudosa)

## Acciones sugeridas (fuera del alcance de esta automatización — skills son read-only en Fase 6)

- [ ] Revisar targetType de la regla `single-browser-context` en rules.yaml (contradice la descripción de la skill)
- [ ] Relajar regex `chess\.js` de `llm-hallucinated-apis` (chess.js es dependencia real)
- [ ] Migrar `new QueryClient` inline a `makeQueryClient()` en los 10 test sites (error)
- [ ] Reemplazar 8 `waitForTimeout()` en E2E por espera por condición (error)
- [ ] Migrar `as any` → `as unknown as T` en mocks (error, 100+ instancias — trabajo incremental)
- [ ] Reemplazar `toBeDefined()` tautológico por aserciones específicas (error, 100+ instancias — trabajo incremental)
- [ ] Añadir `seed` a `[fuzz]` en foundry.toml para CI determinista
- [ ] Añadir foundryup version pin a CI workflows

## Cobertura

- 13/13 skills del grupo testing verificadas (3 sub-agentes, 4-5 skills por porción)
- verify-skills ejecutado con `--no-agents` (inline) — read-only, no editó código ni skills
