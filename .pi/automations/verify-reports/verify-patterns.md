# Verify-skills — Grupo patterns (2026-10-13)

Run: update-skills-patterns run 5 (deep refresh 2026-10-13). 17 skills del grupo;
verificacion dividida en 3 porciones (sub-agentes gentle-ai-verify, inline --no-agents,
read-only). Falsos positivos filtrados con evidencia adicional del orquestador.

## Tabla consolidada por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| analyze-new-repo | 8 | 0 | 0 | 0 | 0 | 100% | OK |
| api-patterns | 9 | 0 | 2 | 0 | 0 | 85% | OK (NImpl informativo) |
| caching-strategies | 6 | 0 | 2 | 0 | 0 | 60% | OK (NImpl informativo) |
| clean-architecture | 11 | 0 | 0 | 0 | 0 | 100% | OK |
| clean-code | 9 | 0 | 1 | 1 | 3 | 64% | Drift en nota de debt |
| code-review | 16 | 2 | 0 | 0 | 4 | 80% | Viol (con supresion documentada) |
| data-validation-patterns | 11 | 0 | 1 | 0 | 0 | 92% | OK |
| error-handling-patterns | 8 | 0 | 2 | 0 | 0 | 80% | OK |
| idempotency-patterns | 9 | 0 | 0 | 0 | 0 | 100% | OK |
| logging-best-practices | 12 | 0 | 0 | 0 | 0 | 100% | OK |
| money-decimal-handling | 8 | 0 | 2 | 0 | 0 | 80% | OK |
| state-machine-patterns | 10 | 0 | 0 | 0 | 0 | 100% | OK |
| systematic-debugging | 7 | 0 | 2 | 0 | 1 | 78% | OK |
| typescript-advanced-types | 7 | 0 | 2 | 0 | 0 | 78% | OK |
| typescript-expert | 7 | 3* | 0 | 0 | 0 | 70% | Ver triage (*) |
| verification-before-completion | 8 | 0 | 3 | 0 | 0 | 73% | OK |
| zod-4 | 10 | 0 | 3 | 0 | 0 | 77% | OK |

## VIOLATION / hallazgos con evidencia (triage incluido)

- [ ] clean-code/max-file-lines — 4 archivos en `apps/worker/src/` >400 lineas: `infra/slo.ts` (563), `duels/state.ts` (468), `events/processor.ts` (423), `games/pong/game-manager.ts` (403). Evidencia: `wc -l` 2026-10-13. Nota: `scripts/capture-golden-events.ts` (457) NO cuenta — exempto por scope (`apps/worker/scripts/` cae en exemption "scripts/" de clean-code SKILL.md:203). La nota de rules.yaml "4 source files exceed 400" cuenta 4 pero la MEMBRESIA cambio (duel-reaper.ts se dividio, processor.ts/pong entraron) => DRIFT de nota, no de contador.
- [ ] code-review/d1-wide-event-missing — `console.warn` en `apps/worker/src/infra/activity-feed.ts:99` y `apps/worker/src/infra/otel-logs.ts:128`. Triage: son fallbacks de la propia infraestructura de logging (cuando OTLP/logger falla, console.warn es el unico canal) — intencionales y comentados. Se aceptan como excepcion documentada; registrar exemption en la regla o en GGA para no repetir el hallazgo.
- [ ] typescript-expert/no-implicit-any — 6 coincidencias de grep. Triage: `mock-redis-events.ts:15,24,27,42` esta en `apps/worker/test-support/` (test-infra exempta per clean-code SKILL.md:203). `vrf-request-machine.ts:162` y `ws/handlers.ts:264` son `any` EXPLICITOS con `biome-ignore lint/suspicious/noExplicitAny` + justificacion (tipos opacos de XState v5 / ws.send). => FALSO POSITIVO como violacion neta; FP de la regla del skill (deberia ignorar supresiones documentadas o scope a production real).
- [ ] typescript-expert/strict-true — `apps/worker/tsconfig.json` no repite `"strict": true`; hereda del root `tsconfig.json:9` que si lo tiene (`extends` en linea 2). => FALSO POSITIVO: la regla objetivo ("Next.js 16 rewrites tsconfig") aplica a apps/web, no a configs con extends. Regla necesita scope mas fino.
- [ ] typescript-expert/module-resolution-bundler — `apps/worker/tsconfig.json:8` usa `nodenext` deliberadamente (servicio Node, no Next.js/Turbopack); la regla apunta `**/tsconfig.json` pero su rationale ("Next.js 16 + Turbopack") solo aplica a apps/web (root tsconfig.json:8 = bundler). => DEFECTO DE ALCANCE DE LA REGLA en rules.yaml del skill (decisión humana: restringir target a `apps/web/**`), no defecto de codigo.

## NOT_IMPL (informativo — documentado en skill, no implementado en repo)

- [ ] api-patterns/cursor-pagination, api-patterns/opaque-cursors — sin nextCursor/keyset en `apps/web/src/history/lib/pagination-math.ts:38` (solo offset Math.max).
- [ ] caching-strategies/singleflight — sin cache-stampede singleflight; `inflight` existente es dedupe de resolucion de duelo, no de cache.
- [ ] data-validation-patterns/looseObject-forward-compatible — `z.looseObject()` sin uso en `packages/shared/src/schemas/` (grep 0).
- [ ] error-handling-patterns/cause-chain — lecturas de `error.cause` existen (`bot.ts:230`, `engine-analysis.ts:332`) pero ningun `new Error(msg, { cause })` de escritura.
- [ ] error-handling-patterns/result-type — sin neverthrow/`Result<T,E>` monadico; se usan plain-object result types (`DuelLockResult`).
- [ ] money-decimal-handling/parseUnits-not-float — chequeo negativo (anti-patron ausente) = OK real.
- [ ] money-decimal-handling/remainder-last — `packages/shared/src/lib/format.ts:36-40` implementa remainder-last con `total % n` + addicion, no con patron regex `total - x - y` => regex de la regla desalineada con la implementacion (ajustar expect en rules.yaml).
- [ ] money-decimal-handling/bigint-replacer — `bigintReplacer` centralizado no implementado en produccion (serializacion via toString() inline).
- [ ] systematic-debugging/git-bisect, systematic-debugging/vitest-inspect — capacidades de tooling, sin artefacto versionable.
- [ ] typescript-advanced-types/const-type-params — sin `<const T` en repo; typescript-advanced-types/type-testing — `brands.test-d.ts` usa `expect` no `expectTypeOf`.
- [ ] verification-before-completion/aderyn-static-analysis (aderyn solo docs), jscpd-dry-gate (script vive en root `package.json:52`, target de regla `apps/*/package.json`), accounting-invariant (invariante en `contracts/foundry/invariant/AccountingInvariant.t.sol:10` con otro texto literal).
- [ ] zod-4/loose-record, overwrite-normalization, interface-recursive — features documentadas sin uso actual en repo.

## Verificacion post-refresh (claims escritos hoy, contrastadas contra repo)

- [x] zod-4/data-validation-patterns "Zod 4.6.7 latest, repo ^4.6 resuelve 4.6.5" — coincide con `pnpm-lock.yaml` y release notes v4.6.6/v4.6.7 (github.com/colinhacks/zod/releases).
- [x] error-handling-patterns "repo pinna 4.0.0-rc.115" — `apps/worker/package.json:33`; imports `from 'effect'` en `apps/worker/src/infra/cb-state-machine.ts:14` confirman uso activo.
- [x] money-decimal-handling "viem 2.57.5 latest; repo 2.56.7" — lockfile resuelve 2.56.7; release notes 2.57.4/2.57.5 patch-only confirmadas.
- [x] systematic-debugging "Node 24 / Vitest 5 / viem 2.56" — root `package.json` engines `24.x`; vitest `^5.0.1` en shared/worker/web; viem `^2.56.7`.

## Follow-ups sugeridos (no bloquean)

- [ ] Reescribir el scope de las 3 reglas de typescript-expert (strict-true, module-resolution-bundler, no-implicit-any) — decision humana, fuera del alcance de este run (skill del grupo patterns actualizada solo por delta de versiones).
- [ ] Registrar la exception de `console.warn` como fallback de logger en code-review/d1-wide-event-missing.
- [ ] Actualizar nota `clean-code/max-file-lines` (membresia actual: slo.ts, state.ts, processor.ts, pong/game-manager.ts).
- [ ] Prexistente (ajeno a este run): validate:skills group-orphan — agent-harness-construction, latency-critical-systems sin grupo.
