# Feature: gsap-smoother-client-crash

Second production incident, 2026-10-02 (~00:49 local): landing serves SSR 200
(smoke gate passes, Vercel runtime logs clean) but the browser renders the
global error boundary "Algo salió mal".

## Root cause (reproduced in a real browser against a local production build)

Console evidence:

```
[warning] Please gsap.registerPlugin(ScrollSmoother)
[error] TypeError: Cannot read properties of null (reading 'create')
[error] TypeError: p is not a function at new S
```

Two bugs introduced by the GSAP landing commits (73f9966d/e2a70022):

- **Bug A (race, unguarded null):** `gsap-config.ts` loads
  `gsap/ScrollSmoother` via dynamic import fired at module eval. When
  `LandingSmoothProvider`'s `useGSAP` callback runs before the chunk resolves,
  `getScrollSmoother()` returns `null` and the unguarded
  `(ScrollSmoother as ScrollSmootherConstructor).create(...)` throws, taking
  the whole landing behind `global-error`.
- **Bug B (missing registration):** nothing ever calls
  `gsap.registerPlugin(ScrollSmoother)` (nor `SplitText`). With the chunk
  cached, the constructor exists but the unregistered plugin throws
  `TypeError: p is not a function` — the official GSAP console warning
  ("Please gsap.registerPlugin(ScrollSmoother)") confirms it.

Why the gates missed it: SSR returns 200 (the crash is client-only after
hydration) and component tests mock `getScrollSmoother()` as always-resolved.

## Fix (TDD)

- `gsap-config.ts`: unify loading — one `Promise.all` for core + `@gsap/react`
  + SplitText + ScrollSmoother, then `gsap.registerPlugin(useGSAP, SplitText,
  ScrollSmoother)` after everything resolves (official GSAP requirement).
  Idempotent `initGsap()` export.
- `LandingSmoothProvider.tsx`: guard null — the smoother is progressive
  enhancement; skip when the chunk has not resolved instead of crashing the
  tree.
- Regression tests: provider renders without throwing when
  `getScrollSmoother()` is null; `gsap-config` registers all loaded plugins
  with core.

## Tasks

- [x] T1: Red tests (provider null race; plugin registration).
- [x] T2: Implement both fixes.
- [x] T3: Verify: suite, type-check, biome, prod build, real-browser check
      (no error boundary, no GSAP console warnings).
- [x] T4: Native review; apply advisories immediately (director order:
      no deferral). Two approved rounds; advisories from round 1 (4) and
      round 2 (3) applied in 721fd919 and 5cad144e. Round 3 abandoned with
      an audited record after the reviewer deterministically emitted invalid
      JSON (hallucinated `.replace?""...` inside a path array) — rejected
      twice at admission with byte-identical payloads.
- [x] T5: Push, PR, merge.

## Evidence

- Reproduction: local prod build + agent-browser console (see session).
- Vercel findings (same session): failed production build at 19:57 local
  (`ERR_PNPM_IGNORED_BUILDS`, transient, fixed by f6d18aed); current
  production deployment runtime logs clean (0 errors, 0 4xx/5xx).
- Native review lineages: review-3cc708224a7bf4c0 (approved, burned);
  review-02f399abc6be45b2 (approved, burned); review-97e441e24c7b7c85
  (abandoned — reviewer emitted malformed JSON twice, byte-identical,
  preserved at .git/gentle-ai/rejected-results/review-97e441e24c7b7c85/).
- Commits: 73cf4290, 721fd919, 5cad144e.
