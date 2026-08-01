# Proposal: BDD/Gherkin â€” Motor de Matchmaking (bdd-matchmaking-engine)

> **Status**: proposed | **Date**: 2026-07-31 | **Branch**: `feature/bdd-matchmaking-engine`
> **Store**: hybrid (engram + openspec) | **Exploration**: Engram #3567
> **Roadmap**: `docs/bdd-roadmap/03-matchmaking-engine.md` (~100 escenarios)
> **Next**: `sdd-spec` â†’ `sdd-design` â†’ `sdd-tasks` â†’ `sdd-apply`

## 1. Intent

Matchmaking tiene solo 3 escenarios BDD. Se necesitan ~100 escenarios cubriendo 5 dominios (colas, FIFO pairing, reconexiÃ³n, multi-worker, timeouts).

## 2. Scope

### In scope
- 5 feature files en `specs/features/matchmaking/`: colas (~20), FIFO (~25), reconexiÃ³n (~20), multi-worker (~15), timeouts (~15)
- 3 step definition files en `specs/step-definitions/matchmaking/`: given / when / then
- Nuevo seam `tryMatchTiered()` en `IMatchmakingQueue` (cross-tier Â±1)
- Campo `waitingTime` en `queue:position_update`; renombre `queue:position` â†’ `queue:position_update` (server push)
- Backends BDD: in-memory (lÃ³gica) + Redis / ioredis-mock (multi-worker)

### Out of scope
- Bot consent, congestion alerts, sharded pub/sub, timeout=0 â€” desviaciones documentadas
- Compensation saga / circuit breaker â€” cubiertos por otros features

## 3. Capabilities

**New**: `matchmaking-queues`, `matchmaking-pairing`, `matchmaking-reconnection`, `matchmaking-multi-worker`, `matchmaking-timeouts`, `matchmaking-seams`
**Modified**: `message-protocol` (waitingTime + renombre), `queue-implementation` (tryMatchTiered)

## 4. Approach

### Affected Areas
| Area | Impact |
|------|--------|
| `packages/shared/src/types/message.ts` | Modified: waitingTime, renombre queue:position â†’ queue:position_update |
| `infra/interfaces.ts` | Modified: tryMatchTiered() en IMatchmatchingQueue |
| `MatchmakingQueue.ts` / `RedisMatchmakingQueue.ts` | Modified: impl tryMatchTiered |
| `specs/features/matchmaking/*` | New: 5 features, ~100 esc. |
| `specs/step-definitions/matchmaking/*` | New: 3 step defs |

### Scenario Breakdown
| Dominio | Esc. | @critical | @high |
|---------|------|-----------|-------|
| 1. Colas | ~20 | 6 | 8 |
| 2. FIFO | ~25 | 8 | 10 |
| 3. ReconexiÃ³n | ~20 | 5 | 7 |
| 4. Multi-worker | ~15 | 6 | 5 |
| 5. Timeouts | ~15 | 5 | 4 |

## 5. Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| tryMatchTiered() bugs | Medium | TDD before BDD; spec lock |
| ioredis-mock â‰  Redis real | Medium | Post-BDD integration validation |
| CI lento con 100+ esc. | Medium | Sharding CI (4 workers) |
| Escenarios se desincronizan | High | Spec lock como contrato |

## Rollback

Eliminar archivos BDD; revertir seams y mensajes. Sin datos ni breaking changes.

## Success Criteria

- [ ] 5 features Ã— ~100 esc. pasan en CI (30+ @critical, 0 failures, sin test.skip sin BLOCKED-BY)
- [ ] tryMatchTiered() en ambos backends; waitingTime; desviaciones documentadas; BDD CI < 60s; cobertura > 90%

## 6. Decisions locked

1. In-memory/lÃ³gica, Redis mock/multi-worker. 2. tryMatchTiered() seam pÃºblico. 3. waitingTime como campo en response. 4. queue:position â†’ queue:position_update (server push). 5. Desviaciones documentadas (congestion, timeout=0, pub/sub, bot). 6. Tier IDs reales â†’ QUEUE_TIMEOUT_S reales. 7. Grace period genÃ©rico 15s. 8. Sin bot/compensation/circuit-breaker.
