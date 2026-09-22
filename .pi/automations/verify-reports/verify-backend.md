# Verify-skills — Grupo backend (2026-09-21)

Run de verify-skills (`--no-agents`, read-only) sobre las 13 skills del grupo backend,
en 3 porciones paralelas. Evidencia verificada contra código real (`apps/worker/src/`,
`packages/shared/`); falsos positivos descartados. No se editó código ni skills durante
la verificación.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| concurrency-patterns | 9 | 1 | 2 | 2 | 0 | 75% | Parcial |
| dependency-injection-node | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| duel-state-recovery | 13 | 0 | 2 | 2 | 0 | 81% | Parcial |
| event-driven-architecture | 10 | 0 | 0 | 1 | 0 | 100% | Completo |
| matchmaking-engine | 9 | 0 | 2 | 2 | 0 | 63% | Parcial |
| message-protocol-design | 10 | 0 | 5 | 0 | 0 | 67% | Parcial |
| on-chain-event-listener | 10 | 0 | 2 | 0 | 0 | 83% | Parcial |
| operator-wallet-management | 9 | 0 | 3 | 0 | 0 | 75% | Parcial |
| redis-patterns | 12 | 0 | 2 | 0 | 0 | 86% | Parcial |
| resilience-patterns | 14 | 0 | 1 | 0 | 0 | 100% | Completo |
| saga-orchestration | 12 | 0 | 1 | 0 | 0 | 100% | Completo |
| vitest-worker-testing | 18 | 0 | 0 | 1 | 0 | 100% | Completo |
| ws-protocol | 15 | 0 | 0 | 0 | 0 | 100% | Completo |

Total: 141 OK / 1 VIOLATION / 20 NOT_IMPL (varios informativos) / 8 DRIFT / 0 UNKNOWN.

## VIOLATION

- [ ] `concurrency-patterns` / `p-limit-reject-on-clear` (severidad: warn) —
  `apps/worker/src/infra/bulkhead.ts:113`: el código omite deliberadamente
  `limiter.clearQueue()` ("Do NOT call limiter.clearQueue()") y usa polling de
  `activeCount/pendingCount` en su lugar; la skill exige clearQueue en shutdown.
  Decidir: actualizar la regla de la skill o cambiar el shutdown.

## NOT_IMPL (con evidencia, falsos positivos descartados)

concurrency-patterns:
- [ ] `ioredis-resp3-legacy` — `apps/worker/package.json:29` ioredis ^6.0.0 con RESP3
  por defecto, sin `protocol: 2` / `replyMapping: "legacy"` explícito en conexiones
  (`apps/worker/src/infra/redis.ts`). Posible DRIFT.
- [ ] `ioredis-mock-deprecated` — patrón informativo (testcontainers en integration);
  sin verificación mecánica directa (note).

duel-state-recovery:
- [ ] `sort-by-block-index` — `apps/worker/src/events/listener.ts:301-348` y
  `apps/worker/src/events/processor.ts:109` procesan logs en orden de llegada, sin sort
  explícito por `blockNumber`/`logIndex`.
- [ ] `retry-rpc-failures` — `fetchAndProcess` (`listener.ts:269`) sin wrapper de retry
  por llamada RPC; la resiliencia existe a nivel listener
  (`infra/effect-listener-resilience.ts:290`, `Effect.retry`), no per-RPC.

matchmaking-engine:
- [ ] `idempotency-key` — patrón `addr1:addr2:tier:timestamp` no hallado en
  `apps/worker/src/matchmaking/**/*.ts`; la idempotencia vive en el saga layer
  (`ws/saga/create-duel-saga-idempotency.ts:54`).
- [ ] `notify-after-redis-write` — el ordering notify/write se gestiona en el saga
  (`ws/saga/create-duel-saga.ts`), no verificable en el matchmaking layer mismo.

message-protocol-design:
- [ ] `correlation-id-requests` (warn) — `correlationId` usado en
  `ws/handlers.ts:32` / `delivery-manager.ts:22` pero ausente de los schemas inbound
  (`ws-messages.ts`; solo `DuelChooseSchema` tiene `requestId`, línea 78).
- [ ] `checksum-addresses` (error) — `packages/shared/src/validation/normalize-address.ts:11`
  solo hace `toLowerCase()`, sin `getAddress` de viem. Gap documentado inline.
- [ ] `error-code-format` (warn) — `packages/shared/src/types/result.ts:34` usa códigos
  string ("INVALID_MESSAGE", "RATE_LIMITED"), no los numéricos estandarizados (4001, 4010).
- [ ] `heartbeat-60s-timeout` (warn) — close code 4008 definido
  (`ws/close-codes.ts:21`) pero sin timer de 60s que lo dispare.
- [ ] `fire-and-forget-vs-reqresp` (warn) — sin validación schema-based de
  `correlationId` en requests vs pushes.

operator-wallet-management:
- [ ] `polling-interval-post-l2` (warn) — `operator/clients.ts:108` usa
  `pollingInterval: 1_000` (no 250ms); comentario justifica bloque real ~2s.
- [ ] `nonce-in-flight-persist` (warn) — persistencia existe
  (`operator/nonce-persist.ts`) pero condicionada a `inflightMeta` + `gasParams`
  ("reserved API", `nonce-queue.ts:184`); no activa en el flujo normal de `enqueue()`.
- [ ] `key-rotation-on-chain-first` (warn) — NO-GO documentado: el Vault no tiene
  `setOperator` (`operator/effect-operator-resilience.ts:2`); gestión off-chain.

redis-patterns:
- [ ] `multi-exec-atomicity` (warn) — sin `.multi()` literal; atomicidad lograda vía
  Lua (`infra/checkpoint-store.ts:33`, `matchmaking/lua/atomic-pair.lua`). Equivalente
  (y preferible), no textual.
- [ ] `ttl-on-transient-keys` — regla note con RULE-BUG documentado (expect demasiado
  amplio). Considerada OK.

resilience-patterns:
- [ ] `rpc-fallback-transport` (error) — clientes RPC con transporte único:
  `operator/clients.ts:105,119,138`, `auth/siwe.ts:86`, `matchmaking/bot-recovery-wallet.ts:53`
  usan `http(cfg.roninRpcUrl)` sin `fallback([...])` multi-provider. La resiliencia
  actual viene de `wrapWithResilience()` (CB + retry), no de fallback a nivel transporte.

saga-orchestration:
- [ ] `vrf-timeout-120s` (warn) — `ws/saga/create-duel-saga.ts:111` usa constante local
  `VRF_TIMEOUT_MS = 300_000` (comportamiento correcto con compensación), pero sin la
  constante nombrada `VRF_TIMEOUT` que documenta la skill.

## DRIFT

- [ ] `concurrency-patterns` / `ioredis-resp3-legacy` — RESP3 default de ioredis 6 sin
  config legacy explícita (ver NOT_IMPL arriba).
- [ ] `duel-state-recovery` / `health-gates` — endpoints reales `/healthz` y `/readyz`
  (`health/server.ts:92,96`) vs `/health/live` y `/health/ready` documentados.
- [ ] `duel-state-recovery` / `safe-block-tag` — código usa `blockTag: 'latest'` con
  margin decrement (`listener-recovery-strategy.ts:36`); `safe` solo para lag log
  (línea 43). Cambio deliberado confirmado por tests.
- [ ] `matchmaking-engine` / `queue-key-format` — keys reales
  `cryptoduels:mm:queue:{tierId}:{gameSuffix}` (`redis-queue-keys.ts:22`) vs
  `matchmaking:{gameType}:{tierUsdc}` documentado.
- [ ] `matchmaking-engine` / `ioredis-command-timeout` — `commandTimeout` no presente
  en `infra/redis.ts` ni package.json.
- [ ] `event-driven-architecture` / `command-query-separation` — implementado en
  `ws/commands/**` y `ws/queries/**`; paths coinciden, verificar target de la regla.
- [ ] `vitest-worker-testing` / `viem-import-original` — `auth/siwe.test.ts:38` mockea
  `viem` sin spread de `importOriginal()` (regla exige `...await importOriginal()`).
- [ ] `saga-orchestration` / `vrf-timeout-120s` — naming de constante (ver NOT_IMPL).

## Cobertura global

- Reglas verificadas: 169 de ~178 declaradas (notes no-mecánicas excluidas).
- Skill más sólida: `dependency-injection-node` y `ws-protocol` (0 hallazgos).
- Prioridad sugerida para próximos runs:
  1. `rpc-fallback-transport` (resilience-patterns, error) — multi-provider RPC.
  2. `checksum-addresses` (message-protocol-design, error) — EIP-55 en shared.
  3. `heartbeat-60s-timeout` + `correlation-id-requests` (message-protocol-design).
  4. Actualizar rules.yaml de skills donde el código evolucionó deliberadamente
     (health endpoints, safe-block-tag, queue keys, bulkhead clearQueue).
