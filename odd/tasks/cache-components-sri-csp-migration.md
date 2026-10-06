# Feature: cache-components-sri-csp-migration (BLOCKED — needs dedicated effort)

## Why this exists

`cacheComponents: true` (Next 16 Cache Components / PPR) cannot be enabled while
the app uses nonce-based CSP. Director chose "migrate to SRI CSP + enable PPR";
a spike on 2026-10-06 proved the migration is not viable as a config change.

## Verified findings (2026-10-06)

Official docs (https://nextjs.org/docs/app/guides/content-security-policy):
> "Partial Prerendering (PPR) is incompatible with nonce-based CSP since static
> shell scripts won't have access to the nonce."

Spike executed:
1. Set `cacheComponents: true` + `experimental.sri = { algorithm: 'sha256' }`,
   removed the `headers()` nonce read from `app/layout.tsx`.
2. `next build` succeeded; routes became `○ (Static)` and `/practica`
   `◐ (Partial Prerender)` — PPR works without the nonce read.
3. Inspected `apps/web/.next/server/app/index.html`:
   - ~20 **inline** scripts (`self.__next_f.push(...)`, `$RX(...)`,
     `requestAnimationFrame(...)`) with **no nonce and no hash**.
   - 16 `<script src=...>` tags with **no `integrity`** attribute (Turbopack SRI
     gap).
   - Our own inline scripts got `nonce=""` once the header read was removed.
4. Conclusion: a strict `script-src 'self'` would block the React flight inline
   scripts and break hydration. SRI does not cover inline scripts. Keeping a
   nonce reintroduces dynamic rendering and negates PPR.

## Options (director decision required)

| Option | Result | Risk |
|---|---|---|
| Keep nonce CSP, no Cache Components (current) | Strict CSP, dynamic render | No PPR |
| Cache Components + `script-src 'unsafe-inline'` | PPR works | Weak CSP on a fund-handling app |
| Cache Components + hash every inline script | PPR + strict CSP | Next does not emit these hashes; requires a custom post-build hashing layer; 16+ chunks also lack integrity |

## Prerequisite before enabling

- Define a CSP strategy that covers inline flight scripts without `unsafe-inline`
  (custom hash injection at build, or an upstream Next feature).
- Re-run the spike with `next build --debug-prerender` and a Playwright CSP
  smoke that asserts zero `securitypolicyviolation` events on landing + duel.
- Only then flip `cacheComponents: true` and update the three rules that now
  correctly forbid it (`next-best-practices`, `next-cache-components`,
  `vercel-react-best-practices`).

## State

- [x] Spike executed, findings recorded, config reverted to safe nonce CSP.
- [ ] Dedicated validated migration (blocked on CSP strategy decision).
