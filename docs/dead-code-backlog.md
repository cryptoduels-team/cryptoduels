---
Currency: 2026-11-06 (rev4: knip baseline gate replaces the jscpd advisory scan)
---

# Backlog: código muerto en apps/ (jscpd 5.4 --dead-code)

> **Clase: X (registro)**

Inventario triaged (rev 2) de los hallazgos de `pnpm check:dead-code`. La rev 1
usaba execSync vía cmd.exe que rompía el escape de comillas dobles y ocultaba
importadores (56 A falsos). La rev 2 usa spawnSync sin shell — verificación
de sanidad incluida en el historial git (batch 1 revertido íntegro).

## Reproducción

```bash
pnpm exec jscpd . --dead-code --reporters json -s
node scripts/deadcode-triage.mjs > triage.json
```

## Resumen (rev 2)

| Bucket | Archivos | Líneas | Acción |
|---|---|---|---|
| A — sin referencias | 5 | 485 | Borrado directo (batch 1) |
| B — solo sus tests | 83 | 4829 | Borrar módulo + test (batch 2) |
| C — referencias reales | 26 | 1442 | NO borrar |
| D — solo docs/.pi | 1 | 22 | Decisión de producto |

## Batch 1 — bucket A

| Archivo | Líneas |
|---|---|
| `apps/web/src/games/hooks/use-game-config.ts` | 53 |
| `apps/web/src/shared/hooks/useOnActivation.ts` | 52 |
| `apps/web/src/shared/lib/scroll-animate.ts` | 49 |
| `apps/worker/scripts/e2e-matchmaking-driver.ts` | 268 |
| `apps/worker/src/duels/draw-seed-abi.ts` | 63 |

## Batch 2 — bucket B (módulo + su test)

| Archivo | Líneas |
|---|---|
| `apps/web/app/(matchmaking)/MatchmakingActivity.tsx` | 11 |
| `apps/web/src/duels/hooks/use-duel-history.ts` | 48 |
| `apps/web/src/duels/ui/DuelHeader.tsx` | 62 |
| `apps/web/src/duels/ui/DuelResultVerifier.tsx` | 79 |
| `apps/web/src/duels/ui/VerifyContent.tsx` | 114 |
| `apps/web/src/games/interpret-seed.ts` | 31 |
| `apps/web/src/history/data/game-config.ts` | 32 |
| `apps/web/src/history/lib/duel-columns-coverage.ts` | 25 |
| `apps/web/src/landing/LiveActivityFeed.tsx` | 114 |
| `apps/web/src/shared/hooks/use-scroll-restoration.ts` | 31 |
| `apps/web/src/shared/hooks/use-simulate-write.ts` | 65 |
| `apps/web/src/shared/hooks/useSessionGuard.ts` | 43 |
| `apps/web/src/shared/lib/cache-signal.ts` | 33 |
| `apps/web/src/shared/lib/connection-status-config.ts` | 85 |
| `apps/web/src/shared/lib/create-context-hook.ts` | 29 |
| `apps/web/src/shared/lib/feature-flags.ts` | 13 |
| `apps/web/src/shared/lib/format-player-name.ts` | 63 |
| `apps/web/src/shared/lib/hydration-state.ts` | 30 |
| `apps/web/src/shared/lib/inbox.ts` | 89 |
| `apps/web/src/shared/lib/infinite-query-options.ts` | 44 |
| `apps/web/src/shared/lib/invalidate-contract-read.ts` | 29 |
| `apps/web/src/shared/lib/motion-tokens.ts` | 34 |
| `apps/web/src/shared/lib/motion-variants.ts` | 55 |
| `apps/web/src/shared/lib/page-metadata.ts` | 61 |
| `apps/web/src/shared/lib/prefetch-query.ts` | 38 |
| `apps/web/src/shared/lib/query-boundary.tsx` | 52 |
| `apps/web/src/shared/lib/query-error-boundary.tsx` | 67 |
| `apps/web/src/shared/lib/read-contract-query-key.ts` | 59 |
| `apps/web/src/shared/lib/schedule-after-response.ts` | 35 |
| `apps/web/src/shared/lib/suspense-query-options.ts` | 37 |
| `apps/web/src/shared/lib/toast-promise-config.ts` | 73 |
| `apps/web/src/shared/lib/track-web-vital.ts` | 49 |
| `apps/web/src/shared/lib/use-focus-trap.ts` | 96 |
| `apps/web/src/shared/lib/use-pending-mutations.ts` | 40 |
| `apps/web/src/shared/lib/use-promise.ts` | 31 |
| `apps/web/src/shared/lib/verification-reducer.ts` | 83 |
| `apps/web/src/shared/lib/with-server-rethrow.ts` | 35 |
| `apps/web/src/shared/ui/CopyButton.tsx` | 63 |
| `apps/web/src/shared/ui/MagneticButton.tsx` | 92 |
| `apps/web/src/shared/ui/PendingButton.tsx` | 32 |
| `apps/web/src/shared/ui/PrefetchLink.tsx` | 40 |
| `apps/web/src/shared/ui/badge.tsx` | 46 |
| `apps/web/src/shared/ui/card.tsx` | 77 |
| `apps/web/src/shared/ui/input.tsx` | 21 |
| `apps/web/src/shared/ui/separator.tsx` | 28 |
| `apps/web/src/wallet/deposit/__fixtures__/depositFlow.ts` | 57 |
| `apps/web/src/wallet/hooks/use-pending-mutations.ts` | 30 |
| `apps/web/src/wallet/hooks/useBalanceInvalidation.ts` | 72 |
| `apps/web/src/wallet/hooks/useDepositFlow-test-helpers.ts` | 104 |
| `apps/web/src/wallet/hooks/useUsdcBalance.ts` | 51 |
| `apps/web/src/wallet/hooks/useWallet.ts` | 32 |
| `apps/web/src/wallet/lib/verify-events.ts` | 100 |
| `apps/web/src/wallet/ui/RnsAddressInput.tsx` | 112 |
| `apps/web/src/wallet/withdraw/withdraw-test-harness.tsx` | 95 |
| `apps/web/src/ws/lib/ws-parse-payload.ts` | 47 |
| `apps/web/src/ws/state/ws-external-store.ts` | 42 |
| `apps/worker/src/chess/anti-cheat-engine.ts` | 46 |
| `apps/worker/src/chess/anti-cheat-postgame.ts` | 42 |
| `apps/worker/src/concurrency/balance-debounce.ts` | 48 |
| `apps/worker/src/duels/creator-test-helpers.ts` | 71 |
| `apps/worker/src/duels/duel-reaper-test-helpers.ts` | 92 |
| `apps/worker/src/errors/contract-error-walker.ts` | 54 |
| `apps/worker/src/errors/duel-error.ts` | 66 |
| `apps/worker/src/errors/error-collector.ts` | 34 |
| `apps/worker/src/errors/fee-calculator.ts` | 48 |
| `apps/worker/src/errors/with-fallback.ts` | 34 |
| `apps/worker/src/events/event-dedup-redis.ts` | 37 |
| `apps/worker/src/events/event-dedup.ts` | 29 |
| `apps/worker/src/events/listener-mutation-coverage-test-helpers.ts` | 54 |
| `apps/worker/src/events/processor-test-helpers.ts` | 205 |
| `apps/worker/src/events/usdc-proxy-monitor.ts` | 92 |
| `apps/worker/src/games/pong/load.harness.ts` | 177 |
| `apps/worker/src/infra/guard-spread.ts` | 33 |
| `apps/worker/src/infra/singleflight.ts` | 54 |
| `apps/worker/src/infra/verify-event.ts` | 121 |
| `apps/worker/src/infra/with-idempotency.ts` | 81 |
| `apps/worker/src/infra/ws-log-context.ts` | 38 |
| `apps/worker/src/matchmaking/bot-test-helpers.ts` | 48 |
| `apps/worker/src/matchmaking/matchmaking-invariants-test-helpers.ts` | 23 |
| `apps/worker/src/matchmaking/waitingTime-helpers.ts` | 62 |
| `apps/worker/src/redis/leaderboard.ts` | 64 |
| `apps/worker/src/ws/queries/queue-stats.ts` | 31 |
| `apps/worker/src/ws/saga/create-duel-saga-test-helpers.ts` | 89 |

## Bucket C — NO borrar

| Archivo | Referencias (muestra) |
|---|---|
| `apps/web/src/duels/ui/PrizeDisplay.tsx` | apps/web/src/duels/ui/DuelResultVerifier.tsx |
| `apps/web/src/wallet/error.tsx` | apps/web/src/shared/lib/query-error-boundary.tsx, apps/web/src/shared/ui/ErrorBoundary.tsx |
| `apps/web/src/wallet/types.ts` | SKILL.md.bak, apps/web/app/(app)/practica/page.tsx, apps/web/src/duels/data/mock-duel.ts |
| `apps/worker/src/chess/chess-pgn-utils.ts` | apps/worker/src/chess/anti-cheat-postgame.ts, apps/worker/src/chess/engine-metrics.ts |
| `apps/worker/src/chess/engine-metrics.ts` | apps/worker/src/chess/anti-cheat-engine.ts |
| `apps/worker/src/games/pong/clock-ticker.ts` | apps/worker/src/chess/bootstrap-chess.ts, specs/step-definitions/game-resolution/pong-ticker.steps.ts |
| `apps/worker/src/infra/backoff.ts` | specs/step-definitions/matchmaking/matchmaking-c3-reconnect.ts |
| `apps/worker/src/infra/redis-pubsub.ts` | specs/step-definitions/events/pubsub-broadcast.steps.ts, specs/step-definitions/events/pubsub-sharding.steps.ts |
| `apps/worker/test-support/mock-fn.ts` | apps/worker/test-support/mock-redis-lua.ts, specs/step-definitions/game-resolution/pong-resolution-game.steps.ts, specs/step-definitions/game-resolution/pong-resolution-validation.steps.ts |
| `apps/worker/test-support/mock-redis-commands.ts` | apps/worker/test-support/mock-redis-store.ts |
| `apps/worker/test-support/mock-redis-events.ts` | apps/worker/test-support/mock-redis-store.ts |
| `apps/worker/test-support/mock-redis-lua.ts` | apps/worker/test-support/mock-redis-store.ts |
| `apps/worker/test-support/mock-redis-pipeline.ts` | apps/worker/test-support/mock-redis-store.ts |
| `apps/worker/test-support/mock-redis-store.ts` | apps/worker/test-support/mock-redis-commands.ts, apps/worker/test-support/mock-redis-lua.ts |
| `apps/web/src/history/lib/history-reducers.ts` | apps/web/src/history/ui/HistoryContent.tsx |
| `apps/web/src/practice/types.ts` | SKILL.md.bak, apps/web/app/(app)/practica/page.tsx, apps/web/src/duels/data/mock-duel.ts |
| `apps/web/src/shared/lib/format.ts` | apps/web/src/games/chess/ChessGame.tsx, apps/web/src/matchmaking/ui/PlayerVsPlayer.tsx, apps/web/src/shared/hooks/useBatchRnsNames.ts |
| `apps/web/src/shared/ui/dialog.tsx` | apps/web/src/wallet/connect/ConnectWalletModal.tsx |
| `apps/web/src/shared/ui/table.tsx` | SKILL.md.bak, apps/web/src/shared/ui/DataTable.tsx |
| `apps/worker/src/events/effect-listener-resilience.ts` | apps/worker/src/events/event-replay.ts, apps/worker/src/events/listener.ts |
| `apps/worker/src/infra/redis.ts` | apps/worker/src/bootstrap.ts, apps/worker/src/health/bootstrap-health.ts |
| `apps/worker/src/matchmaking/domain/bot-network-gate.ts` | apps/worker/src/config/env-validator.ts |
| `apps/worker/src/matchmaking/bot.ts` | apps/worker/src/bootstrap.ts, apps/worker/src/chess/bootstrap-chess.ts, apps/worker/src/games/pong/bootstrap.ts |
| `apps/worker/src/operator/rbf.ts` | apps/worker/src/operator/effect-operator-resilience.ts |
| `apps/worker/src/ws/schemas.ts` | apps/worker/src/ws/auth-handlers.ts, apps/worker/src/ws/handlers.ts |
| `apps/worker/src/ws/zod-errors.ts` | apps/worker/src/ws/handlers.ts |

## Bucket D — decisión de producto

| Archivo | Referencia documental |
|---|---|
| `apps/worker/src/infra/idempotency.ts` | .pi/skills/idempotency-patterns/SKILL.md |

## Protocolo de borrado

Se ejecutó en esta misma rama: re-triage previo (obligatorio) detectó el bug
del matcher rev 1 y evitó borrar ~47 archivos vivos. Cada batch va con suite
completa + build + DRY gate como red de seguridad.

## Estado de ejecución (2026-10-04)

| Item | Estado |
|---|---|
| Batch 1 (bucket A rev2: 5 archivos) | ✅ ejecutado (02919de9) |
| Chess anti-cheat chain (4 módulos + 2 tests) | ✅ ejecutado (1d614a8a) — decisión: la cadena completa estaba muerta; multigame.ts vivo se conserva; diseño preservado en skill + git |
| Batch 2 v1 (83 B) | ❌ revertido — el bucket B mezclaba helpers de infraestructura de test con pares módulo+test-propio |
| Batch 2 v2 (69 pares own-test, 139 archivos) | ✅ ejecutado (bcdf120e) — tsc limpio en web y worker |
| Helpers de infraestructura de test (12) | ⛔ CONSERVADOS — usados por suites vivas; lista en batch2-infra (historial git). Reclasificar cuando las suites se consoliden |
| Bucket C (24 con referencias reales) | ⛔ NO borrar |
| Bucket D (1, docs-only) | decisión de producto pendiente |
| packages/shared (~29 hallazgos en runs previos) | fuera de alcance de este backlog (apps/) — pasar el mismo protocolo en una sesión futura |

Lección registrada: la verificación por especificador necesita shell=off
(spawnSync) en Windows; execSync/cmd.exe ocultaba imports con comillas dobles.

## Ejecución packages/shared (2026-10-04, director aprobó replicar protocolo)

| Item | Estado |
|---|---|
| Batch shared (19 pares own-test, 38 archivos, ~541 líneas) | ✅ ejecutado (c5099528) |
| packages/shared/src/testing/find-message.ts | ⛔ CONSERVADO — infra de test usada por suites del worker |
| Bucket C (7: format.ts, schemas/file.ts, constants/games, tiers, pong constants/physics, ws-error-codes) | ⛔ NO borrar |
| Verificación | tsc limpio ×3 (shared/web/worker) · build verde · web 2018 + worker 2495 + shared 467 tests · DRY gate GREEN |

Nota: scripts/deadcode-triage.mjs ahora acepta scope como argv[2]
(`node scripts/deadcode-triage.mjs report.json packages/shared/`).

## Gate knip con baseline (2026-11-06)

`check:dead-code` pasó de `jscpd --dead-code --threshold 100` a knip 6.44.0
pineado. El motivo es medido, no estilístico: **un umbral del 100 % tolera todos
los hallazgos**, así que el gate anterior no podía fallar nunca, y además ningún
workflow lo invocaba (la única mención en CI era un comentario en `dry-gate.yml`
que lo describía como advisory).

knip resuelve imports reales, que es la clase de defecto que ni Biome ni `tsc`
ven: un fichero o un export que nada alcanza.

### Por qué hay una baseline

knip no tiene modo "solo nuevo" (`--max-issues` compara un total). Bloquear por
el total fallaría cada PR hasta pagar la deuda entera, y un gate que nadie puede
satisfacer se aprende a saltar — el mismo destino que ya tuvo
`check:dead-code`. `scripts/knip-gate.mjs` compara contra `.knip-baseline.json`:

- **bloquea** lo que no está en la baseline;
- **reporta** lo que ya no coincide, para que la baseline encoja en vez de
  podrirse;
- `pnpm check:dead-code:baseline` la regenera a mano, de forma deliberada.

Mismo patrón que `dry-gate.yml`: la atención del revisor escala con el cambio, no
con la deuda heredada.

### Deuda heredada: 70 hallazgos

| Tipo | N | Nota |
|---|---|---|
| files | 16 | 5 en `src/`, 6 scripts raíz, 5 ficheros de trabajo en `specs/` |
| exports | 27 | exports sin consumidor fuera de su fichero |
| types | 21 | tipos sin consumidor |
| dependencies | 2 | `jose` (worker), `nanoid` (shared) |
| devDependencies | 4 | `@commitlint/cli`, `@cucumber/cucumber`, `nanoid`, `vite` |

Los 16 ficheros, verificados a mano. **Están en la baseline** — es donde el gate
apunta la deuda conocida — y no se borraron en este cambio:

| Fichero | Diagnóstico |
|---|---|
| `apps/worker/src/infra/idempotency.ts` | 0 imports en todo el árbol |
| `apps/worker/src/ws/saga/build-saga-deps.ts` | `buildSagaDeps` solo aparece en comentarios y en un test que afirma su texto |
| `apps/worker/src/duels/skill-game-type-abi.ts` | 0 imports |
| `apps/web/src/landing/sections.ts` | 0 imports |
| `apps/web/src/wallet/types.ts` | 0 imports |
| `scripts/analyze-bdd.{cjs,js}`, `parse-bdd.cjs`, `inspect-steps.cjs`, `list-features.cjs`, `check-strict.cjs` | 0 referencias en el repo, incluida la documentación |
| `specs/step-definitions/auth/_*.{cjs,mjs,mts}` | ficheros de trabajo (incluye `_write_auth_balance2.cjs`) |

Ninguno se borró en este cambio: borrar código ajeno al gate es otra decisión y
otro riesgo. Quedan como backlog con nombre y dueño.

### Lo que la configuración NO oculta

Tres ajustes eliminan falsos positivos estructurales, y cada uno está justificado:

- **`entry` por workspace** (487 → 212 hallazgos). Los scripts de `contracts/`,
  `specs/step-definitions/` y `scripts/e2e-integration/` se cargan por CLI
  (hardhat-deploy, cucumber, k6), así que ningún import los alcanza.
- **`ignoreExportsUsedInFile: true`** (212 → 84). Un export usado dentro de su
  propio fichero **sí se ejecuta**; lo que sobra es la palabra `export`, no el
  código. Es la recomendación de knip para código de aplicación.
- **`ignoreDependencies` para `k6` y `deepsec`**: son módulos que provee el
  runtime, no npm. De ahí sale el recuento final de 70.

La baseline guarda la versión de knip que la generó (`knipVersion`), porque los
hallazgos cambian entre versiones: 6.44.1 reporta 10 más que 6.44.0 sobre el
mismo árbol. Sin ese dato, un upgrade se leía como "10 hallazgos nuevos" (exit
1, bloqueando el push y señalando ficheros que nadie tocó) y un downgrade como
"10 corregidos" (exit 0, encogiendo la baseline en silencio). Ahora la versión
se compara y el gate se niega con un mensaje que nombra ambas versiones y el
comando exacto para regenerar.

Además, dos huecos reales que el escáner destapó y se corrigieron aquí:
`@types/trusted-types` y `@types/react` se usaban desde `tsconfig.json` pero no
estaban declarados — se resolvían por hoisting transitivo, que es exactamente el
tipo de conexión invisible que este gate existe para hacer visible.
