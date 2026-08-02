# Exploration: Daily Review 2026-08-01 — Findings #908

## Summary

Daily Review surfaced 7 findings across two areas: **hooks-bridge tooling** (4 findings, HIGH/MED/MED/LOW severity) and **backend worker matchmaking** (3 findings, MED/LOW/LOW). The hooks-bridge findings are focused on the security guard run-loop, npm publish regex, innerHTML XSS detection, and git push lookbehind. The worker findings are a type fix for `DuelEntry.partner`, a warn+fallback for unknown tier IDs, and a documentation-only note about the gameType invariant.

---

## Current State

### Tooling hooks-bridge (`.opencode/plugins/hooks-bridge/`)

**Security guard execution model:**

- Hooks register via `registerHook()` at module load time. Hooks are sorted into arrays by event type in `registry.ts` (`preEditHooks`, `preBashHooks`, `preGitCommitHooks`, `preNpmHooks`, etc.).
- `index.ts` routes `tool.execute.before` to the appropriate hook array. For `edit`/`write` it runs `preEditHooks`; for `bash` it classifies the command (pre-commit, pre-npm, pre-bash) and runs the matching array.
- `runHooks()` in `hook-runner.ts` loops sequentially: calls each hook, catches exceptions and logs `allow` (fail-safe), times out at 2000ms returning `allow`. If any hook returns `deny`, it short-circuits and returns it. The function signature is `runHooks(hooks: HookConfig[], input: HookInput): Promise<HookResult | undefined>`.
- **CRITICAL GAP:** `HookConfig` has an `isSecurityGuard?: boolean` field (P7 already on `types.ts:33-35`), but `runHooks` does NOT check it. Both `logError` (line 24-30) and the catch block return `{ action: 'allow' }` for all hooks regardless of the security flag. The fail-closed behavior for security guards is not yet wired into the runner.

**npm publish regex:**

- `destructive-command-guard.ts:38` has: `pattern: /^npm\s+publish(?:\s+--(?!dry-run)\w+)*\s*$/` with `action: 'warn'`.
- This pattern only catches bare `npm publish` — it does NOT catch `npm publish --tag beta`, `npm publish --tag latest --access public`, or scoped package publish `npm publish @scope/pkg`.
- The pattern also does not allow dry-run (it warns but doesn't explicitly allow `npm publish --dry-run`).
- The fix `/^npm\s+publish\b(?!\s+--dry-run\b)/` is simpler: match all npm publish except those with `--dry-run`. The action should change from `warn` to `deny` for security (publishing is genuinely risky).

**innerHTML regex:**

- `secrets-guard.ts:52` already has: `pattern: /innerHTML\s*(?:=\s*[a-zA-Z_$][\w$]*\s*[;)]|\+=\s*\S)/`
- This correctly detects `innerHTML = dynamicContent` (variable assignment), `obj.prop.innerHTML = ref`, and `innerHTML += dynamic`.
- It does NOT match `innerHTML = "static"` because `"static"` fails `[a-zA-Z_$][\w$]*`.
- However, it misses `innerHTML = fn()` (function call). The suggested variant `/innerHTML\s*(?:=\s*[a-zA-Z_$][\w$]*|\+=\s*\S)/` also doesn't catch function calls. A more general fix would include optional parentheses: `[a-zA-Z_$][\w$]*(?:\s*\([^)]*\))?` to catch `fn()` patterns.
- Member access like `obj.innerHTML` and `arr[0].innerHTML` are NOT matched because the regex needs the pattern to appear anywhere in content — the `matchString` function uses `pattern.test(target)` which searches the entire content. But since it's not anchored with `^/$`, it should work on arbitrary content. Let me verify... Yes, `test()` searches the whole string, so `obj.innerHTML = val` would match.

**git-conventions-guard push lookbehind:**

- `git-conventions-guard.ts:17`: `pattern: /^git\s+push\b[^;&|]*(?<![\w/])(?:main|master)(?![\w-])/`
- The negative lookbehind `(?<![\w/])` before `main/master` makes `main` a complete ref segment.
- For `git push origin/main`, after matching `git push origin/`, the next char is `m` from `main`. The `[^;&|]*` matches `origin/` but then `(?<![\w/])` checks if the char before `m` is NOT `[\\w/]` — the char before `m` IS `/`, so the lookbehind PREVENTS the match. This is intentional — it blocks `git push origin/main`.
- The destructive-command-guard at line 17 has the same lookbehind: `(?:(?<=origin\/)|(?<![\w/]))` — an alternation that says "either preceded by `origin/` OR not preceded by word/slash chars". This correctly handles both `git push ... origin/main` and `git push ... main`.
- The fix requested is to synchronize: the `(?<![\w/])` alone blocks `origin/main` correctly, but the issue finding says it should also explicitly handle it. The proposed `(?:(?<=origin\/)|(?<![\w/]))` adds an explicit match for the `origin/` case.
- Actually, looking more carefully, the current `(?<![\w/])` is correct for the git-conventions guard — it WILL block `git push origin/main` (because `/` is in `[\w/]`). The issue finding might be about making the intent explicit and consistent with destructive-command-guard. The change is cosmetic + consistency.

### Backend worker matchmaking (`apps/worker/src/`)

**DuelEntry.partner type:**

- `interfaces.ts:42`: `readonly partner: string;`
- All other address fields in the matchmaking interfaces use `` `0x${string}` `` (PlayerEntry.address, MatchResult fields, IMatchmakingQueue.addPlayer parameters, etc.).
- Both consumers (`queue.ts:273` and `redis-queue.ts` where partner is stored) set `partner` to an address that has already been normalized via `normalizeAddress()`. The normalized address is always `` `0x${string}` ``.
- The fix: change `partenr: string` → `readonly partner: \`0x${string}\`` for type safety and consistency.

**tierIdToTierUsdc warn:**

- `waitingTime-helpers.ts:34-39`: `tierIdToTierUsdc` does `.find()` on `TIERS` and falls back to `1` for unknown tiers.
- The worker logger is at `src/logger.ts` — JSON structured format with `info()`, `warn()`, `error()`, `debug()` methods. Log format: `{ action: string, timestamp: string, level: LogLevel, ...details }`.
- The fix: add `logger.warn('waiting-time-unknown-tier', { tierId })` before the fallback and keep fallback 1.

**gameType invariant documentation:**

- `PlayerEntry.gameType: GameType | undefined` — `undefined` means instant-mode bucket.
- `MatchResult.gameType: GameType` — always concrete (instant resolved at pair time).
- `DuelEntry.gameType: GameType` — always concrete (set at pair time).
- `IMatchmakingQueue.addPlayer(gameType: GameType | undefined)` — accepts undefined.
- `instant-game-picker.ts:43`: `parseStoredGameType(raw)` returns `GameType | undefined` — `'instant'` literal maps back to `undefined`.
- This invariant already exists in `PlayerEntry` (line 24 comment) and `IMatchmakingQueue.addPlayer` (lines 53-55 JSDoc).
- The recommendation is to add a comment to `IMatchmakingQueue`'s public contract. No code changes needed.

---

## Affected Areas

| File | Severity | Change |
|------|----------|--------|
| `.opencode/plugins/hooks-bridge/lib/hook-runner.ts` | HIGH | Wire `isSecurityGuard` flag — deny on exception for security hooks |
| `.opencode/plugins/hooks-bridge/types.ts` | P7 (already done) | `isSecurityGuard?: boolean` added to `HookConfig` |
| `.opencode/plugins/hooks-bridge/hooks/destructive-command-guard.ts:38` | MED | Fix npm publish regex + change action |
| `.opencode/plugins/hooks-bridge/hooks/secrets-guard.ts:52` | MED | Strengthen innerHTML regex to catch fn() |
| `.opencode/plugins/hooks-bridge/hooks/git-conventions-guard.ts:17` | LOW | Sync lookbehind with destructive-command-guard |
| `apps/worker/src/infra/interfaces.ts:42` | MED | `DuelEntry.partner: string` → `` `0x${string}` `` |
| `apps/worker/src/matchmaking/waitingTime-helpers.ts` | LOW | Add `logger.warn` on unknown tier |
| `apps/worker/src/infra/interfaces.ts` (IMatchmakingQueue JSDoc) | LOW | Document gameType undefined invariant |

## Test Plan Validation

### Seam 1: `matchRules(content, rules, filePath?)` → `HookResult | undefined`
- Current: returns first matching rule's result or `undefined` (line 48)
- Test: `undefined` when no rule matches — PASS

### Seam 2: `runHooks(hooks, input)` → `HookResult | undefined` — security guards deny on exception
- Current: ALL exceptions → `allow` (fail-safe). This is the bug.
- Fix: check `hook.isSecurityGuard` in the catch block; if security guard → return `{ action: 'deny', message: `Hook exception: ${err}` }`
- Risk: minimal — only changes exception handling path

### Seam 3: `addPlayer(address, tierId, gameType)` → `AddResult`
- Already returns `AddResult` in queue.ts. No changes needed.
- `DuelEntry.partner` type change is source-compatible (all callers already pass `0x${string}`).

### Seam 4: `tryMatch(tierId, gameType)` → `MatchResult | null`
- Already returns `MatchResult | null`. No changes needed.

### Seam 5: `tierIdToTierUsdc(tierId)` → `number` — warn on unknown
- Current: silently returns 1 (fail-closed, good for safety).
- Fix: add `logger.warn()` call before returning 1.
- Test: ensure `logger.warn` is called with correct key + tierId.

### Seam 6: `parseStoredGameType(raw)` → `GameType | undefined`
- Current: returns `undefined` for `'instant'` and `undefined` input, and numeric GameType otherwise.
- No changes needed — already correct.

---

## Approach

### 1. HIGH: `hook-runner.ts` security guard fail-closed

**Approach:** Modify `runHooks()` / `logError()` to check `config.isSecurityGuard` and return `deny` on exception for security hooks.

```typescript
// In runHooks catch block:
} catch (err) {
  // Security guards fail-closed — exceptions become denies
  // Non-security hooks remain fail-safe (allow)
  if (config.isSecurityGuard) {
    logSecurityGuardException(config.name, err);
    return { action: 'deny' as const, message: `Security guard exception: ${err}` };
  }
  logError(config.name, err);
}
```

**Where:** `hook-runner.ts:53-55` (catch block)

**Notes:**
- Existing hooks need `isSecurityGuard: true` to benefit (secrets-guard, solidity-guard, evidence-guard, file-guard, etc.)
- destructive-command-guard should also be a security guard.
- Non-security hooks (code-hygiene, format-on-save, commit-quality, etc.) continue fail-safe.

### 2. MED: npm publish regex fix

**Current:**
```
/^npm\s+publish(?:\s+--(?!dry-run)\w+)*\s*$/
```

**Fix:**
```
/^npm\s+publish\b(?!\s+--dry-run\b)/
```
- Change action from `warn` to `deny`.
- Simple negative lookahead: denies everything except `npm publish --dry-run ...`.
- Catches: `npm publish --tag beta`, `npm publish --tag latest --access public`, `npm publish @scope/pkg`, bare `npm publish`.

### 3. MED: innerHTML regex strengthen

**Current:**
```
/innerHTML\s*(?:=\s*[a-zA-Z_$][\w$]*\s*[;)]|\+=\s*\S)/
```

**Fix:**
```
/innerHTML\s*(?:=\s*(?:[a-zA-Z_$][\w$]*(?:\s*\([^)]*\))?|\+=\s*\S)|\+=\s*\S)/
```

Or more clean:
```
/innerHTML\s*=(?:\s*(?:[a-zA-Z_$][\w$]*(?:\s*\([^)]*\))?|\+=\s*\S))/
```

Actually, re-reading the finding more carefully — the current pattern already has the `\+=\s*\S` alternative in the alternation. The `=(?: ... )` form is cleaner. Let me keep it simple:

```
/innerHTML\s*(?:=\s*(?:[a-zA-Z_$][\w$]*(?:\s*\([^)]*\))?|\+=\s*\S)|\+=\s*\S)/
```

This handles:
- `innerHTML = dynamicContent` → `[a-zA-Z_$][\w$]*`
- `innerHTML = fn()` → `[a-zA-Z_$][\w$]*\s*\([^)]*\)`
- `innerHTML += anything` → `\+=\s*\S`

### 4. LOW: git push lookbehind sync

**Current:**
```
/^git\s+push\b[^;&|]*(?<![\w/])(?:main|master)(?![\w-])/
```

**Fix:**
```
/^git\s+push\b[^;&|]*(?:(?<=origin\/)|(?<![\w/]))(?:main|master)(?![\w-])/
```

This is cosmetic + consistency with destructive-command-guard's line 17.

### 5. MED: DuelEntry.partenr type

Change line 42 in `interfaces.ts`:
```typescript
readonly partner: string;
→ readonly partner: `0x${string}`;
```

All callers already pass `0x${string}` from `normalizeAddress()`. Zero breaking change.

### 6. LOW: Warning for unknown tier

Add to `waitingTime-helpers.ts:34-38`:
```typescript
function tierIdToTierUsdc(tierId: number): number {
  const tier = TIERS.find((t) => t.id === tierId);
  if (!tier) {
    logger.warn('waiting-time-unknown-tier', { tierId });
    return 1; // Fallback to T1 (shortest timeout)
  }
  return Number(tier.entryAmount / 1_000_000n);
}
```

### 7. LOW: gameType invariant documentation

Add JSDoc comment to `IMatchmakingQueue` interface in `interfaces.ts` explaining the `undefined` gameType convention for instant-mode. The JSDoc is already present on `addPlayer` and `tryMatch` — the finding suggests making it more prominent in the interface-level doc or on the `gameType` fields.

---

## Recommendation

All 7 findings are actionable with minimal scope:

1. **hook-runner.ts fail-closed**: Core change (~8 lines). Highest value — prevents security bypass on exception.
2. **npm publish regex**: One-line change. High visibility fix.
3. **innerHTML regex**: One-line change. XSS detection improvement.
4. **git push lookbehind**: One-line change. Consistency only.
5. **DuelEntry.partner**: One type change. Zero runtime impact.
6. **Unknown tier warn**: ~3 lines. Observability improvement.
7. **gameType doc**: JSDoc only. Documentation.

Estimated total: ~35-40 lines changed across 7 files. Low risk, all changes are either: type narrowing, regex tightening, or logging additions. No behavioral changes except fail-closed security guard.

---

## Ready for Proposal

**Yes.** All findings are well-scoped. The orchestrator can proceed to spec writing. Key points for the user:

1. The `isSecurityGuard` wiring is the only non-obvious change — all existing hooks need to opt-in to fail-closed via `isSecurityGuard: true`. The proposal should list which hooks are security-relevant.
2. The npm publish regex change from `warn` to `deny` is a behavior change — users who run `npm publish` today will get blocked, not just warned.
3. The innerHTML regex strengthen may catch some edge cases (e.g., `innerHTML = computeValue()` with complex expressions). Worth flagging.
4. The `DuelEntry.partner` type change is source-compatible but the test that specifically tests `DuelEntry` shape (`dual-entry-partner-type.test.ts`) will fail and need the type updated.

---

## Key Learnings

1. The hooks-bridge already has the isSecurityGuard field in HookConfig types but the runHooks function does not yet check it.
2. Both worker queue implementations delegate tryMatch to separate methods and use normalizeAddress before storing addresses in inDuel maps.
3. The worker logger uses JSON structured format with bigIntReplacer to handle BigInt serialization before writing to stdout.
4. The gameType undefined invariant for instant-mode is consistently implemented across IMatchmakingQueue, MatchmakingQueue, and RedisMatchmakingQueue.
5. The npm publish regex pattern with optional flags is fragile because it requires explicit escaping of every known flag rather than using negative lookahead.