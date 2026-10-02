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
- [x] T5: Push, PR, merge (PR #1369, fe7ffc2b).

## Addendum — second report (2026-10-02, same session): matchmaking + 94 warnings

- **Matchmaking stuck on "Esperando al oponente...":** Railway worker logs
  showed the duel WAS matched (queue:join ok + bot join + operator createDuel
  tx sent), but the event poller was dead — drpc free plan rejected every
  eth_getLogs ("ranges over 10000 blocks are not supported on free plan")
  and getTransactionByHash ("Unknown block"). The multi-endpoint failover
  already existed in code (buildRpcUrls + viem fallback) but
  RONIN_RPC_FALLBACK_URLS was never set in Railway. Fix: set
  RONIN_RPC_FALLBACK_URLS=https://saigon-testnet.roninchain.com/rpc
  (operator config, no code). Post-redeploy: polling_error gone, chain safe
  head advancing, lag ~109 blocks and falling.
- **94 GSAP warnings:** quickTo("rotateY") + resetTo — CSSPlugin normalizes
  the alias into the compound transform, so EVERY resetTo missed its
  PropTween and warned. Fix: canonical "rotationY" + same-value skip in the
  quickTo wrapper + initialValue seed (GC.5). Verified in browser: 8
  value-changing moves → 0 warnings, 0 errors.
- Commits: (this branch)

## Evidence

- Reproduction: local prod build + agent-browser console (see session).
- Vercel findings (same session): failed production build at 19:57 local
  (`ERR_PNPM_IGNORED_BUILDS`, transient, fixed by f6d18aed); current
  production deployment runtime logs clean (0 errors, 0 4xx/5xx).
- Native review lineages: review-3cc708224a7bf4c0 (approved, burned; 4
  advisories applied in 721fd919); review-02f399abc6be45b2 (approved,
  burned; 3 advisories applied in 5cad144e); review-8e8a35c41a468a1a
  (approved, burned; 2 advisories applied in 18142761);
  review-97e441e24c7b7c85 (abandoned — reviewer emitted malformed JSON
  twice, byte-identical, preserved at
  .git/gentle-ai/rejected-results/review-97e441e24c7b7c85/);
  review-dec34e5772401556 (approved, burned; 3 diagnostic-polish
  SUGGESTIONS explicitly triaged — R3-json-warn-drops-stack,
  R3-quickto-tracker-staleness, R3-hr4-spy-breadth — none affect the
  incident or behavior; the advisory loop reached its asymptote with
  meta-observations about prior fixes, recorded here instead of
  spawning further rounds).
- Commits: 73cf4290, 721fd919, 5cad144e (PR #1369, fe7ffc2b) + this
  branch: 92e090ae, 61bb7451, 18142761, 3485fdea.
