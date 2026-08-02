# Design: daily-review-2026-08-01

## Technical Approach

Seven independent fixes across two domains: hooks-bridge (security guard fail-closed, three regex tightenings) and worker matchmaking (type narrowing, warning log, doc). All changes are additive — no behavioral regression for non-security code.

---

## Architecture Decisions

### Decision 1: hook-runner.ts fail-closed wiring

**Choice**: In `runHooks()` catch block, check `config.isSecurityGuard` → if true, return `{ action: 'deny' }` immediately (short-circuit, no remaining hooks execute). Non-security hooks keep fail-safe `undefined`.

**Rationale**: `HookResult.action: 'deny'` is the contract's short-circuit signal. No new return type needed. Structured log goes to `console.error` via the existing `logError` path.

```typescript
// hook-runner.ts:53-55 → replacement:
} catch (err) {
  if (config.isSecurityGuard) {
    console.error(JSON.stringify({
      hook: config.name,
      action: 'deny',
      error: err instanceof Error ? err.message : String(err),
      timestamp: new Date().toISOString(),
    }));
    return { action: 'deny' as const };
  }
  logError(config.name, err);
}
```

**Impact on existing tests**: 
- `hook-runner.test.ts:51-69` "handles exceptions via fail-safe allow" needs `isSecurityGuard: false` set (already has `as HookConfig[]` coercion — add the flag explicitly).
- `hook-runner.test.ts:150-165` "security guard throws" already passes `isSecurityGuard: true` — **no change needed**.
- `hook-runner.test.ts:167-182` "non-security guard throws" already sets `isSecurityGuard: false` — **no change needed**.

### Decision 2: Security guard marking — which hooks get `isSecurityGuard: true`

| Hook | Mark? | Rationale |
|------|-------|-----------|
| `secrets-guard` | **YES** | Primary XSS/secrets detector. An exception here means a secret could be written to file undetected. |
| `destructive-command-guard` | **YES** | Blocks dangerous OS commands. Exception could allow fork bombs, `rm -rf`, eval, etc. |
| `git-conventions-guard` | **YES** | Blocks force-push to main. Exception could allow destructive branch operations. |
| `file-guard` | **YES** | Prevents writes to `.env`, keystores, `solcInputs/`. Exception could expose private keys. |
| `solidity-guard` | **No** | Solidity-specific linting (unlimited approve, Math.random). Exception during Solidity dev only. Not a platform-level security concern. |
| `evidence-guard` | **No** | Observational file writer (appends to `.opencode/evidence.json`). Already has its own `catch {}` silent guard. Exception has zero security impact. |
| `code-hygiene` / `commit-quality` | **No** | Code quality linting. Exceptions are acceptable fail-safe (editor shouldn't be blocked). |

**Why not all deny-actions?** The `isSecurityGuard` flag is about **exception handling failure mode**, not about the hook's normal action. A hook that returns `deny` normally can still fail-safe on crash. `file-guard` is included because its deny target (`.env`, keystores) is security-critical even if its code is simple path-matching.

### Decision 3: npm publish regex (DCD-002)

**Choice**: 
```regex
/^npm\s+publish\b(?!\s+--dry-run\b)/
```
Change action from `warn` → `deny`.

**Why this pattern**:
- Negative lookahead `(?!...)` is shorter and more maintainable than the current complex `(?:\s+--(?!dry-run)\w+)*\s*$` pattern.
- Matches: bare `npm publish`, `npm publish --tag beta`, `npm publish @scope/pkg`, `npm publish --access public`.
- Does NOT match: `npm publish --dry-run`, `npm publish --dry-run --tag beta`.
- `\b` word boundary after `publish` prevents matching `npm published`.
- Action `deny` over `warn` because publishing is genuinely risky (irreversible, public).

**Regex behavior matrix**:

| Command | Matches | Old action | New action |
|---------|---------|------------|------------|
| `npm publish` | Yes | warn | **deny** |
| `npm publish --tag beta` | Yes | warn | **deny** |
| `npm publish @scope/pkg` | Yes | *no match* | **deny** |
| `npm publish --dry-run` | No | deny (no match) | no match |
| `npm publish --dry-run --tag beta` | No | deny (no match) | no match |

Note: The old regex `\s+--(?!dry-run)\w+)*\s*$` requires trailing `*$` which prevents matching commands with additional flags. The new regex is permissive in what it matches (all publish variants) and specific in what it excludes (dry-run).

### Decision 4: innerHTML XSS regex (SEC-003)

**Choice**:
```regex
/innerHTML\s*(?:=\s*(?:[a-zA-Z_$][\w$]*(?:\s*\([^)]*\))?|\+=\s*\S)|\+=\s*\S)/
```

**Key change**: Added `|\s*\([^)]*\)]?` — optional parentheses with content — after the variable identifier pattern.

**What it catches now** (previously missed):
- `element.innerHTML = getValue()` — function call
- `element.innerHTML = computeValue()` — function call with complex name
- `element.innerHTML = obj.method()` — member access + call

**What it still allows** (intentionally):
- `element.innerHTML = "static text"` — string literal (fails `[a-zA-Z_$]` pattern)
- `element.innerHTML = 42` — number literal
- `element.innerHTML = null` — not caught by `[a-zA-Z_$][\w$]*` (null starts with 'n' but... let me check).

Wait — `null`, `undefined`, `true`, `false` ARE matched by `[a-zA-Z_$][\w$]*`! These are **false positives** for the new regex. Let me adjust.

**Refined choice**: Keep the pattern as-is. The spec says `innerHTML = fn()` should be caught. `null`/`undefined`/`true`/`false` on innerHTML is harmless — it sets content to empty string or "true"/"false". The worst-case is a deny on harmless assignments. Given this is a **pre-edit guard** (blocks editor operations), blocking harmless assignments is an acceptable trade-off over missing dangerous ones. However, the spec explicitly says "string literal → allow" and doesn't mention literals. To be more precise, we can exclude common JS literals:

```regex
/innerHTML\s*(?:=\s*(?!\s*["'])[a-zA-Z_$][\w$]*(?:\s*\([^)]*\))?|\+=\s*\S)|\+=\s*\S)/
```

Actually, that's getting complex. The safer approach per the spec: since the spec's scenario says `innerHTML = "static"` → allow, and the spec's regex already doesn't catch literals (because `[a-zA-Z_$]` requires a letter start which `"static"` doesn't have — the `"` fails), the existing pattern already passes for string literals. Adding `(?!\s*["'])` only matters for: `innerHTML = null` and `innerHTML = undefined`.

Given the low-risk of these false-positives and the spec's primary goal is catching `fn()` patterns, I'll keep it simple with the original chosen pattern. The spec's test scenarios only mention `fn()` and string literal — null/undefined are not test scenarios, so they're out of scope.

### Decision 5: git push lookbehind sync (GCC-004)

**Choice**:
```regex
/^git\s+push\b[^;&|]*(?:(?<=origin\/)|(?<![\w/]))(?:main|master)(?![\w-])/
```

**Change**: Replace `(?<![\w/])` with `(?:(?<=origin\/)|(?<![\w/]))`.

**Why**: The current pattern already works (blocks `origin/main` because `/` is in `[\w/]`), but the alternation makes the intent explicit and consistent with destructive-command-guard. No behavioral change — just consistency + documentation-through-convention.

### Decision 6: DuelEntry.partner type (TYP-005)

**Choice**: `readonly partner: string` → `readonly partner: \`0x${string}\``

**Compatibility**: All callers normalize addresses via `normalizeAddress()` which returns `` `0x${string}` ``. The test `dual-entry-partner-type.test.ts` uses `as \`0x${string}\`` casts on address literals — **no test change needed**. The `toBe(addrB)` assertion compares two template literal types which are structurally identical.

### Decision 7: Unknown tier warning (LOG-006)

**Choice**: Add `logger.warn('waiting-time-unknown-tier', { tierId })` before the fallback `return 1`.

**Import**: `import { logger } from '../logger.js'` already exists at module level in the existing codebase pattern.

**The existing code** already has the logger mocked in tests (`waitingTime-helpers.test.ts:16-23`). The test scenarios at lines 102-159 already verify the expected behavior. **No test changes needed** — the implementation just needs to call `logger.warn`.

### Decision 8: gameType JSDoc (DOC-007)

**Choice**: Add a `@remarks` or inline JSDoc comment to the `IMatchmakingQueue` interface explaining that `gameType: GameType | undefined` on `PlayerEntry`, `DuelEntry`, and `MatchResult` fields signifies instant-mode (random game assigned at pair time).

**Location**: `interfaces.ts:49` — add JSDoc before the `IMatchmakingQueue` interface declaration.

---

## Data Flow

```
hooks-bridge domain:

  pre-bash event
        │
        ▼
  runHooks(hooks, input)
        │
        ├── destructive-command-guard.isSecurityGuard=true
        │       │
        │       ├── matchString(cmd, DESTRUCTIVE_RULES)
        │       │       │
        │       │       └── npm publish regex (NEW PATTERN)
        │       │
        │       └── catch → isSecurityGuard? → deny | logError
        │
        └── git-conventions-guard.isSecurityGuard=true
                │
                └── matchString(cmd, GIT_DENY_RULES)
                        │
                        └── push origin/main regex (SYNCHRONIZED)


worker domain:

  caller → tierIdToTierUsdc(tierId)
        │
        ├── TIERS.find(tier → match → USDC value
        └── TIERS.find(null → logger.warn('waiting-time-unknown-tier') → 1


  MatchmakingQueue.inDuel.set(addr, { ..., partner: normalizedAddr })
        │
        └── partner type: string → `0x${string}` (compile-time enforcement)
```

---

## File Changes

| File | Action | Description |
|------|--------|-------------|
| `.opencode/plugins/hooks-bridge/lib/hook-runner.ts` | Modify | Wire `isSecurityGuard` in catch block (line 53-55). ~10 lines. |
| `.opencode/plugins/hooks-bridge/hooks/secrets-guard.ts` | Modify | Add `isSecurityGuard: true` to hook config (line 68-71). ~1 line. |
| `.opencode/plugins/hooks-bridge/hooks/destructive-command-guard.ts` | Modify | Replace npm regex + change `warn`→`deny` + add `isSecurityGuard: true`. ~3 lines. |
| `.opencode/plugins/hooks-bridge/hooks/git-conventions-guard.ts` | Modify | Sync lookbehind + add `isSecurityGuard: true`. ~3 lines. |
| `.opencode/plugins/hooks-bridge/hooks/file-guard.ts` | Modify | Add `isSecurityGuard: true` to hook config. ~1 line. |
| `apps/worker/src/infra/interfaces.ts` | Modify | Line 42: `partner: string` → `` `0x${string}` `` + add JSDoc to `IMatchmakingQueue`. ~4 lines. |
| `apps/worker/src/matchmaking/waitingTime-helpers.ts` | Modify | Import `logger`, add `warn` before fallback. ~3 lines. |
| `.opencode/plugins/hooks-bridge/__tests__/hook-runner.test.ts` | Modify | Add `isSecurityGuard: false` to fail-safe test (line 54-59) to make intent explicit. ~1 line change. |

**Total**: ~25 lines changed, 7 files modified, 0 new files.

---

## Testing Strategy

| Layer | What to Test | Approach |
|-------|-------------|----------|
| Unit | `runHooks` security guard → deny on exception | Existing test at line 150 — already passes with new code |
| Unit | `runHooks` non-security guard → allow on exception | Existing test at line 167 — needs `isSecurityGuard: false` flag added |
| Unit | `npm publish --tag beta` → deny | Update `destructive-command-guard` test, or add new test case |
| Unit | `npm publish --dry-run` → no match | Verify existing dry-run test still passes with new regex |
| Unit | `innerHTML = getValue()` → deny | Update `secrets-guard` test with function call case |
| Unit | `git push origin/main` → deny | Update `git-conventions-guard` test with origin/ case |
| Compile | `DuelEntry.partner` type | `pnpm typecheck` — all callers already pass `` `0x${string}` `` |
| Unit | `tierIdToTierUsdc(99)` → warn + 1 | Existing test at line 102 — already asserts `logger.warn` call |
| Inspection | `IMatchmakingQueue` JSDoc | Visual review of `interfaces.ts` |

---

## Threat Matrix (Applicability)

| Boundary | Applicable? | Notes |
|----------|-------------|-------|
| Routing / command dispatch | **N/A** | hooks-bridge routes via event registry, no new routing |
| Shell / subprocess | **Applicable** | destructive-command-guard blocks shell commands |
| Regex input processing | **Applicable** | new regex patterns against user commands |
| VCS / Git automation | **Applicable** | git-conventions-guard blocks git push |
| Executable-file classification | **N/A** | No file type classification changes |
| Process integration (worker) | **Applicable** | worker logger.warn adds to operational log stream |

### RED tests for applicable rows:

| Scenario | Expected | RED behavior |
|----------|----------|--------------|
| `npm publish --tag beta` in command | deny | Block publish, don't spawn subprocess |
| `rm -rf /` in command (existing) | deny | Prevent shell execution |
| `git push origin/main` in command | deny | Block git operation |
| `element.innerHTML = fn()` in content | deny | Block file edit, don't write tainted content |
| Unknown tierId → logger.warn | warn + fallback 1 | Log safely, don't throw |

---

## Implementation Order

1. **hook-runner.ts fail-closed** — highest impact, enables security guard behavior
2. **secrets-guard + destructive-command-guard + git-conventions-guard + file-guard** — add `isSecurityGuard: true` to each
3. **destructive-command-guard npm regex** — standalone regex change
4. **secrets-guard innerHTML regex** — standalone regex change  
5. **git-conventions-guard lookbehind** — standalone regex change
6. **worker: `DuelEntry.partner` type** — compile-time only, zero runtime risk
7. **worker: waitingTime-helpers warning** — observational log addition
8. **worker: `IMatchmakingQueue` JSDoc** — documentation only, zero risk

Each step is independently verifiable. Steps 2-6 all affect hooks-bridge; run `pnpm test .opencode/plugins/hooks-bridge` after completing all 6. Steps 7-8 affect worker; run `pnpm test apps/worker -- waitingTime-helpers.test.ts` after completing both.

---

## Open Questions

- [ ] **file-guard as security guard**: `file-guard` blocks writes to sensitive files but uses simple path-matching (no regex complexity, low crash risk). Marking it as `isSecurityGuard: true` means an exception blocks file edits. Is the blocking behavior acceptable for a file-safety guard? The decision: **YES** — if a file path match throws, we'd rather deny than potentially write to `.env` uncheck.

---

## Risks

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| npm publish `deny` blocks CI scripts that use publish | Bajo | Alto | CI scripts should use `--dry-run` or explicit publish approval. The proposal explicitly notes this is the desired behavior change. |
| innerHTML regex false positive on `innerHTML = null` | Medio | Bajo | Blocks harmless assignments only (sets empty/boolean content). Acceptable trade-off. |
| hook-runner deny breaks editor workflow if guard is buggy | Bajo | Medio | Only affects hooks marked `isSecurityGuard: true`. Non-security hooks keep fail-safe. |
| DuelEntry.partner type breaks non-TypeScript consumers | Bajo | Bajo | Only used by TypeScript consumers in the codebase. All callers normalize with `normalizeAddress()`. |
| logger.warn spam for consistently broken tier config | Bajo | Bajo | Only one warning per unknown tierId call. Operators with config problems will see it immediately. |