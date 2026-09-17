# ODD — same-tier-matching

**Estado**: EN CURSO · **Creado**: 2026-09-17 · **Rama**: `refactor/same-tier-matching` · **Clasificación**: MODERADO-SUSTANCIAL (comportamiento en path crítico + specs type-check)

## Objetivo

Decisión de producto del director: **"Los jugadores solo se emparejan entre sí en el mismo nivel de apuesta"** — el cross-tier matching (fallback tier±1) no debe existir. Además, cerrar el hueco de cobertura: `specs/` entra en el type-check central.

## Problema y por qué

La maquinaria cross-tier (`cross-tier-match.ts` + `tryMatchTiered` + flag `MatchResult.crossTier`) existe solo en la cola in-memory (dev/BDD); el adaptador Redis (producción) nunca la tuvo. Resultado: comportamiento divergente dev vs producción y una superficie de API sin llamador de producción. El director la elimina como concepto. Hallazgo originado en el review de PR #1240 y decidido ahora.

## Decisión del director (grill skip — decisión explícita)

- NO cross-tier en ningún adaptador. Same-tier only.
- Specs se integra al type-check central.

## Alcance

- BORRAR: `apps/worker/src/matchmaking/cross-tier-match.ts`; `tryMatchTiered` de IMatchmakingQueue + queue.ts + redis-queue.ts; `MatchResult.crossTier`.
- REESCRIBIR (TDD RED primero): 4 escenarios de `specs/features/matchmaking/fifo-matching.feature` (L32, L49, L57, L66) → contrato nuevo: jugadores en tiers distintos NO se emparejan (queues intactas); same-tier funciona. Steps: `se intenta emparejar cross-tier para` y `el emparejamiento es cross-tier` → versiones same-tier (`se intenta emparejar para` + "no se empareja").
- TESTS: dual-entry-partner-type.test.ts (2º it → asertar NO cross-tier); redis-queue-mutation-coverage MK-RQ-29 (tryMatchTiered → tryMatch o eliminar).
- DOCS/código: comentario de divergencia en redis-queue.ts + seam comment (tryMatchTiered eliminado).
- CONFIG: raíz `package.json` → `"type-check": "turbo run type-check && tsc --noEmit -p specs/tsconfig.json"`.

## Restricciones

- Producción (Redis) NO cambia de comportamiento (ya era same-tier).
- Engine/bot ya usan tryMatch — sin cambios en callers de producción.
- TDD: RED confirmado (escenarios nuevos fallan con el código actual) antes de GREEN.
- Zero behavior change en producción; cambio de comportamiento SOLO en dev/mock in-memory.

## Checklist (IDs estables)

- [x] **T1** RED: reescribir los 4 escenarios fifo-matching.feature + steps c2-fifo/c2-matching al contrato same-tier-only → BDD falla con código actual (evidencia capturada).
- [x] **T2** GREEN: borrar cross-tier-match.ts, tryMatchTiered (interfaz+adapters), MatchResult.crossTier; arreglar fixtures/tests (dual-entry 2º it, MK-RQ-29); comentarios de divergencia fuera.
- [x] **T3** specs en type-check: raíz package.json + verificación.
- [ ] **T4** Verificación completa: lint 0, tsc ×3, type-check 5/5+specs, vitest matchmaking, BDD 344→nuevo conteo, caps ≤400.
- [ ] **T5** Commits work-unit + PR.

## Criterios de aceptación

1. BDD: escenarios reescritos en verde bajo el contrato same-tier-only.
2. `grep -rn "tryMatchTiered\|crossTier\|cross-tier-match" apps specs` (sin .stryker) → 0 hits.
3. Producción sin cambios de comportamiento (Redis ya era same-tier).
4. `pnpm type-check` incluye specs y pasa.
5. Evidencia honesta de RED antes de GREEN registrada.

## Progreso

- T1-T3 ✓ (writer): RED 3 escenarios fallando capturado; GREEN maquinaria fuera (cross-tier-match.ts borrado, tryMatchTiered+crossTier fuera, 18 ficheros +80/−551); writer halló 2 escenarios extra en queue-matching.feature + tryMatchTiered.test.ts (fuera de mi mapa). Verificación T4 padre: grep 0, lint 0, tsc ×3, type-check 5/5 + specs, 393 unit, 344 BDD.
- T4 ✓ (verificación padre completa).
- T5 ✓ COMPLETADO EN DOS FASES (post-mortem abajo): (a) PR #1241 (3fbc82b7+024279dd+c73cd200) llevó SOLO specs/world-split — el git add de apps/worker falló por el fichero nul y el git restore posterior destruyó los hunks sin commitear; (b) fix e0e9b5c5 en main completó la eliminación (interfaces tryMatch restaurado + tryMatchTiered/crossTier fuera, queue/redis limpios, tryMatchTiered.test.ts borrado, dual-entry contrato negativo, MK-Q-24/MK-RQ-29 fuera). GGA qwen3.6: PASSED. GGA qwen3.6: PASSED en su primera revisión. Los hooks-gate del chore sin review (config file, no en patrones). Nota T4b: el world-split del writer introdujo 2 regresiones capturadas y corregidas en la verificación padre (bdd-mock-redis-events.ts huérfano ya cubierto; pubsubBroadcastCaptures retipado Array<unknown>/number → restaurado unknown, semántica exacta de HEAD que acepta ambos usages).
