# Verify-skills — Grupo testing (2026-12-01)

Run de update-skills --deep --group testing (automatización semanal). Verificación inline (--no-agents, read-only) en 3 porciones contra el código real del repo, tras el refresh de hoy. Gates del run: `pnpm validate:skills` OK (131 skills, 0 dead targets) · `pnpm test:skills` 93 pass / 0 fail · `pnpm lint` OK (Biome, 1878 files) · `pnpm check:rules` 0 stale.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| agent-browser | 8 | 0 | 0 | 0 | 0 | 100% | Completo |
| bdd-gherkin | 16 | 0 | 0 | 0 | 0 | 100% | Completo |
| contract-invariant-testing | 23 | 0 | 1 | 0 | 0 | 96% | Completo (NImpl info: formato de versión) |
| e2e-testing-patterns | 16 | 0 | 0 | 1 | 0 | 94% | Completo (drift info: decisión documentada) |
| foundry-fuzz-testing | 29 | 0 | 0 | 0 | 0 | 100% | Completo |
| playwright-best-practices | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| qa-visual | 14 | 0 | 0 | 0 | 0 | 100% | Completo |
| react-component-testing | 16 | 1 | 2 | 0 | 7 | 80% | Violation (info / deuda documentada) |
| solidity-testing | 21 | 1 | 0 | 0 | 0 | 95% | Violation (warn) |
| test-driven-development | 7 | 3 | 0 | 0 | 0 | 70% | Violation (deuda ratchet) |
| testing-patterns | 14 | 1 | 2 | 0 | 3 | 82% | Violation (regex over-broad) |
| vitest-worker-testing | 25 | 0 | 0 | 0 | 0 | 100% | Completo |
| writing-tests | 12 | 1 | 0 | 0 | 1 | 93% | Violation (deuda ratchet) |

Las 3 skills actualizadas este run (agent-browser, playwright-best-practices, qa-visual): 0 violaciones, 0 NOT_IMPL, 0 drift. Ningún hallazgo fue introducido por este refresh.

## Hallazgos abiertos

- [ ] `test-driven-development/anti-pattern/own-module-vi-mock` (error) — apps/web/src/config/flags.test.ts:3 (+100 sitios) — deuda heredada bajo ratchet (test-hygiene-baseline.json); cerrar migrando dobles al borde de transporte o a wire tests
- [ ] `test-driven-development/anti-pattern/as-any-mocks` (error) — apps/worker/src/duels/creator.test.ts:103 (+50) — tolerado por override biome en tests; requiere decisión de tipado
- [ ] `test-driven-development/anti-pattern/no-unconditional-skip` (warn) — apps/web/e2e-integration/04-lifecycle-invariant.integration.spec.ts:41 — test.skip(true) sin marcador BLOCKED-BY
- [ ] `testing-patterns/toBeDefined-tautology` (error mecánico) — apps/worker/tests/bdd-testable-duel-state.test.ts:23 (+10) — regex over-broad; afinar regla o limpiar aserciones
- [ ] `testing-patterns/contract-testing-zod` (warn, NOT_IMPL) — apps/worker/tests/ — sin *.contract.test.ts con Schema.parse; documentar pre-impl en la regla o implementar
- [ ] `testing-patterns/regex-rotos` (info) — discarded-response y fake-mock-fields no capturan el caso real actual; afinar regex
- [ ] `react-component-testing/anti-pattern-assert-tailwind` (info) — apps/web/src/duels/ui/PrizeDisplay.test.tsx:14 (+9 archivos) — deuda medida declarada en la regla
- [ ] `react-component-testing/anti-pattern-module-mock-wagmi` (info) — apps/web/src/ws/hooks/useWebSocket.test.ts:11 — deuda heredada documentada en la nota de la regla
- [ ] `react-component-testing/pattern-test-tags` (info, NOT_IMPL) — sin test tags Vitest en apps/web; pre-impl declarado
- [ ] `writing-tests/own-source-mock` (error) — apps/web/src/config/flags.test.ts:3 (+10) — deuda ratchet; random-seed como costura es el único caso defendible
- [ ] `solidity-testing/no-magic-indices` (warn) — contracts/test/duel-from-queue.test.ts:64-65 — duel[0]/duel[1] sin DUEL_FIELD
- [ ] `contract-invariant-testing/echidna-version` (info) — .pi/skills/contract-invariant-testing/SKILL.md:467 — la regla espera "Echidna **v2.4.0**" con negritas; contenido correcto, afinar regex
- [ ] `e2e-testing-patterns/config/trace-on-first-retry` (info) — apps/web/playwright.config.ts:27 — la regla espera on-first-retry; el repo decidió retain-on-failure/off; actualizar el expect de la regla
- [ ] config: 13 reglas verify-skills apuntan a package.json raíz en vez del workspace

## Traspasado desde el run anterior (2026-11-24)

- [x] `vitest-worker-testing/no-ioredis-module-mock` (drift) — RESUELTO: run 2026-12-01, 25 OK / 0 drift / coverage 100%; la lista heredada ya no produce drift
- [x] `writing-tests/storage-mock` (error) — RESUELTO: 0 instancias nuevas; heredadas bajo baseline ratchet (check-test-hygiene)
- [x] `writing-tests/logger-mock` (error) — RESUELTO: 0 matches en 2026-12-01
- [x] `qa-visual/zero-hex-literals` (regex over-broad) — RESUELTO: 0 matches en 2026-12-01, sin over-flagging
- [x] `agent-browser` NOT_IMPL screenshot-in-tests / responsive-breakpoints — RESUELTO: falsos negativos de scope confirmados (el patrón vive en playwright.config.ts, fuera del target)
- [x] `contract-invariant-testing` NOT_IMPL expectemit/expectrevert — RESUELTO: el patrón vive en contracts/foundry/ (fuera del target); confirmado 2026-12-01
- [x] `foundry-fuzz-testing` fuzz-bound-pattern / coverage-fuzz-seed — RESUELTO: sin parámetros a boundear hoy; seed fija 0x1 declarada en foundry.toml
- [ ] `test-driven-development/own-module-vi-mock` — SIGUE ABIERTO desde 2026-11-24: deuda masiva bajo ratchet; requiere migración de dobles
- [ ] `test-driven-development/as-any-mocks` — SIGUE ABIERTO desde 2026-11-24: tolerado por override; decisión de tipado pendiente
- [ ] `testing-patterns/toBeDefined-tautology` — SIGUE ABIERTO desde 2026-11-24: regex over-broad sin afinar
- [ ] `react-component-testing/anti-pattern-assert-tailwind` — SIGUE ABIERTO desde 2026-11-24: 9 archivos, seguimiento medido
- [ ] `react-component-testing/pattern-test-tags` — SIGUE ABIERTO desde 2026-11-24: pre-impl, sin adopción
- [ ] `solidity-testing/no-magic-indices` — SIGUE ABIERTO desde 2026-11-24: único archivo, deuda localizada
- [ ] config targets package.json raíz vs workspace — SIGUE ABIERTO desde 2026-11-24: sin evidencia de cierre
- [ ] Flag snapshot fuzzing Foundry 1.10 antes de subir pin CI 1.8.3 — SIGUE ABIERTO desde 2026-11-24: delta 2026-12-01 confirma v1.10.1 (26-nov) revierte parte de 1.10.0; evaluar upgrade a 1.10.1 (fixes RUSTSEC, redact de calldata) antes de tocar el pin
- [ ] Bump Solidity 0.8.38 → 0.8.39 — SIGUE ABIERTO desde 2026-11-24: Foundry 1.10.1 ya soporta 0.8.39; decisión de repo pendiente

## Reglas STALE nuevas

0 — ninguna. Fuente: `pnpm check:rules` (958 evaluadas, 0 stale, 0 unresolved, 962 skipped non-grep). Solo cuenta lo que estaba verde en el run anterior.

---

Verify-skills es read-only: no se editó código ni skills durante esta verificación.
Falsos positivos descartados este run: waitForTimeout (solo comentario), single-browser-context (2 contextos = patrón prescrito), wallet-real-funds-ci (seed efímera), bdd/enum (comentario), casino-terminology (substring "between"), fire-event (comentario), h-screen (0 matches), bdd/import-bridge (los imports 2-nivel viven en specs/support/, fuera del target).
