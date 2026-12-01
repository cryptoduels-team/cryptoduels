# security-hardening-app — reference material

## Security Checklist

| # | Check | Layer |
|---|-------|-------|
| 1 | `proxy.ts` generates nonce per request, CSP set on response | Frontend |
| 2 | All security headers in table above present on HTML responses | Frontend |
| 3 | `proxy.ts` `headers()` covers static routes (CSP nonce injected per-request) | Frontend |
| 4 | No `dangerouslySetInnerHTML` with user-controlled data | Frontend |
| 5 | All URL params validated before use in `href` | Frontend |
| 6 | WS upgrade handler rejects unlisted origins via `OriginValidator` | Worker |
| 7 | `maxPayload: 4 * 1024` (4 KB) set on WS server | Worker |
| 8 | Token-bucket rate limit on all message types (per connection) | Worker |
| 9 | IP connection cap: max 3 concurrent connections per IP | Worker |
| 10 | All incoming WS messages parsed through Zod schema | Worker |
| 11 | `.strip()` (not `.passthrough()`) on untrusted message schemas | Worker |
| 12 | Env vars validated at startup with `process.exit(1)` on failure | Worker |
| 13 | `OPERATOR_PRIVATE_KEY` never logged, never in error messages | Worker |
| 14 | No `helmet` dependency — worker is not an Express app | Worker |
| 15 | `pnpm audit` gate in CI pipeline | Both |
| 16 | SIWE nonce consumed on first use (no replay) | Worker |
| 17 | CSP nonce uses `crypto.randomBytes(16)` (≥128 bits) | Frontend |
| 18 | `require-trusted-types-for 'script'` in CSP (start report-only) | Frontend |
| 19 | NO COEP+COOP isolation on `/chess/*` routes (anti-WASM-thread) | Frontend |
| 20 | Vercel preview WS allow-list scoped to staging worker only | Worker |
| 21 | `next-resume` header blocked at reverse proxy/WAF (CVE-2026-27979) | Edge |
| 22 | `ws` dependency pinned to `>=8.23.0` (GHSA-37g9 memory exhaustion via auto-pong + fragment DoS + permessage-deflate) | Worker |
| 23 | Next.js pinned to `>=16.4.5` (cierra los 7 advisories de nov-2026: GHSA-mfr8-8qww-v76h + 6 medium; el repo pinnea 16.4.5) | Frontend |
| 24 | `i18n.locales` multi-value if single locale → proxy bypass risk (CVE-2026-64642) | Frontend |
| 25 | Next.js `>=16.3.0` for CVE-2025-13465 + `validateRSCRequestHeaders` default on | Frontend |

## Anti-Patterns

See `references/security-examples.md` → `anti-patterns.md` for the full table
(27 entries). Key ones:

- `origin: '*'` — allows any domain; WS hijacking
- **Using ws < 8.23.0** — memory exhaustion DoS via auto-pong flooding (GHSA-37g9) + tiny fragments (GHSA-96hv/GHSA-58qx) + permessage-deflate
- **Using next.js < 16.3.8** — missing GHSA-vcvr-r3jv-pc5j RCE in `next/og` ImageResponse + 4 HIGH from 16.2.11 (Server Actions DoS, proxy bypass, SSRF rewrites, SSRF custom server) + 6 GHSAs from 16.3.8 (SSRF Image Optimization HIGH). Also missing AVIF fix (16.3.3 disabled AVIF due to sharp/libvips RCE; 16.3.4 re-enabled).
- **Using next.js < 16.3.0** — missing CVE-2025-13465 (lodash), `validateRSCRequestHeaders` not enabled by default
- `unsafe-inline` in CSP `script-src` — nullifies XSS protection
- `middleware.ts` in Next.js 16 — deprecated, use `proxy.ts`
- `perMessageDeflate: true` on WS — CRIME attack (CVE-2026-1526/1528)
- `.passthrough()` on user input — unknown fields bypass validation
- `X-XSS-Protection: 1` — deprecated, creates new attack vectors
- `cacheComponents` + nonce CSP — incompatible
- `proxy.ts` as auth boundary — CVE-2025-29927: NOT a security boundary
- `helmet` in worker — not Express, dead weight
- `crypto.randomUUID()` for nonces — 122 bits, OWASP minimum 128
- `next-resume` header at edge — DoS vector (CVE-2026-27979), block at proxy/WAF

## Operational Defense (split-out)

The following topics live in `references/operational-defense.md` — load it
**only** when working on these specific concerns:

- **Mock Data Isolation** — `assertMockMode()` at module scope; production
  never loads `__mocks__/`, `fixtures/`, or `MOCK_`/`FAKE_` files.
- **Static Config Freezing** — `Object.freeze()` + `deepFreeze()` for game
  registry, tier config, fee tables, contract addresses.
- **Supply Chain Defense** — pin viem/wagmi/tanto-widget exact (no `^`),
  `pnpm audit --audit-level=high` in CI, Socket.dev, lockfile policy,
  `pnpm why` for transitive audits.
- **`connect-src` Whitelist** — production allow-list (worker WS, Ronin
  gateway, error tracking), dev override rules, additions checklist.
- **DDoS Defense Stack** — Cloudflare edge, per-IP rate limiting, Railway
  auto-scaling.
- **Operational Security (OpSec)** — key sharing/storage rules, hardware
  wallet for mainnet deploys, 2FA, multisig admin ops post-MVP.

## Reference Map

| Skill | When to use |
|-------|-------------|
| `chess-anti-cheat` | Why `/chess/*` MUST stay non-cross-origin-isolated (no COEP) |
| `data-validation-patterns` | Full Zod patterns, transform chains, error formatting |
| `defi-security` | Smart contract security, reentrancy, VRF edge cases |
| `error-tracking-ttp-policy` | Trusted Types policy para replay de error tracking (solo si se adopta) |
| `nextjs-rate-limiting-protection` | Next.js-specific rate limiting at the edge/proxy layer |
| `siwe-authentication` | SIWE nonce lifecycle, replay prevention |
| `vulnerability-scanner` | Automated scanning, OWASP checklist |
| `ws-protocol` | Full WS server setup, heartbeat, SIWE flow |
| `zod-4` | Zod 4 breaking changes (>=4.6.5), new validation patterns |

Full code examples: `references/security-examples.md`

---

## Verified 2026-11-17

- **ws 8.23.0** (Nov 12: security fix). **GHSA-37g9-w4hg-h9qr** — Memory exhaustion DoS via unbounded automatic pong responses. Affects `>=8.0.0 <8.23.0`. **MITIGADO en CryptoDuels (2026-11-19): pin `^8.23.0` + `maxPendingAutoPongs: 10` en `ws/server.ts`** (default de la librería: 60). [Advisory](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr), [release](https://github.com/websockets/ws/releases/tag/8.23.0)

## Verified 2026-10-06

- **Next.js 16.3.8** (Sep 30: security release). 6 GHSAs: HIGH SSRF in Image Optimization (GHSA-cjq9-62q9-8jv4), MEDIUM dynamicParams bypass (GHSA-f87g-xv8r-7p7x), MEDIUM cache poisoning SSG/ISR (GHSA-4jqv-mc3x-m676), MEDIUM Draft Mode cache leak (GHSA-mcj8-r9mp-w47p), MEDIUM cache leak nested use cache (GHSA-3w37-wq28-93x7), LOW MCP dev info disclosure (GHSA-h694-7cp9-m8p3). **ALL deployments MUST use `>=16.3.8`**. 16.3.3/16.3.4/16.3.5/16.3.6/16.3.7 already documented in SKILL.md. [source](https://github.com/vercel/next.js/releases/tag/v16.3.8)
- **ws 8.22.0** (Sep 26: features + bug fixes). Adds `protocols` subprotocol negotiation (RFC 6455 §1.9) and fixes invalid `close()` args (#2337). No security fix — `>=8.21.3` pin unchanged. [source](https://github.com/websockets/ws/releases/tag/8.22.0)
- **Zod 4.6.5** (Sep 13: patch). Latest 4.6.x patch. No advisories. `>=4.6.5` remains the minimum. [npm info](https://www.npmjs.com/package/zod?activeTab=versions)
- **ws 8.21.3** (Aug 6: bug fix). Correctly rejects permessage-deflate offers if the incoming `client_max_window_bits` parameter value is smaller than its configured `clientMaxWindowBits`. Pinned to `>=8.21.3`. 8.21.0 (May: remote memory exhaustion DoS fix), 8.21.1 (Jul: empty fragments count fix, tighter defaults). [source](https://github.com/websockets/ws/releases/tag/8.21.3), [source](https://github.com/websockets/ws/releases/tag/8.21.0), [source](https://github.com/websockets/ws/releases/tag/8.21.1)
- **Zod 4.5.4** (Aug 29: stable). Breaking: `__proto__` ALWAYS removed (full prototype pollution hardening, closes 4.4 gap), `z.iso.datetime()` requires seconds, `.min()/.max()/.length()` count Unicode code points, stricter string formats. Features: `z.compile()` (3-9x parse speedup for WS hot paths), `z.validate()` (16x faster boolean pre-gate), `.exactPartial()`, 9x memory reduction, JSON Schema __proto__ hardening in error formatting. All already documented. [source](https://github.com/colinhacks/zod/releases/tag/v4.5.0), [source](https://github.com/colinhacks/zod/releases/tag/v4.5.4)
- **CSP Level 3 deprecations confirmed** (MDN 2026): `report-uri` → `report-to`, `block-all-mixed-content` deprecated, `X-Frame-Options` superseded by `frame-ancestors`, `Feature-Policy` → `Permissions-Policy`. [MDN CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/report-uri), [MDN CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/block-all-mixed-content), [Next.js docs 16.3.4](https://nextjs.org/docs/app/guides/content-security-policy)
- **CSP Level 3 new directives confirmed** (MDN 2026): `wasm-unsafe-eval` (WebAssembly), `require-trusted-types-for 'script'` (DOM XSS injection sinks). [MDN CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/wasm-unsafe-eval), [MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/require-trusted-types-for)
- **CSP dual-headers confirmed** (Next.js 16.3.4): CSP must be set in both `requestHeaders` AND `responseHeaders` in `proxy.ts`. [source](https://nextjs.org/docs/app/guides/content-security-policy)
- **SRI experimental** (Next.js 16.3.x): Available as alternative to nonces. [source](https://nextjs.org/docs/app/guides/content-security-policy)
- **No changes**: OWASP Top 10:2025, Trusted Types (Baseline Feb 2026), PPR + nonce incompatibility (confirmed via 16.3.4 docs), CVE-2026-64641/64642/64645/64649/64644/64646/64643/64648/64647 (still valid from 16.2.11 patch), validateRSCRequestHeaders (default on in 16.3.0+).
