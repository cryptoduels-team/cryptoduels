# Task: update-skills patterns group — run 5 (2026-10-13)

Automation source: `.pi/automations/update-skills-patterns.md`
Branch: `cryptoduels-team/auto-a-skills-patterns-run-5-20261013T0000`
Group: patterns (17 skills from `.pi/skills/update-skills/groups.yaml`)

## Tasks
- [x] T1 Precondición: cambios en 7 días → SÍ (amplio)
- [x] T2 Fase 0: groups.yaml OK; Context Reader → `.tmp/run5-context-summary.md`
- [ ] T3 Fase 1-2: 6 familias, Family Researchers (rounds de máx 4 concurrentes) → deltas en `.tmp/run5-delta-<family>.md`
- [ ] T4 Fase 3-4: Skill Updaters en lotes de 4 con guarda de idempotencia; tabla consolidada; umbral abort >5 fallos
- [ ] T5 Fase 5: skill-sync + validate:skills + commit + push + PR
- [ ] T6 Fase 6: verify-skills (17 skills → 3 sub-agentes) + reporte `.pi/automations/verify-reports/verify-patterns.md`

## Familia assignments
- F1 zod: zod-4, data-validation-patterns
- F2 typescript: typescript-advanced-types, typescript-expert
- F3 architecture: clean-architecture, clean-code, api-patterns, error-handling-patterns
- F4 state-cache-logs: state-machine-patterns, caching-strategies, logging-best-practices
- F5 web3-data: money-decimal-handling, idempotency-patterns
- F6 methodology: analyze-new-repo, code-review, systematic-debugging, verification-before-completion

## Last-touch dates (git log)
- 2026-10-06 (candidatas skip): analyze-new-repo, api-patterns, caching-strategies, clean-architecture, clean-code, code-review, logging-best-practices, money-decimal-handling, verification-before-completion, zod-4
- más antiguas: data-validation-patterns 09-22, error-handling-patterns 09-30, idempotency-patterns 09-22, state-machine-patterns 10-01, systematic-debugging 09-29, typescript-advanced-types 10-01, typescript-expert 10-01

## Evidence
- Context Reader: resumen en `.tmp/run5-context-summary.md` (500 palabras, stack pinned verificado contra package.json).
