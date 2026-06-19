# Security Review Rules

REJECT if:

- Hardcoded secrets or API keys
- `Math.random()`, `Date.now()`, or `BigInt(Date.now())` for randomness — use `crypto.getRandomValues` or VRF
- Mock files missing `assertMockMode()` at module scope
- URL params affecting game logic not validated with type guards
- `Number(param ?? '0')` without range/registry check — invalid → redirect
- Floating point on USDC amounts — always BigInt
- `2>/dev/null || true` or `2>/dev/null; exit 0` in scripts — swallows errors
- Redirect to unvalidated external URLs
- Static CSP nonce — must be per-request in `proxy.ts`
- `unsafe-eval` in production CSP
- Missing HSTS header (`max-age=63072000; includeSubDomains; preload`)
- WebSocket Origin not validated on upgrade
- WS rate-limit missing per `(playerId, messageType)`
- SIWE tokens missing `expirationTime` or not verifying `domain`/`uri`/`chainId`
- Tokens/nonces in `localStorage` — must be `httpOnly` cookies
- Server Actions not verifying `session.playerId` before mutating state
- Player wallet address from URL params or WS — only from `useAccount()`
- Worker not authoritative — client sends intent, never outcome
- Contract invariants without fuzz/property-based tests
- New `ServerMessage` variant without `correlationId` (for fund-affecting messages)
- `assertMockMode()` in importing components instead of source mock module
- `Number()`, `parseFloat()`, or `parseInt()` on USDC-derived values — use BigInt arithmetic

REQUIRE:

- `// @security` comment on code touching funds (deposit, withdraw, fee, prize, escrow)
- WS data with fund implications verified against on-chain event (chain is canonical)
- Static configuration registries use `Object.freeze()`
- CSP: nonce-based, `strict-dynamic`, `unsafe-inline` forbidden
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`
- `perMessageDeflate: false` in production (prevents CRIME compression attack)
- WS `maxPayload: 64KB`

PREFER:

- Operator wallet volume cap + key rotation plan
- WS payloads and auth tokens not logged
