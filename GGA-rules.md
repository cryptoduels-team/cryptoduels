# GGA Rules — CryptoDuels Coding Standards

## General

REJECT if:
- Code or identifiers not in English
- UI text not in Spanish (español de España, norma RAE)
- Spanish capitalization uses title case — only first word capitalized ("Cara o cruz", not "Cara o Cruz")
- File exceeds 400 lines for source files (`.ts`/`.tsx`/`.sol`). Auto-generated files (`.d.ts`, generated types) and test files (`.test.ts`, `.spec.ts`, `.test.tsx`, `.spec.tsx`) capped at 800 lines.
- Technical layer folders (`components/`, `services/`, `utils/`, `helpers/`, `hooks/`, `lib/`) exist directly under `apps/web/src/` or `apps/worker/src/` — must be grouped by business domain (e.g., `apps/web/src/wallet/components/`, `apps/worker/src/matchmaking/services/`)
- Over-engineering: adding what's not directly requested
- Unnecessary comments, docstrings, or type annotations on unchanged code
- TODOs, FIXMEs, or placeholder comments in committed code
- `console.log` residual — use structured logging (`console.error` with JSON) or remove

PREFER:
- Editing existing files over creating new ones

---

## TypeScript / JavaScript

REJECT if:
- `strict: true` not enabled
- Implicit `any` — use `unknown` + type guards
- Barrel exports (`index.ts` re-exporting everything)
- `as` casting without justification — prefer discriminated unions
- `enum` keyword — use `as const` object + union type (`typeof X[keyof typeof X]`)
- Type-only imports without `import type`
- `forwardRef` usage — React 19 passes `ref` directly as a prop (BLOCKER)

REQUIRE:
- `interface` for object shapes, `type` for unions/complex types
- `satisfies` for constraint validation preserving literal types
- Exhaustive checks with `never` in switch statements

---

## React / Next.js

REJECT if:
- `'use client'` used when Server Component would work
- `'use client'` boundary not pushed as far down as possible
- Server Actions not used for mutations (Route Handlers only for public APIs/webhooks)
- `middleware.ts` used instead of `proxy.ts` (Next.js 16)
- `<a href>` for internal navigation — use `next/link`
- `dangerouslySetInnerHTML` with user data
- `useSearchParams()` not wrapped in `<Suspense>`
- `useEffect` for data fetching — use TanStack Query or Server Components
- Missing error boundary on routes handling funds (wallet, duel, deposit, withdraw)
- Missing `aria-live` on components displaying game results or transaction status
- `h-screen` — use `min-h-[100dvh]` (iOS Safari viewport bug)
- Hex literals in className — use design system tokens

REQUIRE:
- All request APIs are async: `await cookies()`, `await headers()`, `await params`
- Semantic HTML: `<button>` for actions, `<a>` for navigation, `<nav>`, `<main>`, `<section>` for landmarks

---

## Solidity (Ronin)

REJECT if:
- `require` with strings — use custom errors only
- Constructor used instead of `initialize()` (UUPS proxy)
- `selfdestruct` or `returnbomb`
- TransparentProxy used — only UUPS proxy (TransparentProxy broken on Ronin)
- `block.timestamp` or `block.number` as randomness source (BLOCKER — miner-influenceable)
- Commit-reveal: hash choice AFTER requesting VRF (must be BEFORE)
- `approve()` to change existing allowance — use `safeIncreaseAllowance`/`safeDecreaseAllowance` (BLOCKER)
- `withdraw()` or `cancelDuel()` that can be paused

REQUIRE:
- Checks-effects-interactions pattern always
- Re-verify balances atomically in `createDuel()` (race condition with `withdraw()`)
- Verify `duel.status == ACTIVE` in VRF callback (late callbacks)
- Emit events for EVERY operation that moves funds or changes state
- VRF-dependent state changes must implement timeout/cancellation — if VRF callback never arrives, users must be able to refund/cancel after N blocks (prevents fund lockup)
- UUPS upgrade implementation must preserve storage layout gaps (`__gap`) — storage collision on upgrade is a BLOCKER

---

## Security

> *Cada regla es un BLOCKER (rechaza el commit) salvo que se indique lo contrario. Basado en OWASP Top 10:2025, OWASP SC Top 10:2026, CWE, y 2026 incidentes reales (Klever $486M, Flooring Protocol, Gala Games $216M, Kelp $292M).*

### CSP & Security Headers

REJECT if:
- CSP nonce generated once at config load time — must be per-request in ``proxy.ts`` (BLOCKER)
- CSP delivered via ``<meta>`` tag instead of HTTP header — meta tags apply after HTML parse, bypassable (BLOCKER)
- ``'unsafe-eval'`` in production CSP — only allowed in dev (BLOCKER)
- ``'unsafe-inline'`` without ``'strict-dynamic'`` — correct pattern: ``'nonce-{n}' 'strict-dynamic'``
- ``frame-ancestors`` missing or not ``'none'`` — prevents clickjacking (CWE-1021)
- ``object-src`` missing or not ``'none'`` — prevents plugin injection
- ``upgrade-insecure-requests`` missing in production CSP
- ``X-XSS-Protection: 1`` — deprecated, set to ``0`` (enables new attack vectors)
- ``Permissions-Policy`` missing camera／microphone／payment／geolocation／usb restrictions
- ``Cross-Origin-Opener-Policy`` missing or ``unsafe-none`` — must be ``same-origin``
- ``Cross-Origin-Resource-Policy`` missing or ``cross-origin`` — must be ``same-origin``
- Missing ``X-Frame-Options: DENY`` alongside CSP ``frame-ancestors`` (belt-and-suspenders)
- Missing ``X-Content-Type-Options: nosniff`` on any HTTP response — enables MIME-sniffing (BLOCKER)
- Missing HSTS: ``max-age=63072000; includeSubDomains; preload`` (BLOCKER)
- Missing ``Referrer-Policy: strict-origin-when-cross-origin`` — leaks wallet addresses
- Static CSP nonce — ``crypto.randomUUID()`` gives 122 bits; prefer ``crypto.randomBytes(16)`` for 128-bit OWASP minimum (BLOCKER)
- ``cacheComponents`` (Next.js 16) with nonce-based CSP — inline scripts lose nonce

### WebSocket Security (Node.js ``ws``)

REJECT if:
- WebSocket ``Origin`` header not validated against explicit allow-list on upgrade (BLOCKER — CSWSH, CVE-2026-32302)
- Missing ``maxPayload`` on WS server — recommended: 64KB (BLOCKER — memory exhaustion)
- No rate-limit per ``(playerId, messageType)`` — baseline 100 msg/min, match-join ≤5/min (BLOCKER)
- SIWE nonce generated client-side — must be server-generated via ``siwe.generateNonce()`` (BLOCKER)
- SIWE nonce not consumed on first use — enables replay attack (BLOCKER)
- SIWE tokens without ``expirationTime`` or missing ``domain``／``uri``／``chainId`` verification (BLOCKER)
- Auth tokens in WS query string (``wss://host?token=...``) — logged in proxy/server/Referrer headers (BLOCKER)
- ``perMessageDeflate: true`` in production — CRIME attack + CVE-2026-1526/1528 (decompression bomb, fatal crash)
- Logging WS message payloads, signatures, session tokens, or nonces (CWE-532)
- No periodic session re-validation on long-lived connections (re-validate SIWE every 30 min)
- >20 concurrent connections per IP without block or CAPTCHA — first line against connection-exhaustion DoS
- SIWE nonce not marked invalid on logout／disconnect
- Connection closed with code 1000 on rate-limit violation — use 1008 (policy violation)
- WS server without heartbeat/ping-pong with 30s timeout — stale connections must be dropped (BLOCKER)

REQUIRE:
- SIWE message nonce stored server-side in session state before signing
- ``sessionId`` → ``Set<WebSocket>`` mapping maintained so logout/disconnect closes all connections
- Reverse proxy ``Origin`` check as defense-in-depth layer (Nginx/Cloudflare/Railway)
- SIWE session tokens rotated upon critical state transitions (e.g., entering a duel) — prevents session hijacking mid-game

### Smart Contract / On-Chain Security

REJECT if:
- ``block.timestamp`` or ``block.number`` used as randomness source (BLOCKER — miner-influenceable)
- ``require`` with strings — use custom errors only
- Constructor used instead of ``initialize()`` (UUPS proxy)
- TransparentProxy used — only UUPS proxy (TransparentProxy broken on Ronin)
- Commit-reveal: VRF requested before choice committed (BLOCKER — player can choose after seeing seed)
- Commit-reveal: missing ``revealed`` flag — enables replay attack (BLOCKER)
- ``approve()`` to change existing non-zero allowance — must approve(0) then approve(new) (BLOCKER)
- UUPS upgrade without ``_authorizeUpgrade`` checking ``onlyOwner`` (BLOCKER)
- UUPS upgrade path lacks 2-step ownership transfer — if using `Ownable`, must use `Ownable2Step`; if using `AccessControl`, `DEFAULT_ADMIN_ROLE` must be managed by a multisig or custom 2-step role transfer contract (BLOCKER)
- Business logic invariants (balance sum, inDuel consistency, fee exactness) without fuzz/property-based tests (BLOCKER — $486M Klever incident)
- Front-runnable window between state transition and fund resolution
- ``initialize()`` callable after deployment — missing ``_disableInitializers()`` in constructor (BLOCKER)
- Functions moving funds or changing state without explicit access control modifier (BLOCKER — Gala Games $216M)
- Unbounded loops in state-mutating functions — gas griefing / DoS

REQUIRE:
- Checks-effects-interactions pattern always
- Re-verify balances atomically in ``createDuel()`` (race condition with ``withdraw()``)
- Verify ``duel.status == ACTIVE`` in VRF callback (late callbacks)
- Emit events for EVERY operation that moves funds or changes state
- Gas stipend for external calls: use ``.call{value:...}``, never ``.transfer()``／``.send()`` (2300 gas too low)
- Timelock on UUPS upgrades for mainnet (minimum 24h — allows reaction to compromised key)
- Every admin function must have explicit ``onlyOwner`` or ``AccessControl`` role check
- Formal invariants documented and fuzz-tested: ``sum(balances) + sum(escrows) == vault.balanceOf()``

### ERC-20 / USDC Approval Security

REJECT if:
- Unlimited approval prompt in UI ("Aprobar ∞" or "cantidad ilimitada") — must show exact USDC amount (BLOCKER)
- Approval not revoked after successful deposit — ``approve(vault, 0)`` recommended
- Spender address not validated against verified ``VAULT_ADDRESS`` constant before ``approve()`` (BLOCKER)
- Permit/EIP-2612 signature requests without clear UI showing spender, amount, deadline
- Permit2 (Uniswap universal approval) used without explicit user warning — single approval grants spending authority for all ERC-20 tokens
- USDC handled as floating point — always BigInt, ``parseUnits``／``formatUnits`` for display
- ``Number()``, ``parseFloat()``, or ``parseInt()`` on USDC-derived values (BLOCKER — precision loss > $16M)
- BigInt math: ``a * (b / c)`` instead of ``(a * b) / c`` (BLOCKER — precision loss)

### Frontend / Next.js Security

REJECT if:
- Auth or fund check that fails open — if check throws, treat as UNAUTHENTICATED (BLOCKER)
- ``proxy.ts`` used as sole auth enforcement point — auth belongs in Route Handlers / Server Actions / DAL (BLOCKER, CVE-2025-29927)
- Tokens, nonces, or session state in ``localStorage`` or ``sessionStorage`` — must be ``httpOnly`` cookies (BLOCKER)
- ``SameSite=Strict`` missing on session cookies — enables CSWSH (BLOCKER)
- ``Secure`` + ``httpOnly`` missing on session cookies — enables MitM / XSS theft
- Wallet address from URL params or WS messages — only from ``useAccount()`` (BLOCKER)
- Server Actions not verifying ``session.playerId`` before mutating state (BLOCKER)
- Stack traces or internal error details exposed to client — must return generic error
- Full opponent wallet address exposed before match confirmation (CWE-359)
- ``target="_blank"`` without ``rel="noopener noreferrer"``
- Redirect to unvalidated external URLs (BLOCKER)
- ``Math.random()``, ``Date.now()``, or ``BigInt(Date.now())`` for seed/randomness (BLOCKER — biased)
- Missing error boundary on routes handling funds (wallet, duel, deposit, withdraw)

REQUIRE:
- ``X-Content-Type-Options: nosniff``, ``Referrer-Policy: strict-origin-when-cross-origin``
- Error boundary on every route handling funds

### Game Integrity

REJECT if:
- Client can claim game outcome — worker is authority, outcomes only from on-chain VRF events (BLOCKER)
- Out-of-sequence game messages accepted by worker — must enforce ``WAITING → MATCHED → ACTIVE → RESOLVED`` (BLOCKER)
- State-mutating WS messages without ``requestId`` (UUID) — enables double-match from client retry
- Privileged WS actions (join, cancel, choose) without ``timestamp`` in payload — replay protection, reject >30s old
- Full opponent wallet address exposed before match confirmation (CWE-359)
- WebSocket data trusted alone for fund-related results — must verify against on-chain event (BLOCKER)
- ``perMessageDeflate: true`` on WS in production (CRIME attack)
- Logging WS payloads or auth tokens

### Cryptography & Key Management (NEW)

REJECT if:
- MD5, SHA1, DES, RC4, or ECB mode used for any security purpose (BLOCKER)
- Private keys, API keys, or secrets hardcoded in source code, config files, or ``.env.example`` (BLOCKER)
- Static IV/nonce in encryption — must be random per operation
- Weak key derivation: PBKDF2 < 600k iterations, bcrypt < 10 rounds, scrypt < N=2^16
- ``NEXT_PUBLIC_`` prefix on secrets — exposes to entire client bundle
- ``Math.random()`` used for anything security-sensitive — must use ``crypto.randomBytes()`` or ``crypto.randomUUID()`` (BLOCKER)
- ``crypto.randomUUID()`` for CSP nonces — 122 bits, OWASP minimum is 128; use ``crypto.randomBytes(16)``

REQUIRE:
- Env vars validated at startup via Zod schema OR strict custom validator that calls `process.exit(1)` on failure — never log values
- API keys, RPC URLs with keys from env vars, never from source
- Fund-moving functions must include a JSDoc `@security` tag explaining the trust boundary and re-entrancy guarantees

### Security Logging & Audit (NEW)

REJECT if:
- Fund-moving operations (deposit, withdraw, createDuel, resolveDuel) without structured JSON log entry
- Error responses exposing stack traces, system paths, file paths, or internal state (BLOCKER)
- Security events (auth, fund ops, access control) logged without ``{ event, action, playerId, ip, timestamp }`` structure
- Correlation IDs missing from logs for fund-related operations — prevents incident reconstruction
- ``console.log`` residual — use ``console.error`` with JSON for structured logging or remove
- Logging SIWE nonces, session tokens, or auth tokens

REQUIRE:
- All security events logged as structured JSON with fields: event, action, playerId, ip, timestamp
- Debug/trace-level logs never deployed to production
- Messages affecting player state/funds have ``correlationId`` for exactly-once delivery

### Incident Response & Error Handling (NEW)

REJECT if:
- Auth check that silently returns 200 on error — must return 401/403 and log (BLOCKER)
- VRF callback with unhandled exceptions — catch → log → reject, NEVER auto-resolve with fallback outcome (BLOCKER)
- WS message handler without try/catch — uncaught exception crashes entire process (BLOCKER)
- State inconsistency possible after uncaught error — must rollback or isolate
- External call without timeout (AbortController) — upstream hangs freeze the handler
- ``2>/dev/null || true`` or ``2>/dev/null; exit 0`` in hook scripts (BLOCKER — swallows errors)

REQUIRE:
- Fail-closed on all auth and fund checks: if the check throws, treat as unauthenticated
- All external calls wrapped with timeout via AbortController
- Circuit breaker on upstream dependencies (RPC, DB, Redis) — fail after N failures
- Graceful degradation documented for each fund-adjacent feature

### Security Architecture (NEW)

REJECT if:
- Fund operation validated at only one layer — must validate at client AND server AND chain (defense in depth)
- Single function that both initiates AND approves fund movement — requires separation of duties
- Empty allow/author list treated as "allow all" — must be deny-by-default / crash on empty (BLOCKER)
- Security-relevant configuration that defaults to insecure settings
- Unused endpoints, routes, WS message types not removed or disabled — increases attack surface
- Operator wallet without volume cap per period (BLOCKER) or key rotation plan
- Next.js version not checked against security advisories before production deploy (BLOCKER — CVE-2026-45109, -44578, -27979, -23864)
- Missing input validation at system boundaries (user input, external APIs) (BLOCKER)

REQUIRE:
- Static configuration registries use ``Object.freeze()`` — tier config, fee tables, contract addresses
- Auth boundary explicitly documented: where is auth enforced, not just proxy.ts
- Threat model documented for each fund-adjacent feature
- Smart contract invariants documented and fuzz-tested before mainnet deploy
- Operator wallet: volume cap per period + key rotation plan
- Mock files must include ``assertMockMode()`` at module scope (BLOCKER — mock data in production)
- URL params affecting game logic/funds must be validated with type guards (BLOCKER — NaN propagation)
- ``target="_blank"`` must include ``rel="noopener noreferrer"``

---

## Design Quality (UI Components)

Applies to `.tsx` files in `apps/web/src/` that render visible UI:

REJECT if:
- Game components (`games/**/*.tsx`) don't import from `motion/react` (`m`, `AnimatePresence`)
- `ease-linear` used in interactive/game components — use spring physics from `shared/lib/motion.ts`
- New UI components with buttons lack `whileHover` + `whileTap` (Framer Motion) or `press-feedback` + `hover:` (CSS)
- State transitions in game components don't use `AnimatePresence` (hard DOM swaps)
- `animate-pulse` (CSS) used in game components — use Framer Motion `animate`
- Animating `width`, `height`, `top`, `left` via style prop — use `transform` (scale, translate)

Exception: pure CSS 3D visual components (DiceVisual, CoinVisual) where motion.div would flatten `preserve-3d` — document in JSDoc.

---

## Naming

REJECT if:
- Casino terminology used: "bet/gamble/wager" — use "duel/challenge/entry fee/prize pool"
- Fee wallets `feeReceiverRON` or `feeReceiverTreasury` are mutable

---

## Testing

REJECT if:
- Bug fix without failing test FIRST
- Integration tests using mocks instead of real database/blockchain
- `it.only` / `describe.only` / `test.only` in committed tests (BLOCKER)
- Unconditional `it.skip` / `describe.skip` / `test.skip` without allowed form (BLOCKER)
- `describe.skip` blocks used as documentation containers (BLOCKER)
- `it.todo()` without preceding `// TODO-SPEC:` comment (BLOCKER)
- `test.skip(true, ...)` without preceding `// BLOCKED-BY:` comment (BLOCKER — must match exact format: `// BLOCKED-BY: <issue-url> — alt coverage: <path>`)

REQUIRE:
- `loadFixture` for Hardhat test setup
- Mutation testing (Stryker) passing at ≥75% on critical financial logic (Vault, GameResolver) — tests must catch logic mutations, not just line coverage
- Smart contract tests must include boundary value analysis for fee distribution (e.g., 0 USDC, 1 wei, max uint256)

Allowed skip/todo forms:
- `test.skip(condition, "reason")` — Playwright runtime conditional
- `const describeIfX = X_AVAILABLE ? describe : describe.skip` — boolean gate
- `it.todo("<spec name>")` with `// TODO-SPEC:` marker
- `test.skip(true, "BLOCKED-BY: <issue-url> — alt coverage: <path>")` with `// BLOCKED-BY:` comment as exact preceding marker

---

## Git

REQUIRE:
- Conventional Commits
- Scopes: `contracts`, `vault`, `resolver`, `worker`, `ws`, `frontend`, `lobby`, `games`, `wallet`, `shared`, `deploy`

---

## Response Format

FIRST LINE must be exactly:
STATUS: PASSED
or
STATUS: FAILED

If FAILED, list: `file:line - rule violated - issue`
