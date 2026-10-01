# Feature: landing-wallet-ssr-fix

Production HTTP 500 on `/` (cryptoduels.vercel.app).

## Root cause

Commit `1118a0a0` moved `WalletShell`/`WsShell` out of the root layout into the
`(app)` and `(matchmaking)` route groups (SEO goal: `no-web3-providers-on-landing`).
The landing (`apps/web/app/page.tsx`) still renders `LandingNav` →
`StickyFloatingNav` (`apps/web/src/shared/ui/StickyFloatingNav.tsx:8`), which calls
`useWallet()`. With no provider above the landing, server rendering of `/` throws:

```
Error: useWallet must be used inside WalletShell (MockWalletProvider or Web3Provider)
```

Reproduced locally: `next build` OK, `next start` → GET `/` = 500 with the stack above.

## Decision (authorized by director, 2026-10-01)

Tolerant-context fix (React 2026 best practice: context consumers that may render
outside their provider degrade instead of throwing; throw only for programming
errors). Preserves the SEO route-group improvement.

## Tasks

- [x] T1: Regression test that reproduces the SSR failure (render landing tree without provider) — red before the fix (7 failing tests).
- [x] T2: Implement tolerant wallet consumption (`useWalletOptional`) in `StickyFloatingNav`; `FloatingNav` renders a "Jugar ahora" link to /lobby instead of a dead connect button when there is no provider.
- [x] T3: Verification: web suite 290 files / 2346 tests passed, type-check OK, biome clean, prod build OK, `next start` smoke GET `/` = 200 with zero server errors.
- [ ] T4 (advisory R3-use-context-hook, WalletContext.ts:50-52): read context with `useContext` — canonical hook for unconditional reads per react.dev/reference/react/useContext; `use(context)` is reserved for conditional reads.
- [ ] T5 (advisory R3-balance-default, StickyFloatingNav.tsx:14-17): drop fabricated fallbacks (`balance ?? '0.00'`, fabricated `null` address); derive FloatingNav props directly from the optional wallet so absence is never masked.
- [ ] T6: Push, PR and merge (director-authorized 2026-10-01).

## Evidence

- Reproduction: local prod build + start, 2026-10-01 — GET `/` = 500, `useWallet must be used inside WalletShell` during SSR.
- Fix verification: GET `/` = 200; server log clean; nav renders provider-less CTA ("Jugar ahora") while in-app nav keeps the connect modal.
- Native review: lineage review-f480ab2c11eaf163 APPROVED, authority burned (receipt 518ea2e4…, store d97416aa); 2 non-blocking advisories folded into T4/T5.
- Commits: 68bf24b5 fix(web): tolerate missing wallet provider on the landing nav; 143b6d72 docs(repo): record the landing-wallet-ssr fix commit evidence

## Non-goals

- No revert of the route-group provider move (SEO intent stays).
- No changes to GSAP landing code (audited SSR-safe).
