# saga-orchestration — material de referencia

## 18. viem 2.56.x — Patches defensivos (CRITICAL para decode de eventos)

> Source: [viem releases](https://github.com/wevm/viem/releases)

### 18a. hexToBigInt/hexToNumber odd-length fix (viem 2.56.2)

**Impacto en saga:** Los eventos on-chain (DuelResolved, Deposited, Withdrawn) contienen valores hex que pueden tener odd-length en edge cases. El fix evita que `hexToBigInt`/`hexToNumber` lancen en estos casos — defensivo para `parseEventLogs` en los step `waitResolved`/`waitDeposited`.

- PR: https://github.com/wevm/viem/pull/4913

### 18b. isHash false positive fix (viem 2.56.2)

Correccion en `isHash` que aceptaba strings no-hex como hashes. No afecta directamente sagas pero es defensivo para validacion de `txHash` en event keys.

- PR: https://github.com/wevm/viem/pull/5042

### 18c. withRetry fix (viem 2.55.11)

`withRetry` ya no se cuelga cuando la callback de `shouldRetry` o `retry delay` lanza una excepcion.

**Impacto en saga:** Las compensaciones con retry logic (ej. retry de `cancelDuel` tras RPC timeout) ya no pueden colgarse infinitamente si la callback de retry lanza. Esto es CRITICAL para la saga compensation path — el timeout → retry → cancelDuel flow ahora es robusto a exceptions en las callbacks.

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

**Impacto en saga:** La saga nonce management (nonce queue para operator wallet) puede tener gaps si un nonce expira. Antes, cada nonce expirante consumia un slot, causando que los nonces posteriores se retrasaran innecesariamente. Ahora, los nonces expirados se skippean sin consumir slots.

**Action required:** Verificar que la saga nonce queue no asume que los nonces se consumen secuencialmente sin gaps. Si se usa `nonceManager` con expiracion, los gaps son ahora normales.

- PR: https://github.com/wevm/viem/pull/4967

---

## 19. ioredis v6 — pub/sub behavior update

> Source: [ioredis v6 release notes](https://github.com/redis/ioredis/releases)

### 19a. RESP3 default + commands while subscribed

ioredis v6 usa RESP3 como protocolo por defecto. Una consecuencia clave: **pub/sub permite enviar comandos mientras se esta subscribed** a un canal.

**Impacto en saga Redis persistence:** Los saga steps que escriben a Redis (state persistence, outbox pattern, DLQ) mientras pueden estar escuchando eventos on-chain via pub/sub — en ioredis v5, estos operations eran secuenciales (no se podia enviar comandos durante subscribe). En v6, son concurrentes.

**Action required:**
- Verificar que los saga event listeners que hacen `XADD`/`SADD`/`LPUSH` no asumen que el Redis connection esta bloqueado por el pub/sub listener
- Si se usa `redis.subscribe()` con handlers que hacen writes: los writes ahora son concurrentes, no secuenciales — verificar race conditions
- El `MULTI/EXEC` pipeline pattern del outbox (seccion 8) sigue siendo seguro — Redis ejecuta los comandos atomicamente independientemente del protocolo

### 19b. stringNumbers — BigInt scores (USDC base units)

> Source: [ioredis v6.0.0 release](https://github.com/redis/ioredis/releases/tag/v6.0.0)

ioredis v6.0.0 serializa large integers en notacion decimal en vez de hex. Con `stringNumbers: true` (default en RESP3), los resultados de `ZSCORE` con large integers (USDC base units como `10000000` para $10 USDC) se devuelven como strings `"10000000"` en vez de `10000000` (number) o `"0x989680"` (hex).

**Impacto en saga:** Si se usan sorted sets para leaderboards de duelos por tier (score = entry amount en USDC base units), los scores se reciben como strings. Convertir a BigInt antes de operaciones aritmeticas:

```typescript
const score = await redis.zscore('leaderboard:tier:1', playerId);
if (score !== null) {
  // stringNumbers: true → score es string, NO number
  const amount = BigInt(score); // ✅ correcto
  // const amount = Number(score); // ❌ puede perder precision para amounts grandes
}
```

No breaking change — el comportamiento previo (numeros plain) seguira funcionando pero las floats de precision pierden large integers. La conversion explicita a BigInt es la practica recomendada para USDC amounts.

### 19c. ioredis-mock deprecated

> Source: [ioredis-mock repo (deleted)](https://github.com/SamVerschueren/ioredis-mock) — 404 since 2023

`ioredis-mock` esta sin mantenimiento activo desde 2023 y el repositorio fue eliminado. No usar en tests de saga.

**Alternativa:** usar `vi.mock('ioredis')` con mocks manuales + testcontainers para integration tests de Redis. Ver skill `vitest-worker-testing` para patrones de mock ioredis.
