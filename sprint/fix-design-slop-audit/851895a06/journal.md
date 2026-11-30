# Sprint Journal — enterprise-review PR #1775

**Branch**: fix/design-slop-audit · **HEAD**: 851895a06 · **Fecha**: 2026-11-30

```
review-metrics: rounds=4 findings=1/4/6/16 escapes=0
```
(findings tras refutación: 1 BLOCKER/CRITICAL, 4 HIGH, 6 MEDIUM, 16 LOW/NIT; escapes: 0)

## Decisiones

1. **Clasificación SUBSTANTIAL ejecutada completa**: R0 (semgrep OSS 0/0, audit 0, DRY 0 nuevos, tsc 0) → R1 THOROUGH (6 agentes en paralelo + 6 refutadores, 7 confirmed / 2 refuted) → R2 STANDARD (3 agentes) → R3 senior gate (9/9 con fixes) → R4-K (ledger 12 filas + curador + 2 jueces ciegos, JUDGMENT: APPROVED en 1 ronda de corrección).
2. **El hallazgo CRITICAL (JD-A-1) se confirmó por ejecución y mutación**: LC.32 pasaba vacuamente (waitFor antes de la continuación async); el guard 'sent' era intestable (unión de step sin 'sent'). Ambos con mutación observada (quitar el guard → LC.31b roja).
3. **La salida permanente dominante fue rediseño por tipos**: QueueWriteOutcome tipado hace imposible navegar sin outcome; el ledger tiene 12 filas con 6 salidas verificadas.
4. **El conocimiento compartido se corrigió con jueces ciegos**: los jueces cazaron tipos de wire inventados (join_queue/vrf_result) que el curador había propagado; corregidos a los reales (queue:join/match:found/duel:resolved de packages/shared).

## Hallazgos por severidad (tras refutación)

- **CRITICAL (1)**: receipt-gated navigation no implementado (execute void, pushByMode incondicional, LC.32 vacuo) — lobby_one_button.
- **HIGH (4)**: wire pin TTL <60s vs 90s (CI wire rojo, ejecutado); __wsMessages stub borrado con 4 specs rompiéndose; cláusulas S5 sin pin unitario; entryError firmaba de nuevo (AlreadyQueued).
- **MEDIUM (6)**: settled docblock query-scoped; tracer CDP (sessionId inerte, N+1 listeners); cero e2e ejecutando el flujo (refutado — hardhat 03 corre); conflicto de merge; TxStatusNotice sin tests; puerta 'sent' intestable (elevado a CRITICAL en R2).
- **LOW/NIT (16)**: refs en render, BackToLobbyButton duplicado, text-floor duplicado, dead code del tracer, feedback de firma ausente, comentarios 45s stale, mapping duplicado, __docId sondeos muertos, port guard sin identidad, selector mágico, entry guard fail-open, docblocks dobles, etc. Todos resueltos.

## Scope drift

Ninguno: el review se mantuvo en los archivos del diff + los fixes de R1-R3. El hallazgo pre-existente de R3 (clearPendingMatch no atómica, cero callers) se resolvió con documentación de frontera, no con refactor fuera de scope.

## Security grade

**A-**: superficie de ataque sin crecimiento (navigation solo en receipt confirmado, sent sin retry, fail-forward sin firmar, inFlightRef anti-doble-firma). El -1 es por la log de countdown_no_target que estaba fuera del pipeline estructurado (corregido en R3 con wsLog.error).

## Verificación final (evidencia de cierre)

- worker: **3109 passed** (306 files) · web: **2614 passed** (298 files)
- tsc web + worker: 0 · biome: 0 (1878 files)
- Semgrep OSS: 0 ERROR / 0 WARNING · pnpm audit --prod: 0
- jscpd: 0 clones nuevos vs origin/main
- Judgment-day curador: APPROVED (2 jueces ciegos, 1 corrección)
- review-metrics: rounds=4 findings=1/4/6/16 escapes=0
