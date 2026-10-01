# Feature: verify-reports-resolution-20260930

Resolve all DRIFT, VIOLATION, and NOT_IMPL findings from `.pi/automations/verify-reports/*.md` (10 reports, run 2026-09-28/29/30). Branch: `chore/verify-reports-resolution-20260930`.

## Decision framework (applies to every item)

| Class | Action |
|---|---|
| Real code VIOLATION | Fix code, tests alongside |
| Rule points at wrong path/wording (drift/FP) | Fix `.pi/skills/**/references/rules.yaml`, never code |
| Deliberate documented decision (code is correct, rule is stale) | Update rule + note; never change code |
| Small NOT_IMPL quick win | Implement with tests |
| Large NOT_IMPL feature (Sentry, OTEL, Medusa, cacheComponents, etc.) | Record explicit deferred decision in `docs/verify-resolution-2026-09-30.md` with rationale; do not half-implement |

## Pre-verified facts

- `next@^16.3.7` already in `apps/web/package.json` + lockfile (V3/V4 + next-best-practices drift stale).
- On-chain `inDuel` check exists in `apps/worker/src/ws/commands/join-queue.ts` (join path) but createDuel saga pre-flight must be verified/implemented.
- `minimumReleaseAge: 1440` in `pnpm-workspace.yaml` — any dependency bump must respect it.
- Repo search tool: tgrep (skill `tgrep-exploration`); test line limits: source 400 (clean-code), tests 800.

## Tasks

### Batch A — Worker code fixes (apps/worker + packages/shared)
- [x] A1 matchmaking: pre-flight on-chain `inDuel` check in createDuel saga before operator tx (investigate saga; implement if missing)
- [x] A2 matchmaking: WS notify after Redis write (player: pattern) in matchmaking source path
- [x] A3 events: sort `getLogs` results by blockNumber+logIndex in `events/listener.ts`
- [x] A4 shared: standardized WS error codes (4001 auth / 4010 rate-limit family) in `packages/shared`
- [x] A5 ws: serialize-once broadcast (stringify once per message, reuse across targets)
- [x] A6 events: named `CHUNK_SIZE` constant in listener source (chunked replay)
- [x] A7 events: VRF recovery `readContract` in source (not only test mocks)
- [x] A8 events: recovery timeout constant 120_000 in source
- [x] A9 resilience: RPC fallback transport (multi-provider failover) in `operator/clients.ts`
- [x] A10 resilience: hard-exit watchdog (drainingSeconds - 2s) in shutdown path
- [x] A11 operator: stuck-nonce sequential recovery in source
- [x] A12 operator: post-L2 polling interval 250ms explicit config
- [x] A13 ws handlers: `Readonly<T>` payload signatures

### Batch B — Frontend fixes (apps/web)
- [x] B1 DataTable: add `manualFiltering: true` (real functional bug)
- [x] B2 Remove manual useMemo/useCallback where React Compiler covers it (HistoryContent, MockWebSocketProvider); keep use-focus-trap exception
- [x] B3 Verify useSearchParams components are Suspense-wrapped; wrap where missing
- [x] B4 GSAP ScrollTrigger: remove toggleActions on scrubbed tweens; add invalidateOnRefresh for refresh-dependent values
- [x] B5 SEO V1: HeroSection opacity-0 initial state → content visible without JS (GSAP set() from JS, no CSS opacity-0)
- [x] B6 SEO V2: move WalletShell off public layout into app route group (investigate structure; implement if contained)
- [x] B7 PWA quick wins: viewport (viewportFit=cover), offline page decision, manifest decision

### Batch C — Blockchain fixes (contracts)
- [x] C1 Pin `pragma solidity 0.8.28;` in `contracts/scripts/cast-events-reference.sol`
- [x] C2 OZ v5 canonical UUPSUpgradeable import path (research official docs first)
- [x] C3 Pin `evmVersion: "amsterdam"` in `contracts/hardhat.config.ts` (verify solc support)
- [x] C4 Subgraph doc note: historical-only clarification

### Batch D — Test hygiene
- [x] D1 Replace `as any` with `as unknown as T` in contracts tests (~26 sites) + worker pong/join-queue tests
- [x] D2 viem mocks with `importOriginal` in `siwe.test.ts` + `siwe.property.test.ts`

### Batch E — Shared/config quick wins
- [x] E1 `z.string().url()` → `z.url()` in `packages/shared/src/env/env-schema.ts`
- [x] E2 worker env-validator: migrate to Zod (or document decision)
- [x] E3 metrics naming prefix `cryptoduels_` in `apps/worker/src/infra/metrics.ts` (check consumers first)
- [x] E4 `engines.node` in `apps/web/package.json`
- [x] E5 `.railway/railway.ts`: drainingSeconds + restartPolicyType ALWAYS
- [x] E6 exhaustive switch helper pattern (`const _exhaustive: never`)
- [x] E7 compliance.md advisory clause
- [x] E8 `packages/shared/src/types/brands.test-d.ts` TODO resolution or documented

### Batch F — Skill rules drift/FP corrections (.pi/skills/**)
- [x] F1 all rule-path fixes (foundry targets, railway.ts, next.config.mjs, proxy.ts, aderyn.yml, accounting invariant, slither script, contract-testing-zod glob, mock-vrf, playwright auth dir, last-seq, mismatch-alert, health endpoint, domain-no-framework scope, atob scope, heartbeat scope, a-tag test scope, revalidateTag FP, ssr:false scope, secure-block-tag decision, cid→correlationId, multi-exec→Lua note, reinitializer note, test line-limit alignment 400/800, version floors: turbo 2.10.13, pnpm 12.5.1, next 16.3.7, foundryup multiline)
- [x] F2 e2e/playwright trace config expectation alignment (retain-on-failure documented decision)

### Batch G — Close
- [x] G1 `docs/verify-resolution-2026-09-30.md` deferred-decisions log
- [x] G2 Targeted verification (typecheck/tests/build affected areas)
- [x] G3 Work-unit commits per batch

## Evidence

- Batch A1/A4/A13: 74e9dbe4 · A2/A5: already-ok verificado · A3,A6-A12: ef89f13a (env: 50506893)
- Batch B: 1118a0a0 (+77d2b8cb fixtures)
- Batch C: C1 5616b26e · C2 FP · C3 regla (solc 0.8.28 no soporta amsterdam) · C4 0d8f35b8
- Batch D: 2e3d0896 (26 as any → 0; importOriginal)
- Batch E: 0d8f35b8 (E1-E6 + compliance)
- Batch F: 5263c5c0 (50 reglas) + event-names/idempotency-key/initialize-with-safe inline
- Batch G: fef431cb (resolution log + reportes marcados); commits verificados: worker/shared/web tsc 0 errores; 263 tests ws web en verde; validate:skills OK

## Native review (RDD)

- [x] Slices 1-6 revisados aprobados y reconocidos (worktrees ligados; el candidato completo
  excedía el presupuesto de lenses).
- [x] Slice 2 escaló 2 veces; findings corregidos: `47f23a4f` (watchdog de shutdown) y
  `48f21c8f` (heuristic VRF + orden del fallback RPC).
- [x] `165b4281` documenta el outcome y corrige las notas de tracking señaladas por el reviewer.
