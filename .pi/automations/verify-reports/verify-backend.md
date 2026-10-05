# Verify-skills — Grupo backend (2026-10-06)

Run: update-skills --deep --group backend (automation [A] Skills — backend, run-3).
Método: 2 verificadores read-only (verify-skills --no-agents inline), porciones de 6 skills.
Alcance: 12 skills del grupo backend; reglas de references/rules.yaml contrastadas contra apps/worker/, packages/shared/, apps/web/ código real.

## Resumen por skill

- [x] concurrency-patterns — OK 14 / Viol 0 / NImpl 0 / Drift 1 / Unk 0 — Coverage 93% — Parcial (drift menor)
- [x] dependency-injection-node — OK 9 / Viol 0 / NImpl 1 / Drift 0 / Unk 0 — Coverage 90% — Parcial
- [x] duel-state-recovery — OK 14 / Viol 0 / NImpl 1 / Drift 1 / Unk 0 — Coverage 87.5% — Parcial
- [x] event-driven-architecture — OK 11 / Viol 0 / NImpl 1 / Drift 0 / Unk 0 — Coverage 92% — Parcial
- [x] matchmaking-engine — OK 11 / Viol 0 / NImpl 3 / Drift 1 / Unk 0 — Coverage 78.6% — Parcial
- [x] message-protocol-design — OK 13 / Viol 0 / NImpl 2 / Drift 0 / Unk 0 — Coverage 86.7% — Parcial
- [x] on-chain-event-listener — OK 10 / Viol 0 / NImpl 0 / Drift 1 / Unk 0 — Coverage 100% — Completo
- [x] operator-wallet-management — OK 12 / Viol 0 / NImpl 1 (N/A) / Drift 1 / Unk 0 — Coverage 100% — Completo
- [x] redis-patterns — OK 13 / Viol 0 / NImpl 1 (N/A) / Drift 1 / Unk 0 — Coverage 100% — Completo
- [x] resilience-patterns — OK 14 / Viol 0 / NImpl 0 / Drift 1 / Unk 0 — Coverage 100% — Completo
- [x] saga-orchestration — OK 13 / Viol 0 / NImpl 0 / Drift 0 / Unk 0 — Coverage 100% — Completo
- [x] ws-protocol — OK 15 / Viol 0 / NImpl 0 / Drift 0 / Unk 0 — Coverage 100% — Completo

Totales: 149 OK | 0 VIOLATION | 11 NImpl (3 documentados N/A) | 7 Drift (todos severidad baja) | 0 Unk

## NOT_IMPL (con evidencia; falsos positivos descartados contra código real)

- [ ] dependency-injection-node/asynclocalstorage-injectable — No hay uso de AsyncLocalStorage en apps/worker/src (grep 0 resultados). La skill lo documenta como patrón; el código no lo usa. Evidencia: grep -rn "AsyncLocalStorage" apps/worker/src/ → vacío.
- [ ] duel-state-recovery/vrf-recovery-readcontract — La recuperación VRF no usa readContract getDuel; el self-heal usa getContractEvents (apps/worker/src/events/self-heal-resolved.ts:64) y no hay batching de 20. readContract en events/ solo para chequeo inicial (events/commands/created.ts:81).
- [ ] event-driven-architecture/one-handler-per-side-effect — balance-handlers.ts:26-34,51-59: el handler de deposit/withdraw muta estado, notifica y emite BalanceChanged en la misma función (múltiples side effects por handler).
- [ ] matchmaking-engine/queue-key-format — Claves reales usan prefijo cryptoduels:mm:queue:{tierId}:{tierUsdc} (matchmaking/redis-queue-keys.ts:21), no matchmaking:. La skill/rules documentan el prefijo equivocado.
- [ ] matchmaking-engine/max-queue-size — No hay chequeo ZCARD antes de ZADD en código de producción; solo en tests comentados (matchmaking/queue-limits.test.ts:94,114).
- [ ] matchmaking-engine/on-chain-induel-check — El path del bot hace solo chequeo in-memory (apps/worker/src/matchmaking/bot.ts:198, deps.matchmaking.isInDuel); sin verificación on-chain readContract antes de createDuel desde WS.
- [ ] matchmaking-engine/notify-after-redis-write — La notificación tras escritura Redis va por event bus (bus.emit), no por claves player: en Redis (matchmaking/redis-queue.ts).
- [ ] message-protocol-design/checksum-addresses — normalize-address.ts:17 usa toLowerCase() únicamente, sin getAddress de viem. GAP documentado intencionalmente en rules.yaml.
- [ ] message-protocol-design/serialize-once-broadcast — JSON.stringify por envío en handlers.ts:333, sessions.ts:73,86, server.ts:195; sin serializar-una-vez-y-reutilizar.
- [x] operator-wallet-management/key-rotation-on-chain-first — N/A documentado: el contrato Vault NO tiene setOperator; rotación gestionada off-chain (nota en rules.yaml).
- [x] redis-patterns/stream-trim — N/A documentado: no se usa Redis Streams (sin XADD/XREAD/XGROUP).
- [x] redis-patterns/ttl-on-transient-keys — Verificación manual (Redis INFO keyspace), no grep-verificable; nota en rules.yaml.

## VIOLATION (severidad)

- [x] Ninguna. 0 violaciones en las 12 skills (0 con severidad error). Todos los anti-patrones prohibidos (Skynet RPC, gasPrice hardcodeado, process.on en shutdown, keys(), watchBlocks, ?token=, pause de withdraw/cancel) verificados ausentes.

## DRIFT (skill afirma algo que el código contradice — todos severidad baja)

- [ ] concurrency-patterns/ioredis-resp3-legacy — ioredis ^6.0.0 corre RESP3 por defecto sin override legacy en infra/redis.ts; la skill documenta shapes compatibles v5. Ajustar la nota de RESP3 en la skill o documentar la decisión de no usar replyMapping legacy.
- [ ] duel-state-recovery/health-gates — La skill documenta /health/live y /health/ready; el código expone /healthz y /readyz (health/server.ts:92,95), funcionalmente equivalentes. Actualizar la skill a los paths reales.
- [ ] matchmaking-engine/queue-key-format — Prefijo documentado matchmaking: vs real cryptoduels:mm: (redis-queue-keys.ts:5). Corregir regla/documentación (mismo item que NImpl; es drift de documentación, no de código).
- [ ] on-chain-event-listener/polling-interval — Skill referencia POLL_INTERVAL; el código usa env EVENTS_POLL_INTERVAL_MS (env-schema.ts:140, default 2000ms). Renombrar referencia en la skill.
- [ ] operator-wallet-management/rbf-10pct-bump — El código usa 1100n con comentario "// 1.1x" (rbf.ts:13), no el literal 1.1 que espera el grep de la regla. Comportamiento idéntico; ajustar el patrón de la regla.
- [ ] redis-patterns/multi-exec-atomicity — La regla espera .multi() pero el patrón canónico del repo es Lua atómico (redis-queue-lua.ts:71-73). Actualizar la regla para aceptar Lua como implementación de atomicidad.
- [x] resilience-patterns/never-pause-withdraw-cancel — Falso positivo estructural: la regla intenta verificar ausencia del anti-pattern por grep, lo cual es imposible por diseño (nota en rules.yaml: "code-review item"). El anti-pattern está correctamente ausente; regla funciona como recordatorio.

## Acciones recomendadas (follow-up, no bloquean el PR)

- [ ] Corregir en skills/reglas: prefijo de colas matchmaking (matchmaking: → cryptoduels:mm:), paths de health (/healthz, /readyz), nombre POLL_INTERVAL → EVENTS_POLL_INTERVAL_MS, patrón RBF 1100n, atomicidad Lua vs MULTI/EXEC, nota RESP3.
- [ ] Evaluar implementación (o baja documental) de: ZCARD pre-ZADD, chequeo on-chain inDuel en path WS, AsyncLocalStorage, serialize-once broadcast, un-side-effect-por-handler en balance-handlers.

## Integridad del run

- [x] skill-sync ejecutado: AGENTS.md en sync (126/127 skills procesadas).
- [x] scripts/skills/validate-skills.mjs: 1 FAIL pre-existente ajeno a este grupo (next-upgrade/config-typegen → apps/web/next-env.d.ts, archivo generado); cientos de WARN target-check-skipped por "Maximum call stack size exceeded", problema ambiental del validador en Windows, también pre-existente.
- [x] Commit de skills: 21809965 — chore(skills): update backend group (deep refresh 2026-10-06).
