# Sprint Journal — Enterprise Review PR #1768

**Rama**: `review/1768-fixes` (worktree de review sobre PR #1768, single-door matchmaking ADR-0036 T5)
**Motor**: toolkit enterprise-review v3.6 (6 agentes THOROUGH + refuter + curador + jueces ciegos)

```
review-metrics: rounds=3 findings=0/0/5/7 escapes=0
```

(R1: 0 críticos, 2 HIGH → 1 refutado por el sweeper del worker + 1 rebajado a MEDIUM por contrafáctico → net 2 MEDIUM reales + 2 MEDIUM más + 5 LOW; R2 re-check: +1 MEDIUM (premisa falsa) + 2 LOW + 1 NIT; R3: +1 MEDIUM consolidado in-round → total tras refutación y dedupe: 5 MEDIUM corregidos, 7 LOW/nit corregidos o deferred documentados.)

## Decisiones

1. **Single-door endpoints**: la invariante ADR-0036 T5 (el lobby firma la entrada, /matchmaking solo anuncia) estaba implementada pero *sin enforcement real*: el join `queue:join` se enviaba sin entrada viva y la protección era incidental (queue:leave en unmount). El review la convirtió en código: `hasLiveEntry` gate en firstJoin/reJoin, `noLiveEntrySearching` predicado único para S5, y 6 tests que pintan cada rama del guard.
2. **Superficie muerta eliminada (ponytail)**: `execute(): Promise<boolean>` sin consumidor y el evento `matchmaking_entry_failed` sin emisor se eliminaron en vez de "dejarlos para el follow-up".
3. **Error de lectura on-chain tratado como estado de primera clase**: pantalla de error + botón Reintentar en /matchmaking; el lobby deshabilita el botón durante la lectura y no muestra la alerta falsa.

## Hallazgos por severidad (tras refutación y dedupe)

- **CRITICAL: 0** — sin pérdida de fondos en ningún path (el gate final on-chain es `isReadyFor` + escrow lazy).
- **HIGH: 2 → 0**: TTL-dwell refutado (QUEUE_TIMEOUT_S ≤120s ≪ TTL 600s + sweep en cada tryMatch); L3-pin rebajado a MEDIUM tras contrafáctico (la cláusula está pineada por crash, no solo por ausencia de test).
- **MEDIUM: 5 corregidos**: join sin gate, predicado triplicado, error/readLoading ignorados, falta test S5c (RED real: queue:join con entrada viva en found), premisa falsa en comentario.
- **LOW: 7** corregidos (superficie muerta, harness order-dependence, copy, doc, e2e log) o deferred documentados (P1 lobby branches, P2 comentario).

## Scope drift

Ninguno. Los fixes mantienen el diff del PR en su scope (apps/web + odd doc). El worktree añadido para el contrafáctico se eliminó.

## Security grade: A- (semgrep OSS 0/0; paths no críticos; juicio-day N/A)

## Lo que aporta el próximo review (R4-K)

- `matchmaking-engine` §2b: semántica de entrada on-chain (antes: solo Redis), asimetría bot/humano, dual skew residual.
- `caching-strategies`: fila `queueEntryOf` con los emitores NO vigilados (`QueueRenewed`, `DuelCreated` post-consumo) documentados como residuales reales.
- `frontend-web3`: `useQueueEntry` documentado (null vs inactive, refetch) + anti-patrón "workaround e2e que enmascara reset de estado optimista".
- Knowledge factory demostrada: los jueces ciegos capturaron **7 fabricaciones** del curador antes del commit (arg invertido, mecanismo React inventado, premisa falsa, cifras sin fuente).

## Verificación

258 tests green (244 en subárbol tocado + suite completa de hooks/fase), tsc 0, lint 0, file-size 0 (LiveMatchmaking.tsx 406 LoC, LobbyContentInner 393), doc-classifier verde (sin tocar docs/), semgrep OSS 0 findings en el diff. Commits de review: `5eb31c1da` (R1-R2 fixes), `2401164b2` (R3 consolidación), `920683210` (R4-K curator sync).
