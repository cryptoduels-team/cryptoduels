# Runbook: pérdida de Redis (total o parcial)

**Clase: R** · Severidad base **SEV2** · Escala a **SEV1** con la condición de §1
**Contrato de durabilidad que este runbook ejecuta:** [`../product/REDIS-KEYSPACE.md`](../product/REDIS-KEYSPACE.md)
**Reconstrucción desde la cadena:** skill `duel-state-recovery` (no se duplica aquí)
**Última prueba:** **2026-11-08, parcial.** Medido sobre el Redis gestionado de Railway en un
entorno aislado: persistencia, reinicio y `FLUSHALL`. **No medido:** la convergencia del worker
tras la pérdida (ver §6.2).

## 1. Disparadores de severidad

| Condición | Severidad |
|---|---|
| `/readyz` devuelve 503 con `checks.redis: false` | SEV2 |
| Colas de todos los tiers a 0 mientras el lobby muestra jugadores esperando | SEV2 |
| Redis responde pero perdió datos (`DBSIZE` cayó de golpe, `INFO keyspace` muestra 0 claves) | SEV2 |
| Se perdió `operator:inflight:*` **y** hay una transacción del operador sin confirmar | **SEV1** — puede haber fondos en vuelo |

La regla del contrato manda: **la cadena es la autoridad**. Redis perdido no es plata perdida;
es el sistema quedándose ciego. Se contiene, no se improvisa.

## 2. Detección

- **Worker (Railway):** logs JSON a Axiom. Consultas exactas en
  [`logging-and-log-querying.md`](logging-and-log-querying.md). Buscar:
  - `action == "redis:reconnecting"` en ráfaga, o `action == "redis:connection_exhausted"`
    (ver `apps/worker/src/infra/redis.ts:38`)
  - `action == "sweep_failed"`, `action == "expire_stale_failed"`
- **Health:** `GET /healthz` en 200 con `GET /readyz` en 503 y `checks.redis: false` es la firma
  exacta de "proceso vivo, dependencia caída".
- **On-chain (lo que no miente):** `totalEscrow` y los eventos `DuelCreated` / `DuelResolved`
  siguen ahí. Si la cadena avanza y el worker no reacciona, es Redis.

## 3. Diagnóstico ordenado

Cada paso dice qué esperar. Si un paso no da lo esperado, no sigas: anota y escala.

1. **¿Responde?**
   `redis-cli -u "$REDIS_URL" PING` → esperado `PONG`.
2. **¿Perdió datos o solo se cayó?**
   `redis-cli -u "$REDIS_URL" DBSIZE` y `INFO keyspace` → anota `db0:keys=N`.
   Compara con el `DBSIZE` del último muestreo que tengas. `keys=0` con el worker arriba es
   pérdida, no caída.
3. **¿Qué familias sobrevivieron?**
   `redis-cli -u "$REDIS_URL" --scan --pattern 'cryptoduels:*' | cut -d: -f1-3 | sort | uniq -c`
   Contrástalo con la tabla de §3 del contrato. Lo que falte es lo que hay que reconstruir.
4. **¿Hay trabajo del operador en vuelo?**
   `redis-cli -u "$REDIS_URL" --scan --pattern 'operator:inflight:*' | wc -l`
   Si es 0 pero hay transacciones recientes sin confirmar, **para aquí y trata como SEV1**.
5. **¿La versión de Redis sigue siendo la parcheada?**
   `redis-cli -u "$REDIS_URL" INFO server | grep redis_version` → debe ser ≥ 8.10.2
   (`redis-patterns` §10b). Una actualización de Railway que reintroduzca una versión vulnerable
   es un incidente distinto: no lo arregles aquí.

## 4. Mitigación por clase de durabilidad

No hay un paso "restaurar backup", porque no existe y el contrato explica por qué. Hay tres
caminos, y se eligen por la tabla del contrato:

| Clase perdida | Acción | Resultado esperado |
|---|---|---|
| **Efímero** (`siwe:`, `ws:*`, `idem:*`, locks, cooldowns, `mm:grace`, `mm:pending`) | Nada. | Se regenera solo. Los usuarios reintentan y funciona. |
| **Reconstruible** (colas `mm:*`, `induel`, `activity`, `lastProcessedBlock`) | Reiniciar el worker: el arranque reconcilia colas y rehace el checkpoint desde la cadena. | Colas consistentes con la cadena; jugadores vueltos a encolar por su cliente. |
| **En vuelo** (`operator:inflight`, `saga:*`, `draw-seed`, `vrf:pending`) | Reconciliación explícita contra la cadena antes de reanudar envíos. | Ninguna transacción se reenvía con un nonce ya usado; ningún duelo queda a medias. |

**Regla dura:** antes de dejar que el operador vuelva a enviar, se confirma el nonce real en la
cadena (`getTransactionCount` con `pending`), no el que el worker crea recordar. Un nonce
reconstruido a mano es la forma más rápida de perder una transacción.

### 4.1 Lo que la infraestructura gestionada hace de verdad (medido 2026-11-08)

El drill local no puede saber esto: Memurai local corre con `save ""` y sin AOF. Estos son los
valores reales del Redis provisionado por Railway, leídos con `CONFIG GET` sobre un entorno
aislado.

| Medición | Valor | Consecuencia para el runbook |
|---|---|---|
| `appendonly` | **`no`** | No hay durabilidad por segundo: la persistencia es solo por snapshot |
| `save` | **`60 1`** | RDB cada 60 s si hubo al menos una escritura |
| `maxmemory-policy` | **`noeviction`** | Al llenarse la memoria las escrituras **fallan**; ninguna clave se evicta en silencio |
| `redis_version` | **8.2.11** | Por debajo de la ≥8.10.2 que exige `redis-patterns` §10b |
| Imagen de **producción** | **`redis:8.2`** (desplegado 2026-10-24) | Producción corre la misma línea 8.2, no la 8.10.x que la skill exige |
| Reinicio del servicio | las claves anteriores al último snapshot **sobreviven** | Medido: una clave escrita 65 s antes del reinicio seguía ahí después |
| `FLUSHALL` | funciona y la instancia sigue viva | El ensayo de pérdida total es seguro en un entorno aislado |

**Lo que esto cambia.** Sin AOF, un reinicio abrupto del servicio pierde **hasta 60 segundos de
escrituras**. La clase «en vuelo» del contrato deja de ser una categoría teórica: un
`operator:inflight:{nonce}` escrito en esa ventana desaparece. Por eso §4 no permite reenviar
nada sin releer el nonce de la cadena, y por eso un backup de Redis no habría ayudado — la
ventana es de 60 s, no de horas.

### 4.2 Activar AOF por primera vez NO es inocuo (incidente del 2026-11-08)

Arrancar con `--appendonly yes` cuando el volumen solo tiene un RDB **descarta ese RDB**: Redis
crea un AOF base vacío y no carga el snapshot. Se ve en el log de arranque como
`BGSAVE done, 0 keys saved` y, sobre todo, por lo que **no** aparece: ningún `DB loaded from disk`.

Consecuencia real: se perdió `worker:lastProcessedBlock`, el worker cayó a
`events:first_run_from_deploy` y replayó ~860 000 bloques. Volvió solo a `ready` en 2 min 28 s, y
el estado se reconstruyó desde la cadena — que es exactamente lo que el contrato promete, y la
razón por la que esto fue una pausa y no una pérdida.

**Procedimiento correcto para activar AOF en un Redis que solo tiene RDB:**

1. Con el servidor **en marcha** y el dataset cargado, `CONFIG SET appendonly yes`. Esto convierte
   el dataset actual a AOF sin reiniciar y sin perder nada.
2. Verificar `CONFIG GET appendonly` → `yes`.
3. Solo entonces persistir `--appendonly yes` en el comando de arranque, para los reinicios
   futuros. Si el paso 3 se hace sin el 1, el próximo arranque empieza vacío.

Si ya ocurrió: no hay nada que recuperar del RDB salvo volver a arrancar sin AOF para cargarlo.
El replay desde la cadena es la recuperación soportada, y es la que se usó.

**Rollback:** si tras la reconstrucción el worker entra en un bucle de reinicio, se vuelve a la
versión anterior del servicio y se sigue diagnosticando en frío. Un bucle de reinicio nunca se
arregla reiniciando más rápido.

## 5. Verificación tras la mitigación

- `GET /readyz` → 200 con `checks.redis: true` y sin `matchmakingPaused`.
- `DBSIZE` creciendo de nuevo con tráfico normal.
- Una cola por tier vuelve a tener profundidad > 0 cuando hay jugadores esperando.
- Un duelo de prueba completo (join → match → resolución) cierra en los dos sentidos: el
  evento on-chain aparece y el WS notifica.
- `GET /sloz` (o el snapshot de `metrics`) sin burn rate disparado.

## 6. Ensayo

Un runbook que nunca se ejecutó es una hipótesis. El ensayo tiene dos mitades y hoy solo una
está medida.

### 6.1 Medido el 2026-11-08 — comportamiento del Redis gestionado

Sobre un entorno de Railway aislado (`staging`), con un proxy TCP y `memurai-cli` desde local:

1. `PING` → `PONG`; versión y política de memoria leídas con `CONFIG GET` (§4.1).
2. `SET drill:probe v1`, esperar 65 s (para que el snapshot `save 60 1` se materialice),
   `railway restart --service <redis> --yes`, esperar la reconexión.
3. `GET drill:probe` → **`v1`**: el snapshot RDB sobrevive al reinicio.
4. `FLUSHALL` → `OK`; `DBSIZE` → `0`; `PING` → `PONG`: la instancia sobrevive al vaciado total.

**Nunca en producción.** En el Redis de producción, el paso 4 es un incidente, no un ensayo.

### 6.2 Pendiente — convergencia del worker

Falta la mitad que de verdad importa: arrancar el worker contra un Redis vacío y comprobar que
reconcilia. Bloqueadores concretos, medidos:

1. **El harness de integración no arranca en frío en esta máquina**: `waitForRpc` espera 30 s
fijos y `hardhat node` los supera en arranque frío, así que `webServer` aborta antes de
cualquier test.
2. **Nadie orquesta los pasos**: sembrar dos jugadores y un `operator:inflight`, vaciar,
   reiniciar y verificar sigue siendo manual.

```bash
REDIS_URL=redis://127.0.0.1:6379
```

Para un ensayo local completo: `node scripts/dev/redis-local.mjs start` (Memurai, solo loopback,
`save ""`, sin AOF — ojo, no reproduce §4.1), generar `.env.integration` con `prepare-stack` y
añadirle `REDIS_URL`. Para el ensayo sobre Railway, apuntar `REDIS_URL` al proxy TCP del entorno
aislado en vez de a Memurai.

| Fecha | Entorno | Versión worker | Resultado | Desviaciones |
|---|---|---|---|---|
| 2026-11-08 | Railway `staging` (Redis gestionado, proxy TCP) | — (worker no ejecutado) | Persistencia RDB, reinicio y `FLUSHALL` verificados. Convergencia del worker **no** medida | §6.2 sin resolver: `waitForRpc` de 30 s y falta de orquestación |

## 7. Escalación

- **SEV2:** owner + backup maintainer, según [`README.md`](README.md). Si la reconstrucción no
  converge en 30 min, se escala a SEV1 y se congela la entrada de matchmaking.
- **SEV1** (trabajo del operador en vuelo): owner inmediato. Toda escritura on-chain sale de un
  paso de [`operator-wallet-down.md`](operator-wallet-down.md) o de una decisión explícita
  registrada. Nunca improvisar.
- Postmortem dentro de 48 h si hubo SEV1, desde [`postmortem-template.md`](postmortem-template.md).
