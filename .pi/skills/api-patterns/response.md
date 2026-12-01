# Response Format Principles

> Consistency is key - choose a format and stick to it.
> Verified: 2026-11-18.

## Common Patterns

```
Choose one:
├── Envelope pattern ({ success, data, error })
├── Direct data (just return the resource)
└── HAL/JSON:API (hypermedia)
```

## Error Response — Problem Details (RFC 9457)

Sources: [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) (Proposed Standard, July 2023; header `Obsoletes: 7807`) · [RFC 7807](https://www.rfc-editor.org/info/rfc7807) (2016, superseded — do not cite it as current).

Use RFC 9457 for HTTP API error responses. `Content-Type: application/problem+json`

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
| `type` | No — absent means `about:blank` | URI identifying the problem type; consumers MUST use it as the primary identifier; absolute URIs RECOMMENDED |
| `title` | No | Short human-readable summary; SHOULD NOT change between occurrences of the same type (localization excepted) |
| `status` | No (advisory) | MUST mirror the HTTP status actually sent |
| `detail` | No | Human-readable explanation for THIS occurrence; clients MUST NOT parse it |
| `instance` | No | URI identifying THIS specific occurrence |

No member is mandatory. A problem object without `type` implicitly means `about:blank` — "no semantics beyond the HTTP status code", with `title` SHOULD equal the status phrase (RFC 9457 §4.2.1).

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
- `type` MUST be a stable URI whenever the problem has semantics of its own; reserve `about:blank` for cases with no specific type.
- `title` SHOULD NOT change between occurrences of the same type — it describes the type, not the instance.
- Clients MUST ignore unknown extension fields (forward-compatible), and MUST ignore a member whose value type does not match (§3.1).
- Machine-readable data goes in **extension members**, never in `detail` — clients are told not to parse `detail` (§3.1.4). For CryptoDuels that means `currentBalance`/`requiredBalance` as extensions, BigInt serialized as string.
- Do NOT expose internal stack traces, DB errors, or implementation details in `detail`.
- Vendor-, application- and deployment-specific types are **not eligible** for the IANA "HTTP Problem Types" registry (§4.2). CryptoDuels types stay under `https://cryptoduels.app/errors/<slug>` and are never registered there.

**Current state in the repo (2026-11-18):** the five Route Handlers (`/api/auth/nonce`, `/api/activity`, `/api/healthcheck`, `/api/log`, `/api/debug-env`) still return `{ error: '...' }` with a status code. This is the target envelope for **new or changed** error paths — do not rewrite working routes just to conform.

**For CryptoDuels Route Handlers** (the rare HTTP surface):
```typescript
function problemDetails(status: number, type: string, detail: string, extensions?: Record<string, unknown>) {
  return Response.json(
    // extensions first — a caller must not be able to overwrite status/type/detail
    { ...extensions, type: `https://cryptoduels.app/errors/${type}`, status, detail },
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

For dynamic / large / real-time datasets, **cursor pagination is the industry default** — see [Google AIP-158](https://google.aip.dev/158) (Approved) for the page-token contract, opacity rules and expiring tokens.

**Required envelope shape:**
```json
{
  "data": [ ... ],
  "pagination": {
    "nextCursor": "<opaque_string_or_null>",
    "hasMore": true
  }
}
```

**Rules:**
- **Opaque tokens**: the cursor MUST be a URL-safe string the client cannot parse into your schema. Base64 of readable JSON (`{"lastId":100}`) is **not** opacity — AIP-158 is explicit that base64-encoding a transparent token is insufficient obfuscation. Use a compact binary serialization, or an HMAC-signed blob, or store the cursor server-side behind a random key.
- **Not authorization**: the token only says where to continue. Authz is re-checked per request regardless of the cursor.
- **Keyset under the hood**: `WHERE (sort_key, id) < (?, ?) ORDER BY sort_key DESC, id DESC LIMIT ?`. Composite index on `(sort_key, id)` mandatory.
- **Server max page size**: cap at e.g. 100. Reject or silently clamp `limit` beyond.
- **Invalid/expired cursor → `410 Gone`**: cursors may expire (AIP-158 suggests ~3 days when stored server-side); the client must restart from page 1.
- **Always include `hasMore`**: don't make clients infer end-of-data from a short page.
- **Deterministic sort**: never paginate without explicit `ORDER BY`. Composite `(time, id)` handles timestamp collisions.
- **Add pagination up front**: retrofitting it onto an unpaginated collection is a breaking change (AIP-158) — any new CryptoDuels read endpoint ships paginated.

**Use offset only when:** small bounded set, page-jump UX required (top-N leaderboards, admin tables). Cap `offset` server-side to prevent slow-scan abuse.
