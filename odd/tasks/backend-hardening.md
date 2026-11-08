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
| T1 | Timeout + señal en `fetchHistory`, con test que falla si quito el abort | S2 | inline | `8c2b0452` |
| T2 | `docs/product/REDIS-KEYSPACE.md` (clase N) + fila en el índice | S3, S6 | inline | `41400783` |
| T3 | `scripts/check-redis-keyspace.mjs` + test + script npm; RED contra el árbol real | S3, S5 | inline | `41400783` |
| T4 | Arreglar `drawSeedKey` (clave sin namespace) — el RED que dejó T3 | S3, S5 | inline | `41400783` |
| T5 | Corregir el registro ficticio de `redis-patterns` §3 y apuntarlo al doc real | S3 | inline | `41400783` |
| T6 | `docs/runbooks/redis-loss.md` (clase R) + fila en el índice | S4, S6 | inline | `41400783` |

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


**L4 (slice, 2026-11-08).** T2–T6 cerraron en un solo commit, `41400783`, de 741 líneas
autoradas. Supera el corte orientativo de ~400: el documento, su verificador, el defecto que el
verificador probó y el runbook no se sostienen por separado (un contrato sin su check vuelve a
ser prosa, y el check sin el fix nace en rojo). T1 queda como slice propio, más pequeño, porque
toca otro paquete y otro problema.

**L5 (gates observados en `41400783`).** `check-doc-classes` en verde (99 documentos);
`pnpm test:redis-keyspace` en verde (11 tests unitarios + contrato 32/32); `worker type-check`
en verde; `vitest run src/duels` en verde (304 tests); GGA `PASSED`; trufflehog 0 secretos.
El verificador encontró dos familias que la lectura manual no vio (`cryptoduels:mm:pending:sweep`
y el renombre de `draw-seed`), y ambas quedaron cerradas antes del commit.

**L6 (T1, 2026-11-08).** `fetchHistory` acepta señal y compone
`AbortSignal.any([callerSignal, AbortSignal.timeout(10_000)])`; el call site de `useQuery`
reenvía la señal de TanStack. Commit `8c2b0452`, slice propio de 113 líneas.

**L7 (delegación retirada).** T1 se delegó a `gentle-ai-worker` y se canceló a los 51 turnos:
el test del timeout esperaba 10 s reales y después quedó roto (usaba `timeout` antes de
declararlo). Se terminó inline. Lección: para un cambio de esta forma (una composición de
señales y su test), la delegación cuesta más de lo que ahorra.

**L8 (cómo se prueba un timeout sin esperarlo).** Se sustituye el borde de plataforma
(`AbortSignal.timeout`) y se verifica lo único que es nuestro: que la señal que recibe `fetch`
está cableada a ella. Esperar 10 s reales convertía un test de 1 ms en el 95 % de la duración
de la suite. El test se probó rojo quitando la composición a mano: 2 fallos, luego restaurado.

**L9 (gates observados en `8c2b0452`).** `vitest run src/history` 104 tests en verde;
`web type-check` en verde; `biome check apps/web/src/history` limpio; GGA `PASSED`;
trufflehog 0 secretos. Suite completa del worker tras `41400783`: 2954 pasados, 4 omitidos,
0 fallos.

**L10 (gate completo, 2026-11-08).** `pnpm ci:local` en `fix/backend-hardening`:
**10 PASS / 0 FAIL / 1 SKIP** (slither, no instalado). type-check, lint, layers,
redis-keyspace, web-tests, worker-tests, coverage, contracts, forge y subgraph en verde.

**L11 (intermitencia no explicada — riesgo residual).** El PRIMER `ci:local` falló en
`web-tests` (54 s, exit 1) con todo lo demás en verde; `coverage`, que ejecuta las mismas
suites, pasó. El nombre del test que falló **se perdió**: el job guardaba solo el resumen por un
`| tail -40`. Lo comprobado después:
- `pnpm --filter web test:run` suelto: 282 archivos / 2445 tests / 0 fallos (dos veces).
- `ci:local` relanzado con log completo: `web-tests` PASS (37 s).

**No sé la causa.** Se endureció un mecanismo plausible: el test del timeout espía
`AbortSignal.timeout`, y sin `restoreAllMocks` ese espía sobrevivía a un fallo temprano y
reescribía un builtin de plataforma para los tests siguientes. Commit `5b3f95f8`. Un incidente
sin causa probada no se cierra: queda como riesgo, no como resuelto. Si vuelve a aparecer, el
próximo `ci:local` **no** debe pipearse a `tail`: el nombre del test es la evidencia.

---

## Fase 2 — El Redis de producción (2026-11-08)

**L12 (autorización).** "procede con el plan que sí cabe" — tras medir que el plan Hobby de $5
está en $3.81 de consumo con $1.19 de margen, se descarta HA (~$7/mes extra) y se ejecuta la capa
gratuita: versión parcheada + AOF + guarda de contrato.

**L13 (lo que se cambió en producción).** Imagen `redis:8.2` → `redis:8.10` y comando de arranque
con `--appendfsync everysec --appendonly yes`, conservando `--requirepass`, `--save 60 1` y
`--dir $RAILWAY_VOLUME_MOUNT_PATH`. Aplicado con la mutación `serviceInstanceUpdate` más
`railway redeploy --from-source` (un `redeploy` normal reutiliza el despliegue y NO cambia la
imagen: eso costó un intento).

**L14 (incidente, 2 min 28 s de matchmaking parado, 0 jugadores afectados).** Al arrancar con
`--appendonly yes` y **sin AOF existente**, Redis crea un AOF base vacío y **no carga el RDB**:
el log dice `BGSAVE done, 0 keys saved` y no hay ningún `DB loaded from disk`. Consecuencia: se
perdió el checkpoint (`worker:lastProcessedBlock`), el worker cayó a
`events:first_run_from_deploy startBlock=56573678` y replayó ~860 000 bloques. Volvió solo a
`ready` en 2 min 28 s. El dato no se perdió de verdad: la cadena es la autoridad y el replay lo
reconstruyó. **Lección:** activar AOF por primera vez no es un cambio de configuración inocuo; es
una migración de formato de persistencia. La forma sin pérdida es `CONFIG SET appendonly yes`
sobre el servidor **en marcha** (convierte el dataset actual), y luego persistir el comando de
arranque para los reinicios.

**L15 (guarda, commit `ee24d7f6`).** `infra/redis-contract.ts` + `infra/redis-bootstrap.ts` +
`infra/bootstrap-runtime.ts`. `bootstrap.ts` estaba en 414 líneas (ya sobre el límite de 400, con
el gate del repo tolerándolo por ser diferencial); la guarda lo habría llevado a 455. Se sacaron
dos bloques cohesivos y quedó en **361**. `concurrency/fencing-token-wired.test.ts` afirmaba sobre
el texto del archivo y rompió con el refactor: se migró a comportamiento sobre
`createWorkerRuntime`, con prueba de que puede fallar.
