# Verify-skills — Grupo testing (2026-11-17)

Run: `update-skills --deep --group testing`, 13 skills, 3 verificadores en paralelo
(porciones 5 / 4 / 4). Modo read-only: ninguna regla ni skill fue editada por los
verificadores.

## Tabla consolidada

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| agent-browser | 8 | 0 | 0 | 0 | 0 | 100% | Completo |
| bdd-gherkin | 17 | 0 | 0 | 0 | 0 | 100% | Completo |
| contract-invariant-testing | 24 | 0 | 0 | 0 | 0 | 100% | Completo |
| e2e-testing-patterns | 14 | 0 | 2 | 0 | 0 | 87.5% | Parcial |
| foundry-fuzz-testing | 23 | 0 | 3 | 0 | 0 | 88.1% | Parcial |
| playwright-best-practices | 13 | 0 | 0 | 2 | 2 | 100% | Completo |
| qa-visual | 10 | 0 | 0 | 4 | 2 | 100% | Parcial |
| react-component-testing | 10 | 0 | 5 | 1 | 5 | 100% | Parcial |
| solidity-testing | 14 | 0 | 0 | 3 | 2 | 100% | Completo |
| test-driven-development | 6 | 0 | 0 | 0 | 2 | 75% | Parcial |
| testing-patterns | 16 | 0 | 1 | 0 | 2 | 89% | Parcial |
| vitest-worker-testing | 22 | 0 | 1 | 2 | 2 | 88% | Parcial |
| writing-tests | 6 | 0 | 0 | 0 | 4 | 60% | Parcial |

VIOLATION confirmadas: **0**. `Unk` agrupa patrones cuyo grep no distingue contexto
(deuda ratcheada o `as any` de narrowing), no hallazgos nuevos.

## NOT_IMPL (verificado contra codigo real, sin falsos positivos)

- [ ] `e2e-testing-patterns/version` — `@playwright/test` no esta declarado en el
      `package.json` raiz que apunta la regla; vive en `apps/web/package.json`.
      Accion: retarget de la regla a `apps/web/package.json`.
- [ ] `e2e-testing-patterns/version/axe-core` — mismo desajuste de alcance:
      `@axe-core/playwright` se importa en `apps/web/e2e/*.spec.ts` pero no esta en
      el `package.json` raiz.
- [ ] `foundry-fuzz-testing/fuzz-bound-pattern` — `bound(` no aparece en
      `contracts/foundry/fuzz/**/*.sol` (`SettleDuelGuards.t.sol`, `VRFCallback.t.sol`).
- [ ] `foundry-fuzz-testing/usdc-decimals` — ninguno de los fuzz tests usa un literal
      de 6 decimales explicito; el monto viaja como constante `ENTRY_AMOUNT`.
- [ ] `foundry-fuzz-testing/vrf-mock` — `MockVRFCoordinator.sol` solo expone
      `fulfillWithRequestId` (l.60) y `fulfillTwice` (l.88); no hay helper
      deterministico por seed para fuzz.
- [ ] `react-component-testing/pattern-user-event` — `userEvent.setup()` no se usa en
      component tests (0 matches en `apps/web/src/**/*.test.{ts,tsx}`).
- [ ] `react-component-testing/pattern-aria-assertions` — `getByRole` aparece en
      `e2e/*.spec.ts`, no en unit tests de componente.
- [ ] `react-component-testing/pattern-next-mocks` — `vi.mock('next/link'|'next/navigation')`
      es parcial (~5 y ~3 archivos), no universal.
- [ ] `react-component-testing/pattern-test-tags` — pre-impl declarado en `rules.yaml`,
      sin adopcion en el codigo.
- [ ] `react-component-testing/anti-pattern-module-mock-wagmi` — deuda medida:
      27 archivos con `vi.mock('wagmi')` y 10 con `vi.mock('viem')` frente a 2 usos de
      `src/test/wagmi-harness.tsx`.
- [ ] `testing-patterns/pattern-contract-testing-zod` — no existe ningun
      `**/*.contract.test.ts` en el repo.
- [ ] `vitest-worker-testing/ws-first-message-timing` — no existe el helper
      `readFirstMessage`; el timing se resuelve inline con `Promise.all`/`race`.

## DRIFT (regla o nota desalineada con el codigo)

- [ ] `playwright-best-practices/config/agent-browser-default` — la regla espera la
      mencion en `**/SKILL.md`; la doctrina vive en `agent-browser/SKILL.md`, no en esta.
- [ ] `playwright-best-practices/deprecation/font-size` — anti-pattern sin patron
      positivo que lo respalde: verifica ausencia pero no la alternativa documentada.
- [ ] `qa-visual/config/reduced-motion` — `emulateMedia({ reducedMotion: 'reduce' })`
      solo en las specs de a11y, no en todas.
- [ ] `qa-visual/config/capture-beyond-viewport` — el patron no aparece ni bien ni mal
      en `**/references/*.md`.
- [ ] `qa-visual/config/screenshot-annotate` — `--annotate` esta documentado en
      `agent-browser/SKILL.md`, no en `qa-visual/SKILL.md`.
- [ ] `qa-visual/config/diff-before-pr` — `diff screenshot --baseline` idem: vive en la
      skill hermana.
- [ ] `react-component-testing/anti-pattern-assert-tailwind` — scope estrecho, la nota
      de exclusion `shared/ui` no es verificable mecanicamente.
- [ ] `solidity-testing/mock-vrf` — target `contracts/contracts/test/**` no existe; el
      archivo real es `contracts/test/MockVRFCoordinator.sol`.
- [ ] `solidity-testing/reentrancy-attacker` — mismo doble `contracts/`: el real es
      `contracts/test/ReentrancyAttacker.sol`.
- [ ] `solidity-testing/fast-check-version` — regla global sin `target`; `contracts`
      pinnea `^4.10.1` y web/worker `^4.10.2`.
- [ ] `vitest-worker-testing/no-console-test` — la regla comprueba la dependencia en
      `package.json`, pero quien lo aplica es `biome.json` (`noConsole: error`).
- [ ] `vitest-worker-testing/biome-no-unused` — la nota dice `warn`, `biome.json:21-22`
      declara `error`.

## Gates ejecutados en este run

- [x] `pnpm validate:skills` — 128 skills, 1691 reglas, 0 targets muertos, 0 vacios.
- [x] `pnpm test:skills` — 93/93.
- [x] `pnpm check:rules:gate` — 927 reglas evaluadas, 57 cambiadas, `stale-changed 0`.
- [x] `pnpm lint` — 1803 archivos, sin hallazgos.

## Nota de entorno

El worktree de esta corrida no tenia `extensions.worktreeConfig`, de modo que
`core.bare=true` del repo comun se aplicaba y `git status`/`git diff` fallaban con
`fatal: this operation must be run in a work tree`. Los gates que enumeran archivos
via git vieron un arbol vacio: `check-alert-contract.mjs` reportaba 10 acciones
"que el worker nunca emite" y con `GIT_WORK_TREE=.` pasa a `OK — 772 known actions`.
No es deuda del repo; es configuracion del worktree de la automatizacion.
