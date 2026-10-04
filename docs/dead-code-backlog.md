---
Currency: 2026-10-04
---

# Backlog: código muerto en apps/ (jscpd 5.4 --dead-code)

Inventario triaged de los hallazgos de `pnpm check:dead-code` (motor basta, scan desde la raíz del monorepo, 2026-10-04, jscpd 5.4.0). **Cada ítem fue verificado por grep de especificadores (`scripts/deadcode-triage.mjs`), no se confía ciegamente en el detector.**

## Reproducción

```bash
pnpm exec jscpd . --dead-code --reporters json -s   # escribe report/basta-report.json
node scripts/deadcode-triage.mjs > triage.json      # triage determinista
```

El triage busca referencias con forma de especificador (`` /basename' ``) en todo el repo vía `git grep`, excluye el propio archivo y clasifica: A (sin referencias), B (solo tests), C (con referencias reales — NO borrar), D (solo docs/.pi).

## Resumen

| Bucket | Archivos | Líneas | Acción |
|---|---|---|---|
| A — sin referencias | 56 | 3912 | Borrado directo (batch 1) |
| B — solo sus tests | 48 | 2643 | Borrar módulo + su test (batch 2) |
| C — referencias reales | 8 | 176 | NO borrar (falso positivo del detector) |
| D — solo docs/.pi | 3 | 47 | Decisión de producto (infra documentada en skills) |

## Protocolo de borrado (obligatorio antes de ejecutar cualquier batch)

1. **Caducidad**: este inventario es una foto del 2026-10-04. Re-ejecutar el
   triage completo (`pnpm exec jscpd . --dead-code --reporters json -s` +
   `node scripts/deadcode-triage.mjs`) inmediatamente antes de borrar; los
   buckets pueden haber cambiado.
2. **Verificación por batch**: cada PR de borrado debe pasar la suite completa
   (`pnpm test:run` + `pnpm build` + `pnpm test:dry:gate`) y no debe aumentar
   el conteo de `C-has-references` respecto de este inventario.
3. **Borrado por áreas** (nunca un mega-PR): un batch por área
   (web/shared-lib, web/ui, worker/infra, worker/testing) para que el reviewer
   pueda verificar importador por importador.
4. **Tests hermanos**: al borrar un ítem del bucket B, borrar también su
   archivo de test y confirmar que ningún otro test importaba helpers del
   módulo eliminado.

## Batch 1 — bucket A: sin ninguna referencia (borrar)

| Archivo | Líneas | Categoría detector |
|---|---|---|
| `apps/web/src/duels/hooks/use-duel-history.ts` | 48 | unused-file |
| `apps/web/src/games/hooks/use-game-config.ts` | 53 | unused-file |
| `apps/web/src/shared/hooks/useOnActivation.ts` | 52 | unused-file |
| `apps/web/src/shared/lib/cache-signal.ts` | 33 | unused-file |
| `apps/web/src/shared/lib/invalidate-contract-read.ts` | 29 | unused-file |
| `apps/web/src/shared/lib/prefetch-query.ts` | 38 | unused-file |
| `apps/web/src/shared/lib/query-boundary.tsx` | 52 | unused-file |
| `apps/web/src/shared/lib/scroll-animate.ts` | 49 | unused-file |
| `apps/web/src/shared/lib/suspense-query-options.ts` | 37 | unused-file |
| `apps/web/src/wallet/hooks/useBalanceInvalidation.ts` | 72 | unused-file |
| `apps/web/src/wallet/hooks/useDepositFlow-test-helpers.ts` | 104 | unused-file |
| `apps/worker/scripts/e2e-matchmaking-driver.ts` | 268 | unused-file |
| `apps/worker/src/chess/anti-cheat-engine.ts` | 46 | unused-file |
| `apps/worker/src/chess/anti-cheat-postgame.ts` | 42 | unused-file |
| `apps/worker/src/chess/chess-pgn-utils.ts` | 11 | unused-file |
| `apps/worker/src/chess/engine-metrics.ts` | 44 | unused-file |
| `apps/worker/src/concurrency/balance-debounce.ts` | 48 | unused-file |
| `apps/worker/src/duels/creator-test-helpers.ts` | 71 | unused-file |
| `apps/worker/src/duels/draw-seed-abi.ts` | 63 | unused-file |
| `apps/worker/src/duels/duel-reaper-test-helpers.ts` | 92 | unused-file |
| `apps/worker/src/errors/contract-error-walker.ts` | 54 | unused-file |
| `apps/worker/src/errors/duel-error.ts` | 66 | unused-file |
| `apps/worker/src/errors/error-collector.ts` | 34 | unused-file |
| `apps/worker/src/errors/fee-calculator.ts` | 48 | unused-file |
| `apps/worker/src/errors/with-fallback.ts` | 34 | unused-file |
| `apps/worker/src/events/event-dedup-redis.ts` | 37 | unused-file |
| `apps/worker/src/events/event-dedup.ts` | 29 | unused-file |
| `apps/worker/src/events/listener-mutation-coverage-test-helpers.ts` | 54 | unused-file |
| `apps/worker/src/events/processor-test-helpers.ts` | 205 | unused-file |
| `apps/worker/src/events/usdc-proxy-monitor.ts` | 92 | unused-file |
| `apps/worker/src/games/pong/clock-ticker.ts` | 79 | unused-file |
| `apps/worker/src/games/pong/load.harness.ts` | 177 | unused-file |
| `apps/worker/src/infra/backoff.ts` | 55 | unused-file |
| `apps/worker/src/infra/guard-spread.ts` | 33 | unused-file |
| `apps/worker/src/infra/redis-pubsub.ts` | 139 | unused-file |
| `apps/worker/src/infra/singleflight.ts` | 54 | unused-file |
| `apps/worker/src/infra/verify-event.ts` | 121 | unused-file |
| `apps/worker/src/infra/with-idempotency.ts` | 81 | unused-file |
| `apps/worker/src/infra/ws-log-context.ts` | 38 | unused-file |
| `apps/worker/src/matchmaking/bot-test-helpers.ts` | 48 | unused-file |
| `apps/worker/src/matchmaking/matchmaking-invariants-test-helpers.ts` | 23 | unused-file |
| `apps/worker/src/matchmaking/waitingTime-helpers.ts` | 62 | unused-file |
| `apps/worker/src/redis/leaderboard.ts` | 64 | unused-file |
| `apps/worker/src/testing/mock-fn.ts` | 101 | unused-file |
| `apps/worker/src/testing/mock-redis-commands.ts` | 294 | unused-file |
| `apps/worker/src/testing/mock-redis-events.ts` | 66 | unused-file |
| `apps/worker/src/testing/mock-redis-lua.ts` | 86 | unused-file |
| `apps/worker/src/testing/mock-redis-pipeline.ts` | 57 | unused-file |
| `apps/worker/src/testing/mock-redis-store.ts` | 296 | unused-file |
| `apps/worker/src/ws/queries/queue-stats.ts` | 31 | unused-file |
| `apps/worker/src/ws/saga/create-duel-saga-test-helpers.ts` | 89 | unused-file |
| `apps/worker/src/events/effect-listener-resilience.ts` | 4 | unused-export |
| `apps/worker/src/matchmaking/bot-network-gate.ts` | 1 | unused-export |
| `apps/worker/src/matchmaking/bot.ts` | 4 | unused-export |
| `apps/worker/src/operator/rbf.ts` | 1 | unused-symbol+unused-export |
| `apps/worker/src/ws/zod-errors.ts` | 3 | unused-export |

**Nota chess**: los módulos de anti-cheat chess (`anti-cheat-engine.ts`, `anti-cheat-postgame.ts`, `chess-pgn-utils.ts`, `engine-metrics.ts`) no tienen consumidores en producción pero la skill `chess-anti-cheat` los documenta como infraestructura futura. Excluirlos del batch 1 hasta decisión de producto del director (¿roadmap chess pre-mainnet?).

## Batch 2 — bucket B: referenciados solo por tests (borrar módulo + test)

| Archivo | Líneas | Categoría detector |
|---|---|---|
| `apps/web/app/(matchmaking)/MatchmakingActivity.tsx` | 11 | unused-file |
| `apps/web/src/duels/ui/DuelHeader.tsx` | 62 | unused-file |
| `apps/web/src/duels/ui/DuelResultVerifier.tsx` | 79 | unused-file |
| `apps/web/src/duels/ui/VerifyContent.tsx` | 114 | unused-file |
| `apps/web/src/games/interpret-seed.ts` | 31 | unused-file |
| `apps/web/src/history/data/game-config.ts` | 32 | unused-file |
| `apps/web/src/history/lib/duel-columns-coverage.ts` | 25 | unused-file |
| `apps/web/src/landing/LiveActivityFeed.tsx` | 114 | unused-file |
| `apps/web/src/shared/hooks/use-scroll-restoration.ts` | 31 | unused-file |
| `apps/web/src/shared/hooks/use-simulate-write.ts` | 65 | unused-file |
| `apps/web/src/shared/hooks/useSessionGuard.ts` | 43 | unused-file |
| `apps/web/src/shared/lib/connection-status-config.ts` | 85 | unused-file |
| `apps/web/src/shared/lib/create-context-hook.ts` | 29 | unused-file |
| `apps/web/src/shared/lib/feature-flags.ts` | 13 | unused-file |
| `apps/web/src/shared/lib/format-player-name.ts` | 63 | unused-file |
| `apps/web/src/shared/lib/hydration-state.ts` | 30 | unused-file |
| `apps/web/src/shared/lib/inbox.ts` | 89 | unused-file |
| `apps/web/src/shared/lib/infinite-query-options.ts` | 44 | unused-file |
| `apps/web/src/shared/lib/motion-tokens.ts` | 34 | unused-file |
| `apps/web/src/shared/lib/motion-variants.ts` | 55 | unused-file |
| `apps/web/src/shared/lib/page-metadata.ts` | 61 | unused-file |
| `apps/web/src/shared/lib/query-error-boundary.tsx` | 67 | unused-file |
| `apps/web/src/shared/lib/read-contract-query-key.ts` | 59 | unused-file |
| `apps/web/src/shared/lib/schedule-after-response.ts` | 35 | unused-file |
| `apps/web/src/shared/lib/toast-promise-config.ts` | 73 | unused-file |
| `apps/web/src/shared/lib/track-web-vital.ts` | 49 | unused-file |
| `apps/web/src/shared/lib/use-focus-trap.ts` | 96 | unused-file |
| `apps/web/src/shared/lib/use-pending-mutations.ts` | 40 | unused-file |
| `apps/web/src/shared/lib/use-promise.ts` | 31 | unused-file |
| `apps/web/src/shared/lib/verification-reducer.ts` | 83 | unused-file |
| `apps/web/src/shared/lib/with-server-rethrow.ts` | 35 | unused-file |
| `apps/web/src/shared/ui/CopyButton.tsx` | 63 | unused-file |
| `apps/web/src/shared/ui/MagneticButton.tsx` | 92 | unused-file |
| `apps/web/src/shared/ui/PendingButton.tsx` | 32 | unused-file |
| `apps/web/src/shared/ui/PrefetchLink.tsx` | 40 | unused-file |
| `apps/web/src/shared/ui/badge.tsx` | 46 | unused-file |
| `apps/web/src/shared/ui/card.tsx` | 77 | unused-file |
| `apps/web/src/shared/ui/input.tsx` | 21 | unused-file |
| `apps/web/src/shared/ui/separator.tsx` | 28 | unused-file |
| `apps/web/src/wallet/deposit/__fixtures__/depositFlow.ts` | 57 | unused-file |
| `apps/web/src/wallet/hooks/use-pending-mutations.ts` | 30 | unused-file |
| `apps/web/src/wallet/hooks/useUsdcBalance.ts` | 51 | unused-file |
| `apps/web/src/wallet/hooks/useWallet.ts` | 32 | unused-file |
| `apps/web/src/wallet/lib/verify-events.ts` | 100 | unused-file |
| `apps/web/src/wallet/ui/RnsAddressInput.tsx` | 112 | unused-file |
| `apps/web/src/wallet/withdraw/withdraw-test-harness.tsx` | 95 | unused-file |
| `apps/web/src/ws/lib/ws-parse-payload.ts` | 47 | unused-file |
| `apps/web/src/ws/state/ws-external-store.ts` | 42 | unused-file |

## Bucket C — NO borrar (referencias de producción verificadas)

| Archivo | Líneas | Referencias (muestra) |
|---|---|---|
| `apps/web/src/duels/ui/PrizeDisplay.tsx` | 16 | apps/web/src/duels/ui/DuelResultVerifier.tsx |
| `apps/web/src/wallet/error.tsx` | 86 | apps/web/src/shared/lib/query-error-boundary.tsx, apps/web/src/shared/ui/ErrorBoundary.tsx |
| `apps/web/src/wallet/types.ts` | 53 | SKILL.md.bak, apps/web/app/(app)/practica/page.tsx, apps/web/src/duels/data/mock-duel.ts |
| `apps/web/src/history/lib/history-reducers.ts` | 5 | apps/web/src/history/ui/HistoryContent.tsx |
| `apps/web/src/practice/types.ts` | 1 | SKILL.md.bak, apps/web/app/(app)/practica/page.tsx, apps/web/src/duels/data/mock-duel.ts |
| `apps/web/src/shared/lib/format.ts` | 3 | apps/web/src/games/chess/ChessGame.tsx, apps/web/src/matchmaking/ui/PlayerVsPlayer.tsx, apps/web/src/shared/hooks/useBatchRnsNames.ts |
| `apps/web/src/shared/ui/dialog.tsx` | 3 | apps/web/src/wallet/connect/ConnectWalletModal.tsx |
| `apps/web/src/shared/ui/table.tsx` | 9 | SKILL.md.bak, apps/web/src/shared/ui/DataTable.tsx |

## Bucket D — solo referenciado por documentación (decisión de producto)

| Archivo | Líneas | Referencia documental |
|---|---|---|
| `apps/worker/src/infra/idempotency.ts` | 22 | .pi/skills/idempotency-patterns/SKILL.md |
| `apps/worker/src/infra/redis.ts` | 24 | .pi/skills/nextjs-rate-limiting-protection/SKILL.md, .pi/skills/vitest-worker-testing/references/redis-testing.md |
| `apps/worker/src/ws/schemas.ts` | 1 | .pi/skills/message-protocol-design/SKILL.md, .pi/skills/message-protocol-design/references/protocol-catalog.md |

## Metodología y límites

- Detector: jscpd 5.4.0 / basta (scan raíz del monorepo; los scans por-paquete producen falsos positivos masivos porque los imports cross-paquete son invisibles).
- Verificación por ítem: `git grep` de especificadores, no búsqueda de nombre suelto (evita matches de palabras citadas).
- Límites conocidos: imports por concatenación de strings o referencias desde configs con rutas construidas en runtime no se detectan; los buckets A/B deben revisarse en el PR de borrado con la suite completa (`pnpm test` + build) como red de seguridad.
- Los buckets C (p. ej. `shared/lib/format.ts`, 9 referencias) confirman que el detector NO puede usarse a ciegas: la verificación por especificador es obligatoria.
