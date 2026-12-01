# caching-strategies — material de referencia

## 13. Observability — Métricas de Cache

```typescript
class Singleflight {
  private readonly inflight = new Map<string, Promise<unknown>>();
  public coalescedCount = 0;
  public totalCount = 0;

  async do<T>(key: string, fn: () => Promise<T>): Promise<T> {
    this.totalCount++;
    const existing = this.inflight.get(key);
    if (existing) { this.coalescedCount++; return existing as Promise<T>; }
    const promise = fn().finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }

  get coalesceRate() { return this.totalCount === 0 ? 0 : this.coalescedCount / this.totalCount; }
}
```

**Regla 2026**: `coalesceRate > 10%` sostenido → TTL muy corto para el tráfico → subir TTL o migrar a XFetch. Exportar al stack `observability-sli-slo`.

---

## 14. Anti-Patterns

| Anti-Pattern | Problema | Fix |
|---|---|---|
| Cachear duel state en Redis | Worker-owned, no blockchain-owned | Worker memory only |
| Keys sin TTL | Memory leak, stale forever | TTL o delete explícito en cada key |
| TTL sin jitter (multi-worker) | Expiry sincronizado → stampede | `Math.random() * N` en TTL |
| Address con mayúsculas en key | Colisión `0xAbc` vs `0xabc` | Siempre `toLowerCase()` |
| Servir balance cacheado para withdrawal | Balance incorrecto durante tx | Invalidar en evento `Withdrawn` |
| BigInt sin replacer | `JSON.stringify` lanza TypeError | Usar `bigIntReplacer` o `.toString()` |
| Redis errors silenciados | Fallback nunca logeado | Log + fallback to on-chain |
| `redis.get` sin null check | `null` tratado como "0" | `if (cached !== null)` siempre |
| `redis.on('cache-change', …)` | ioredis descarta los frames push que no sean pub/sub: el handler nunca corre | Pub/sub propio (`worker:notify:{address}`) |
| `const n = await redis.increx(…)` y comparar con un número | Devuelve `[value, delta]`; la comparación nunca es true y el TTL nunca se aplica | `const [n] = await redis.increx(key, 'BYINT', 1, 'EX', 60, 'ENX')` |
| `EXPIRE` en un segundo comando tras `INCR` | Carrera + TTL reseteado en cada request | `INCREX … EX <s> ENX` (atómico, TTL sólo al crear la ventana) |
| `import Redis from 'ioredis'` | Default import deprecado para el próximo major | `import { Redis } from 'ioredis'` |
| `redis.del` en loop apretado | N round trips para N addresses | `redis.del(...keys)` o pipeline |
| Sin singleflight en keys con alto tráfico | Stampede en cache miss bajo carga | Wrap con `singleflight.do()` |
| staleTime: 0 para RNS en TQ | Refetch en cada mount → 100 req/s Ronin | `staleTime: 24h` para RNS |

---

## 15. Reference Map

| Tema | Skill / File |
|---|---|
| Redis mutex / distributed locks | `concurrency-patterns` |
| SIWE nonce storage | `siwe-authentication` |
| Blockchain event listener (invalidation trigger) | `on-chain-event-listener` |
| Idempotency keys (TTL 7d, dedup pattern) | `idempotency-patterns` |
| TanStack Query patterns avanzados | `tanstack-query` |
| Frontend balance + wallet hooks | `frontend-web3` §5 |
| RNS resolution caching | `rns-integration` |
| Operator wallet balance monitoring | `operator-wallet-management` |
| Observability / SLI-SLO | `observability-sli-slo` |
| Código completo (ioredis + TQ) | `references/caching-examples.md` |
| Keyspace normativo (familias, TTL, dueño) | `docs/product/REDIS-KEYSPACE.md` |
| Contrato medido en boot (versión Redis, AOF) | `apps/worker/src/infra/redis-contract.ts` |
