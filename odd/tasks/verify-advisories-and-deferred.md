# Feature: verify-advisories-and-deferred-20261001

Segunda fase de `chore/verify-reports-resolution-20260930`: resolver los advisories no
bloqueantes del review nativo y las decisiones diferidas documentadas en
`docs/verify-resolution-2026-09-30.md`, con estándares 2026 y documentación oficial.

## Triaje

| Clase | Acción |
|---|---|
| Advisory de código accionable | Corregido con tests |
| Advisory de precisión de regla | `rules.yaml` ajustado |
| Diferida accionable (sin decisión de producto) | Implementada |
| Diferida con decisión de producto pendiente | Se mantiene, con racional 2026 actualizado y fuentes oficiales |

Evidencia: commits de la fase 2 en la rama chore/verify-reports-resolution-20260930.

## Advisories del review (código)

### Worker
- [x] A1 `R3-shutdown-negative-timeout` — `timeoutMs <= 0` no está guardado (watchdog negativo)
- [x] A2 `R3-reauth-dead-age-check` — rama muerta: asigna `lastAuthValidation` antes de comparar
- [x] A3 `R3-int-strictness` — validación de enteros duplicada (hand-rolled + Zod) con reglas divergentes
- [x] A4 `R3-poll-budget` — 250ms fijo; hacer configurable y documentar presupuesto RPC
- [x] A5 `R3-stuck-cancel-gas` + `R3-stuck-recovery-unwired` — cancel usa `walletClient!` y gas fijo; `recoverStuckTransactions` no se invoca nunca
- [x] A6 `R2/R3/R4-metrics-label-rename` — el prefijo se aplicó a las **etiquetas**; debe ir al **nombre** de la métrica

### Web + shared
- [x] B1 `R3-pong-not-found-toast-regression` + `R3-error-descriptions-dropped` — restaurar códigos granulares CHESS/PONG y sus descripciones; excluir solo esos del toast
- [x] B2 `R3-mock-context-identity` — identidad del value del mock inestable entre renders
- [x] B3 `R3-pending-timeout-type-holes` — `'PENDING_TIMEOUT' as never as WsErrorNumber`
- [x] B4 `R3-chess-illegal-move-code` — semántica del mapeo ILLEGAL_MOVE → CHOICE_INVALID
- [x] B5 `R3-dt10-non-assertion` — DT.10 sin aserción efectiva

### Reglas de skills (11 advisories de precisión)
- [x] C1 foundry: pin/versión inconsistente, regex multilínea, nota vs descripción
- [x] C2 matchmaking-engine reglas 86-87
- [x] C3 on-chain-event-listener, game-result-verification, expect-cli, concurrency-patterns, monitoring-observability

## Diferidas accionables (sin decisión de producto)

- [ ] D1 `ws` 8.21.3 → 8.22.0 — **diferido**: 8.22.0 no es un release de seguridad y el gate de madurez de 7 días lo bloquea; el rango declarado (`^8.21.3`) la admitirá en la próxima ventana de dependencias (ver docs/verify-resolution-2026-09-30.md)
- [x] D2 Biome `noUnusedImports` / `noUnusedVariables` a nivel warn
- [x] D3 `ReentrancyAttacker.sol` + test de reentrada
- [x] D4 Offline page PWA + wiring Serwist (si la API oficial lo soporta)
- [x] D5 Stryker: documentar el gate efectivo (`thresholds.break`) y calibrar `high/low`
- [x] D6 Split de archivos >400 líneas (state.ts, duel-reaper.ts, listener.ts)

## Diferidas que siguen requiriendo decisión de producto (racional 2026 + fuentes)

- [x] E1 Sentry/error tracking · E2 OTEL · E3 game analytics · E4 SLO/error budget ·
      E5 histogram buckets · E6 cacheComponents · E7 next/image + images.qualities ·
      E8 timelock Safe · E9 tooling de fuzz/SCA ampliado

## Cierre

- [x] F1 Verificación (tsc/tests/build de lo tocado)
- [x] F2 Documento actualizado con outcome y advisories cerrados
- [x] F3 Commits por unidad de trabajo
