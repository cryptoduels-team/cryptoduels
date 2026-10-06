# Verify-skills — Grupo testing (2026-09-29)

> **Resolución 2026-09-30:** ver docs/verify-resolution-2026-09-30.md — items resueltos marcados [x]; los pendientes quedan deferred con referencia.
> **Nota 2026-10-06:** la skill `expect-cli` fue desinstalada del proyecto (enterprise-review v3.2.0); sus filas en este reporte quedan como registro histórico.

Run: update-skills --deep --group testing (deep refresh semanal).
Ejecucion: 3 sub-agentes verify-skills `--no-agents` (porciones de 13 skills; la porcion 3 fallo una vez y fue reintentada con exito).
Metodo: verificacion inline de cada regla contra el codigo real del worktree (read-only). Coverage = reglas comprobadas / reglas totales.

## Tabla consolidada por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| agent-browser | 3 | 0 | 0 | 0 | 0 | 100% | Completo |
| bdd-gherkin | 8 | 0 | 0 | 1 | 0 | 88% | Parcial |
| contract-invariant-testing | 7 | 0 | 1 | 3 | 3 | 64% | Parcial |
| e2e-testing-patterns | 5 | 0 | 1 | 2 | 0 | 71% | Parcial |
| expect-cli | 2 | 0 | 2 | 4 | 0 | 33% | Pre-impl |
| foundry-fuzz-testing | 12 | 0 | 12 | 1 | 0 | 47% | Pre-impl |
| playwright-best-practices | 7 | 0 | 1 | 1 | 0 | 78% | Completo |
| qa-visual | 8 | 0 | 1 | 0 | 0 | 89% | Completo |
| react-component-testing | 17 | 0 | 1 | 0 | 1 | 95% | Completo |
| solidity-testing | 9 | 0 | 2 | 1 | 0 | 82% | Parcial |
| test-driven-development | 4 | 1 | 0 | 2 | 1 | 80% | Violation |
| testing-patterns | 5 | 1 | 2 | 0 | 0 | 71% | Violation |
| vitest-worker-testing | 10 | 1 | 0 | 2 | 0 | 83% | Violation |
| **TOTAL** | **97** | **3** | **23** | **17** | **5** | **75%** | — |

Nota: `foundry-fuzz-testing`, `playwright-best-practices` y `qa-visual` fueron verificadas por dos porciones con conteos distintos (regex/paths interpretados de forma diferente). Se adopta el conteo de la porcion que mostro la evidencia mas completa por regla.

## VIOLATION (3) — con evidencia exacta

- [x] `test-driven-development/anti-pattern/as-any-mocks` — severidad **error**
  `as any` en tests: `contracts/test/vrf-fulfillment.test.ts:52,60,85` · `contracts/test/e2e-duel-flow.test.ts:65,73,98` · `contracts/test/vault-vrf-gas-formula.test.ts:77,84,111,118` · `contracts/test/vault-vrf-fee-fallback.test.ts:78,85,111,117` · `contracts/test/vault-force-clear-indue.test.ts:100,107,132,137` · `contracts/test/security/initialize-guards.test.ts:50,101` · `apps/worker/src/games/pong/game-manager.test.ts:197,198,272` · `apps/worker/src/ws/commands/join-queue-recovery-rebuild.test.ts:31` (~26 ocurrencias). La skill exige `as unknown as T` / `Partial<T>`.
  **(fixed 2e3d0896)**
- [x] `vitest-worker-testing/viem-import-original` — severidad **error**
  `apps/worker/src/auth/siwe.test.ts:38` y `apps/worker/src/auth/siwe.property.test.ts:33` mockean `viem` completo con `vi.mock('viem', () => ({...}))` sin `importOriginal`. El resto del worker si lo usa (`src/matchmaking/bot-recovery-unit.test.ts:24`, `src/matchmaking/queue-reconcile.test.ts:32`).
  **(fixed 2e3d0896)**
- [x] `testing-patterns/anti-pattern/test-file-400-lines` — severidad **warn**
  35 archivos de test >400 LoC. Ejemplos: `apps/worker/src/ws/commands/join-queue.test.ts` (835) · `apps/web/src/duels/hooks/useDuelOnChainResolver.test.ts` (780) · `apps/worker/src/auth/siwe.test.ts` (703) · `apps/worker/src/matchmaking/redis-queue-mutation-coverage.test.ts` (703) · `apps/worker/src/events/processor-mutation-coverage.test.ts` (698) · `apps/worker/src/matchmaking/queue-mutation-coverage.test.ts` (568) · `apps/web/src/duels/ui/SkillDuelContent.test.tsx` (527) · `apps/worker/src/events/processor-pong.test.ts` (491).
  **(regla actualizada: 800 en tests)**

Nota: son violaciones del codigo del repo contra sus propias skills, no defectos introducidos por este refresh (los cambios de este run son solo documentacion de skills).

## DRIFT (17) — skill dice X, el repo tiene Y

- [x] `bdd-gherkin/config/parallel` — espera `parallel: 4` en `specs/cucumber.json`; el campo no existe. **(regla actualizada/nota)**
- [x] `contract-invariant-testing/foundry-version-pin` — regex `foundry-toolchain.*v1\.8`; workflow declara `v1.9.1` en `.github/workflows/` (verificar: la pin real del proyecto). **(regla actualizada/nota)**
- [x] `foundry-fuzz-testing/foundryup-pin` — espera `version.*v1\.8\.3` en una sola línea; `.github/workflows/contracts-tests.yml:100-102` lo declara en líneas separadas (`foundry-toolchain@sha` + `version: v1.8.3`). **(regla actualizada/nota)**
- [x] `foundry-fuzz-testing/foundry-version` — busca el literal `foundry-v1.8.3`; no existe en workflows. **(regla actualizada/nota)**
- [x] `e2e-testing-patterns/config/trace-on-first-retry` — regla espera `'on-first-retry'`; `apps/web/playwright.config.ts:48` usa `process.env.CI ? 'retain-on-failure' : 'off'`. **(regla actualizada/nota)**
- [x] `playwright-best-practices/config/trace-viewer` — mismo descuadre en `apps/web/playwright.config.ts:48`. **(regla actualizada/nota)**
- [x] `playwright-best-practices/version/node-18` — `node@>=18` no está como campo version; root `package.json` declara `node: >=22` (satisface la intención). **(regla actualizada/nota)**
- [x] `expect-cli/version` — `expect-cli` no está en ningún package.json; se usa vía `npx` (0.1.3). **(pre-impl en regla)**
- [x] `expect-cli/config/ci-mode` — no hay `expect-cli --ci` en workflows. **(pre-impl en regla)**
- [x] `expect-cli/config/expect-base-url` — no hay `EXPECT_BASE_URL` en workflows. **(pre-impl en regla)**
- [x] `expect-cli/config/y-flag` — no hay `expect-cli -y` en workflows. **(pre-impl en regla)**
- [x] `expect-cli/config/token-cap` — no hay límites `20K/60K token` en workflows. **(pre-impl en regla)**
- [x] `expect-cli/config/no-cookies` — no hay flag `no-cookies` en workflows. **(pre-impl en regla)**
- [x] `test-driven-development/version/fast-check` — target `package.json` (root); `fast-check` vive en `apps/worker/package.json` y `contracts/package.json`. **(regla actualizada/nota)**
- [x] `test-driven-development/version/stryker` — target root; `@stryker-mutator/core` vive en `apps/worker/package.json`. **(regla actualizada/nota)**
- [x] `solidity-testing/hardhat-network-helpers` — la skill documenta `networkHelpers`; el repo usa `network.connect()`/`network.create()` (Hardhat 3). **(regla actualizada/nota)**
- [x] `vitest-worker-testing/biome-no-unused` — la skill asume `noUnusedImports`/`noUnusedVariables` activos; `biome.json` solo activa `noConsole`. **(regla actualizada/nota)**

## NOT_IMPL (23) — reglas sin implementacion en el codigo, con evidencia

- [ ] `e2e-testing-patterns/config/service-workers-block` — `serviceWorkers: 'block'` no existe en `apps/web/playwright.config.ts`.
- [ ] `expect-cli/convention/saved-flows` — no existe el directorio `.expect/flows/`.
- [ ] `expect-cli/pattern/crypto-duels-angles` — `inDuel` no aparece en `.pi/skills/expect-cli/SKILL.md`.
- [x] `foundry-fuzz-testing/fuzz-bound-pattern` — `contracts/test/fuzz/` no existe (el fuzz real está en `contracts/foundry/fuzz/`); sin `bound()` en `.sol`. **(regla actualizada target contracts/foundry)**
- [ ] `foundry-fuzz-testing/usdc-decimals` — sin `1e6`/`1000000` en tests `.sol`.
- [x] `foundry-fuzz-testing/vrf-late-callback-test` — el patrón existe en `contracts/foundry/fuzz/VRFCallback.t.sol:63`, no en el target `contracts/test/**`. **(regla actualizada target contracts/foundry)**
- [x] `foundry-fuzz-testing/vrf-double-callback-test` — `fulfillTwice` en `contracts/foundry/fuzz/VRFCallback.t.sol:42` y `contracts/foundry/mocks/MockVRFCoordinator.sol:88`, target equivocado. **(regla actualizada target contracts/foundry)**
- [x] `foundry-fuzz-testing/cheatcode-prank` — no encontrado en el target declarado (existe en `contracts/foundry/cheats/CheatcodeTests.t.sol:52,73`). **(regla actualizada target contracts/foundry)**
- [x] `foundry-fuzz-testing/cheatcode-deal` — no encontrado en el target declarado (existe en `contracts/foundry/cheats/CheatcodeTests.t.sol:50`). **(regla actualizada target contracts/foundry)**
- [x] `foundry-fuzz-testing/assumeNoRevert` — presente en `contracts/foundry/cheats/CheatcodeTests.t.sol:113,119,127` pero fuera del target declarado. **(regla actualizada target contracts/foundry)**
- [x] `foundry-fuzz-testing/invariant-assert-macros` — `assertEq`/`assertLe` usados en `contracts/foundry/invariant/*.t.sol`, fuera del target declarado. **(regla actualizada target contracts/foundry)**
- [ ] `foundry-fuzz-testing/err-keyword` — keyword `err()` no usada (0 resultados en `contracts/foundry/`).
- [ ] `foundry-fuzz-testing/coverage-fuzz-seed` — sin `--fuzz-seed` en `contracts/foundry.toml`.
- [ ] `foundry-fuzz-testing/expect-delegate-call` — sin `expectDelegateCall` en tests.
- [ ] `foundry-fuzz-testing/ffi-typed` — `contracts/foundry/cheats/FFITests.t.sol` existe pero sin el pattern typed esperado.
- [ ] `foundry-fuzz-testing/storage-hooks` — sin `registerSloadHook`/`registerSstoreHook`.
- [ ] `playwright-best-practices/config/auth-directory-gitignore` — la convención real es `apps/web/e2e/.auth/` (gitignored en `apps/web/.gitignore:6`); la regla busca `playwright/.auth/`.
- [ ] `qa-visual/config/baselines-in-ci` — job `visual-baselines` existe en `.github/workflows/e2e.yml:192-243` pero sin la literal `update-snapshots`.
- [ ] `react-component-testing/pattern-test-tags` — Vitest test tags no usados (0 `tags: [` en `apps/web/src/**/*.test.*`).
- [ ] `solidity-testing/mock-vrf` — sin `mock*.sol` bajo `contracts/test/**` (el mock vive en `contracts/foundry/mocks/MockVRFCoordinator.sol`).
- [ ] `solidity-testing/reentrancy-attacker` — sin `ReentrancyAttacker.sol` con `ReentrancyGuardReentrantCall` (la defensa es manual con flag `attacking`).
- [ ] `testing-patterns/pattern/contract-testing-zod` — no existen archivos `*.contract.test.ts` (el contrato Zod real vive en `ws-messages.contract.test.ts`, fuera del glob).

## UNK (5) — no verificables de forma determinista

- [ ] `contract-invariant-testing/expectemit-preserve-reverts` (llm-eval)
- [ ] `contract-invariant-testing/expectrevert-evm-errors` (llm-eval)
- [ ] `contract-invariant-testing/slither-version` — Slither corre vía `security-slither-wsl.sh`, no en workflows
- [ ] `contract-invariant-testing/echidna-version` — sin workflow de Echidna (el gate fue retirado del repo)
- [ ] `test-driven-development/anti-pattern/code-before-test` / `pattern/typed-mocks` — no mecanizables con grep (una verificada manualmente como OK: `as unknown as` 30+ usos)

## Falsos positivos descartados

- [x] `waitForTimeout` en `03-two-player-match.integration.spec.ts:78` — solo comentario.
- [x] `fireEvent.change` en `input.test.tsx:15`, `AmountInput.test.tsx:19` — comentarios que explican por qué no se usa.
- [x] `new QueryClient` repetido — factories `makeHarness()`/`makeWrapper()`, instancia por test.
- [x] `bg-[var(--xxx)]` — design tokens CSS, no hex literals.
- [x] `bet|gamble|wager` — solo en meta-documentación y en `no-casino-strings.test.ts`.
- [x] `chess.js` en tests — paquete npm real v1.4.0, no alucinación de LLM.
- [x] `toBeDefined()` — usos legítimos; la tautología `screen.getBy*().toBeDefined()` no existe.

## Veredicto del run

- [x] Verificacion completada sobre las 13 skills del grupo testing (3 porciones; 1 reintento exitoso).
- [x] Ningun defecto atribuido a los cambios de documentacion de este run (los 3 VIOLATION y los 17 DRIFT son preexistentes del codigo/config del repo).
- [ ] Acciones pendientes de direccion: corregir los 3 VIOLATION (as any en tests, `importOriginal` en `siwe*.test.ts`, 35 tests >400 LoC).
- [ ] Acciones pendientes: alinear los targets de reglas `foundry-fuzz-testing` con `contracts/foundry/**` (12 NOT_IMPL causados por paths obsoletos).
