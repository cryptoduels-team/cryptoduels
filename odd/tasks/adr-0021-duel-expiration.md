# Feature: ADR-0021 — Duel expiration y refunds permissionless

**Creado:** 2026-11-26 · **ADR:** `docs/adr/0021-duel-expiration-and-permissionless-refunds.md` (estado Propuesto)
**Objetivo:** implementar el ciclo `ACTIVE → EXPIRED` con refund permissionless
de ambos stakes, eliminando la clase "duelo skill colgado para siempre".
**Rama:** `feat/adr-0021-duel-expiration` (desde `docs/rea-platform-study`).

## Estado real del código (hallazgo clave de la exploración)

- Juegos instantáneos YA tienen liveness permissionless:
  `announceFallback` (cualquiera tras 2×FALLBACK_MIN_AGE) + `executeFallback`.
  Regla de producto vigente: "a matched duel ALWAYS resolves".
- `cancelDuel` (skill, participante, tras CANCEL_DELAY) y `emergencyCancel`
  (operator) existen.
- **Hueco real:** duelo skill donde NINGÚN participante actúa queda en ACTIVE
  eterno — bloquea `inDuel` de ambos jugadores para siempre y congela
  `activeDuelCount` (que a su vez bloquea upgrades). No hay path
  permissionless para skill games.

## Decisiones de implementación (derivadas de la ADR + exploración)

1. `EXPIRED` se **añade al final** del enum `DuelStatus` (mismo uint8, sin
   reordenar: compatibilidad de storage layout con el sentinel test).
2. Sin campos nuevos en el struct `Duel`: deadline calculado como
   `createdBlock + duelExpirationBlocks` (var global nueva, no per-tier).
   **Desviación menor de la ADR** (que decía per-tier en TierConfig): un solo
   valor global con bounds `MAX_*` es más simple, uniforme y no toca el ABI de
   gestión de tiers. Documentado en el commit.
3. `expireDuel(duelId)`: permissionless, NEVER paused, no reentrante, exige
   `status == ACTIVE` y `block.number >= createdBlock + duelExpirationBlocks`;
   refund íntegro 2×amount (sin fee — la fee solo se cobra en resolución con
   resultado); limpia `vrfRequestHash` (comentario del mapping pending-request),
   `inDuel` a false, `activeDuelCount--`, emite `DuelExpired(duelId)`.
4. El deadline debe superar con margen la ventana del fallback (2×300 + 200
   reveal + margen): default propuesto 7200 bloques (~4h @ 2s), ajustable por
   admin con bounds.
5. Late VRF callback tras EXPIRED ya cubierto por la rama `LateVrfCallback`.
6. Worker/web fuera de alcance de esta ADR (evento nuevo aditivo; integración
   posterior).

## Tareas

- [x] T1 — RED: tests que fallan (unit: expire permissionless, deadline,
      refund exacto sin fee, reverts; e2e/edge: skill duel expirado con late
      seed; instant duel: fallback gana antes del deadline).
- [x] T2 — GREEN: enum + `duelExpirationBlocks` + setter + `expireDuel`.
- [x] T3 — Suite completa verde: unit + invariants (incl. contabilidad
      `sum(balances)+totalEscrow+fees`) + sentinel de storage layout.
- [x] T4 — Verificación independiente (verify agent): suite completa + slither.
- [x] T5 — Work-unit commits: `5e5d4c76` (feat: implementación) y `b5b5955d`
      (fix: corrección R3-storage-shift — colocación slot-compatible del var,
      patrón V8 del propio repo) en `feat/adr-0021-duel-expiration`. GGA code
      review del pre-commit: PASSED. Verificación independiente: VERIFIED (9/9;
      aderyn UNAVAILABLE en este host — deuda WSL).
      Review nativa (lineage review-6e77146d834dda5e): refuter detectó el CRITICAL
      de storage-shift, correction plan de 32 líneas aplicado, validator aprobó;
      5 hallazgos informativos diferidos (admin-untested, invariant-omits-fees,
      late-event-unasserted, migration-untethered, vrfhash-clear).
      Segunda review nativa (lineage review-cd193fc7885ec770, target acumulado con
      docs): refuter detectó R3-reinit-version-mismatch CRITICAL — reinitializer(7)
      revertiría en proxies ya reinitializados por la serie V7/V8 dejando la
      ventana a 0 (drain instantáneo). Corrección `abed3fa9`: guard
      DuelExpirationNotSeeded con ventana 0 (0 = expiración deshabilitada, setter
      acepta 0 como kill-switch), seeding movido a reinitializer(9), +2 tests
      (suite 513 passing). Validator aprobó; 4 hallazgos informativos diferidos.
      Fase 2 (integración worker, commit `38039878`): R3-001 corregido
      (`04de9fd6`, floor MIN_DUEL_EXPIRATION_BLOCKS=900), evento DuelExpired
      integrado end-to-end (shared, abi, processor + commands/expired.ts,
      reaper self-heal + attemptExpire permissionless como último recurso,
      env DUEL_EXPIRATION_BLOCKS). Verify agent: VERIFIED tras corregir el
      test de la state machine en shared. Review nativa del candidato
      completo (lineage review-b360bfbbf16ac0c6): approved directo; 5
      hallazgos informativos diferidos (contract-reason-mismatch WARNING,
      expire-ws-reason-coupling, reinit-unchanged-value-event,
      selfheal-fabricated-winner WARNING, test-invariant-omits-fees WARNING).

## Fuera de alcance
- Worker/web; subastas de incentivo (patrón 4 de la ADR); cambios de fees.
