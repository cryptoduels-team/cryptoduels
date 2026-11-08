# Runbook: pérdida de Redis (total o parcial)

**Clase: R** · Severidad base **SEV2** · Escala a **SEV1** con la condición de §1
**Contrato de durabilidad que este runbook ejecuta:** [`../product/REDIS-KEYSPACE.md`](../product/REDIS-KEYSPACE.md)
**Reconstrucción desde la cadena:** skill `duel-state-recovery` (no se duplica aquí)
**Última prueba:** sin registrar — el ensayo de §6 está pendiente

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

## 6. Ensayo (el "restore probado")

Un runbook que nunca se ejecutó es una hipótesis. El ensayo corre en el stack de integración
**local**, no en Saigon y no en producción: `hardhat node` en `127.0.0.1:8545`, contratos mock
(`MockUSDC`, `MockVRFCoordinator`, `GameResolver`, `Vault`) y claves de prueba públicas del
propio hardhat. Sin red, sin secretos y sin dinero real.

**Requisito que hoy no está puesto por defecto:** `scripts/e2e-integration/prepare-stack.ts`
genera `.env.integration` con las direcciones y la configuración del worker, pero **no incluye
`REDIS_URL`**. El worker arranca sin Redis (el schema lo deja en `''`), así que el ensayo
necesita añadirlo a mano:

```bash
REDIS_URL=redis://127.0.0.1:6379
```

1. `node scripts/dev/redis-local.mjs start` — Memurai local, solo loopback, `save ""`, sin AOF.
2. Generar `.env.integration` (lo hace `prepare-stack` al arrancar el stack de integración) y
añadirle `REDIS_URL` como arriba.
3. Arrancar el worker con ese env file, encolar dos jugadores y dejarlos esperando; sembrar un
`operator:inflight:{nonce}` a mano.
4. `memurai-cli -n 0 FLUSHALL` — simula la pérdida total.
5. Reiniciar el worker y ejecutar §3 y §5 en orden, anotando el resultado de cada paso.
6. Comprobar que los jugadores vueltos a encolar encuentran partida y que ninguna transacción
del operador se reenvió con nonce repetido.
7. Anotar fecha, versión del worker y desviaciones en la tabla de abajo, y actualizar la línea
«Última prueba» de la cabecera.

**Lo que falta para que esto sea un comando:** nadie orquesta los pasos 3–5. Hoy es manual, y
por eso el ensayo no está registrado. Un script que arranque el stack, siembre, vacíe, reinicie
y verifique convertiría este runbook en una prueba de verdad; su coste es el de un test de
integración con dos workers.

| Fecha | Entorno | Versión | Resultado | Desviaciones |
|---|---|---|---|---|
| — | — | — | sin ensayo registrado | — |

## 7. Escalación

- **SEV2:** owner + backup maintainer, según [`README.md`](README.md). Si la reconstrucción no
  converge en 30 min, se escala a SEV1 y se congela la entrada de matchmaking.
- **SEV1** (trabajo del operador en vuelo): owner inmediato. Toda escritura on-chain sale de un
  paso de [`operator-wallet-down.md`](operator-wallet-down.md) o de una decisión explícita
  registrada. Nunca improvisar.
- Postmortem dentro de 48 h si hubo SEV1, desde [`postmortem-template.md`](postmortem-template.md).
