# Verify-skills — Grupo backend (2026-11-05)

Run: `update-skills --deep --group backend` (PR #1617). 13 skills verificadas contra
el código real de `apps/worker`, `packages/shared` y `apps/web`.
Método: 3 sub-agentes de verificación (regla 13-20 skills → 3), ejecución read-only.

## Tabla consolidada

| Skill | OK | Viol | NImpl | Drift | Coverage | Estado |
|-------|----|------|-------|-------|----------|--------|
| concurrency-patterns | 13 | 0 | 1 | 0 | 93% | OK |
| dependency-injection-node | 10 | 0 | 0 | 0 | 100% | OK |
| duel-state-recovery | 16 | 0 | 1 | 0 | 94% | OK |
| event-driven-architecture | 11 | 0 | 0 | 0 | 100% | OK |
| latency-critical-systems | — | — | — | — | — | [SKIP] sin rules.yaml |
| matchmaking-engine | 13 | 0 | 1 | 0 | 93% | OK |
| message-protocol-design | 13 | 1 | 0 | 0 | 87% | VIOLATION |
| on-chain-event-listener | 7 | 0 | 2 | 0 | 64% | OK |
| operator-wallet-management | 16 | 0 | 0 | 0 | 100% | OK |
| redis-patterns | 14 | 0 | 1 | 0 | 93% | OK |
| resilience-patterns | 17 | 1 | 0 | 0 | 94% | OK |
| saga-orchestration | 12 | 0 | 1 | 0 | 92% | OK |
| ws-protocol | 17 | 0 | 0 | 0 | 100% | OK |

**Totales:** 159 reglas OK · 2 violaciones · 7 no implementadas · 0 drift accionable · 1 skill sin rules.yaml.

## Violaciones (contradicción skill ↔ código)

- [ ] **`message-protocol-design` — close code de heartbeat desalineado (severidad: error)**
  La skill afirma que el worker cierra la conexión con código **4008** tras 60 s sin ping.
  El código usa **4004**: `apps/worker/src/ws/close-codes.ts:21` define
  `HEARTBEAT_TIMEOUT: 4004` y `apps/worker/src/ws/heartbeat.ts:68` lo aplica.
  El código **4008** es `POLICY_VIOLATION` (`close-codes.ts:23`).
  Pre-existente a este run (el refresh 2026-11-05 no tocó esa sección).
  **Decisión requerida:** alinear la skill al código (4004) o cambiar el código a 4008.
  Un cliente que implemente la skill cerrará mal el diagnóstico de heartbeat.

- [ ] **`resilience-patterns` — `process.on` en vez de `process.once` (severidad: error, código)**
  `apps/worker/src/keeper-main.ts:140-141` registra `process.on('SIGTERM')` y
  `process.on('SIGINT')` en vez de `process.once(...)`, contra la anti-regla de la skill.
  El bootstrap principal sí cumple (`apps/worker/src/bootstrap.ts:412-413` usa `process.once`).
  Es un defecto de código en un proceso auxiliar (orphan-keeper), no de la skill.
  **Decisión requerida:** corregir el keeper en un PR aparte; queda fuera del alcance
  de un refresh documental.

## No implementadas (documentadas pero ausentes en el código)

- [ ] `concurrency-patterns/ws-message-ordering` — no existe `playerQueues` en
  `apps/worker/src/**/*.ts`. El mutex por jugador sí existe (`infra/player-mutex.ts`),
  pero no una cola de serialización de mensajes.
- [ ] `concurrency-patterns/ioredis-mock-deprecated` — no se usa `testcontainers`;
  los tests usan `vi.mock('ioredis')` con factories manuales.
- [ ] `duel-state-recovery/retry-rpc-failures` — no existe una función `withRetry`;
  el retry vive en `effect-retry.ts` vía `Schedule` de Effect. La regla busca el
  literal `withRetry`, por lo que el mecanismo existe con otro nombre.
- [ ] `matchmaking-engine/ioredis-command-timeout` — el cliente Redis de matchmaking
  no configura `commandTimeout` (el módulo de ajedrez sí).
- [ ] `on-chain-event-listener/getlogs-batch-size` — no hay constante de chunk con el
  patrón esperado; el tamaño vive en las funciones de backfill con otro nombre.
- [ ] `on-chain-event-listener/polling-interval` — el código usa `eventsPollIntervalMs`
  (camelCase) en `listener.ts:114,150`; la regla espera `EVENTS_POLL_INTERVAL_MS`.
  Semánticamente equivalente, discrepancia de nomenclatura.
- [ ] `message-protocol-design/request-timeout` — el timeout de request en frontend
  no coincide con el patrón literal de la regla.
- [ ] `redis-patterns/stream-trim` — el outbox (`Notifications/outbox.ts:5`) usa
  `XADD` sobre `ws:outbox` **sin** `MAXLEN`, así que no hay trim aplicado.

## Drift

- [x] Sin drift accionable. Las versiones de las skills coinciden con los pins del repo:
  `effect 4.0.0-rc.115`, `ioredis ^6.0.0`, `p-limit ^7.3.3`, `viem 2.56.7`,
  `zod ^4.6.7`, `ws ^8.21.3`, `pino ^10.4.0`.
- [x] **Falso positivo descartado:** un verificador marcó "drift alto" porque las skills
  dicen `viem 2.57.x` como latest. No es drift: las skills declaran explícitamente
  "el repo resuelve 2.56.7; npm latest es 2.57.16". Es la distinción pin/latest que el
  refresh introduce a propósito.

## Notas

- `latency-critical-systems` no tiene `references/rules.yaml` (una de las 2 skills de
  conocimiento sin rules.yaml en todo el repo). No es un fallo de este run.
- `pnpm run validate:skills` → OK (128 skills, 114 rules.yaml, 1620 reglas, 0 dead targets).
