# API Documentation Principles

> Good docs = happy developers = API adoption.
> Verified: 2026-11-18.

## OpenAPI/Swagger Essentials

```
Include:
├── All endpoints with examples
├── Request/response schemas
├── Authentication requirements
├── Error response formats
└── Rate limiting info
```

## Spec Version (pin it, don't say "Swagger")

Current published spec: **OpenAPI 3.2.1**, 10 September 2026 — canonical URL
<https://spec.openapis.org/oas/v3.2.1.html> (`https://spec.openapis.org/oas/latest.html`
resolves there). Previous line: 3.2.0, 19 September 2025 —
<https://spec.openapis.org/oas/v3.2.0.html>. Cite `spec.openapis.org`, not the old
readthedocs/Swagger mirrors — those lag behind the spec.

Two 3.2.x additions worth knowing before inventing a workaround (from the spec text):

| Feature | Spec location | Use instead of |
|---|---|---|
| `query` Path Item operation (QUERY method, RFC 10008) + `additionalOperations` map | Path Item Object | Tunnelling reads through `POST /search` |
| `itemSchema` on MediaType (schema of each item in a sequential media type) | MediaType Object | Hand-waving streamed responses in `description` |

If you document errors, the error schema is RFC 9457 `application/problem+json` —
see `response.md`.

## CryptoDuels Adaptation

**There is no OpenAPI document, and that is deliberate.** The public contract of
CryptoDuels is the WebSocket protocol, not HTTP: `packages/shared` Zod schemas +
`message-protocol-design` are the machine-readable spec, and the worker exposes
only `/health` + `/metrics`. Generating an OpenAPI file today would document five
auxiliary Next.js Route Handlers and create a second source of truth that drifts
from the Zod schemas.

Write an OpenAPI document only when an HTTP surface gets **external** consumers
(third-party integration, public mobile API). At that point:

- Generate it from the Zod schemas in `packages/shared` — never hand-maintain a parallel schema.
- Check it with `scripts/api_validator.py` before merging.
- Version it in the URI (`/api/v1/`), per `versioning.md`.

## Good Documentation Has

```
Essentials:
├── Quick start / Getting started
├── Authentication guide
├── Complete API reference
├── Error handling guide
├── Code examples (multiple languages)
└── Changelog
```
