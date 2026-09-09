# Versioning Strategies

> Plan for API evolution from day one.

## Decision Factors

| Strategy | Implementation | Trade-offs |
|----------|---------------|------------|
| **URI** | /v1/users | Clear, easy caching, most common in 2026 |
| **Header** | Accept-Version: 1 | Cleaner URLs, harder to discover/test |
| **Query** | ?version=1 | Easy to add, messy, avoid |
| **None** | Evolve carefully | Best for internal, risky for public |

## 2026 Default: URL Versioning for HTTP

URL path versioning is the 2026 production default for any HTTP API with external consumers. It is explicit, cacheable, and trivially discoverable:

```
GET /api/v1/duels
GET /api/v2/duels
```

Introduce a new version **only** for breaking changes (removed fields, type changes, auth changes). Non-breaking additions (new fields, new endpoints) do NOT require a new version — follow the robustness principle on the consumer side.

Maintain the old version with a `Deprecation` header and a clear sunset timeline. Never force immediate migrations.

## Versioning Philosophy

```
Consider:
├── Public API with external clients? → Version in URI (/v1/)
├── Internal only / single consumer? → May not need versioning
├── GraphQL? → Typically no versions (evolve schema)
├── tRPC? → Types enforce compatibility
├── WebSocket protocol? → Version in handshake (e.g. WS subprotocol header) or message envelope
```

## CryptoDuels

HTTP surface is auxiliary and internal-only today — versioning is not an immediate need. If Route Handlers become a public API (future mobile app, third-party integration): adopt URI versioning (`/api/v1/`) from day one.

For the WS protocol, version bumps are handled at the message level (see `message-protocol-design`).
