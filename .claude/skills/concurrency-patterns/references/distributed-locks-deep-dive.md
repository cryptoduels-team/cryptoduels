# Distributed Locking Deep Dive (Redlock + Fencing Tokens)

Detalle completo del patrón Redlock, el critique de Kleppmann (status 2026) y la implementación de fencing tokens. Referenciado desde `SKILL.md` §11.

---

**Redlock algorithm** (multiple Redis nodes, or single for MVP): (1) get current time, (2) `SET key value NX PX ttl` on each node, (3) lock acquired if majority succeed AND elapsed < TTL, (4) on failure, release ALL nodes.

See SKILL §3 and §8 for acquire/release implementation with ioredis.

## Kleppmann critique status (verificado 2026)

Los docs oficiales de Redis ([redis.io/docs/latest/develop/clients/patterns/distributed-locks/](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/)) ahora citan el critique de Kleppmann como "very relevant" y recomiendan **fencing tokens** para correctness-critical paths. Concerns vigentes en 2026:

| Critique | Status | Mitigación CryptoDuels |
|---|---|---|
| Clock skew entre nodos | Vigente. Redis no usa monotonic clock para TTL | NTP estricto + lock TTLs > 2× tiempo crítico esperado |
| Process pauses (GC, container throttle) | Vigente. Lock puede expirar mientras se ejecuta | Fencing token validado por contrato (ver abajo) |
| Lack of fencing tokens nativos | Vigente. Redlock no genera secuencia monotónica | Generar token en Redis con `INCR` (counter monotónico) |

**Conclusión consenso 2026**: Redlock está OK como **advisory lock** (reducir contention, no garantizar exactly-once). Para correctness — fondos, tx submissions — combinar con: (a) fencing tokens, (b) idempotency keys (ver `idempotency-patterns`), (c) on-chain check final (`inDuel`).

## Fencing tokens — concepto

Un fencing token es un número **monotónicamente creciente** asociado al lock. El recurso protegido lo verifica y rechaza writes con tokens menores que el último visto. Neutraliza el escenario "lock expirado bajo GC pause": aunque dos clientes crean tener el lock, solo el del fence mayor escribe.

Implementación en 3 piezas:
1. **Acquire**: `INCR fence:{key}` → fence monotónico, luego `SET lock:{key} {token}:{fence} NX PX ttl`
2. **Operation**: pasar el fence al gateway/recurso protegido
3. **Guard**: el gateway mantiene `Map<key, lastFence>` y rechaza writes con fence menor

**CryptoDuels uso**: Para operator tx submission (fondos), pasar el fence como parte de la idempotency key. Si una worker quedó pausada y otra tomó el lock, el segundo intento de la primera usará un fence menor → rechazado en gateway antes de llegar a Ronin.

Ver `references/modern-cancellation.md` → `fenced-lock.ts` para implementación completa con `FenceGuard`, `StaleFenceError` y ejemplo de withdrawal.

**Anti-pattern: distributed locks for performance**. Distributed locks son para **correctness** — asegurar que un jugador no esté en dos duelos. Añaden 2–5ms latency por adquisición. Para throughput limiting, usa token bucket o `p-limit` (§7) en su lugar.
