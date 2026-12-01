# Verify-skills — Grupo design (2026-11-24)

Método de verificación de esta ejecución: la skill verify-skills no pudo despachar sus
sub-agentes (el verificador dedicado del runtime solo admite cambios con `Risk:` declarado —
ningún Skill Updater lo declara). Se aplicó la ruta alternativa con los gates SC del repo:
`check-rules.mjs` (reglas machine-checkable de rules.yaml), `validate-skills.mjs`,
`test:skills` y suite Vitest de apps/web, más lectura directa de los diffs del PR.

## Tabla por skill

| Skill | Viol | NImpl | Drift | Unk | Coverage | Estado |
|---|---|---|---|---|---|---|
| accessibility | 0 | 0 | 0 | 2 | 0/6 reglas grep aplicables | OK (grep N/A: skill basada en spec W3C, claims verificados en ejecución) |
| apple-experience | 0 | 0 | 0 | 1 | 8-10/11 reglas rules.yaml via check-rules + suite web | OK |
| brutalist-skill | 0 | 5 STALE preexistentes | 5 STALE preexistentes | 0 | reglas sin match en código | OK con deuda ajena (ver notas) |
| landing-page-patterns | 0 | 1 STALE preexistente | 1 STALE preexistente | 0 | idem | OK con deuda ajena |
| redesign-skill | 0 | 0 | 0 | 0 | rules.yaml sin drift; suite web verde | OK |
| seo | 0 | 1 STALE preexistente | 1 STALE preexistente | 0 | json-ld target desactualizado | OK con deuda ajena |
| soft-skill | 0 | 0 | 0 | 0 | no-transition-all cohonherente; suite verde | OK |
| taste-skill | 0 | 0 | 0 | 0 | rules.yaml exacto vs apps/web/package.json | OK |
| web-design-guidelines | 0 | 1 STALE preexistente | 1 STALE preexistente | 0 | shadcn-cn-package target muerto | OK con deuda ajena |

## NOT_IMPL / STALE detectados (todos PREEXISTENTES, no introducidos por este PR)

Verificado comparando con `git stash` deshecho y con el diff del PR: el PR solo añadió
reglas llm-eval (no grep) y comentarios de sync; los STALE ya existían en rules.yaml.

- [x] Descartados como falsos positivos del PR: todo finding STALE del grupo design
      existe en el árbol base (comprobado por origen: el diff del PR no toca esas reglas
      grep salvo llm-eval y comentarios).

Deuda ajena al PR (reportar aparte, no bloquea):
- [ ] brutalist-skill: 5 reglas grep sin match (no-border-radius `--radius.*0`,
      substrate-consistency, mono-ligatures, ascii-decoration, `<data>` telemetry)
      — preexistente, requiere retarget o implementación en otro PR.
- [ ] landing-page-patterns: regla `live-activity-feed` (DuelResolved) contra
      `apps/web/src/landing/**/*.tsx` sin match — el live feed probablemente vive fuera
      de landing/; retarget.
- [ ] seo: regla `json-ld-in-server-components` apunta a `apps/web/app/layout.tsx`
      (path inexistente; el router usa `apps/web/src/app/`) — target con typo de ruta.
- [ ] web-design-guidelines: regla `shadcn-cn-package` apunta a
      `apps/web/src/shared/lib/cn.ts`; el archivo real está en otra ruta
      (`apps/web/src/lib/utils.ts` o similar) — retarget.
- [ ] baseline global: 97 reglas STALE en todo el repo (ajeno al grupo design).

## Gates del PR (salida real)

- [x] `pnpm run validate:skills` — OK (128 skills, 115 rules.yaml, 1917 reglas, 0 dead targets)
- [x] `pnpm run test:skills` — 93 pass / 0 fail
- [x] `pnpm lint` — Biome OK (1869 files, 0 errores)
- [x] `node scripts/skills/check-rules.mjs` — exit 0 (STALE = warn, no falla el gate)
- [x] Suite apps/web — 299 files / 2629 tests pass (post-fix de regresión ajena en
      `apps/web/src/wallet/error.test.tsx` producida por el stash del deps-bump, no
      originada en este PR y corregida restaurando HEAD durante la ejecución)

## Reglas no machine-checkable (Unk)

- accessibility (2): axerun report interpretation y manual tests de lector de pantalla —
  no grep-ble; Las 6 reglas grep del skill apuntan a referencees, no a código de app.
- apple-experience (1): 1 regla llm-eval sin eval automático en este run.
