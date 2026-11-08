# Feature: los tres huecos de backend detectados en el análisis

**Creado:** 2026-11-08 · **Rama:** `fix/backend-hardening`
**Origen:** el director pidió analizar 18 prácticas de backend contra el proyecto. El
análisis descartó 5 por no aplicables (no hay SQL ni contraseñas) y dejó **tres huecos**.
Este documento implementa esos tres.

**Autorización:** "procede con los 3 pasos, aplicando mejores prácticas y estándares de la
industria 2026".

## Specs

**S1.** L0 (el análisis) dejó este cierre, que define el alcance y nada más:
> "Qué queda: decidir si quieres que aborde los tres huecos. El 1 y el 3 son cambios
> pequeños; el 2 es un runbook más un ensayo de restore."

**S2 (hueco 1 — punto 6 de la lista del director).** Toda llamada externa lleva timeout.
El caso abierto era:
> "**1. `fetch` sin timeout ni cancelación** (`apps/web/src/history/lib/history-query.ts:62`)"

Regla verificable: `fetchHistory` aborta por tiempo y honra la señal de cancelación que
TanStack Query le entrega en `queryFn`. Sin señal y sin timeout, la consulta puede quedar
cargando indefinidamente.

**S3 (hueco 2 — punto 13 de la lista).** El keyspace de Redis tiene un contrato normativo:
inventario de todas las familias de claves con módulo dueño, forma, TTL, clase de
durabilidad, impacto de pérdida y acción de reconstrucción, más la política de cambio de
forma. El caso abierto era:
> "**3. (Blando) Redis no tiene versionado de claves** (`Punto 13`)"

**S4 (hueco 3 — punto 18 de la lista).** Existe un procedimiento ejecutable para la pérdida
de Redis, con su ensayo. El caso abierto era:
> "**2. No hay backup ni restore probado de Redis** (`Punto 18`)"

**S5 (estándar 2026 exigido por el director).** Una regla que solo vive en prosa se pudre.
El contrato de S3 se **verifica con un comando**, no con disciplina: una clave que se escapa
del namespace es un defecto detectable. Es la misma regla que ya aplica `AGENTS.md`
("si una regla no admite excepciones y hoy solo vive en prosa, pide un hook").

**S6.** La autoridad sobre el estado ya está decidida y no se re-discute:
> `docs/constitutions/VAULT-CONSTITUTION.md:18` — "SÍ es la autoridad final: si Redis y
> blockchain difieren, gana blockchain."

Por S6, Redis **no se respalda como si fuera una base de datos**: se declara qué es
autoritativo, qué es reconstruible y cómo se reconstruye. Un backup de una cola de
matchmaking no vale nada; una cola vacía es más sana que una cola vieja.

## Tasks

| ID | Tarea | Specs | Ruta | Commit |
|----|-------|-------|------|--------|
| T1 | Timeout + señal en `fetchHistory`, con test que falla si quito el abort | S2 | inline | pendiente |
| T2 | `docs/product/REDIS-KEYSPACE.md` (clase N) + fila en el índice | S3, S6 | inline | pendiente |
| T3 | `scripts/check-redis-keyspace.mjs` + test + script npm; RED contra el árbol real | S3, S5 | inline | pendiente |
| T4 | Arreglar `drawSeedKey` (clave sin namespace) — el RED que dejó T3 | S3, S5 | inline | pendiente |
| T5 | Corregir el registro ficticio de `redis-patterns` §3 y apuntarlo al doc real | S3 | inline | pendiente |
| T6 | `docs/runbooks/redis-loss.md` (clase R) + fila en el índice | S4, S6 | inline | pendiente |

## Log

**L0 (el análisis que originó esto).** El director pidió analizar 18 prácticas de backend:
validación de entrada, SQL concatenado, hash de contraseñas, secretos, rate limit en login,
timeouts, reintentos, idempotencia de pagos, transacciones, índices, N+1, pool de conexiones,
migraciones versionadas, columnas en deploy, request id en logs, health check de base, 429 vs
500, backups y restore. Resultado: 5 no aplican, 10 cubiertos con evidencia, 3 huecos.

**L1 (autorización).** "procede con los 3 pasos, aplicando mejores prácticas y estándares de
la industria 2026".

**L2 (hallazgo durante T3, evidencia).** `apps/worker/src/duels/duel-draw-seed-key.ts`
devuelve `pending-draw-seed:{duelId}` y su comentario afirma que "prefix `cryptoduels:` is
managed by the Redis client config". `getRedisClient` (`apps/worker/src/infra/redis.ts:26`)
**no configura `keyPrefix`**. La clave vive fuera del namespace: no aparece en un `SCAN
cryptoduels:*` y puede colisionar con cualquier otra cosa en la misma instancia. Es
exactamente el fallo que el punto 13 predice. Se arregla en T4.

**L3 (hallazgo durante T5, evidencia).** `redis-patterns` §3 declara un "Unified Key
Registry" con prefijo `cryptoduels:` para todas las claves, pero 9 familias reales no lo
usan (`siwe:nonce:`, `ws:dedup:`, `ws:processed:`, `ws:resume:`, `idem:*`, `operator:inflight:`,
`duel:resolution-lock:`, `vrf:pending:`, `fence:`, `worker:lastProcessedBlock`). El registro
del skill describe un sistema que no existe. Se corrige en T5: el skill deja de inventariar
y apunta al documento que sí es autoritativo.
