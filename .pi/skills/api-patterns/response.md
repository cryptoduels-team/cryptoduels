# Response Format Principles

> Consistency is key - choose a format and stick to it.

## Common Patterns

```
Choose one:
├── Envelope pattern ({ success, data, error })
├── Direct data (just return the resource)
└── HAL/JSON:API (hypermedia)
```

## Error Response — Problem Details (RFC 9457)

RFC 7807 (2016) has been **superseded by RFC 9457** (July 2023). Use RFC 9457 as the standard for HTTP API error responses.

`Content-Type: application/problem+json`

```json
{
  "type": "https://cryptoduels.app/errors/insufficient-balance",
  "title": "Insufficient balance",
  "status": 400,
  "detail": "Player balance is 500000 USDC; duel requires 1000000 USDC.",
  "instance": "/api/duels/42"
}
```

| Field | Required | Description |
|---|---|---|
| `type` | Yes | URI identifying the problem type (stable, linkable to docs) |
| `title` | No | Short human-readable summary (same for all occurrences of same type) |
| `status` | No | HTTP status code (mirrors the HTTP status) |
| `detail` | No | Human-readable explanation for THIS occurrence |
| `instance` | No | URI identifying THIS specific occurrence |

**Extension fields** are allowed — add domain-specific context as needed:
```json
{
  "type": "https://cryptoduels.app/errors/insufficient-balance",
  "status": 400,
  "detail": "Insufficient balance for duel tier.",
  "currentBalance": "500000",
  "requiredBalance": "1000000"
}
```

**Rules:**
- `type` MUST be a stable URI, not a generic string like `"about:blank"` (reserve `about:blank` for cases with no specific type).
- `title` SHOULD NOT change between occurrences of the same type — it describes the type, not the instance.
- Clients MUST ignore unknown extension fields (forward-compatible).
- Do NOT expose internal stack traces, DB errors, or implementation details in `detail`.

**For CryptoDuels Route Handlers** (the rare HTTP surface):
```typescript
function problemDetails(status: number, type: string, detail: string, extensions?: Record<string, unknown>) {
  return Response.json(
    { type: `https://cryptoduels.app/errors/${type}`, status, detail, ...extensions },
    { status, headers: { 'Content-Type': 'application/problem+json' } }
  )
}

// Usage
return problemDetails(400, 'insufficient-balance', 'Balance insuficiente para el duelo.', {
  currentBalance: balance.toString(),
})
```

**WS errors** use the WS message format (`{ type: 'error', code: 'INSUFFICIENT_BALANCE', message: '...' }`), NOT Problem Details. See `message-protocol-design`.

## Pagination Types

| Type | Best For | Trade-offs |
|------|----------|------------|
| **Offset** | Simple, jumpable, small/capped sets | Slow scan at large offsets, drift on inserts |
| **Cursor** | Large or real-time datasets | No page-jump, opaque token UX |
| **Keyset** | Performance critical, exposed sort key | Requires sortable indexed key |

### Selection Questions

1. How large is the dataset?
2. Do users need to jump to specific pages?
3. Is data frequently changing?

### 2026 Default — Cursor Pagination

For dynamic / large / real-time datasets, **cursor pagination is the industry default**. Confirmed by Contentful, GraphQL Relay spec, JSON:API cursor profile.

**Required envelope shape:**
```json
{
  "data": [ ... ],
  "pagination": {
    "nextCursor": "<opaque_base64_string_or_null>",
    "hasMore": true
  }
}
```

**Rules:**
- **Opaque tokens**: Base64-encode the keyset. Never expose raw IDs (clients hard-code → breaks future schema migrations).
- **Keyset under the hood**: `WHERE (sort_key, id) < (?, ?) ORDER BY sort_key DESC, id DESC LIMIT ?`. Composite index on `(sort_key, id)` mandatory.
- **Server max page size**: cap at e.g. 100. Reject or silently clamp `limit` beyond.
- **Invalid/expired cursor → `410 Gone`** with a clear `code: "CURSOR_EXPIRED"`. Client must restart.
- **Always include `hasMore`**: don't make clients infer end-of-data from a short page.
- **Deterministic sort**: never paginate without explicit `ORDER BY`. Composite `(time, id)` handles timestamp collisions.

**Use offset only when:** small bounded set, page-jump UX required (top-N leaderboards, admin tables). Cap `offset` server-side to prevent slow-scan abuse.
