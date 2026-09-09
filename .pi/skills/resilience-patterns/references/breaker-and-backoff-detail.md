# Breaker variants + backoff detail

Detalle extendido de breakers alternativos (CountBreaker), persistencia de estado del breaker entre restarts, y fórmulas de jitter para retry. Movido desde `SKILL.md` para mantener la skill principal bajo 500 líneas.

## `CountBreaker` (alternativa, agregada 2026)

Trip si >X% de los últimos N requests fallan. Útil cuando importa el ratio sobre las últimas operaciones, no la ventana temporal:

```typescript
import { CountBreaker } from 'cockatiel';
breaker: new CountBreaker({ threshold: 0.2, size: 100, minimumNumberOfCalls: 50 })
```

## Estado del breaker persistente (serverless / restarts)

Cockatiel expone `breaker.toJSON()` y option `initialState` para sobrevivir restarts. **Para CryptoDuels worker** (Railway redeploys frecuentes) podés guardar el estado en Redis al hacer drain y restaurarlo en startup — evita que cada restart vuelva al estado CLOSED y haga thundering herd contra una RPC todavía caída.

```typescript
// Shutdown
await redis.set('rpc:breaker:state', JSON.stringify(rpcCircuitBreaker.toJSON()));

// Startup
const saved = await redis.get('rpc:breaker:state');
const rpcCircuitBreaker = circuitBreaker(handleAll, {
  halfOpenAfter: 10_000,
  breaker: new ConsecutiveBreaker(5),
  initialState: saved ? JSON.parse(saved) : undefined,
});
```

## Fórmulas de jitter extendidas

Cockatiel `ExponentialBackoff` usa decorrelated jitter por defecto (recomendado por AWS). Fórmulas:

```
// Decorrelated jitter (preferido — rompe lockstep entre clients):
delay = min(maxDelay, random_between(initialDelay, prevDelay × 3))

// Full jitter (alternativa — máxima dispersión):
delay = random_between(0, min(maxDelay, initialDelay × 2^attempt))
```

| Estrategia | Ventaja | Cuándo usar |
|---|---|---|
| Decorrelated jitter | Cada client se randomiza independientemente | Default cockatiel — preferido |
| Full jitter | Spread máximo, menos calls totales | Outage masivo de muchos clients |
| Equal jitter | Mantiene un mínimo backoff | Casi nunca — peor que las otras dos |
| No jitter | Simple, predecible | NUNCA en producción — thundering herd |
