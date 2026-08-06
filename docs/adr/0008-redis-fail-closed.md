# Fail-Closed on Redis Outage

When Redis becomes unavailable after startup, the matchmaking worker stops processing new matches (fail-closed) rather than falling back to in-memory queues (fail-open).

## Context

CryptoDuels handles real USDC funds. Multi-worker Railway deployments share state through Redis. If Redis goes down and workers fall back to independent in-memory queues, two workers could match the same player pair — creating double-duels and fund divergence.

## Decision

Fail-closed: pause matchmaking when Redis is unavailable. Players remain in queue (position preserved via grace period) but no new matches are created until Redis recovers. Circuit breaker from resilience-patterns handles the cascade.

## Consequences

- **Positive**: No state divergence between workers. No double-matches. Fund safety preserved.
- **Negative**: Temporary matchmaking unavailability during Redis outages. Players may experience increased wait times.
- **Trade-off**: Availability sacrificed for consistency — the correct choice when funds are at risk.

## Alternatives Considered

- **Fail-open with in-memory queues**: Rejected — creates divergent state between workers, risk of double-matches.
- **Redis Cluster with automatic failover**: Future option — requires infrastructure changes and is beyond current scope.
- **Queue all matches in Redis Streams for later processing**: Over-engineered for the current scale.
