# Response Format Principles

> Consistency is key - choose a format and stick to it.

## Common Patterns

```
Choose one:
├── Envelope pattern ({ success, data, error })
├── Direct data (just return the resource)
└── HAL/JSON:API (hypermedia)
```

## Error Response

```
Include:
├── Error code (for programmatic handling)
├── User message (for display)
├── Details (for debugging, field-level errors)
├── Request ID (for support)
└── NOT internal details (security!)
```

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
