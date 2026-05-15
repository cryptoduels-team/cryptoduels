---
name: blockchain-game-security
description: >
  GGA security rules for CryptoDuels — full-stack (Next.js + WebSocket + Solidity).
  Load when: reviewing PRs with security implications, implementing auth/session logic,
  adding WS message handlers, changing CSP/headers config, touching approval flows,
  implementing commit-reveal schemes, or hardening any fund-adjacent path.
  Complements defi-security (contract-level) with web + gaming + protocol layers.
  Last updated: 2026-05-15. Sources: OWASP Top 10 2025, OWASP SC Top 10 2026 (Reentrancy
  dropped #2→#8, Proxy new at #10, Business Logic at #2 — 122 incidents / $905.4M from 2025),
  Helmet.js docs, Next.js 16 official docs (Context7), OWASP WebSocket Cheat Sheet,
  CertiK Hack3D Q1 2026, Hacken Q1 2026 ($464.5M / phishing-led), PeckShield Q1 2026
  ($501M / 145 events / social-engineering 84% of $ losses), DefiLlama April 2026
  (worst month since Feb 2025: $606M / 12 incidents), CVE-2026-44578 (Next.js WS-upgrade SSRF,
  CVSS 8.6, May 2026), CVE-2026-27979 (Next.js PPR DoS), CVE-2026-23864 (RSC DoS),
  CVE-2025-55182/66478 (React RCE), CVE-2026-23870 (React/Next.js RSC DoS, May 2026),
  CVE-2026-44575/44579 (Next.js middleware bypass / PPR deadlock, May 2026),
  CVE-2026-32302 (CSWSH origin bypass), CVE-2026-1526/1528 (undici WS DoS, March 2026),
  CVE-2026-22036 (undici fetch decompression chain DoS).
  Full CVE catalog: references/cves-2026.md.
scope: contracts
auto_invoke:
  - "Use when relevant: GGA security rules for CryptoDuels — full-stack (Next.js + WebSocket + Solidity)"
---


# Blockchain Game Security — CryptoDuels GGA Rules

> These rules extend AGENTS.md §Security. Do NOT duplicate existing rules.
> Each rule is classified: **BLOCKER** (reject PR) or **WARNING** (must justify).
> CWE and OWASP references are included where applicable.

---

## 1. Content Security Policy (CSP)

**RULE CSP-1 — Nonce per-request, never static** (BLOCKER)
| CWE-693 | OWASP A02:2025 Security Misconfiguration |
CSP nonces MUST be generated in `app/proxy.ts` using `crypto.randomUUID()` on every request.
A nonce generated once at config load time is static — meaningless as a security control.
Note: Next.js 16 uses `app/proxy.ts` (NOT root `middleware.ts` — that was deprecated after CVE-2025-29927).
Nonce requires **at least 128 bits of entropy**; `randomUUID()` gives 122 bits — acceptable.
Pattern:
```ts
// app/proxy.ts  (Next.js 16 — must live inside app/)
import { ProxyRequest, ProxyResponse } from 'next/server'
export function proxy(request: ProxyRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const cspHeader = `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'; ...`
  // ...
}
```

**RULE CSP-2 — No `unsafe-eval` in production** (BLOCKER)
| CWE-79 | OWASP A02:2025 |
`'unsafe-eval'` is required in dev (React debugger) but MUST NOT appear in production CSP.
The build pipeline must strip it. `NODE_ENV === 'production'` gated.

**RULE CSP-3 — No `unsafe-inline` — use `strict-dynamic`** (WARNING)
| CWE-79 | OWASP A02:2025 |
App Router requires `unsafe-inline` only if you're NOT using nonces + `strict-dynamic`.
The correct production pattern: `'nonce-{n}' 'strict-dynamic'` replaces `unsafe-inline`.
If `unsafe-inline` is present, require justification.

**RULE CSP-4 — CSP delivered via HTTP header, never `<meta>` tag** (BLOCKER)
| CWE-693 |
Meta tags apply only after HTML is parsed — malicious inline scripts loading before the tag
bypass the policy entirely. Use `app/proxy.ts` headers.

**RULE CSP-5 — `frame-ancestors 'none'` and `object-src 'none'`** (WARNING)
| CWE-1021 (Clickjacking) |
Prevents clickjacking and plugin injection. Both must be present in production CSP.

**RULE CSP-6 — `upgrade-insecure-requests` present** (WARNING)
| CWE-319 |
Forces HTTP resources to HTTPS. Required in production CSP.

**RULE CSP-7 — PPR (Partial Prerendering) incompatible with nonce-based CSP** (WARNING)
| Next.js 16 specific |
Pages using nonces MUST be dynamically rendered. Static pages and PPR pages cannot use nonces
(no request context at build time). For fully static pages, use `sha256` script hashes instead.
Enabling PPR on a page that relies on nonce-based CSP will silently fail — static shell scripts
won't have access to the nonce and will be blocked by the policy.

**RULE CSP-8 — Block `next-resume` header from untrusted sources** (BLOCKER)
| CVE-2026-27979 | Next.js 16.0.1–16.1.6 |
The `next-resume: 1` header triggers Partial Prerendering resume logic. In unpatched Next.js,
oversized POST payloads with this header cause unbounded memory consumption (DoS).
Fix: upgrade to Next.js >= 16.1.7 (CVE-2026-27979 specific). For all May 2026 CVEs: upgrade
to Next.js >= **16.2.6** (patches 13 advisories incl. CVE-2026-44578, -44575, -44579).
Mitigation: block `next-resume` at reverse proxy/WAF level.
CryptoDuels runs on Vercel which auto-patches, but validate during self-hosted previews.

**RULE CSP-9 — Enforce payload size limits on RSC Flight requests** (BLOCKER)
| CVE-2026-23864 (CVSS 7.5) + CVE-2025-55182 (RCE) + CVE-2026-23870 (May 2026) |
React Server Components' Flight protocol is vulnerable to memory exhaustion (DoS) and
insecure deserialization (RCE) via crafted HTTP requests. No authentication required.
Fix: React >= **19.2.6**, Next.js >= **16.2.6** (May 2026 coordinated release patches all RSC CVEs).
These CVEs are the highest-priority patch targets. CryptoDuels already pins `react@^19.2.6`
and `next@^16.2.6` — verify lockfile after any dependency audit.
WAF rule: limit POST body size on `/_rsc` and Server Action endpoints to 1MB max.

**RULE CSP-10 — Block crafted WebSocket upgrade SSRF on self-hosted deployments** (BLOCKER)
| CVE-2026-44578 (CVSS 8.6) | Next.js 13.4.13–15.5.15 / 16.0.0–16.2.4 self-hosted |
Crafted `Upgrade: websocket` requests cause the Next.js Node.js server to proxy to any host
on port 80 (cloud metadata, internal APIs). No auth required. Vercel-hosted: NOT affected.
Self-hosted staging/Saigon: must patch. Fix: Next.js >= **16.2.5** (project pins `^16.2.6`).
WAF mitigation: reject `Upgrade: websocket` on the frontend port; WS only on `apps/worker`.

---

## 2. HTTP Security Headers

**RULE HDR-1 — HSTS must be set with long max-age** (BLOCKER)
| CWE-319 | OWASP A02:2025 |
`Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
Absent HSTS means a MitM can downgrade HTTPS to HTTP and intercept wallet signatures.

**RULE HDR-2 — `X-Content-Type-Options: nosniff`** (WARNING)
| CWE-430 |
Prevents MIME-type sniffing attacks. Must be present on all responses.

**RULE HDR-3 — `Referrer-Policy: strict-origin-when-cross-origin`** (WARNING)
| CWE-200 |
Prevents leaking full URLs (including wallet addresses in query params) to third parties.

**RULE HDR-4 — `Permissions-Policy` must disable dangerous APIs** (WARNING)
| CWE-693 |
Minimum: `camera=(), microphone=(), payment=(), geolocation=()`.
Payment API is especially critical — do not allow browser payment UI on a USDC platform.

**RULE HDR-5 — Cross-Origin isolation headers required** (WARNING)
| CWE-346 |
Three headers form the cross-origin isolation triplet — all required in production:
- `Cross-Origin-Opener-Policy: same-origin` — prevents cross-origin window handles (Spectre/leaks)
- `Cross-Origin-Resource-Policy: same-origin` — prevents cross-origin resource loading
- `Cross-Origin-Embedder-Policy: require-corp` — enables `SharedArrayBuffer`, sandboxes iframes
In `app/proxy.ts`, set these on the response headers alongside other hardening headers.
Helmet.js default sets COOP + CORP; COEP must be explicitly enabled.

**RULE HDR-6 — `X-Frame-Options: DENY` belt-and-suspenders** (WARNING)
| CWE-1021 |
Set alongside `frame-ancestors 'none'` in CSP-5. Older browsers and some HTTP clients respect
`X-Frame-Options` but not CSP. Both should be present — defense in depth.
`X-Frame-Options: DENY` (not `SAMEORIGIN` — there is no legitimate iframe use case here).

---

## 3. WebSocket Security (Node.js `ws`)

**RULE WS-1 — Validate `Origin` header on upgrade — reject unknown origins** (BLOCKER)
| CWE-346 | OWASP WebSocket Cheat Sheet — CSWSH | CVE-2026-33002 (DNS rebinding) |
CSWSH allows any page to connect as the victim user. In `verifyClient`, compare `origin`
against an explicit allow-list from a static env constant. Default-deny.
```ts
verifyClient: ({ origin }) => ALLOWED_ORIGINS.includes(origin)
```
CRITICAL: `ALLOWED_ORIGINS` MUST come from `process.env.ALLOWED_ORIGINS`, NEVER computed
from request headers (`Host`, `X-Forwarded-Host`). CVE-2026-33002 showed that header-derived
expected origins enable DNS rebinding bypass. Worker uses `OriginValidator.fromEnv()` — correct.

**RULE WS-2 — Set `maxPayload` on the ws Server** (BLOCKER)
| CWE-400 | OWASP A10:2025 Mishandling Exceptional Conditions |
Without a payload cap, a single malformed message can exhaust memory.
Recommended: `maxPayload: 64 * 1024` (64KB). Game messages are tiny; no legitimate
message needs more.

**RULE WS-3 — Rate-limit messages per connection, per message type** (BLOCKER)
| CWE-770 |
Use a token-bucket or sliding window per `(playerId, messageType)`.
Baseline: 100 messages/min total. Match-join attempts: ≤5/min.
Exceeding limit → close connection with code 1008 (policy violation), not just silently drop.

**RULE WS-4 — Re-authenticate on long-lived connections; SIWE tokens need expiry** (BLOCKER)
| CWE-613 | OWASP A07:2025 Identification & Authentication Failures |
SIWE messages MUST include `expirationTime`. The worker must reject connections where
`SiweMessage.expirationTime < Date.now()`. Do not accept indefinitely valid sessions.

**RULE WS-5 — SIWE nonce MUST be server-generated, session-bound, and invalidated on logout** (BLOCKER)
| CWE-384 | OWASP A07:2025 |
Three requirements:
1. Backend generates nonce (`siwe.generateNonce()`), not the client.
2. Nonce stored server-side in session state before signing occurs.
3. Nonce marked invalid after successful verify, and on logout/disconnect.
Failure: stateless (iron-session style) nonces allow replay attacks.

**RULE WS-6 — Validate SIWE `domain`, `uri`, and `chainId` fields** (BLOCKER)
| CWE-346 | OWASP A07:2025 |
On verify, assert:
- `message.domain === process.env.EXPECTED_DOMAIN`
- `message.chainId === 2020` (mainnet) or `202601` (Saigon)
- `message.uri` matches the expected origin
A SIWE message signed for `evil.com` must not authenticate against `cryptoduels.gg`.

**RULE WS-7 — Log connection + auth events; NEVER log message contents or tokens** (WARNING)
| CWE-532 | OWASP A09:2025 Security Logging and Alerting Failures |
Log: `{ action, playerId, ip, origin, timestamp }` for connect/disconnect/auth.
Never log: message payloads, signatures, session tokens, nonces. Logs are observable.

**RULE WS-8 — `perMessageDeflate: false` in production** (BLOCKER on Node.js worker)
| CWE-311 + CWE-409 | CVE-2026-1526 / CVE-2026-1528 / CVE-2026-22036 (undici Q1–Q2 2026) |
Three undici CVEs make this BLOCKER: (1) decompression bomb — tiny compressed frame → GB memory
crash (CVE-2026-1526); (2) 64-bit frame length overflow → fatal `TypeError` kills process
(CVE-2026-1528); (3) `fetch()` unbounded `Content-Encoding` chain → CPU/memory exhaustion
(CVE-2026-22036). Verify `perMessageDeflate: false` in `WebSocketServer` options.
For undici `fetch()`: pinned to `^7.24.5` in root `package.json` (patched). See references/cves-2026.md.

**RULE WS-9 — NEVER pass auth tokens in query string** (BLOCKER)
| CWE-598 | OWASP WebSocket Cheat Sheet |
It is tempting to send auth tokens as `wss://host?token=xyz` for convenience.
This is prohibited: URLs with query strings appear in server logs, proxy access logs, browser
history, and Referrer headers — exposing the token. Pass tokens in the first WS message
after connection, or via cookie (with SameSite + httpOnly). Same applies to JWT passed
via URL during the HTTP upgrade handshake.

**RULE WS-10 — Enforce per-IP connection limits** (WARNING)
| CWE-770 |
Track active connection count per IP address. Excessive connections from a single IP (e.g.,
>20 concurrent) should trigger a block or CAPTCHA challenge.
This is the first line of defense against connection-exhaustion DoS before rate limiting
at the message level kicks in.

**RULE WS-11 — Periodic session re-validation on long-lived connections** (WARNING)
| CWE-613 | 2026 best practice |
WebSocket connections can outlive the original session. Re-validate SIWE session every 30 minutes:
check `expirationTime`, verify the session is still active in the backend session store, and
close connections where the session has been revoked or expired. Maintain a mapping of sessions
to active connections so logout immediately closes WS access.

**RULE WS-12 — Reverse proxy Origin check as defense-in-depth** (WARNING)
| CVE-2026-32302 (CSWSH via origin bypass) |
Configure the reverse proxy (Nginx, Cloudflare, Railway) to inspect the `Origin` header on
WebSocket upgrade requests and reject any origin not in the allow-list, BEFORE the request
reaches the Node.js worker. This mitigates bugs like CVE-2026-32302 where the application
layer incorrectly bypasses origin validation when behind a trusted proxy.
This is belt-and-suspenders with WS-1 (application-level origin check).

---

## 4. Smart Contract / On-Chain Game Integrity

**RULE SC-1 — NEVER use `block.timestamp` or `block.number` for randomness or game outcomes** (BLOCKER)
| CWE-338 | OWASP SC09:2026 Insecure Randomness (displaced from Top 10 but still relevant) |
Validators on Ronin (PoS) can adjust `block.timestamp` within ~15 seconds.
This is already caught by AGENTS.md for the off-chain seed. This rule extends it:
also forbidden on-chain in Solidity. Use Ronin VRF. (`block.number` for timing
windows is acceptable — e.g., commit deadlines — but never as entropy source.)

**RULE SC-2 — Commit-reveal: lock commitment BEFORE requesting VRF** (BLOCKER)
| CWE-362 (Race Condition) |
In any game where the player makes a choice (RPS, etc.), the hash of the choice MUST be
submitted and stored before the VRF seed is requested. Reversing the order allows the
player to choose after seeing the VRF result.
See `.claude/skills/commit-reveal-games/` for full pattern.

**RULE SC-3 — Commit-reveal reveal phase: verify hash, mark revealed atomically** (BLOCKER)
| CWE-294 (Replay Attack) |
```solidity
// MUST be atomic — check-effects pattern
require(commitment.revealed == false, "AlreadyRevealed");
require(keccak256(abi.encodePacked(choice, salt)) == commitment.hash, "BadReveal");
commitment.revealed = true; // effects before any external call
```
Missing `revealed` flag → replay attack: reveal the same commitment N times.

**RULE SC-4 — No front-running window on critical state transitions** (BLOCKER)
| CWE-362 | SWC-114 |
Any tx that changes game outcome or fund ownership must be resistant to front-running:
- Commit-reveal eliminates front-running on player choice.
- VRF result is atomic — no window between request and fulfillment in the contract.
- Do NOT emit the VRF seed in an event before using it (reveals the seed to front-runners).

**RULE SC-5 — Use `forceApprove` pattern for ERC-20 allowance changes** (BLOCKER)
| CWE-362 | SWC-114 | OWASP A01:2025 Broken Access Control |
NEVER call `approve(spender, newAmount)` directly when changing an existing non-zero allowance.
The multiple-withdrawal attack: if Alice changes Bob's allowance from N to M, Bob can spend
N+M by front-running. Prevention options in priority order:
1. Always approve 0 before re-approving (two-tx pattern): `approve(0)` → `approve(newAmount)`
2. Use `SafeERC20.forceApprove()` (OZ v5+) — this replaces the deprecated `safeIncreaseAllowance`/`safeDecreaseAllowance` which were removed in OpenZeppelin v5.0.
Note: OZ removed `increaseAllowance`/`decreaseAllowance` from core ERC20 in v5.x. Do not use them.
Real losses: SocketDotTech (2024, $3.3M), ConcentricFi (2024, $1.72M) — both via infinite approval exploits.

**RULE SC-6 — Enforce access control on all admin/fund functions** (BLOCKER)
| CWE-284 | OWASP SC01:2026 Improper Access Control — still #1 in 2026 edition |
Access control failures remain the #1 cause: $905.4M in 122 incidents in 2025 alone (OWASP SC 2026 data).
Every function that moves funds, pauses the contract, upgrades the implementation, or changes
ownership MUST have explicit access control:
- Use OpenZeppelin `AccessControl` (RBAC) or `Ownable2Step` (never single-step `Ownable`)
- Verify `onlyOwner` / role checks are NOT bypassable via proxy initializer re-initialization
- Never leave `initialize()` callable after deployment — use `_disableInitializers()` in the constructor

**RULE SC-7 — Guard against gas griefing and unbounded loops** (WARNING)
| CWE-400 | OWASP SC DoS (displaced from 2026 Top 10 — Business Logic now #2, Proxy new at #10) |
DoS attacks that don't steal funds can still freeze player balances indefinitely:
- Never iterate over unbounded arrays in state-mutating functions
- Gas stipend in `.transfer()` / `.send()` (2300 gas) is too low for complex recipients — use `.call{value:...}`
- External calls to unknown contracts can be griefed by returnbomb → apply `assembly { returndatacopy }` cap if needed
- Avoid any pattern where a single bad actor can block all other players from resolving their duels

**RULE SC-8 — UUPS upgrade governance: two-step ownership + timelock** (BLOCKER)
| CWE-284 | OWASP SC01:2026 + SC10:2026 Proxy & Upgradeability Vulnerabilities (new 2026 entry) |
UUPS proxy upgrades are the highest-impact single transaction in the system — a malicious upgrade
can drain the entire vault. Guards required:
- `Ownable2Step` — upgrader must accept ownership explicitly; prevents accidental transfer to wrong address
- `_authorizeUpgrade` MUST check `onlyOwner` — never leave it unrestricted
- Consider a timelock (even 24h) on upgrades for mainnet; allows reaction time to a compromised key
- NEVER upgrade without running the full test suite against the new implementation on Saigon first

**RULE SC-9 — Validate business logic invariants, not just code correctness** (BLOCKER)
| OWASP SC02:2026 Business Logic Vulnerabilities — elevated to #2 in 2026 |
Business logic flaws (protocol-level design errors, not just code bugs) are now the #2 attack
surface per OWASP SC 2026. For CryptoDuels, the key invariants to formally verify:
1. `sum(balances) + sum(escrows) == USDC.balanceOf(vault)` — accounting invariant
2. `inDuel[player] == true` iff player has an ACTIVE duel — no orphaned locks
3. `fee = (2 * entryAmount * feeBps) / 10000` — fee never exceeds or underflows
4. A player cannot have two simultaneous active duels
Test these invariants with Foundry stateful fuzz tests, not just unit tests.

---

## 5. ERC-20 / USDC Approval Security

**RULE ERC-1 — Never prompt user for unlimited approval in the frontend** (BLOCKER)
| CWE-284 | OWASP A01:2025 |
Already in AGENTS.md as "exact approval." This extends it: the UI MUST show the user the
exact USDC amount being approved (e.g., "Aprobar 10.00 USDC"). UI showing "Aprobar ∞" or
"Aprobar cantidad ilimitada" is a BLOCKER.
Phishing attacks in 2024-2025 specifically exploited infinite approvals — attackers wait
for users to sign once, then drain later via compromised or cloned frontends.

**RULE ERC-2 — Revoke approval after deposit** (WARNING)
| CWE-284 |
After a successful `vault.deposit()`, the frontend SHOULD call `approve(vault, 0)` to
revoke the standing allowance. A compromised vault upgrade could drain pre-approved balances.

**RULE ERC-3 — Validate spender address before `approve()`** (BLOCKER)
| CWE-20 |
Before calling `approve(spender, amount)`, assert `spender === VAULT_ADDRESS` from the
verified environment constant. Never approve a dynamically constructed address.

**RULE ERC-4 — Warn user on Permit/EIP-2612 signature requests** (WARNING)
| CWE-352 |
If the app ever uses gasless permit signatures (EIP-2612), the UI must clearly show:
spender, amount, deadline. Phishing attacks target Permit signatures because they appear
identical to "sign a message" wallet prompts but grant spend authority.
Note: Permit2 (Uniswap universal approval) is an even higher-risk target — a single
Permit2 approval grants the contract permission to spend any ERC-20 on behalf of the user.

---

## 6. Hybrid Resolution Model

CryptoDuels uses TWO resolution paths:
- **VRF (trustless)** — Coin Flip, Dice, Higher/Lower. On-chain `_fulfillRandomSeed` decides winner via `GameResolver.resolve()`. Worker only observes events.
- **Skill (operator)** — Pong, Chess. Worker calls `resolveSkillDuel(duelId, winner, replayHash)`. 10-min dispute window verifies `keccak256(replayLog) == storedHash`.

**Anti-pattern**: Using worker to resolve VRF games. If computable in Solidity, DO IT IN SOLIDITY.

> Deep dive: [references/hybrid-resolution-security.md](references/hybrid-resolution-security.md)
> Detection heuristics (VRF fairness math, collusion, self-match, disconnect, bot farming): [references/game-integrity-detection.md](references/game-integrity-detection.md)

---

## 6a. P2P Game Integrity (Anti-Cheat)

**RULE GAME-1 — Authoritative server for all game state; client sends intent, not outcome** (BLOCKER)
| CWE-602 | OWASP A01:2025 Broken Access Control |
The worker is the authority. The frontend sends "I want to join tier X" — never "I won."
Any WS message claiming a game outcome from the client MUST be rejected. Outcomes come
only from on-chain VRF events.

**RULE GAME-2 — Validate game action sequence server-side** (BLOCKER)
| CWE-841 | OWASP A01:2025 |
The worker must enforce state machine transitions:
`WAITING → MATCHED → ACTIVE → RESOLVED`
A player cannot send `RESOLVE` while in `WAITING` state. Reject out-of-sequence messages
with structured error, not silent ignore.

**RULE GAME-3 — Idempotency key on all state-mutating WS messages** (WARNING)
| CWE-362 |
Client must include a `requestId` (UUID) on any message that triggers a fund action.
The worker must deduplicate: same `requestId` → return cached result, skip re-execution.
Prevents double-match from client retry on reconnect.

**RULE GAME-4 — Replay protection: include `timestamp` in signed WS messages** (WARNING)
| CWE-294 |
For any privileged action (join duel, cancel), the SIWE-authenticated payload should include
a `timestamp`. Worker rejects messages older than 30 seconds. Prevents recorded-and-replayed
attack packets.

**RULE GAME-5 — Never expose other players' wallet addresses via WS before match** (WARNING)
| CWE-359 |
Pre-match: players should see only a masked/truncated address of their opponent, or none at all.
Full address exposure pre-match enables targeted DoS (DDoS at the opponent's IP/address).

**RULE GAME-6 — Audit all third-party dependencies in the game path** (WARNING)
| CWE-1104 | OWASP A03:2025 Software Supply Chain Failures |
Supply chain and key management failures are the dominant Q1–Q2 2026 attack vector
($501M / 145 events; social engineering = 84% of dollar losses — see references/cves-2026.md).
CertiK warns AI-assisted tooling scans new contracts at machine speed — zero-day window.
For CryptoDuels, the highest-risk third-party dependencies in the game path are:
- `@sky-mavis/tanto-widget` — wallet integration; pin exact version, monitor for updates
- `@walletconnect/ethereum-provider` — has a vulnerable `pino@7` transitive dependency;
  add `pnpm.overrides: { "pino": "^9.x" }` until WalletConnect releases a patched Apache-licensed build
- Any npm package that touches private key derivation or transaction signing
- Frontend build tools (Webpack/Turbopack) — compromised build tool = backdoored production bundle
Mitigations: `pnpm audit` in CI, exact version pinning (not `^`), SRI hashes for CDN scripts.

---

## 6d. Self-Match Prevention

**On-chain**: `require(player1 != player2)` in `createDuel` — absolute guarantee, cannot be bypassed.

**Off-chain**: Mutex per player + `inDuel` check before queue join. A player already in queue or in a duel cannot join again.

**Economic**: Fees make self-matching unprofitable. Both sides pay the fee, so the net result is always a loss:
`loss = 2 * entryAmount * feeBps / 10000` per self-match.

**Post-MVP heuristics**:
- IP-based detection: flag if same IP queues for same tier within short window
- Deposit age requirements: require deposit to be N blocks old before first duel (prevents sybil flash-deposit patterns)

## 6e. Disconnect Abuse Prevention

- Duel is **IRREVERSIBLE** once VRF request is sent (`vrfRequestId != 0`).
- **Disconnect during VRF wait**: Worker resolves normally, credits winner. Disconnected player sees result on reconnect via balance sync.
- **Disconnect during matchmaking**: Grace period (5s), then remove from queue. No penalty.
- **Anti-pattern**: Allowing cancel after VRF request — this MUST be blocked (see defi-security VRF Front-Running Prevention).

## 6f. Bot Farming Detection

| Control | Threshold | Action |
|---------|-----------|--------|
| Duel rate limit | Max 10 duels/hour per address | Reject queue join, notify player |
| Concurrent queue joins | Max 3 per IP | Block additional joins from that IP |
| Win rate anomaly | >3 sigma deviation over 50+ duels | Flag for manual review |
| Minimum deposit age | N blocks before first duel eligible | Prevents flash-deposit-play-withdraw |

Statistical detection is post-MVP. Rate limits and deposit age are implementable at launch.

---

## 7. Frontend / Next.js Specific

**RULE FE-1 — Server Actions must validate `session.playerId` before any state mutation** (BLOCKER)
| CWE-285 | OWASP A01:2025 Broken Access Control |
Every Server Action touching game or fund state must begin with session validation.
No implicit trust from the `'use client'` boundary.

**RULE FE-2 — Wallet address from `useAccount()` only — never from URL params or WS** (BLOCKER)
| CWE-20 | OWASP A01:2025 |
Address used for USDC approval, display, or fund calculation MUST come from the wallet
connection state (`useAccount().address`). A URL param claiming `?address=0x...` is
unvalidated user input. Never use it to drive fund logic.

**RULE FE-3 — No sensitive data in `localStorage` or `sessionStorage`** (BLOCKER)
| CWE-312 | OWASP A02:2025 |
Session tokens, nonces, and auth state must live in `httpOnly` cookies or in-memory state.
XSS can read `localStorage`; it cannot read `httpOnly` cookies.

**RULE FE-4 — `SameSite=Strict` (or `Lax`) + `Secure` + `httpOnly` on session cookies** (BLOCKER)
| CWE-1004 | OWASP A07:2025 |
Missing `SameSite` enables CSWSH (WS-1 complement). Missing `Secure` enables MitM.
Missing `httpOnly` enables XSS theft.

**RULE FE-5 — Rate-limit client-side submission of WS messages before sending** (WARNING)
| CWE-770 |
In addition to server-side rate limiting (WS-3), the client should debounce rapid form
submissions to avoid accidentally flooding the WS on user error (double-click, etc.).

**RULE FE-6 — Fail-safe error handling: never fail-open on fund or auth checks** (BLOCKER)
| CWE-703 | OWASP A10:2025 Mishandling of Exceptional Conditions (new 2025 entry) |
OWASP A10:2025 is entirely new and covers applications that break unsafely under unexpected
inputs, resource shortages, or timeouts. For CryptoDuels, the fail-open risk is acute:
- A try/catch that swallows auth errors and defaults to `authenticated = true` → catastrophic
- A timeout on VRF event listener that auto-resolves the duel as "winner" → fund theft
- A JSON parse error in WS message handler that crashes the worker → all in-progress duels frozen
Rules:
1. Auth checks: if the check throws, treat as UNAUTHENTICATED (fail closed)
2. VRF callbacks: if malformed, log + reject (never auto-resolve)
3. WS message handlers: wrap in try/catch, catch → structured error response, NEVER crash the process
4. Never expose stack traces or internal error details to the client

**RULE FE-7 — `proxy.ts` is for routing only; auth belongs in Layouts or Route Handlers** (WARNING)
| CVE-2025-29927 |
Next.js 16's `app/proxy.ts` replaced `middleware.ts` specifically to address CVE-2025-29927,
where middleware auth could be bypassed under Edge Runtime limitations.
Auth checks in `proxy.ts` are NOT reliable as a security boundary — they run before the
server renders and can be skipped in edge cases.
Enforce auth in: Server Components (`layout.tsx`), Route Handlers, or Server Actions — where
the full session context is available.
`proxy.ts` may CHECK for the presence of a cookie and redirect to `/login`, but MUST NOT be
the sole auth enforcement point for fund-adjacent routes.

---

## Decision Tree: Which rule applies?

```
Adding/changing WS message handler?
  WS message handler          → WS-1..4, WS-7..12
  SIWE auth                   → WS-5, WS-6, WS-11, FE-3, FE-4
  CSP / security headers      → CSP-1..10, HDR-1..6
  Next.js / React upgrade     → CSP-8, CSP-9, CSP-10, FE-7
  USDC approve / allowance    → ERC-1..4, SC-5
  On-chain game resolution    → SC-1..4, SC-6, SC-9, §6
  UUPS proxy / contract admin → SC-6..9
  Worker game state           → GAME-1..4, §6a
  New npm dep (game/fund)     → GAME-6
  Frontend wallet / funds     → FE-1..4
  Error handling boundaries   → FE-6
  proxy.ts (Next.js)          → CSP-1, CSP-7..9, FE-7
```

---

## Mapa de Contenido

| Archivo | Descripcion | Cuando leer |
|---------|-------------|-------------|
| `references/csp-implementation.md` | Ejemplo completo de proxy.ts con CSP + nonce (Next.js 16) | Al implementar proxy.ts desde cero |
| `references/ws-security-checklist.md` | Checklist exhaustivo WS para code review | En PR review de worker |
| `references/approval-attack-patterns.md` | ERC-20 multiple-withdrawal y casos reales 2024-2026 | Al auditar flujo de aprobacion USDC (TODO: create) |
| `references/hybrid-resolution-security.md` | Hybrid resolution model deep dive — VRF vs skill games, dispute window, resolveSkillDuel | Al implementar skill games o revisar resolution paths |
| `references/game-integrity-detection.md` | VRF fairness math, collusion/win-trading, self-match, disconnect, bot-farming heuristics | Al disenar matchmaking o anti-fraud detection |
| `references/cves-2026.md` | CVE catalog: Next.js, React, undici, CSWSH — full tables with affected/fixed versions + DeFi incident statistics | Al revisar versiones de dependencias o tras security release |
