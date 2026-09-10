---

name: blockchain-game-security
description: >
  GGA security rules for CryptoDuels — full-stack (Next.js + WebSocket + Solidity).
  Load when: reviewing PRs with security implications, implementing auth/session logic,
  adding WS message handlers, changing CSP/headers config, touching approval flows,
  implementing commit-reveal schemes, or hardening any fund-adjacent path.
  Complements defi-security (contract-level) with web + gaming + protocol layers.
   Last updated: 2026-09-08. Full CVE catalog: references/cves-2026.md.
scope: contracts
auto_invoke:
  - "Use when relevant: GGA security rules for CryptoDuels — full-stack (Next.js + WebSocket + Solidity)"

---

# Blockchain Game Security — CryptoDuels GGA Rules

> These rules extend AGENTS.md §Security. Do NOT duplicate existing rules.
> Each rule classified: **BLOCKER** (reject PR) or **WARNING** (must justify).

---

## 1. Content Security Policy (CSP)

**RULE CSP-1 — Nonce per-request, never static** (BLOCKER)
| CWE-693 | OWASP A02:2025 |
CSP nonces MUST be generated in `app/proxy.ts` using `crypto.randomBytes(16)` on every request.
Static nonce = meaningless control. `randomUUID()` gives 122 bits — OWASP minimum is 128-bit (BLOCKER per AGENTS.md).
CryptoDuels `proxy.ts` already uses `crypto.randomBytes(16)` ✅.

**RULE CSP-2 — No `unsafe-eval` in production** (BLOCKER)
| CWE-79 |
Required in dev only (React debugger). Build pipeline must strip it via `NODE_ENV` gate.

**RULE CSP-3 — No `unsafe-inline` — use `strict-dynamic`** (WARNING)
| CWE-79 |
Correct pattern: `'nonce-{n}' 'strict-dynamic'` replaces `unsafe-inline`.

**RULE CSP-4 — CSP delivered via HTTP header, never `<meta>` tag** (BLOCKER)
| CWE-693 |
Meta tags apply only after HTML parsed — malicious inline scripts bypass the policy.

**RULE CSP-5 — `frame-ancestors 'none'` and `object-src 'none'`** (WARNING)
| CWE-1021 |
Prevents clickjacking and plugin injection.

**RULE CSP-6 — `upgrade-insecure-requests` present** (WARNING)
| CWE-319 |
Forces HTTP resources to HTTPS.

**RULE CSP-7 — PPR incompatible with nonce-based CSP** (WARNING)
Partial Prefetching (Next.js 16.3+) uses `cacheComponents` which statically renders pages — nonces are per-request and cannot be baked into static HTML. Pages using nonces MUST be dynamically rendered (bypass PPR). Static pages use `sha256` script hashes instead.

**RULE CSP-8 — Block `next-resume` header on untrusted sources** (BLOCKER)
| CVE-2026-27979 | Next.js 16.0.1–16.1.6 |
`next-resume: 1` header + oversized POST → unbounded memory (DoS).
Fix: Next.js >= **16.2.9**. Mitigation: block `next-resume` at reverse proxy/WAF level.

**RULE CSP-9 — Enforce payload size limits on RSC Flight requests** (BLOCKER)
| CVE-2026-23864 (CVSS 7.5) + CVE-2025-55182 (RCE) + CVE-2026-23870 |
RSC Flight protocol vulnerable to memory exhaustion (DoS) and insecure deserialization (RCE).
Fix: React >= **19.2.6**, Next.js >= **16.2.9**. WAF: limit POST body on `/_rsc` to 1MB.

**RULE CSP-10 — Block crafted WebSocket upgrade SSRF on self-hosted** (BLOCKER)
| CVE-2026-44578 (CVSS 8.6) | Next.js < 16.2.5 self-hosted |
Crafted `Upgrade: websocket` proxies to any host:80. Vercel-hosted: NOT affected.
Fix: Next.js >= **16.2.9**. WAF: reject `Upgrade: websocket` on frontend port.

**RULE CSP-11 — Turbopack + middleware.ts bypass (CVE-2026-45109)** (BLOCKER)
| CVE-2026-45109 (CVSS 7.5) | Next.js 15.2.0–15.5.17 / 16.0.0–16.2.5 |
Fix for CVE-2026-44575 incomplete on Turbopack. Fix: Next.js >= **16.2.6**.
Auth MUST NOT rely solely on middleware/proxy. CryptoDuels on Vercel = auto-patched.

**RULE CSP-12 — CSP nonce XSS via cache poisoning (CVE-2026-44581)** (WARNING)
| CVE-2026-44581 (CVSS 4.7) | Next.js >= 13.4.0 < 15.5.16 / >= 16.0.0 < 16.2.5 |
Malformed nonce values from request headers reflected into HTML, poisoning cached responses.
Fix: Next.js >= **16.2.5**. Mitigation: strip inbound `Content-Security-Policy` headers from untrusted traffic.

**RULE CSP-13 — beforeInteractive XSS (CVE-2026-44580)** (WARNING)
| CVE-2026-44580 (CVSS 6.1) | Next.js >= 13.0.0 < 15.5.16 / >= 16.0.0 < 16.2.5 |
Serialized `beforeInteractive` script content not HTML-escaped, allowing XSS.
Fix: Next.js >= **16.2.5**. Never pass untrusted data into beforeInteractive scripts.

**RULE CSP-14 — Server Actions DoS via crafted requests (CVE-2026-64641)** (BLOCKER)
| CVE-2026-64641 (HIGH) | Next.js 16.2.0–16.2.10 |
Crafted Server Action requests cause CPU exhaustion (DoS).
Fix: Next.js >= **16.2.11**. CryptoDuels: already on 16.2.11 ✅.

**RULE CSP-15 — Middleware/Proxy bypass via i18n locale (CVE-2026-64642)** (BLOCKER)
| CVE-2026-64642 (HIGH) | Next.js 16.2.0–16.2.10 + Turbopack + single locale i18n |
When `i18n.locales` has a single locale value, middleware/proxy auth checks can be bypassed.
Fix: Next.js >= **16.2.11**. CryptoDuels: uses `proxy.ts` — verify no single-locale i18n config that could bypass auth. Source: https://github.com/vercel/next.js/security/advisories/GHSA-6gpp-xcg3-4w24

**RULE CSP-16 — SSRF via rewrites()/redirects() (CVE-2026-64645)** (BLOCKER)
| CVE-2026-64645 (HIGH) | Next.js 16.2.0–16.2.10 |
Attacker-controlled destination hostname in `rewrites()`/`redirects()` config enables SSRF.
Fix: Next.js >= **16.2.11**. Mitigation: validate all rewrite/redirect destinations against allow-list. Source: https://github.com/vercel/next.js/security/advisories/GHSA-p9j2-gv94-2wf4

**RULE CSP-17 — SSRF in Server Actions on custom servers (CVE-2026-64649)** (BLOCKER)
| CVE-2026-64649 (HIGH) | Next.js 16.2.0–16.2.10 (custom server) |
Server Actions on custom Next.js servers vulnerable to SSRF via crafted requests.
Fix: Next.js >= **16.2.11**. CryptoDuels: Vercel-hosted (not custom server) = NOT affected. Source: https://github.com/vercel/next.js/security/advisories/GHSA-89xv-2m56-2m9x

**RULE CSP-18 — Cache confusion: response body + body requests (CVE-2026-64648)** (MEDIUM)
| CVE-2026-64648 (MEDIUM) | Next.js 16.2.0–16.2.10 |
Cache confusion of response bodies for requests with body — response from one request served for another.
Fix: Next.js >= **16.2.11**. Source: https://github.com/vercel/next.js/security/advisories/GHSA-68g3-v927-f742

**RULE CSP-19 — Cache confusion: invalid UTF-8 in body (CVE-2026-64647)** (MEDIUM)
| CVE-2026-64647 (MEDIUM) | Next.js 16.2.0–16.2.10 |
Cache confusion triggered by invalid UTF-8 byte sequences in request body.
Fix: Next.js >= **16.2.11**. Source: https://github.com/vercel/next.js/security/advisories/GHSA-4633-3j49-mh5q

> Full proxy.ts implementation: [references/csp-implementation.md](references/csp-implementation.md)

---

## 2. HTTP Security Headers

**RULE HDR-1 — HSTS** (BLOCKER)
`Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`

**RULE HDR-2 — `X-Content-Type-Options: nosniff`** (WARNING)
Prevents MIME-type sniffing. Present on all responses.

**RULE HDR-3 — `Referrer-Policy: strict-origin-when-cross-origin`** (WARNING)
Prevents leaking wallet addresses in URLs to third parties.

**RULE HDR-4 — `Permissions-Policy`** (WARNING)
Minimum: `camera=(), microphone=(), payment=(), geolocation=()`.

**RULE HDR-5 — Cross-Origin isolation triplet** (WARNING)
COOP: `same-origin`, CORP: `same-origin`, COEP: `require-corp`. Set in `proxy.ts`.

**RULE HDR-6 — `X-Frame-Options: DENY`** (WARNING)
Belt-and-suspenders with CSP `frame-ancestors`.

---

## 3. WebSocket Security (Node.js `ws`)

**RULE WS-1 — Validate `Origin` on upgrade** (BLOCKER)
| CWE-346 | OWASP CSWSH | CVE-2026-32302 |
Compare `origin` against explicit allow-list from env. Default-deny.

**RULE WS-2 — Set `maxPayload: 64 * 1024`** (BLOCKER)
| CWE-400 | Prevents memory exhaustion from malformed messages.

**RULE WS-3 — Rate-limit per `(playerId, messageType)`** (BLOCKER)
| CWE-770 | Baseline: 100 msg/min. Match-join: ≤5/min. Close with code 1008.

**RULE WS-4 — SIWE tokens MUST include `expirationTime`** (BLOCKER)
| CWE-613 | Reject connections where `expirationTime < Date.now()`.

**RULE WS-5 — SIWE nonce: server-generated, session-bound, invalidated on logout** (BLOCKER)
| CWE-384 | Three requirements: (1) `siwe.generateNonce()`, (2) stored server-side, (3) invalidated after verify + logout.

**RULE WS-6 — Validate SIWE `domain`, `uri`, `chainId`** (BLOCKER)
| CWE-346 | Assert domain matches, chainId is 2020/202601, uri matches origin.

**RULE WS-7 — Log connection/auth events; NEVER log message contents** (WARNING)
| CWE-532 | Log `{action, playerId, ip, origin, timestamp}`. Never log payloads, signatures, tokens.

**RULE WS-8 — `perMessageDeflate: false` in production** (BLOCKER)
| CVE-2026-1526/1528/22036 | Decompression bomb, frame overflow, fetch decompression chain.

**RULE WS-9 — NEVER pass auth tokens in query string** (BLOCKER)
| CWE-598 | URLs logged in proxy/access logs. Use first WS message or httpOnly cookie.

**RULE WS-10 — Per-IP connection limits** (WARNING)
| CWE-770 | >20 concurrent → block or CAPTCHA.

**RULE WS-11 — Periodic session re-validation** (WARNING)
Re-validate SIWE every 30 min. Close expired/revoked connections.

**RULE WS-12 — Reverse proxy Origin check** (WARNING)
| CVE-2026-32302 | Belt-and-suspenders: proxy rejects non-whitelisted origins before reaching worker.

**RULE WS-13 — ws maxBufferedChunks + maxFragments (CVE-2026-memory-exhaustion)** (BLOCKER)
| ws 8.21.0+ | Remote memory exhaustion DoS by high volume of tiny fragments/data chunks.
New options: `maxBufferedChunks`, `maxFragments` introduced in 8.21.0. Default values reduced in 8.21.1.
8.21.1 introduced a regression where empty fragments counted toward the limit but the fragment counter
sometimes failed to reset (fixed in 8.21.2 test fix; backported to 7.x/6.x/5.x as 7.5.13/6.2.6/5.2.7).
CryptoDuels: already sets `maxPayload: 4*1024`. If not setting `maxBufferedChunks`/`maxFragments` explicitly,
ensure they are set to prevent fragment-flood DoS. Latest safe version: **ws 8.21.3**.
Source: https://github.com/websockets/ws/releases

**RULE WS-14 — Validate permessage-deflate client_max_window_bits (ws 8.21.3+)** (BLOCKER)
| CVE-2026-memory-exhaustion variant | ws 8.21.3+ correctly rejects permessage-deflate offers where
`client_max_window_bits` < configured `clientMaxWindowBits`. Prior to 8.21.3, invalid offers were silently
accepted, allowing attacker-controlled decompression state. When `perMessageDeflate` is needed, always set
both `clientMaxWindowBits` and verify the WebSocket library version >= 8.21.3.
CryptoDuels: WS-8 disables perMessageDeflate entirely — this rule is defense-in-depth for any future
configuration change. Latest safe version: **ws 8.21.3**.
Source: https://github.com/websockets/ws/commit/e97a20e

> Full checklist: [references/ws-security-checklist.md](references/ws-security-checklist.md)

---

## 4. Smart Contract / On-Chain Security

**RULE SC-1 — NEVER use `block.timestamp` or `block.number` for randomness** (BLOCKER)
| CWE-338 | Use Ronin VRF. `block.number` for timing windows is acceptable.

**RULE SC-2 — Commit-reveal: lock commitment BEFORE requesting VRF** (BLOCKER)
| CWE-362 | Player must choose before seeing VRF result.

**RULE SC-3 — Commit-reveal: verify hash, mark revealed atomically** (BLOCKER)
| CWE-294 | Missing `revealed` flag → replay attack.

**RULE SC-4 — No front-running window on critical state transitions** (BLOCKER)
| CWE-362 | SWC-114. Commit-reveal eliminates front-running. VRF result atomic.

**RULE SC-5 — Use `forceApprove` pattern for ERC-20 allowance changes** (BLOCKER)
| CWE-362 | SWC-114 | OWASP A01:2025 |
NEVER `approve(spender, newAmount)` when existing allowance ≠ 0.
OZ v5 removed `safeIncreaseAllowance`/`safeDecreaseAllowance` — use `forceApprove()` instead.
Real losses: SocketDotTech $3.3M, ConcentricFi $1.72M.

**RULE SC-6 — Enforce access control on all admin/fund functions** (BLOCKER)
| CWE-284 | OWASP SC01:2026 |
Access control failures: #1 cause, $905.4M in 122 incidents in 2025 alone.
Use `AccessControl` (RBAC) or `Ownable2Step`. Verify `_disableInitializers()` in constructor.

**RULE SC-7 — Guard against gas griefing and unbounded loops** (WARNING)
| CWE-400 | Never iterate unbounded arrays. Use `.call{value:...}` not `.transfer()`.

**RULE SC-8 — UUPS upgrade governance: two-step ownership + timelock** (BLOCKER)
| CWE-284 | OWASP SC01:2026 + SC10:2026 |
`Ownable2Step` + `_authorizeUpgrade` checks `onlyOwner` + timelock (24h mainnet).
Real-world: Gala Games $216M, Klever $486M, Flooring Protocol — all insufficient invariant checks.

**RULE SC-9 — Validate business logic invariants** (BLOCKER)
| OWASP SC02:2026 | Business logic = #2 attack surface in 2026.
1. `sum(balances) + sum(escrows) == USDC.balanceOf(vault)`
2. `inDuel[player] == true` iff player has ACTIVE duel
3. `fee = (2 * entryAmount * feeBps) / 10000`
4. No player with two simultaneous active duels
   Test with Foundry v1.8+ stateful fuzz tests (transient storage inspection cheatcode available).
   Use multi-toolchain: Slither 0.11.6 + Aderyn 0.6.8+ (minimum 2 scanners per OWASP SC08:2026).
   Slither 0.11.6 adds `--fail-high` flag, `--exclude-location`, `msg-value-in-nonpayable` detector.
   Performance: 17-27% faster than 0.11.5. Use `--fail-high` in CI to block deploys on findings.
   Source: https://github.com/crytic/slither/releases/tag/0.11.6

   Aderyn 0.6.8+ (Jan 2026): License changed to GPL v3 — verify compliance with project licensing.
   Added MCP support: grep API via MCP (stateless), stdio transport, semantic ordering detector,
   structured JSON responses. Now uses Rust 2024 edition and justfile (replaced Makefile).
   No new security detectors added since 0.6.7 — current focus on refactor/internal cleanup.
   Source: https://github.com/Cyfrin/aderyn/pull/998, https://github.com/Cyfrin/aderyn/pull/1012,
   https://github.com/Cyfrin/aderyn/pull/1000, https://github.com/Cyfrin/aderyn/pull/1029,
   https://github.com/Cyfrin/aderyn/pull/1008, https://github.com/Cyfrin/aderyn/pull/1004,
https://github.com/Cyfrin/aderyn/pull/1055

**RULE SC-10 — OpenZeppelin v5.7.0 (Jul 2026) breaking changes** (BLOCKER)
| OZ v5.7.0 | Breaking changes affect UUPS proxy, EIP712, and chainlink integrations.
1. **EIP712 ShortString constraint**: `name`/`version` MUST be ShortString (≤31 bytes). No storage fallback.
   If vault uses EIP712 for domain separation, verify name fits ≤31 bytes.
2. **ERC1967Proxy init mandatory**: `initialize()` MUST be called in constructor for ERC1967Proxy.
   CryptoDuels uses UUPS (TransparentProxy + OZ v5 ROTO) — NOT affected directly, but verify proxy pattern.
3. **`at()` → `pos()` deprecation**: Checkpoints, DoubleEndedQueue, EnumerableMap, EnumerableSet — `.at()` deprecated, use `.pos()`.
   Impact: if CryptoDuels contracts use any of these data structures, update calls.
4. **Security fixes**: InteroperableAddress overflow fix (#6372), SignatureChecker zero-padding (#6646),
   Governor strict state enforcement (#6386). AccessManager: `setAuthority` treated differently in `canCall` (#6388).
5. **New features** (not breaking, but relevant): RateLimiter (token bucket + sliding window counter),
   SimulateCall (non-mutating call simulation utilities), Create3/ERC1967Clones, Paymaster, GovernorPreventLateQuorum.
   Source: https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631,
   https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5906,
   https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6494,
   https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6372,
   https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6646,
   https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6386,
   https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6490,
   https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6290,
   https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6402,
   https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6405,
   https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6576,
   https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6644

---

## 5. ERC-20 / USDC Approval Security

**RULE ERC-1 — Never prompt unlimited approval** (BLOCKER)
| CWE-284 | UI MUST show exact USDC amount ("Aprobar 10.00 USDC"). "∞" = BLOCKER.

**RULE ERC-2 — Revoke approval after deposit** (WARNING)
After `vault.deposit()`, call `approve(vault, 0)`.

**RULE ERC-3 — Validate spender address before `approve()`** (BLOCKER)
| CWE-20 | Assert `spender === VAULT_ADDRESS` from env constant.

**RULE ERC-4 — Warn on Permit/EIP-2612 signature requests** (WARNING)
Show spender, amount, deadline. Permit2 is higher-risk — single approval for all ERC-20.

---

## 5a. Node.js / Runtime Security

**RULE RUN-1 — Validate env vars at startup via Zod schema** (BLOCKER)
| CWE-20 | `process.env` validated at boot, `process.exit(1)` on failure. Never log values.

**RULE RUN-2 — Trusted Types for XSS prevention** (WARNING)
Next.js 16 implements `TrustedTypes` browser API. Use `__unsafeCreateTrustedScriptURL` for
external URLs. Prevents DOM-based XSS in client-side code.

**RULE RUN-3 — Server Action forwarding loop fix** (WARNING)
| Next.js 16.2.7 | Server Actions forwarding loop when middleware rewrites POSTs. Fix: Next.js >= **16.2.9**.
Verify lockfile after dependency audit.

**RULE RUN-4 — FormData entry handling (v16.2.7)** (WARNING)
Critical bug: FormData entries dropped during server action processing. Fix: Next.js >= **16.2.9**.

**RULE RUN-5 — Next.js Security Release Program (July 2026+)** (BLOCKER)
| nextjs.org/blog | Next.js announced formal monthly security releases (first: July 21, 2026).
Next.js 16.3.x is the current target — track monthly security releases at nextjs.org/blog.
The security release cadence replaces ad-hoc patches. CryptoDuels target: latest minor+patch in
security-patched range. Verify lockfile on each monthly release date.
July 2026 batch: Server Actions DoS (CVE-2026-64641), middleware/i18n bypass (CVE-2026-64642),
SSRF rewrites/redirects (CVE-2026-64645), SSRF custom server (CVE-2026-64649),
cache confusion (CVE-2026-64647/64648).
Aug 2026: 16.3.3 disabled AVIF Image Optimization due to RCE in sharp/libvips. 16.3.4 (Aug 31)
re-enabled AVIF with the fix. CryptoDuels: on ^16.3.4 ✅. Verify lockfile resolves >= 16.3.4.
Source: https://nextjs.org/blog/next-security-release-program, https://github.com/vercel/next.js/releases/tag/v16.3.4

**RULE RUN-6 — Zod `.merge()` breaking change (v4.4.0)** (WARNING)
Zod 4.4.0+: `.merge()` throws when receiver schema has refinements. Prefer `.extend()` for schema composition.
CWE-754 (improper handling of undefined/nullable). Source: https://github.com/colinhacks/zod/pull/5856

**RULE RUN-7 — Zod CUID v2 deprecation** (WARNING)
Zod 4.4.x+: `z.cuid()` generates CUID v1 which is deprecated (collision risk). Use `z.cuid2()` for CUID v2.
Source: https://github.com/colinhacks/zod/pull/5880

**RULE RUN-13 — Zod 4.5.0 breaking changes (Aug 2026)** (BLOCKER)
| Zod 4.5.0 | CWE-754 | Multiple hardening breakings affect CryptoDuels schemas:
1. **`__proto__` ALWAYS removed** in `z.object()` / `z.record()` parsers — prototype pollution hardened at parse time. Also hardened in JSON Schema conversion (`formatError`/`treeifyError` with own-property writes). No action needed if already using Zod for env validation (RUN-1), but verify no code reads `__proto__` from parsed output.
2. **`z.iso.datetime()` requires seconds** — formats without seconds (e.g. `2020-01-01T06:15Z`) are now rejected. If any WS message or on-chain timestamp schema uses `z.iso.datetime()`, ensure timestamps include seconds.
3. **`.min()/.max()/.length()` count Unicode code points** — not UTF-16 code units. Player names with astral characters (emoji, CJK Extension B) now counted correctly. Impacts: name length validation, WS message size guards.
4. **Stricter string formats** — `z.ipv6()`, `z.ulid()` (first char restricted to 0-7), `z.httpUrl()` (RFC 1035), `z.emoji()` (no backtracking explosion). If any schema uses these, verify inputs still pass.
CryptoDuels impact: Schema declarations in `packages/shared/` and `apps/worker/src/` env validation. Run full test suite after Zod upgrade to 4.5.x.
Source: https://github.com/colinhacks/zod/releases/tag/v4.5.0

**RULE RUN-14 — Zod 4.5.0 performance features for WS hot paths** (WARNING)
| Zod 4.5.0 | Relevant for high-throughput WS message validation:
1. **`z.compile()`** — pre-compiles schemas, 3-9x faster than `.parse()`. Use for WS message schemas validated on every inbound message (matchmaking, duel actions). Compile once at module load.
2. **`z.validate()`** — fast-path boolean (true/false), up to 16x faster than `.safeParse()` on invalid data. Use as pre-gate before expensive parse: `if (!schema.validate(msg)) return reject;`.
3. **`.exactPartial()`** — rejects `undefined` in explicitly declared optional fields. Use when WS messages have optional fields that must be present if the key exists.
4. **9x memory footprint reduction per schema** — relevant when loading many schemas at worker startup.
CryptoDuels: Apply `z.compile()` to the WS message discriminated union schemas in `packages/shared/`. Apply `z.validate()` as pre-gate in worker message handlers before full parse.
Source: https://github.com/colinhacks/zod/releases/tag/v4.5.0

**RULE RUN-8 — npm v12 install scripts OFF by default** (WARNING)
npm v12: `postinstall`/`preinstall` hooks blocked by default unless explicitly allowed via `--allow-scripts`.
CryptoDuels uses pnpm exclusively (workspaces, exact pinning), so npm behavior is indirect:
when generating lockfiles for multi-package tooling that calls npm, ensure `--allow-scripts` is set.
Supply chain hygiene: prefer `--production` install for deployment (no devDeps).
npm v12 also deprecates 2FA-bypass GATs (step 1: Aug 2026, step 2: Jan 2027) — migrate automated
publishing to OIDC trusted publishing instead of 2FA-bypass tokens.
Socket research (Aug 2026): behavioral analysis > provenance attestation (provenance now stolen, Wave 4).
Source: https://socket.dev/blog/npm-12

**RULE RUN-9 — Foundry v1.8.0+ / nightly (Aug 2026) cheatcodes** (WARNING)
Foundry v1.8.0+ adds: `transient_storage` inspection cheatcode, `test_json` file output,
`CREATE2(init_code).hash`, storage hook cheatcodes (`storage_write`), locked build mode,
JSON comment support, artifact remappings.
Use `transient_storage` to test VRF callback transient state. `--lock-build` prevents concurrent forge processes.
Nightly (Aug 2026) adds: `secp256k1 EC arithmetic` cheatcode — useful for signature verification tests;
`expectDelegateCall` cheatcode — essential for testing UUPS proxy delegation; `show fork block on failures`
— debug info from forge. Use `--lock-build` mode to prevent concurrent forge processes in CI.
Source: https://github.com/foundry-rs/foundry/releases, https://github.com/foundry-rs/foundry/pull/16160,
https://github.com/foundry-rs/foundry/pull/16192, https://github.com/foundry-rs/foundry/pull/16179,
https://github.com/foundry-rs/foundry/pull/16048

**RULE RUN-10 — Medusa 1.5.1 (Mar 2026) fuzzing enhancements** (WARNING)
| Medusa 1.5.1 | Complements Foundry fuzzing for stateful invariant testing.
1. **assert* cheatcodes supported**: `assertEq`, `assertLt`, `assertGt`, etc. — use in fuzz tests.
2. **Branch coverage-guided fuzzing** (v1.2.0+): significantly improves coverage over random fuzzing.
3. **Parallel corpus replay**: speed up test execution by replaying discovered corpus in parallel.
4. **External library support**: fuzz tests can call external deployed libraries.
   CryptoDuels: use Medusa for stateful invariant tests on Vault accounting (SC-9 invariants).
   Foundry for unit tests + property tests; Medusa for coverage-guided invariant fuzzing.
   Source: https://github.com/crytic/medusa/pull/806, https://github.com/crytic/medusa/pull/585,
   https://github.com/crytic/medusa/pull/696, https://github.com/crytic/medusa/pull/630

**RULE RUN-11 — Foundry nightly: `cast events` command** (WARNING)
`cast events` allows listening to on-chain events directly from CLI — useful for debugging event
emission and verifying VRF callbacks, deposit/withdraw events during test development.
Source: https://github.com/foundry-rs/foundry/pull/16238

**RULE RUN-12 — Foundry nightly: `forge generate` removed** (WARNING)
`forge generate` was deprecated and removed. Use `forge script` or manual contract generation instead.
Source: https://github.com/foundry-rs/foundry/pull/16242

---

## 6. Hybrid Resolution Model

Two resolution paths:
- **VRF (trustless)** — Coin Flip, Dice, Higher/Lower. On-chain `_fulfillRandomSeed` decides.
- **Skill (operator)** — Pong, Chess. Worker calls `resolveSkillDuel()`. 10-min dispute window.

**Anti-pattern**: Using worker to resolve VRF games. If computable in Solidity, DO IT IN SOLIDITY.

> Deep dive: [references/hybrid-resolution-security.md](references/hybrid-resolution-security.md)
> Detection heuristics: [references/game-integrity-detection.md](references/game-integrity-detection.md)

---

## 6a. P2P Game Integrity (Anti-Cheat)

**RULE GAME-1 — Authoritative server** (BLOCKER)
Worker is authority. Client sends "I want to join tier X" — never "I won."

**RULE GAME-2 — Validate action sequence** (BLOCKER)
`WAITING → MATCHED → ACTIVE → RESOLVED`. Reject out-of-sequence with structured error.

**RULE GAME-3 — Idempotency key on state-mutating WS messages** (WARNING)
`requestId` (UUID) on fund actions. Same `requestId` → return cached result.

**RULE GAME-4 — Replay protection: `timestamp` in signed WS messages** (WARNING)
Reject messages older than 30 seconds.

**RULE GAME-5 — Never expose opponent addresses pre-match** (WARNING)
| CWE-359 | Masked/truncated address only.

**RULE GAME-6 — Audit third-party dependencies** (BLOCKER)
| CWE-1104 | OWASP A03:2025 | Supply chain = dominant 2026 vector ($501M+ / 145+ events).
Highest-risk deps: `@sky-mavis/tango-widget`, `@walletconnect/ethereum-provider` (vulnerable `pino@7`),
build tools, LLM agent supply chain. Aug 2026 threats: "Suno" malware (npm package masquerading as dev tool,
data exfil), "Slopsquatting of LLMs" (53 targets across 5 frontier LLMs), AI Agent social engineering
of open source maintainers (UK Cyber Test), "PolinRider" campaign (North Korea linked, expanding across
npm/PyPI), "GlassWASM" WebAssembly malware in trojanized Open VSX extensions.
Supply chain vectors evolved: provenance attestation now stolen (Wave 4: "Mini Shai-Hulud"),
behavioral analysis > provenance (Socket behavioral analysis = only valid defense).
Cross-chain MEV (Symbiosis, Aug-Oct 2025) — source-chain event leakage enabled sandwich attacks, $5.27M extracted.
Mitigations: pnpm audit in CI, exact version pinning, SRI hashes, lockfile integrity checks,
`--production` installs for deployment (no devDeps), behavioral analysis on deps not just signatures.
Source: https://scs.owasp.org/sctop10/, https://socket.dev/blog/npm-12, https://socket.dev/blog/glasswasm-malware-open-vsx-extensions, https://openssf.org/blog/2026/06/10/mini-shai-hulud-where-slas-boundaries-fall/

---

## 6d. Self-Match Prevention

On-chain: `require(player1 != player2)`. Off-chain: mutex + `inDuel` check.
Economic: fees make self-matching unprofitable. Post-MVP: IP detection, deposit age.

## 6e. Disconnect Abuse

Duel IRREVERSIBLE once VRF requested. Disconnect during VRF wait: resolve normally.
Disconnect during matchmaking: 5s grace period. Anti-pattern: cancel after VRF request.

## 6f. Bot Farming Detection

| Control | Threshold | Action |
|---------|-----------|--------|
| Duel rate limit | Max 10 duels/hour per address | Reject queue join |
| Concurrent queue joins | Max 3 per IP | Block additional |
| Win rate anomaly | >3 sigma over 50+ duels | Flag for review |
| Minimum deposit age | N blocks before first duel | Prevent flash-deposit |

---

## 7. Frontend / Next.js Specific

**RULE FE-1 — Server Actions validate `session.playerId`** (BLOCKER)
| CWE-285 | Every Server Action touching game/fund state begins with session validation.

**RULE FE-2 — Wallet address from `useAccount()` only** (BLOCKER)
| CWE-20 | Never from URL params or WS messages.

**RULE FE-3 — No sensitive data in `localStorage`/`sessionStorage`** (BLOCKER)
| CWE-312 | Tokens, nonces in `httpOnly` cookies or in-memory only.

**RULE FE-4 — Session cookie flags: `SameSite=Strict` + `Secure` + `httpOnly`** (BLOCKER)
| CWE-1004 | Missing any flag = CSWSH / MitM / XSS theft.

**RULE FE-5 — Rate-limit client-side WS submissions** (WARNING)
Debounce rapid form submissions to avoid accidental WS flooding.

**RULE FE-6 — Fail-safe error handling: never fail-open** (BLOCKER)
| CWE-703 | OWASP A10:2025 | Auth checks: throw → UNAUTHENTICATED. VRF: log + reject.
WS handlers: try/catch, structured error. Never expose stack traces.

**RULE FE-7 — `proxy.ts` for routing only; auth in Layouts/Route Handlers** (WARNING)
| CVE-2025-29927 | `proxy.ts` may redirect to `/login` but MUST NOT be sole auth enforcement.

---

## 8. MCP Protocol Security

MCP (Model Context Protocol) is used in CryptoDuels via Aderyn MCP and Serena MCP for static analysis tooling.

**RULE MCP-1 — Stateless MCP: no `initialize` handshake (schema 2026-07-28)** (BLOCKER)
| SEP-2575 | MCP protocol migrated to stateless. `initialize` RPC, `ping`, `logging/setLevel`, `resources/subscribe`
all removed. Use `server/discover` RPC instead. Any MCP client must implement the stateless protocol.
Source: https://github.com/modelcontextprotocol/specification/blob/main/seps/2575-stateless-mcp.md

**RULE MCP-2 — Client Security Requirements** (BLOCKER)
| SEP-1024 | MCP clients MUST implement: State Handle Hijacking prevention (validate handle ownership),
OAuth URL Validation (reject crafted redirect URIs), SSRF Prevention (validate server URLs, block internal IPs).
Any custom MCP integration in CryptoDuels tooling must enforce these.
Source: https://modelcontextprotocol.io/docs/concepts/security#client-security-requirements

**RULE MCP-3 — Spec Feature Lifecycle & Deprecation Policy** (WARNING)
| SEP-2596 | MCP spec features have a defined lifecycle and deprecation policy.
Before adopting new MCP features, verify they are not in a deprecated or sunset state.
Source: https://modelcontextprotocol.io/docs/concepts/spec-feature-lifecycle

---

## 8a. OWASP GenAI LLM Top 10:2026

The OWASP Top 10 for LLMs was migrated to the OWASP GenAI Security Project (2026):
https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/

Relevant vectors for CryptoDuels (AI/agent tooling):
1. **Prompt Injection** — Aderyn/Serena MCP input vectors. Validate agent prompts.
2. **Training Data Poisoning** — N/A for runtime, but relevant for ML-based anti-cheat (GAME-6).
3. **Model DoS** — Resource exhaustion via long prompts to analysis tools.
4. **Supply Chain** — MCP server dependencies, Aderyn/Serena Rust deps (GAME-6).
5. **Sensitive Info Disclosure** — MCP log output containing contract secrets, RPC keys.
6. **Insecure Plugin Design** — MCP server plugin validation boundaries.
7. **Excessive Agency** — AI agents with excessive permissions (operator wallet). GAME-6.
8. **Overreliance** — Trusting static analysis results without manual review. SC-9.
9. **Model Theft** — N/A currently.
10. **Insecure Output Handling** — MCP response parsing validation.

Sources: https://genai.owasp.org/, https://owasp.ai/

---

## OWASP SC Top 10:2026 Alignment

CryptoDuels rules map to OWASP SC Top 10:2026 (Feb 2026):

| OWASP SC01 (AI Security) | OWASP SC04 (Off-chain) | OWASP SC06 (Smart Contract) | OWASP SC08 (Supply Chain) |
| MCP-1..3, GAME-6 LLM supply chain | GAME-6 supply chain | SC-1..10 | GAME-6 (full stack) |
| OWASP GenAI LLM vectors | WS-1 origin, SC-3 replay | SC-5 forceApprove | N/A (covered by GAME-6) |
| | | SC-6, SC-8 UUPS access control | RUN-8 npm v12 |
| | | SC-9 invariants | OWASP Top 10:2025 A03 Supply Chain |

Alternate Top 15 additional vectors: Multi-sig hijacking, phishing, exchange breaches.
Mitigation: multi-sig on admin functions (SC-8), operator monitoring (GAME-6), deposit age limits (6f).

Sources: https://scs.owasp.org/sctop10/, https://owasp.org/www-project-top-10/

---

## SBOM & SLSA Compliance (EU CRA 2026)

- **SBOM**: CycloneDX 1.7 (Ecma ECMA-424) / SPDX 3.0. EU CRA: 24h incident reporting by Sep 2026,
  machine-readable SBOM by Dec 2027. Living SBOM with continuous correlation to threat intel.
- **SLSA v1.2 Approved**: Build Track + Source Track separated. Use `slsa framework integrity` for supply chain evidence.
- **Unified workflow**: VEX as contextual input to SBOM. Signed Declaration of Conformity for EU compliance.
- **Source**: https://slsa.dev/spec/v1.2/, https://www.cisa.gov/uscert/ai-sbom-guidance,
  https://cyclonedx.org/capabilities/sbom/, https://socket.dev/blog/spdx-3.0-and-ai-bom

---

## Decision Tree

```
WS message handler          → WS-1..4, WS-7..14
SIWE auth                   → WS-5, WS-6, WS-11, FE-3, FE-4
CSP / security headers      → CSP-1..19, HDR-1..6
Next.js / React upgrade     → CSP-8..19, FE-7, RUN-5, RUN-8
USDC approve / allowance    → ERC-1..4, SC-5
On-chain game resolution    → SC-1..4, SC-6, SC-9, §6
UUPS proxy / contract admin → SC-6..10
Slither static analysis     → SC-9, RUN-9 (multi-scanner required)
Medusa fuzz testing         → RUN-10, SC-9
Worker game state           → GAME-1..4, §6a
New npm dep (game/fund)     → GAME-6
Frontend wallet / funds     → FE-1..4
Error handling boundaries   → FE-6
proxy.ts (Next.js)          → CSP-1, CSP-7..19, FE-7
Zod schema composition      → RUN-6, RUN-7, RUN-13, RUN-14
Next.js security release    → RUN-5
ws security update          → WS-13, WS-14
Zod 4.5 upgrade             → RUN-13 (breaking), RUN-14 (perf)
Foundry transient state     → RUN-9, SC-9
Foundry nightly features    → RUN-9..12, SC-9
MCP security integration    → MCP-1..3, GAME-6
OWASP GenAI vectors         → MCP-1..3, GAME-6, SC-9
Cross-chain MEV vector      → GAME-6 (supply chain lateral movement)
OZ v5.7.0 upgrade           → SC-10
```

---

## Mapa de Contenido

| Archivo | Descripcion | Cuando leer |
|---------|-------------|-------------|
| `references/csp-implementation.md` | proxy.ts con CSP + nonce | Al implementar proxy.ts |
| `references/ws-security-checklist.md` | Checklist WS para code review | En PR review de worker |
| `references/hybrid-resolution-security.md` | VRF vs skill games, dispute | Al implementar skill games |
| `references/game-integrity-detection.md` | VRF fairness, collusion, bots | Al disenar matchmaking |
| `references/cves-2026.md` | CVE catalog + DeFi incidents | Al revisar dependencias |
| `references/rules.yaml` | Reglas verificables (verify-skills) | En CI/CD verification |

(End of file - total 425 lines)