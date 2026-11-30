# saga-orchestration — material de referencia

## 18. viem — patches defensivos que tocan la saga (todos dentro del pin 2.57.16)

> Source: [viem releases](https://github.com/wevm/viem/releases) · pin del worker `2.57.16`, latest `2.58.4` (2026-11-21)
>
> Esta sección nació con el pin en `2.56.x`. Los cuatro fixes de abajo ya están incluidos en el pin actual; se mantienen porque explican **por qué** el código no necesita defensas propias en esos puntos.

### 18a. hexToBigInt/hexToNumber odd-length fix (viem 2.56.2)

**Impacto en saga:** Los eventos on-chain (DuelResolved, Deposited, Withdrawn) contienen valores hex que pueden tener odd-length en edge cases. El fix evita que `hexToBigInt`/`hexToNumber` lancen — defensivo para `parseEventLogs` en el path de resolución.

- PR: https://github.com/wevm/viem/pull/4913

### 18b. isHash false positive fix (viem 2.56.2)

Correccion en `isHash` que aceptaba strings no-hex como hashes. No afecta directamente sagas pero es defensivo para validacion de `txHash` en event keys.

- PR: https://github.com/wevm/viem/pull/5042

### 18c. withRetry fix (viem 2.55.11)

`withRetry` ya no se cuelga cuando la callback de `shouldRetry` o `retry delay` lanza una excepcion.

**Impacto en saga:** La compensación **no** firma `cancelDuel` ni ninguna otra tx (solo `clearDuel` local + requeue, ver SKILL §3c), así que un `withRetry` colgado en ese path solo puede darse en los `receiptCheck`/RPC reads. Igual importa: una compensación no puede quedarse esperando para siempre con el jugador en `inDuel`.

```typescript
// ANTES: conRetry podia colgarse si shouldRetry throw
const result = await withRetry({
  shouldRetry: (err) => { return err.code === 'RPC_TIMEOUT'; },
  retryDelay: (attempt) => { return attempt * 1000; },
  fn: () => sendTransaction(tx),
});

// DESPUES (2.55.11+): safe — exceptions en callbacks son propagadas
```

**Action required:** No breaking change — el comportamiento existente mejora. Verificar que las callbacks de `shouldRetry`/`retryDelay` en saga compensation code no asumen que no pueden lanzar.

- PR: https://github.com/wevm/viem/pull/4949

### 18d. Expiring nonces fix (viem 2.55.13)

Los nonces expirantes ya no consumen slots secuenciales en la nonce queue.

**Impacto en saga:** el `createDuel` de la saga sale por la nonce queue del operator (`operator/nonce-queue.ts`). Si un nonce expira sin usarse, la cola puede tener gaps; asumir consumo estrictamente secuencial hace que un paso espere una nonce que ya no va a llegar.

**Action required:** No asumir secuencialidad sin gaps en la nonce queue; `nonce` y `nonce + 1` pueden no ser consecutivos.

- PR: https://github.com/wevm/viem/pull/4967

---

## 19. ioredis v6 — comportamiento de pub/sub

> Source: [ioredis v6.0.0](https://github.com/redis/ioredis/releases/tag/v6.0.0) · [PR #2127 "Add RESP3"](https://github.com/redis/ioredis/pull/2127) (merged 2026-07-20)

### 19a. RESP3 por defecto (`HELLO 3`)

v6 conecta con RESP3 por defecto, cae a RESP2 si el servidor no negocia, y expone `protocol` + `replyMapping` (`"legacy"` es el default y mantiene las formas de reply de v5; `"resp3"` cambia tipos). El servidor desplegado es **8.2.11**, que negocia RESP3 sin problema.

**Impacto en la persistencia de saga:** con RESP3 una conexión suscrita puede emitir comandos, así que los `HSET`/`SADD`/`LPUSH` de la saga no quedan serializados detrás del subscriber. Este repo mantiene clientes separados publisher/subscriber (ver `event-driven-architecture`), así que hoy no hay nada que ganar mezclándolos.

**Nota de coherencia:** el outbox (§8 del SKILL) **no** usa `MULTI/EXEC`; son `SET NX` + `XADD` en dos round-trips. Ninguna garantía de atomicidad debe atribuirse al protocolo.

### 19b. ioredis 6.1.0 (2026-11-23) — lo que toca a la saga

> Source: [ioredis v6.1.0](https://github.com/redis/ioredis/releases/tag/v6.1.0) · sin breaking; el pin `^6.0.0` del worker resuelve a 6.1.0 en el próximo install.

Solo tres cosas importan aquí:

- **Reconexión:** los comandos descartados al reconectar ahora **rejectan** en vez de colgarse ([#2194](https://github.com/redis/ioredis/pull/2194)). Para la saga (`HSET`/`SADD`/`LPUSH` de estado, outbox y DLQ) un Redis que reconecta deja de dejar pendientes silentes: el fallo salta al path de error que ya existe (un fallo de persistencia se loguea y **no** aborta la saga — §5 del SKILL).
- **Handoffs por mantenimiento:** `maintNotifications` ([#2165](https://github.com/redis/ioredis/pull/2165)) escucha notificaciones de mantenimiento y afloja timeouts durante la ventana (Enterprise/Cloud). **Desactivado por defecto**: no cambia nada hasta activarlo, y el despliegue es Redis de Railway, no Enterprise/Cloud — hoy no hay motivo para activarlo.
- **Sharded subscribers:** health check con `shardedSubscriberHealthCheckInterval` ([#2268](https://github.com/redis/ioredis/pull/2268)) — N/A: el repo usa pub/sub estándar con clientes separados (ver `event-driven-architecture`).
- **Representación de montos:** los doubles RESP3 ahora decodifican a `Number` ([#2150](https://github.com/redis/ioredis/pull/2150)); refuerza §19a: los montos USDC se persisten como string decimal y **nunca** pasan por `number` ([money-decimal-handling](../../money-decimal-handling/SKILL.md)).

### 19b. Representación de montos

`replyMapping` cambia la forma de los replies (maps/doubles). Para USDC no hay representación intermedia que defender: el valor canónico es `uint256` on-chain, si se persiste en Redis va como string decimal, se convierte a `BigInt` al leer y **nunca** pasa a `number` ([money-decimal-handling](../../money-decimal-handling/SKILL.md)).

### 19c. `ioredis-mock` no se usa

> Source: el repo está eliminado — https://github.com/SamVerschueren/ioredis-mock devuelve **404**

No usar en tests de saga. Los tests del worker mockean ioredis con factories `vi.fn()` o levantan Redis real (ver `vitest-worker-testing`).
