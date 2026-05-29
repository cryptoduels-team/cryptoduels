---
name: redis-rate-limiting
description: MERGED into redis-patterns. See .claude/skills/redis-patterns/
---

This skill has been merged into `redis-patterns`.

All rate limiting content — sliding window log (sorted set + Lua), token bucket (hash + Lua), per-message-type limits, global per-player limits, penalty escalation (`PenaltyManager`), multi-tier check order, monitoring metrics, and anti-patterns — is now in:

- **Main skill**: `.claude/skills/redis-patterns/SKILL.md` (§11 Rate Limiting)
- **Deep dive reference**: `.claude/skills/redis-patterns/references/rate-limiting.md`

---

## Redis 8.8+ — INCREX nativo (2026-05-25)

Redis 8.8.0 (GA 2026-05-25) introduce el comando `INCREX`, que combina `INCR` + `EXPIRE` + bounds en una sola operación atómica. **Para rate limiting de fixed-window counter ya no se necesita Lua.**

```
INCREX key [BYINT increment] [UBOUND upperbound] [EX s | PX ms] [ENX]
```

- `UBOUND <limit>`: si el resultado superaría el límite, **salta la operación** y devuelve `[current, 0]`. El caller sabe que está bloqueado sin lectura extra.
- `ENX`: solo fija el TTL si la clave **no tiene TTL actualmente** — garantiza que la ventana no se reinicia en cada request.
- Devuelve `[new_value, actual_increment]`. Si `actual_increment == 0` → denegado.

### Patrón fixed-window con INCREX (Node.js)

```typescript
// node-redis aún no tiene binding nativo (mayo 2026) → sendCommand
const [newVal, delta] = await redis.sendCommand([
  'INCREX', `rl:fw:${playerAddress}:${type}`,
  'BYINT', '1',
  'UBOUND', String(limit),
  'PX',    String(windowMs),
  'ENX',
]) as [number, number];

const allowed = delta > 0;
```

> **Cuándo usar INCREX vs Lua sliding-window**: INCREX es más rápido y simple pero implementa fixed-window (susceptible a burst en bordes). Para `auth` y `join_queue` — donde la precisión importa — seguir usando sliding window log (sorted set + Lua). Para contadores de alta frecuencia (e.g., ping, chat, IP connections) INCREX es suficiente y más eficiente.

> **Regla CryptoDuels**: fail-open solo en matchmaking; operaciones de fondos y SIWE **siempre fail-closed**.

### InMemoryShield (ratelimit-flex, 2026)

Para claves abusivas "hot" (misma dirección disparando miles de requests/s), cada rechazo paga un round-trip Redis. `ratelimit-flex` introduce **InMemoryShield**: cachea claves bloqueadas en memoria de proceso. Los requests siguientes se responden en µs sin tocar Redis.

Patrón manual equivalente en el worker:

```typescript
// Cache en proceso de claves bloqueadas — evita round-trips Redis para abusadores
const blockedUntil = new Map<string, number>();

function isInMemoryBlocked(key: string): boolean {
  const until = blockedUntil.get(key);
  if (!until) return false;
  if (Date.now() > until) { blockedUntil.delete(key); return false; }
  return true;
}

function setInMemoryBlock(key: string, retryAfterMs: number): void {
  blockedUntil.set(key, Date.now() + retryAfterMs);
}

// En handleMessage, antes de llamar a Redis:
if (isInMemoryBlocked(`rl:${player.address}:${type}`)) {
  return sendError(ws, 'RATE_LIMITED');
}
const result = await rateLimiter.check(player.address, type);
if (!result.allowed) {
  setInMemoryBlock(`rl:${player.address}:${type}`, result.retryAfterMs ?? 1000);
  await penaltyManager.record(player.address, ws);
}
```

**Caveats**: solo válido en worker de instancia única o si se acepta divergencia leve entre instancias. Con múltiples workers necesitas Redis como fuente de verdad; el in-memory shield es optimización de latencia, no de correctitud.

---

## Scripts completos

Ver [`references/rate-limit-scripts.md`](references/rate-limit-scripts.md) para implementaciones TypeScript completas con Lua embebido.

_Última actualización: 2026-05-29 — Redis 8.8.0 INCREX, InMemoryShield._
