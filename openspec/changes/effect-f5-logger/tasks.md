# Tasks: Effect-TS F5 â€” Structured Logging Adapter

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | 80â€“120 |
| 400-line budget risk | Low |
| Chained PRs recommended | No |
| Suggested split | Single PR |
| Delivery strategy | single-pr |
| Chain strategy | size-exception |

Decision needed before apply: Yes
Chained PRs recommended: No
Chain strategy: size-exception
400-line budget risk: Low

### Suggested Work Units

| Unit | Goal | Likely PR | Focused test command | Runtime harness | Rollback boundary |
|------|------|-----------|----------------------|-----------------|-------------------|
| 1 | Adapter GREEN â€” 4 stubs â†’ Effect.sync | PR 1 | `pnpm --filter worker test -- --run effect-logger.test.ts` | N/A (unit test) | effect-logger.ts only |
| 2 | Retry migration â€” tapError â†’ effectLogWarn | PR 1 | `pnpm --filter worker test -- --run effect-retry.test.ts` | N/A (unit test) | effect-retry.ts only |
| 3 | RPC-layer migration + RpcTimeoutError fix | PR 1 | `pnpm --filter worker test -- --run effect-rpc-layer.test.ts` | N/A (unit test) | effect-rpc-layer.ts only |
| final | Verification â€” dual suite + mutation + grep gates | PR 1 | `pnpm --filter worker test -- --run` | N/A (CI) | none |

## Phase 1: Adapter GREEN â€” effect-logger.ts

- [x] 1.1 Replace 4 `Effect.void` stubs in `apps/worker/src/infra/effect-logger.ts` with `Effect.sync(() => logger.X(action, details))` per D1/D2
- [x] 1.2 Verify: `pnpm --filter worker exec tsc --noEmit` â†’ 0 errors
- [x] 1.3 Verify: `pnpm --filter worker test -- --run effect-logger.test.ts` â†’ 12/12 pass
- [x] 1.4 Grep gates: 0 `Stryker disable`, 0 `console.log`, 0 `@ts-ignore|as any` in effect-logger.ts

**Spec coverage**: R1 (delegation Ã—4), R2 (laziness), R3 (API completeness Ã—2), R4 (composition)
**Estimated lines**: ~10 changed (4 stubs â†’ 4 Effect.sync + EffectLogMethod type)

## Phase 2: Retry Migration â€” effect-retry.ts

- [x] 2.1 Replace `Effect.tapError` block (lines 84â€“91) with single `effectLogWarn('retry:attempt_failed', {...})` expression per D3
- [x] 2.2 Remove `import { logger } from '../logger.js'`, add `import { effectLogWarn } from './effect-logger.js'`
- [x] 2.3 Remove 3 Stryker `disable next-line` comments (lines 85, 87)
- [x] 2.4 Verify: `pnpm --filter worker exec tsc --noEmit` â†’ 0 errors
- [x] 2.5 Verify: `pnpm --filter worker test -- --run effect-retry.test.ts` â†’ 0 failures
- [x] 2.6 Grep gates: 0 `Stryker disable`, 0 `import.*logger.*from.*logger` in effect-retry.ts

**Spec coverage**: R5 (retry migration Ã—3: log preserved, disables removed, no direct import)
**Estimated lines**: ~15 changed (block â†’ single expression, import swap, 3 deletes)

## Phase 3: RPC-Layer Migration + RpcTimeoutError Fix â€” effect-rpc-layer.ts

- [x] 3.1 Update `logResilenceEnabled` (line 356) to call `Effect.runSync(effectLogger.info(...))` per D5
- [x] 3.2 Remove `import { logger } from '../logger.js'`, add `import { effectLogger } from './effect-logger.js'`
- [x] 3.3 Remove 1 Stryker `disable next-line` comment (line 356)
- [x] 3.4 Add `readonly message: string` to `RpcTimeoutError` class (line 17â€“21), matching `RpcCircuitOpenError` comment pattern
- [x] 3.5 Update `RpcTimeoutError` construction at line 304: add `message: \`rpc request timed out for ${method} after ${attempts} attempts\``
- [x] 3.6 Update `RpcTimeoutError` construction in `effect-rpc-layer.decoupled.test.ts:67`: add `message` field to match new signature
- [x] 3.7 Verify: `pnpm --filter worker exec tsc --noEmit` â†’ 0 errors
- [x] 3.8 Verify: `pnpm --filter worker test -- --run effect-rpc-layer.test.ts` â†’ 0 failures
- [x] 3.9 Verify: `pnpm --filter worker test -- --run effect-rpc-layer.decoupled.test.ts` â†’ 0 failures
- [x] 3.10 Grep gates: 0 `Stryker disable` near `logResilenceEnabled`, 0 `import.*logger.*from.*logger`
- [x] 3.11 Grep: all `new RpcTimeoutError` constructions include `message` field

**Spec coverage**: R6 (rpc-layer migration Ã—3), R8 (RpcTimeoutError message Ã—3)
**Estimated lines**: ~25 changed (migration + RpcTimeoutError fix + test update)

## Phase 4: Verification â€” Dual Suite + Quality Gates

- [x] 4.1 Run full test suite: `pnpm --filter worker test -- --run` â†’ 0 failures
- [x] 4.2 Run property tests (if available): `pnpm --filter worker test -- --run --testPathPattern=property` â†’ 0 failures
- [x] 4.3 Grep: no duplicated `Effect.sync(() => logger.X(...))` outside `effect-logger.ts` (DRY check)
- [x] 4.4 Grep: no `@ts-ignore` or `as any` in modified files
- [x] 4.5 Line count check: `effect-logger.ts` â‰¤400, `effect-retry.ts` â‰¤400, `effect-rpc-layer.ts` â‰¤400
- [x] 4.6 Biome/lint check: no new violations in modified files
- [x] 4.7 Commit: `feat(worker): Effect logging adapter + migrate retry/rpc-layer sites` (conventional, single WU commit)

**Note**: Mutation scoring (Stryker) â‰¥80% recommended as final gate â€” run scoped Stryker on effect-logger/effect-retry/effect-rpc-layer files. Precedent: F4 established threshold. Full Stryker run optional for this PR.
