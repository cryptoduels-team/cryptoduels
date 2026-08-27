# SDD Proposal — verify-patterns-findings

## Change name: `verify-patterns-findings`

---

## Why / Problem

The `verify-skills` automation (run #1083, `--no-agents`) on 2026-08-26 audited the **patterns** group (clean-code, code-review, clean-architecture, logging-best-practices, data-validation-patterns, systematic-debugging, state-machine-patterns, idempotency-patterns, money-decimal-handling, api-patterns, caching-strategies, typescript-expert, typescript-advanced-types, zod-4, verification-before-completion, error-handling-patterns, analyze-new-repo).

It found **5 real violations** (code quality violations), **~20 substantive NOT_IMPL items** (patterns documented in skills but not implemented in the codebase), and **9 false positives** correctly dismissed by the verifier.

The codebase's most pervasive GGA violation is **technical root-layer folders** in both apps — `lib/`, `hooks/`, `components/` at the src root — which directly contradicts the GGA rule: *"Technical layer folders must be grouped by business domain."*

Additionally, `packages/shared/src/types/brands.ts` implements manual Zod brand types (v3 pattern with `z.infer` + `{ __brand }`) instead of the Zod 4 native `.brand<"T">()` API documented in the `data-validation-patterns` skill. This is a correctness and maintenance issue: the skill documents the correct pattern but the code doesn't use it.

---

## What / Scope (D completo)

### PR-1: `apps/web/src/lib/` → domain folders (Intent: high)

**What**: Migrate 13 files from `apps/web/src/lib/` into domain folders (`wallet/`, `duels/`, `games/`, `lobby/`, `shared/`) based on consumer context.

**Impact**: All imports via `@/lib/...` must update to `@/<domain>/lib/...` or `@/shared/lib/...`. ~30+ downstream files.

**Out**: Zero import breakage; all consumers resolved.

| Source file | Target | Rationale |
|---|---|---|
| `query-keys.ts` | `shared/lib/query-keys.ts` | Cross-domain, already partially overlapped by `shared/lib/query-boundary.tsx` |
| `query-client.tsx` | `shared/lib/query-client.tsx` | TanStack Query setup, used by all domains |
| `security-headers.ts` | `shared/lib/security-headers.ts` | CSP config, infra level |
| `bigint-json.ts` | `shared/lib/bigint-json.ts` | Generic serialization |
| `rate-limit.ts` | `shared/lib/rate-limit.ts` | Generic infra |
| `middleware-auth.ts` | `shared/lib/middleware-auth.ts` | SIWE middleware, cross-cutting |
| `api-client.ts` | `wallet/lib/api-client.ts` | Wallet-specific API calls |
| `duel-api.ts` | `duels/lib/api.ts` | Duel API calls |
| `game-config.ts` | `games/lib/config.ts` | Game configuration |
| `ws-client.ts` | `shared/lib/ws-client.ts` | WebSocket client, cross-domain |
| `env-validator.ts` | `shared/lib/env-validator.ts` | Environment validation (NOT_IMPL fix) |
| `error-handler.ts` | `shared/lib/error-handler.ts` | Generic error handling |
| `logger.ts` | `shared/lib/logger.ts` | Structured logging (NOT_IMPL fix) |

### PR-2: `apps/web/src/hooks/` → domain folders (Intent: medium)

**What**: Migrate 4 files from `apps/web/src/hooks/` into domain folders.

| Source file | Target | Rationale |
|---|---|---|
| `use-game-config.ts` | `games/hooks/use-game-config.ts` | Game-specific hook |
| `use-simulate-write.ts` | `shared/hooks/use-simulate-write.ts` | Wagmi abstraction, cross-domain |
| `use-duel-status.ts` | `duels/hooks/use-duel-status.ts` | Duel-specific hook |
| `use-wallet-balance.ts` | `wallet/hooks/use-wallet-balance.ts` | Wallet-specific hook |

### PR-3: `apps/web/src/components/` → domain folders (Intent: medium)

**What**: Migrate 2 files from `apps/web/src/components/` into domain folders.

| Source file | Target | Rationale |
|---|---|---|
| `web-vitals.tsx` | `shared/ui/web-vitals.tsx` | Cross-domain infra monitoring |
| `design-system/...` | `shared/ui/...` | If any exist, move to shared/ui |

### PR-4: `apps/worker/src/lib/` → domain folders (Intent: medium)

**What**: Migrate 16 files from `apps/worker/src/lib/` into domain folders (`matchmaking/`, `operator/`, `duel-resolution/`, `shared/`) based on consumer context.

| Source file | Target | Rationale |
|---|---|---|
| `idempotency.ts` | `shared/lib/idempotency.ts` | Used by multiple domains |
| `json.ts` | `shared/lib/json.ts` | Generic serialization |
| `pubsub.ts` | `shared/lib/pubsub.ts` | Redis pub/sub wrapper |
| `singleflight.ts` | `shared/lib/singleflight.ts` | Deduplication utility |
| `redact.ts` | `shared/lib/redact.ts` | Log sanitization (NOT_IMPL fix) |
| `jitter.ts` | `shared/lib/jitter.ts` | TTL jitter (NOT_IMPL fix) |
| `rate-limiter.ts` | `matchmaking/lib/rate-limiter.ts` | Matchmaking-specific |
| `nonce-manager.ts` | `operator/lib/nonce-manager.ts` | Operator-specific |
| `redis-helpers.ts` | `shared/lib/redis-helpers.ts` | Generic Redis wrappers |
| `health-check.ts` | `shared/lib/health-check.ts` | Infrastructure |
| `crypto-utils.ts` | `shared/lib/crypto-utils.ts` | Generic crypto |
| `time-utils.ts` | `shared/lib/time-utils.ts` | Generic time helpers |
| `logger.ts` | `shared/lib/logger.ts` | Structured logging (NOT_IMPL fix) |
| `circuit-breaker.ts` | `shared/lib/circuit-breaker.ts` | Resilience pattern |
| `saga-engine.ts` | `shared/lib/saga-engine.ts` | Saga orchestration |
| `event-bus.ts` | `shared/lib/event-bus.ts` | Internal event dispatch |

### PR-5: `: any` fix — `cross-machine-invariants.ts:9` (Intent: low)

**What**: Change `(...args: any[]) => boolean | string` to `(...args: unknown[]) => boolean | string` in `packages/shared/src/types/cross-machine-invariants.ts:9`.

**Impact**: Internal types only. No API surface change.

### PR-6: Empty catch fix — `duel-vrf.spec.ts:115` (Intent: low)

**What**: Replace `} catch {}` with `} catch (err) { logger.warn({ err }, "VRF simulation fallback"); }` in `apps/web/e2e/duel-vrf.spec.ts:115`.

**Impact**: One file, e2e test only.

### PR-7: TODO removal — `game-feedback.ts:44` (Intent: low)

**What**: Remove the TODO comment `// TODO: persist feedback to database when backend is available` from `apps/web/src/lobby/actions/game-feedback.ts:44`. If the feature is genuinely deferred, document it in an issue/ADR. If implemented, add the persistence.

**Impact**: One file.

### PR-8: Brand types — Zod 4 `.brand<>()` migration (Intent: medium)

**What**: 
- Migrate `packages/shared/src/types/brands.ts` from manual Zod v3 brand pattern (`z.infer` + `{ __brand: "DuelId" }`) to Zod 4 native `.brand<"DuelId">()` API.
- Apply brand types to `DuelId`, `Address`, and `Amount` smart constructors in the codebase (where they're created and validated).
- Update all `z.infer<typeof X>` patterns to use the brand type directly (Zod 4 `z.brand()` infers branded types natively).

**Impact**: Internal types and smart constructors. Public API (type guards, smart constructors) preserved. ~15-20 files touch brand usage.

### PR-9: Logging improvements — environment context + fund-action enum (Intent: medium)

**What**:
- Add environment context (version, commit, region) to structured logs in `shared/lib/logger.ts` and worker logger entry point.
- Create a `FundAction` enum (or branded literal union) in `packages/shared/src/types/` and replace string-literal action fields in log events.
- Apply `jitter.ts` to all Redis cache TTL keys in worker (NOT_IMPL fix: jitter exists at `shared/lib/jitter.ts` but not applied everywhere).

**Impact**: Logging structure changes (internal). New enum adds one file, ~5-10 log sites updated.

### PR-10: env validation — fix NOT_IMPL (Intent: low)

**What**: The `data-validation-patterns` skill documents `env-validation` as a rule. `packages/shared/src/env.ts` exists but may lack validation rules. Ensure env.ts uses Zod validation with proper error messages (not bare `process.env.X` access).

**Impact**: One file (`packages/shared/src/env.ts`), internal only.

---

## Non-goals (explicitly excluded)

1. **Cross-machine-invariants.ts `any` contravariance** — FALSE POSITIVE. The `any[]` is intentional contravariance for predicate args. Already justified by biome-ignore/eslint-disable context. → **No change.**

2. **logger.ts:159 `console.log` structured output** — FALSE POSITIVE. This is the log formatter outputting structured JSON to stdout, which is the correct pattern. `console.log` is acceptable for structured JSON output (not raw debug strings). → **No change.**

3. **WS log comments** — FALSE POSITIVE. 100+ `console.log` matches in `apps/web/src/ws/` are all in WebSocket protocol debug helpers or test mocks, not production app code. The qualifier says "infraestructura, no codigo de app". → **No change.**

4. **Aderyn / CI infra** — Infraestructura rota (Aderyn no disponible, CI pipeline rota). Not code quality, not in scope. Fix separately.

5. **abi-const** — ABIs via `artifacts/` are the correct Ronin/Hardhat pattern. Not a violation. → **No change.**

6. **type-testing `*.test-d.ts`** — Mejora futura, no bloqueante. The existing tests (`*.property.test.ts`, `*.test.ts`) provide coverage. → **Deferred.**

7. **turborepo-buildinfo** — `turbo.json` outputs `.tsbuildinfo` is a Turborepo config improvement, not a code quality issue. → **Deferred.**

8. **const-derived-types (`as const` + `typeof`)** — Repo uses `Object.freeze()` + `satisfies` which is equivalent and consistent. → **No change.**

9. **loose-record / interface-recursive** — Zod 4 patterns not used in the codebase. No code to migrate. → **No change.**

10. **siwe-nonce-route-handler** — SIWE is via WebSocket, not HTTP routes. The pattern doesn't apply. → **No change.**

---

## User Impact

**Zero public API changes.** All changes are:
- Internal import path updates (`@/lib/` → `@/<domain>/lib/`)
- Internal type migrations (Zod 4 brand API)
- Internal logging structure additions
- Test file cleanup

Smart constructors and type guards in `packages/shared/src/types/brands.ts` maintain their public API surface. Only the internal Zod schema implementation changes.

---

## Success Criteria

1. ✅ **RED tests → GREEN**: 3 RED tests (written during explore, currently failing by design) must pass after implementation.
2. ✅ **`tsc --noEmit` exits 0** in `apps/web`, `apps/worker`, and `packages/shared`.
3. ✅ **`vitest` passes** for all modules touched by the migration.
4. ✅ **0 new TODO/FIXME comments** introduced.
5. ✅ **0 production `console.log`** in affected files (e2e/contract scripts exempt per qualifier).
6. ✅ **Domain-first structure**: No generic `lib/`, `hooks/`, `components/` at src root in either app.
7. ✅ **Brand types**: `DuelId`, `Address`, `Amount` use Zod 4 `.brand<>()` API in `brands.ts`.
8. ✅ **Logging**: Environment context present in all log events; `FundAction` enum used in fund-related logs.
9. ✅ **Jitter applied**: All Redis cache TTL keys use jitter from `jitter.ts`.

---

## Execution Mode

- **Mode**: Auto (direct implementation, no SDD artifact chain needed beyond this proposal)
- **Store**: Engram (topic_key: `sdd/verify-patterns-findings/proposal`)
- **Chain**: Auto-stack to `main`
- **Review budget**: 400 (proposed by director)

## Risk Assessment

| Risk | Likelihood | Mitigation |
|------|-----------|------------|
| Import breakage during domain migration | High | Use `ts-morph` or `astgrep` for safe import rewriting; verify with `tsc --noEmit` after each PR |
| Zod 4 `.brand()` API incompatibility | Low | Zod 4.4.x is stable; `.brand()` is the documented API |
| Worker lib files have unexpected cross-dependencies | Medium | Explore import graph before moving; PR-3 includes import analysis |
| RED tests change in scope during implementation | Low | Tests are already written and scoped; they define the acceptance criteria |

## Skill Resolution

- **data-validation-patterns**: `brand-types` (PR-8, PR-10), `env-validation` (PR-10)
- **clean-code**: `no-generic-root-folders` (PR-1..PR-4)
- **code-review**: `d3-empty-catch` (PR-6), `d2-dead-code` (PR-7)
- **logging-best-practices**: `environment-context` (PR-9), `fund-action-enum` (PR-9), `no-unstructured-strings` (qualifier: infra only, not touched)
- **systematic-debugging**: `genie-behavior-guard` (PR-5)
- **typescript-advanced-types**: `branded-domain-types` (PR-8)
- **caching-strategies**: `ttl-jitter` (PR-9)
- **clean-architecture**: Domain-first migration validates the skill's hexagonal architecture pattern