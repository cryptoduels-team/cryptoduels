# idempotency-patterns — material de referencia

## CryptoDuels Cross-References

| Necesidad | Skill / Sección |
|-----------|----------------|
| Nonce queue serializada (operator tx) | `concurrency-patterns §17a` |
| In-flight WS dedupe (`Set<string>` por jugador) | `concurrency-patterns §17b` |
| VRF callback status double-check + sort anti-deadlock | `concurrency-patterns §17d` |
| eventKey SISMEMBER en pipeline de saga | `saga-orchestration §6` |
| Saga steps idempotentes (SETNX approve receipt) | `saga-orchestration §6` |
| Mutex y atomic operations para nonce queue | `concurrency-patterns` |
| Retry con backoff en tx failures | `resilience-patterns` |
| Redis TTL, SET NX, cache invalidation | `caching-strategies` |
| Nonce queue del operator wallet | `operator-wallet-management` |
| Deduplicar VRF callbacks via on-chain events | `on-chain-event-listener` |
| HTTP Idempotency-Key pattern completo | `references/stripe-pattern.md` |
