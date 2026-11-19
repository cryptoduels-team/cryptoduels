# Verify-skills — Grupo backend (2026-11-17)

Verificación del contenido real de las 13 skills del grupo `backend` contra el código del repo,
ejecutada tras el refresh `--deep` de este run. Tres verificadores en paralelo, cada uno sobre su
porción de skills. Read-only sobre código; las correcciones de skill se listan en "Acciones tomadas".

Cobertura = OK / (OK + Viol + NImpl + Drift). Las reglas `note` no verificables por grep quedan en
`Unk` y no cuentan en el denominador.

## Tabla por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|---|---|---|---|---|---|---|---|
| concurrency-patterns | 5 | 0 | 0 | 0 | 2 | 56% | Parcial (notas informativas) |
| dependency-injection-node | 6 | 0 | 0 | 1 | 3 | 86% | Completo |
| duel-state-recovery | 10 | 0 | 0 | 0 | 1 | 100% | Completo |
| event-driven-architecture | 7 | 0 | 0 | 3 | 4 | 78% | Completo |
| latency-critical-systems | 4 | 0 | 0 | 2 | 0 | 80% | Completo |
| matchmaking-engine | 19 | 0 | 0 | 0 | 0 | 100% | Completo |
| message-protocol-design | 17 | 1 | 0 | 0 | 0 | 94% | Parcial |
| on-chain-event-listener | 17 | 0 | 0 | 0 | 0 | 100% | Completo |
| operator-wallet-management | 13 | 0 | 2 | 0 | 0 | 81% | Parcial (deuda de código) |
| redis-patterns | 15 | 0 | 2 | 0 | 1 | 83% | Parcial (deuda de código) |
| resilience-patterns | 13 | 0 | 0 | 1 | 2 | 100% | Completo |
| saga-orchestration | 12 | 0 | 0 | 0 | 2 | 86% | Completo |
| ws-protocol | 18 | 0 | 0 | 2 | 2 | 82% | Completo (violación corregida en este run) |

Sin violaciones con `severity: error` abiertas al cierre del run.

## VIOLATION

- [x] `ws-protocol/no-client-json-ping` (media) — CORREGIDA EN ESTE RUN.
      Evidencia del defecto: `apps/worker/src/ws/handlers.ts:334` atiende `case 'ping'` respondiendo
      `{type:'pong'}`, y `apps/worker/src/ws/schemas.ts:114` lo declara con `PingSchema`
      (`z.literal('ping')`). La skill afirmaba "no existe un ping JSON de la aplicación", lo cual era
      falso. Se reescribió el punto: el tipo existe, pero es keepalive/medición de latencia de
      aplicación y **no** reinicia `isAlive`, así que un cliente que solo mande `{type:'ping'}` muere
      con `4004` igual. También se precisó la fila de anti-patrones para que apunte a "usar el ping
      JSON **como heartbeat**", no a su mera existencia.

- [ ] `message-protocol-design/serialize-once-broadcast` (warn) — PENDIENTE (cambio de código).
      `apps/worker/src/ws/stats-broadcaster.ts:91-93` llama `notifyPlayer(address, message)` por
      jugador dentro de un loop, así que `JSON.stringify` se ejecuta N veces para el mismo payload.
      La ruta optimizada ya existe (`sessions.ts:85`, `notifyPlayers`) pero el consumidor no la usa.
      Coste real: trabajo de CPU proporcional al número de conectados en cada tick de stats. Fuera
      del alcance de un PR de skills.

## NOT_IMPL

- [ ] `operator-wallet-management/nonce-in-flight-persist` — `apps/worker/src/operator/nonce-queue.ts:182-186`.
      El path de persistencia de la tx en vuelo está implementado, pero `enqueue(id, execute)` nunca
      pasa `gasParams` ni `inflightMeta`, así que la rama es inalcanzable por la API pública (el propio
      código lo anota con un `Stryker disable ... unreachable`). Consecuencia: un crash con una tx en
      vuelo pierde el registro para recuperarla. Deuda de código; la skill la declara.

- [ ] `redis-patterns/rate-limit-ttl` — `apps/worker/src/ws/rate-limit-gateway.ts:208-209`.
      `GCRA_LUA` hace `HSET` de `t`/`c` sin `PEXPIRE`: las familias de claves de rate limit no tienen
      TTL. Bajo la política `noeviction` del servidor esto es memoria que solo crece. La skill lo
      documenta como deuda abierta con el fix propuesto.

- [ ] `redis-patterns/stream-trim` — `apps/worker/src/Notifications/outbox.ts:8-9`.
      `ws:outbox` se escribe con `XADD` sin `MAXLEN` y no hay `XREADGROUP`/`XTRIM` que lo consuma.
      Stream sin cota y sin consumidor. Deuda declarada en la skill.

## DRIFT

Los cinco drift detectados son el mismo hecho de fondo: **los pins de `apps/worker/package.json` están
por debajo del piso que las skills ahora declaran**. Las skills describen la deuda correctamente; el
arreglo es un bump de dependencias, no contenido de skill.

- [ ] `ws` — pin `8.22.2` (`apps/worker/package.json:50`) contra el piso `>=8.23.0`.
      Afecta a `dependency-injection-node`, `event-driven-architecture`, `latency-critical-systems`,
      `resilience-patterns` y `ws-protocol`. Vector: DoS de agotamiento de memoria por flood de Ping
      (Pongs auto-acumulados); los frames de control no pasan por el rate limiter de la aplicación.
      Corregido en `ws 8.23.0` con `maxPendingAutoPongs`.
      (https://github.com/websockets/ws/releases/tag/8.23.0)
- [ ] `effect` — pin `4.1.2` (`apps/worker/package.json:43`) contra el piso `>=4.1.3`.
      Afecta a `event-driven-architecture` y `latency-critical-systems`. `Effect.race`/`raceFirst`/
      `raceAll` solo liquidan correctamente al loser desde 4.1.3; con 4.1.2 un `timeout` puede dejar
      el intento vivo. (https://github.com/Effect-TS/effect/pull/10367)
- [x] `ws-protocol/max-pending-auto-pongs` — dependiente del punto anterior. La regla machine-checkable
      se retiró de `rules.yaml` en este run porque exigía código que no puede existir sin el bump; el
      gate `check-rules` la marcaba STALE con razón. El requisito permanece en la prosa.

## Contradicciones entre skills, resueltas en este run

- [x] Chunk de `getLogs`: `duel-state-recovery` decía 500/2000 y `on-chain-event-listener` citaba un
      símbolo inexistente (`GETLOGS_BATCH_SIZE`). Ambos alineados al código real:
      `RONIN_MAX_BLOCK_RANGE` / `MAX_BLOCKS_INCLUSIVE = 200`.
- [x] Block time: `operator-wallet-management` justificaba el `pollingInterval` con "100-200 ms".
      Corregido a ~2 s (`RON_SECONDS_PER_BLOCK = 2`) en las tres skills que lo citaban.
- [x] Mutex por jugador: `concurrency-patterns` documentaba `player:{addr}:lock` con 30 s mientras
      `matchmaking-engine` y `redis-patterns` ya decían `lock:player:{addr}` PX 10000. Alineado al
      código (`apps/worker/src/infra/player-mutex.ts:17-18,44`).
- [x] Outbox: descrito como atómico en una skill y como `SET NX` + `XADD` en dos round-trips en las
      demás. Unificado en "no atómico" en `event-driven-architecture` y `saga-orchestration`.
- [x] `CVE-2023-54404` (zod) retirado de `message-protocol-design` y `ws-protocol`: está REJECTED en el
      CNA (https://cveawg.mitre.org/api/cve/CVE-2023-54404).

## Pendiente que este PR no puede cerrar

- [ ] `docs/product/REDIS-KEYSPACE.md` declara `cryptoduels:rl:*` como String con TTL de ventana
      cuando el código escribe un Hash sin TTL (`rate-limit-gateway.ts:208-209`). Fuera de `.pi/skills/`.
- [ ] `apps/web/src/ws/lib/close-policy.ts` trata `4004` (`HEARTBEAT_TIMEOUT`) como anticheat terminal
      y lo mete en `NO_RETRY_CLOSE_CODES`: un heartbeat perdido deja al jugador desconectado hasta
      recargar. Necesita cambio de código + test.
- [ ] `apps/worker/src/events/reorg-handler.ts::reconcileFromReorg` hace un único `getContractEvents`
      sobre `(parent, latest)` sin chunking: un reorg de más de 200 bloques devuelve `-32602`.
- [ ] `ws-security-testing` (grupo `security`) y `siwe-authentication` (grupo `web3`) siguen citando
      `ws >=8.21.3`, por debajo del piso 8.23.0. Se corrigen en sus propios grupos.
- [ ] Decisión humana: `redis-patterns` fecha los compact hashes en Redis 8.8 y la release 8.10.0 los
      lista como cambio nuevo respecto a 8.8. Una de las dos afirmaciones sobra.

## Acciones tomadas durante la verificación

- [x] `ws-protocol`: corregida la afirmación falsa sobre el ping JSON de aplicación (líneas del
      heartbeat y fila de anti-patrones).
- [x] Retiradas 3 reglas machine-checkable que exigían `maxPendingAutoPongs`, código que no existe
      sin el bump de `ws`: `event-driven-architecture/ws-autopong-bound`,
      `worker-resilience/ws-ping-flood-guard`, `ws-protocol/max-pending-auto-pongs`.
- [x] `validate:skills` y `test:skills` en verde después de ambas correcciones.
