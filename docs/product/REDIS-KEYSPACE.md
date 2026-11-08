# CryptoDuels — Contrato del keyspace de Redis

> **Status: normative** · **Clase N** · Versión **1.0** · 2026-11-08 · Owner: director técnico
>
> Este documento responde una sola pregunta: **qué vive en Redis, quién lo escribe, qué pasa
> si se pierde, y cómo se cambia sin romper nada.** No responde cuántas claves hay hoy —eso es
> estado medido y cambia cada día. La tabla es la norma: una familia de claves que no aparece
> aquí no tiene permiso para existir, y `pnpm test:redis-keyspace` lo comprueba en cada gate.

## 1. Autoridad: la cadena manda

`docs/constitutions/VAULT-CONSTITUTION.md:18` es la norma que ordena todo lo demás:

> SÍ es la autoridad final: si Redis y blockchain difieren, gana blockchain.

Consecuencia práctica: **Redis no se respalda como si fuera una base de datos.** Un backup de
una cola de matchmaking no vale nada — una cola vacía es más sana que una cola vieja con
jugadores que ya cerraron la pestaña. Lo que sí hay que garantizar es que todo lo que vive en
Redis **se pueda reconstruir**, y que sepamos cuáles son las pocas cosas que no.

## 2. Convención de nombres

```
cryptoduels:{scope}:{identificador}[:{sub}]
```

- Separador `:`, minúsculas, sin espacios.
- Direcciones Ethereum siempre en minúsculas (`normalizeAddress`).
- **`cryptoduels:` es obligatorio en toda familia nueva.** No hay `keyPrefix` configurado en el
  cliente: el prefijo se escribe en el constructor de la clave, o no existe.
- Una familia = un módulo dueño. La clave se construye en **un solo sitio** y los demás
  consumidores importan ese constructor. Dos literales para la misma clave en dos archivos es
  un defecto: el día que uno cambie, el otro escribe en el limbo.

### 2.1 Política de cambio de forma (versionado)

Renombrar una familia en el sitio es lo que aquí se prohíbe, porque produce exactamente el
fallo que una migración de base de datos evita. Un cambio de forma o de valor viaja en tres
pasos, nunca en uno:

1. **Expandir** — se escribe la familia nueva (`...:v2`) y se sigue leyendo la vieja.
2. **Migrar** — un paso de arranque copia lo que valga la pena; lo efímero se deja morir por TTL.
3. **Contraer** — cuando ningún lector usa la vieja, se borra y se retira de este documento.

El segmento `:v2` se reserva para familias cuyo **contenido** cambia de significado. Cambiar el
TTL o añadir un campo a un hash no necesita versión: no rompe a ningún lector.

## 3. Inventario

**Clase de durabilidad** — la única pregunta que importa para un incidente:

| Clase | Significado | ¿Backup? |
|---|---|---|
| **Efímero** | Se pierde y no pasa nada; el TTL lo regenera. | No |
| **Reconstruible** | Se pierde y se vuelve a llenar solo, o desde la cadena. Hay degradación mientras tanto. | No |
| **En vuelo** | Se pierde y queda trabajo a medias que exige reconciliación. Es lo único que un backup protegería. | Solo si el coste de reconciliar supera el de respaldar |

### 3.1 Matchmaking — dueño `apps/worker/src/matchmaking/`

| Familia | Tipo | TTL | Clase |
|---|---|---|---|
| `cryptoduels:mm:queue:{tierId}:{game}` | Sorted set | ninguna (por diseño) | Reconstruible |
| `cryptoduels:mm:player:{addr}` | Hash | 600 s | Reconstruible |
| `cryptoduels:mm:duel:{addr}` | Hash | ninguna | Reconstruible |
| `cryptoduels:mm:induel` | Set | ninguna | Reconstruible (desde `inDuel` on-chain) |
| `cryptoduels:mm:grace:{addr}` | String | 15 s | Efímero |
| `cryptoduels:mm:pending:{addr}` | Hash | 45 s | Efímero |
| `cryptoduels:mm:pending:sweep` | Sorted set | ninguna (el barrido quita miembros, no la clave) | Efímero |
| `cryptoduels:mm:intents:{gameType}:{tierId}` | Sorted set | ninguna | Reconstruible |
| `cryptoduels:mm:intent:{intentId}` | Hash | ninguna | Reconstruible |
| `cryptoduels:mm:joinready:{intentId}` | String | 60 s | Efímero |
| `cryptoduels:mm:cooldown:{addr}` | String | 2 s | Efímero |
| `cryptoduels:bot:last_attempt:{addr}` | String | cooldown configurado | Efímero |
| `cryptoduels:bot:failures:{addr}` | String | `FAILURE_TTL_SECONDS` | Efímero |
| `cryptoduels:bot:disabled:{addr}` | String | `DISABLED_TTL_SECONDS` | Efímero |

La cola **no lleva TTL a propósito** (`redis-queue-keys.ts:36-46`): expirar el sorted set por
tiempo borraría también a los jugadores vivos que comparten la clave. El TTL vive por jugador.

### 3.2 Sesión, autenticación y entrega WS — dueño `apps/worker/src/ws/`, `apps/worker/src/auth/`

| Familia | Tipo | TTL | Clase |
|---|---|---|---|
| `siwe:nonce:{nonce}` | String | 300 s | Efímero |
| `ws:dedup:{playerId}:{correlationId}` | String | 300 s | Efímero |
| `ws:processed:{dedupKey}` | String | 86 400 s | Efímero |
| `ws:resume:{hash}` | String | 900 s | Efímero |
| `idem:req:{scope}:{requestId}` | String | ventana de replay (300 s) | En vuelo |
| `idem:out:{scope}:{requestId}` | String | ventana de replay (300 s) | En vuelo |
| `duel:resolution-lock:{duelId}` | String (lock) | 10 000 ms | Efímero |
| `cryptoduels:saga:create-duel:{sagaId}` | Hash | 86 400 s | En vuelo |

`idem:*` y la saga son "en vuelo" porque perderlos durante un reintento del cliente puede
repetir una operación que ya se estaba ejecutando. Ambos están diseñados para **fallar abierto**
y apoyarse en la idempotencia de la cadena, así que la pérdida degrada, no rompe.

### 3.3 Operador y fondos — dueño `apps/worker/src/operator/`

| Familia | Tipo | TTL | Clase |
|---|---|---|---|
| `operator:inflight:{nonce}` | String | 3 600 s | **En vuelo (crítico)** |
| `cryptoduels:operator:createDuel:count` | String | 3 600 s | Efímero |
| `cryptoduels:keeper:orphan:{duelId}` | String (lock) | lock | Efímero |

`operator:inflight:*` es la familia más delicada del keyspace: describe transacciones ya
firmadas y todavía no confirmadas. Perderla no pierde fondos —la cadena sabe qué pasó— pero sí
deja de re-empujar una transacción atascada. Es la única familia donde un respaldo tendría un
argumento real, y hoy no lo tiene: la recuperación es volver a leer la cadena y el nonce.

### 3.4 Duellos, VRF y protección

| Familia | Tipo | TTL | Clase | Dueño |
|---|---|---|---|---|
| `vrf:pending:{duelId}` | String | no declarado | En vuelo (**sin escritor ni lector en producción**) | `events/` |
| `cryptoduels:draw-seed:pending:{duelId}` | Hash | 1 800 s | En vuelo | `duels/duel-draw-seed-key.ts` |
| `fence:{resource}` | String (INCR) | ninguna | Efímero | `concurrency/fencing-token.ts` |
| `cryptoduels:anticheat:stats:{addr}` | Hash | 2 592 000 s | Reconstruible | `chess/` |

### 3.5 Lecturas, observabilidad y límites

| Familia | Tipo | TTL | Clase | Dueño |
|---|---|---|---|---|
| `cryptoduels:activity:recent` | List (LTRIM) | ninguna | Reconstruible | `infra/activity-feed.ts` |
| `worker:lastProcessedBlock` | String | ninguna | Reconstruible (replay) | `infra/checkpoint-store.ts` |
| `cryptoduels:rl:{sha256}` | String (GCRA) | ventana | Efímero | `infra/rate-limit-gateway.ts` |

## 4. Cómo se verifica

```bash
pnpm test:redis-keyspace
```

Recorre `apps/worker/src`, extrae el primer segmento de toda clave construida con un literal
estático y falla si alguna familia no está declarada en la tabla de §3. Una familia nueva sin
fila en este documento rompe el gate; una fila sin código también. La lista blanca vive en
`scripts/check-redis-keyspace.mjs`.

**Lo que el check no puede ver** y por tanto sigue siendo responsabilidad del revisor: claves
construidas por concatenación dinámica, claves dentro de scripts Lua (`KEYS[1]`) y claves de
otros procesos sobre la misma instancia de Redis.

## 5. Deuda conocida

| # | Hallazgo | Evidencia | Coste |
|---|---|---|---|
| D1 | Nueve familias anteriores a este contrato no llevan `cryptoduels:` (`siwe:`, `ws:`, `idem:`, `operator:`, `duel:`, `vrf:`, `fence:`, `worker:`). Funcionan, pero no son auditables por prefijo. | tabla §3.2–§3.5 | Medio — requiere expand/contract, no renombrar en el sitio |
| D2 | `vrf:pending:{duelId}` solo lo escriben los tests, y el módulo que lo lee (`events/vrf-double-check.ts`, `processVrfCallback`) **no tiene ningún llamador en producción**. Es código muerto con un banner que dice `FUND-SAFETY CRITICAL`. **No hay riesgo de fondos**: el guard vivo es `handleDuelResolved` (`events/commands/resolved.ts`), con lock cross-instancia `duel:resolution-lock:` (`acquireDuelLock`), comprobación de estado / máquina XState, y el revert on-chain de una segunda resolución; `creator.ts` añade dedupe por `createDuelTxHash` con el comentario de que «contract + vault are idempotent, so a post-restart duplicate is a no-op, never a double pay». | `apps/worker/src/events/vrf-double-check.ts:27` (definición); lectores solo en `vrf-double-check.test.ts`; guard vivo en `apps/worker/src/events/commands/resolved.ts:88-112`; `apps/worker/src/duels/creator.ts:255-268` | Bajo — borrar el módulo y sus tests, o cablearlo (y entonces la familia recupera escritor) |
| D3 | `fence:{resource}` se incrementa sin TTL: una clave permanente por recurso (`fence:duel:{id}`), para siempre. | `apps/worker/src/concurrency/fencing-token.ts:22-24` | Bajo hoy, crece con los duelos |
| D4 | `cryptoduels:mm:cooldown:{addr}` se construye con un literal duplicado en dos archivos. | `ws/commands/join-queue.ts:51`; `ws/commands/leave-queue.ts:50` | Bajo — extraer constructor |

Cerrado en v1.0: `pending-draw-seed:{duelId}` vivía fuera del namespace (ahora
`cryptoduels:draw-seed:pending:`, con un único constructor que la recuperación también usa), y
el registro ficticio que publicaba `redis-patterns` §3 se sustituyó por un puntero a este
documento.

D1 y D2 son decisiones, no tareas de este documento: la primera necesita un plan de migración
con expand/contract y la segunda es un posible fallo de guarda que merece su propio análisis.
