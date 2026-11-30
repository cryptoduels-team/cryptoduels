# Verify-skills — Grupo backend (2026-11-24)

Ejecución verify-skills sobre las 13 skills del grupo backend, en 2 porciones (6+7), inline --no-agents, read-only.
Base: PR #1756 (refresh deep update-skills --deep --group backend, commit c412c80f1).

## Porción 1 (6 skills, 88 reglas verificables)

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| concurrency-patterns | 13 | 1 | 0 | 0 | 0 | 93% (13/14) | Violation (att) |
| dependency-injection-node | 14 | 0 | 0 | 0 | 0 | 100% | Completo |
| event-driven-architecture | 14 | 0 | 0 | 0 | 0 | 100% | Completo |
| latency-critical-systems | 9 | 0 | 0 | 0 | 0 | 100% | Completo |
| redis-patterns | 20 | 0 | 0 | 0 | 0 | 100% | Completo |
| resilience-patterns | 17 | 0 | 0 | 0 | 0 | 100% | Completo |

- [x] NOT_IMPL: ninguno (0 falsos positivos tras verificación spot-check: lock:player: -> apps/worker/src/infra/player-mutex.ts:17; PROCESSED_TTL_SECONDS -> Notifications/outbox.ts:11; nonceQueue.drain( -> bootstrap.ts:373; wrapWithResilience -> operator/clients.ts:212)
- [x] VIOLATION concurrency-patterns/abort-signal-timeout (error): apps/worker/src/infra/otel.ts:170 usa Promise.race para acotar el flush OTLP en shutdown (best-effort, no fund-adjacent, clearTimeout en finally). Contexto atenuante verificado; los timeouts de negocio sí usan AbortSignal/Effect.timeout. Preexistente, ajeno al cambio de skills -> follow-up de código, no bloquea el PR.
- [x] Drift informativo (reglas note, no mecánicas): fencing-token-funds (fencingToken ahora existe en bootstrap.ts/WsServer deps), redis-patterns stream-trim (OUTBOX_MAXLEN=1000 con MAXLEN en outbox.ts:22,97), redis-patterns rate-limit-ttl (GCRA_LUA con PEXPIRE, rate-limit-gateway.test.ts:335). Notas stale -> candidatas al próximo refresh, no violations.

## Porción 2 (7 skills, 139 reglas)

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| duel-state-recovery | 19 | 0 | 0 | 0 | 0 | 100% | Completo |
| matchmaking-engine | 19 | 0 | 0 | 0 | 0 | 100% | Completo |
| message-protocol-design | 18 | 0 | 0 | 0 | 0 | 100% | Completo |
| on-chain-event-listener | 18 | 0 | 0 | 0 | 0 | 100% | Completo |
| operator-wallet-management | 24 | 0 | 0 | 0 | 0 | 100% | Completo |
| saga-orchestration | 15 | 1 | 1 | 1 | 0 | 83% | Violation |
| ws-protocol | 19 | 1 | 0 | 0 | 0 | 95% | Violation |

- [x] VIOLATION ws-protocol/no-client-json-ping (error): apps/worker/src/ws/schemas.ts:122-124 define PingSchema literal 'ping', en ClientMessageSchema (:251), y handlers.ts:352-3 responde {type:'pong'}. El heartbeat protocol-level sigue en heartbeat.ts:15. Contradicción skill<->código: el ping app-layer existe. Decision pendiente: eliminar ping app-layer en código, o actualizar la regla. No introducido por este refresh (preexistente).
- [x] VIOLATION saga-orchestration/compensation-guarded-by-receipt (error): grep checkReceiptBeforeCompensate en apps/worker/src -> 0; create-duel-compensate.ts:9 declara "After ADR-0036: no receipt check". El código divergió deliberadamente (ADR-0036); la regla de la skill quedó obsoleta. Preexistente, ajeno al refresh.
- [x] NOT_IMPL saga-orchestration/create-duel-tx-timeout (warn): VRF_TIMEOUT_MS en env-schema.ts:176 sin consumidor en la saga; submitCreateDuel no aborta su controller. Gap de código documentado, no bloqueante.
- [x] DRIFT saga-orchestration/effect-floor: expect "effect": "4.1.2" en rules.yaml vs pin real 4.1.4 (package.json:43). El piso funcional 4.1.3 está satisfecho. Pendiente de sync en rules.yaml de saga-orchestration (false positivo migratorio: los skill-updaters de esta run corrigieron SKILL.md pero rules.yaml de saga quedó en 4.1.2).
- [x] Falsos positivos descartados con evidencia: no-hardcoded-gas (match es campo de ABI), retry-rpc-failures (mecanismo real en effect-listener-resilience.ts:82-88,264-270), ws-dep-version (descripción stale, check pasa con ^8.23.0).
- [x] Informativo confirmado: operator inflight-persist-unwired (nonce-queue.ts:182-186, reserved API), no-subprotocol-claim (server.ts:43-48), zod-array-max (sin z.array en capa WS).

## Totales del grupo

- 13/13 skills verificadas; 271 reglas evaluadas; coverage 97% (246/250 determinísticas) si se excluyen notes.
- 0 NOT_IMPL introducidos por este refresh; 3 violations (1 atenuada, 2 preexistentes por divergencia código<->skill: otel Promise.race, ws app-layer ping, ADR-0036 saga compensations).
- Ninguna violation es regresión de este PR: las 3 son tensiones skill<->código preexistentes que este refresh no creó.
- [ ] Follow-up (próximo refresh o issue): sync saga-orchestration rules.yaml effect-floor 4.1.2 -> 4.1.4; actualizar notes stale (fencing tokens, outbox MAXLEN, GCRA PEXPIRE); decidir destino del ping app-layer de ws.
