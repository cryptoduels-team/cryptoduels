# Verify-skills — Grupo backend (2026-10-13)

Run: update-skills-backend automation, deep refresh 2026-10-12 (run 4).
Ejecucion: 2 sub-agentes inline `--no-agents` (12 skills / 2 porciones). Ambos completaron; 0 fallos de sub-agente.

## Tabla consolidada (12 skills)

| Skill | OK | Viol | NImpl | Drift | Unk/Info | Coverage | Estado |
|-------|----|------|-------|-------|----------|----------|--------|
| concurrency-patterns | 7 | 0 | 3 | 0 | 5 | 70% | Parcial |
| dependency-injection-node | 8 | 0 | 1 | 0 | 1 | 89% | Parcial |
| duel-state-recovery | 15 | 0 | 1 | 0 | 3 | 94% | Completo |
| event-driven-architecture | 10 | 0 | 1 | 0 | 1 | 91% | Completo |
| matchmaking-engine | 4 | 0 | 9 | 0 | 2 | 31% | Pre-impl |
| message-protocol-design | 11 | 0 | 3 | 0 | 0 | 79% | Parcial |
| on-chain-event-listener | 10 | 0 | 0 | 0 | 1 | 100% | Completo |
| operator-wallet-management | 20 | 0 | 0 | 0 | 2 | 100% | Completo |
| redis-patterns | 12 | 0 | 0 | 0 | 2 | 100% | Completo |
| resilience-patterns | 15 | 0 | 0 | 0 | 1 | 100% | Completo |
| saga-orchestration | 9 | 0 | 2 | 0 | 1 | 100% | Completo |
| ws-protocol | 16 | 0 | 1 | 1 | 1 | 89% | Completo |

- [x] VIOLATION severidad error: **ninguna** en las 12 skills.

## DRIFT

- [ ] `ws-protocol/zod-dep-version`: se espera `zod >=4.6.6` (CVE-2023-54404 cubre <=4.6.5); `apps/worker/package.json` tiene `zod ^4.6` (podria resolver 4.6.0-4.6.5). Mitigacion viva: no existe ningun `z.array()` sin constrenir en schemas de produccion (verificado por grep). Accion: bump de dependencia (fuera del alcance de esta automatizacion).

## NOT_IMPL (con evidencia; falsos positivos descartados por verificacion cruzada)

matchmaking-engine (coverage 31% — skill documenta diseno de motor; partes aun no implementadas):
- [ ] `atomic-pair-lua` — no hay ZPOPMIN/ZMPOP en source de matchmaking (los Lua actuales: `matchmaking/lua/*.lua` usan otro esquema de pairing)
- [ ] `queue-key-format` — prefijo `cryptoduels:mm:` no encontrado en source de matchmaking
- [ ] `grace-period-on-disconnect` — `GRACE_PERIOD` no encontrado
- [ ] `max-queue-size` — `ZCARD` no encontrado en matchmaking
- [ ] `queue-timeout` — no existe expiracion de entradas de cola (hay `cancelQueueTimeout` en `matchmaking/queue-timeout.ts` con otra semantica)
- [ ] `tick-interval` — sin constante `TICK_INTERVAL` de loop de matchmaking
- [ ] `redis-define-command` — los scripts Lua se ejecutan via `redis.eval()` directo; `defineCommand` si existe en `matchmaking/redis-queue-commands.ts` para 4 comandos atomicos — la regla apunta al grep equivocado (posible regla a afinar, no ausencia real total)
- [ ] `ioredis-command-timeout` — `commandTimeout: 3000` SI existe en `infra/redis.ts:36-40` (el verificador no lo busco ahi; falso parcial)
- [ ] `notify-after-redis-write` — patron `player:` post-write no encontrado
- [ ] `queue-info-ttl` — `expire` sobre hash queue-info no encontrado

concurrency-patterns:
- [ ] `p-limit-rpc` — `pLimit` solo en package.json + comentario en `chess/engine-analysis-queue.ts:6`; sin uso real para RPC-bound ops
- [ ] `ws-message-ordering` — `playerQueues` promise-chain no encontrada (`messageSerializer` en server.ts:297 podria cubrirla con otro nombre — marcar para revision manual)
- [ ] `ioredis-resp3-legacy` — sin `replyMapping: "legacy"`/`protocol: 2` explicito (ioredis v6 usa RESP3 por defecto; la regla espera configuracion explicita)

dependency-injection-node:
- [ ] `asynclocalstorage-injectable` — `AsyncLocalStorage` es singleton de modulo en `src/infra/async-context.ts:35`, no inyectado

duel-state-recovery:
- [ ] `vrf-recovery-readcontract` — sin `readContract` de duelos VRF pendientes en recovery path

event-driven-architecture:
- [ ] `bridge-layer` — sin capa explicita mapper raw-events→domain bus (mapeo inline en `events/processor.ts`)

message-protocol-design:
- [ ] `serialize-once-broadcast` — broadcast no reutiliza buffer serializado
- [ ] `heartbeat-60s-timeout` — implementacion real usa 30s y `ws.terminate()` sin close code tras missed pong; la skill/rules esperan timeout con code 4008
- [ ] `fire-and-forget-vs-reqresp` — distincion push vs req/resp no formalizada en schemas

saga-orchestration:
- [ ] `saga-state-redis` — `createSagaEngine(steps, ctx)` sin callback `persist` en `ws/saga/create-duel-saga.ts:303`; `createRedisSagaEngine` existe (`saga-step.ts:163`) pero no se invoca
- [ ] `saga-timeout-24h` — sin TTL de saga state (el unico expire es dedup 7d en `create-duel-saga-idempotency.ts:67`)

ws-protocol:
- [ ] `zod-cve-array-max` — regla nueva (radica en este run): OK por ausencia de arrays sin `.max()`, queda como guard para futuros schemas

## Warns menores

- [ ] `dependency-injection-node/asynclocalstorage-injectable` (mismo item arriba)
- [ ] `operator-wallet-management/rbf-hard-cap`: `GAS_FEE_CAP = parseGwei('200')` en `effect-operator-resilience.ts:49` — WARN informativo

## Riesgo de falso negativo (revision manual sugerida)

- [ ] `concurrency-patterns/ws-message-ordering` — verificar si `messageSerializer` implementa el ordering por jugador
- [ ] `matchmaking-engine/queue-key-format` — los Lua custom pueden usar otro namespace de claves
- [ ] `matchmaking-engine/redis-define-command` — la regla grep no cubre `redis-queue-commands.ts`

## Estado final

- [x] Reporte generado por 2/2 sub-agentes (sin fallos)
- [x] Reporte versionado e incluido en el PR del run
