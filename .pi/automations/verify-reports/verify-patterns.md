# Verify-skills — Grupo patterns (2026-12-01)

Run: update-skills --deep --group patterns (auto-a-skills-patterns-run-13). PR #1783.
Ejecución: 3 sub-agentes read-only inline (--no-agents), 18 skills, ~220 reglas verificadas contra el código real.
Fuente de las tablas: porciones 1-3 de verify-skills (mx40or0x-q/r/s). `pnpm check:rules`: 958 evaluadas, stale 0.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| typescript-expert | 10 | 0 | 2 | 0 | 0 | 83% (10/12) | Completo (NImpl mecánicos: strict heredado por extends; decorators estándar) |
| typescript-advanced-types | 8 | 1 | 0 | 0 | 0 | 89% (8/9) | Violation! (`: any` solo en tests/test-support/specs; cero en producción) |
| zod-4 | 16 | 0 | 0 | 0 | 0 | 100% (16/16) | Completo |
| data-validation-patterns | 14 | 0 | 0 | 0 | 0 | 100% (14/14) | Completo |
| caching-strategies | 15 | 0 | 0 | 0 | 0 | 100% (15/15) | Completo |
| money-decimal-handling | 11 | 0 | 0 | 0 | 0 | 100% (11/11) | Completo (2 regex anchas: ruido, no defecto) |
| state-machine-patterns | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| error-handling-patterns | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| idempotency-patterns | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| logging-best-practices | 14 | 1 | 0 | 0 | 0 | 93% (14/15) | Violation! (2 console.log en tooling dev/test; FP probable de target) |
| api-patterns | 10 | 0 | 0 | 0 | 0 | 100% (10/10) | Completo |
| analyze-new-repo | 9 | 0 | 0 | 0 | 0 | 100% (9/9) | Completo |
| clean-code | 13 | 1 | 0 | 0 | 2 | 93% (13/14) | Violation! (mecánica FP: `any` en tests; Unk: english-identifiers, no-magic-numbers) |
| clean-architecture | 15 | 0 | 0 | 0 | 0 | 100% (15/15) | Completo |
| code-review | 17 | 8 | 0 | 0 | 0 | 68% (17/25) | Violation! (2 reales: casino-terminology, TODO sin issue; 6 FP de contexto/diseño) |
| delete-comment | — | — | — | — | — | — | [SKIP] skill sin rules.yaml (procedimiento del repo) |
| systematic-debugging | 9 | 1 | 0 | 0 | 0 | 90% (9/10) | Violation! (regla invertida genie-behavior-guard; FP mecánico) |
| verification-before-completion | 15 | 0 | 0 | 0 | 0 | 100% (15/15) | Completo |

Nota: las violaciones de severidad error de este run son defectos de target/regla o código preexistente, no regresiones del refresh de skills (los diffs de este run solo tocan .pi/skills/**).

## Hallazgos abiertos

- [ ] `code-review/d1-casino-terminology` (error) — `subgraph/src/mapping.ts:183` (comentario "wager"; también `apps/web/src/shared/lib/format.property.test.ts:42`) — decidir: renombrar la prosa del comentario o excluir comentarios del patrón de la regla.
- [ ] `typescript-advanced-types/unknown-not-any` (error) — `contracts/test/*`, `apps/worker/test-support/mock-redis-events.ts:15,24,27,42`, `specs/step-definitions/game-resolution/*.steps.ts` — cero instancias en src de producción; alinear el target con `typescript-expert/no-implicit-any` (excluir `*.test.ts`, `test-support/**`, `specs/**`).
- [ ] `clean-code/no-implicit-any` (error) — mismos hits que unknown-not-any (regla duplicada) — refinar target, no tocar código.
- [ ] `logging-best-practices/no-unstructured-strings` (error) — `apps/web/e2e/cls-measurement.spec.ts:259`, `apps/worker/tests/golden/make-synthetic-fixtures.ts:262` — tooling dev/test, no servicios; refinar target a `apps/*/src/**` y el gate queda 15/15.
- [ ] `logging-best-practices/otel-v3` (defecto de regla) — expect regex imposible (`'"@opentelemetry/sdk-metrics": "[23'` exige bracket inexistente en package.json) — corregir expect a `2\.12`; el pin real 2.12.0 satisface la intención.
- [ ] `code-review/d1-wide-event-missing` (defecto de regla) — lista de exenciones desactualizada: los fallbacks console hoy viven en `infra/otel.ts`, `infra/log-file-path.ts`, `logger.ts` (biome permite error/warn/info; 0 `console.log/debug` en repo) — actualizar exenciones o reancorar al allowlist de biome.json.
- [ ] `code-review/d2-jscpd-semantic-clone` (defecto de regla) — regex `function.*create.{20,}` detecta naming, no clones; el gate real es `pnpm check:semantic` — retirar la regla-proxi o reancorarla a jscpd.
- [ ] `systematic-debugging/genie-behavior-guard` (warn) — anti-pattern `expect|assert` dispara en cualquier test válido; regla invertida — reformular como paso de proceso, no como patrón de código.
- [ ] `typescript-expert/strict-true` + `decorators-standard` (NOT_IMPL mecánicos) — `apps/web/tsconfig.json` hereda por `extends` y no declara claves explícitas (Next 16 reescribe tsconfig) — decidir si la regla exige declaración explícita o acepta herencia efectiva.

## Traspasado desde el run anterior (2026-11-24)

- [x] `clean-code/no-implicit-any` + `typescript-advanced-types/unknown-not-any` (`: any` en producción) — RESUELTO: verificación 2026-12-01 — cero `: any` en src de producción (solo tests/test-support/specs); el residuo es mismatch de target y queda como hallazgo nuevo de refinement.
- [ ] `clean-code/max-file-lines` — SIGUE ABIERTO desde 2026-11-24: F3-G7 pre-push lista 7 archivos sobre límite (slo.ts 563, state.ts 451, game-manager.ts 403…); el ratchet diferencial no obliga hasta tocarlos.
- [ ] `typescript-expert/strict-true` — SIGUE ABIERTO desde 2026-11-24: NOT_IMPL reproducido este run (heredado por extends, ver hallazgo abierto).
- [ ] `code-review/d1-curl-shell-exec` — SIGUE ABIERTO desde 2026-11-24: mismos 4 hits (docs/runbooks propios + aderyn-analysis/SKILL.md:46); FP de intención, candidato a refinement de regla.
- [ ] `clean-code/no-emoji-ui` — SIGUE ABIERTO desde 2026-11-24: sin evidencia de cierre este run; decisión de producto pendiente (RockPaperScissorsVisual.tsx).
- [x] `zod-4/strict-object` — RESUELTO: grep `\.strict\(|\.passthrough\(` vacío sobre `**/*.ts` (2026-12-01); la línea citada del run anterior era stale (`level: z.enum(...)`).
- [ ] `code-review/d2-dead-code` — SIGUE ABIERTO desde 2026-11-24 (parcial): `apps/worker/scripts/capture-golden-events.ts:38` TODO(deploy) persiste (esperado hasta mainnet); `brands.test-d.ts:16` ya no se reporta.
- [ ] `typescript-advanced-types/const-type-params` (warn) — SIGUE ABIERTO desde 2026-11-24: llm-eval OK por 0 instancias (sin uso).
- [ ] `zod-4/loose-record`, `zod-4/overwrite-normalization`, `zod-4/interface-recursive` — SIGUE ABIERTO desde 2026-11-24: APIs documentadas sin uso en código.
- [ ] `data-validation-patterns/looseObject-forward-compatible` (warn) — SIGUE ABIERTO desde 2026-11-24: sin uso en `packages/shared/`.
- [ ] `money-decimal-handling/usdc-formatter-es-ES` (warn) — SIGUE ABIERTO desde 2026-11-24: no re-verificado este run (drift de target: formatter compartido vs local).
- [ ] `systematic-debugging/vitest-inspect` (info) — SIGUE ABIERTO desde 2026-11-24: capability existe (`test:inspect`), patrón sin uso.
- [ ] `systematic-debugging/git-bisect` (info) — SIGUE ABIERTO desde 2026-11-24: harness real es `scripts/bisect.mjs`, fuera del target `**/*.sh`.

## Reglas STALE nuevas

0 — ninguna. Fuente: `pnpm check:rules` (958 evaluadas, 0 stale, 0 unresolved). Solo cuenta lo que estaba verde en el run anterior.
