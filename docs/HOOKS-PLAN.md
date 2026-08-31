# Hooks Rebuild Plan

> **STATUS (2026-08-31): historical plan, executed and superseded.** The
> rebuild shipped, but reality diverged from this document: the plugin now
> runs **15 hooks**, not 8 — the authoritative current-state reference is
> `docs/HOOKS-INVENTORY.md`. Several hooks marked "Discarded" below shipped
> anyway (`dependency-watch`, `evidence-guard`, `auto-test-runner`,
> `shared-types-change`, `file-guard`, `solidity-compile-check`). The
> architecture, event flow, core types and design decisions below remain
> accurate for what exists; counts and hook lists do not.

> SDD artifact for change `hooks-rebuild`. Generated 2026-06-18.
> Branch: `feature/hooks-rebuild`

## Context

The previous hooks system (37 hook scripts + 1 lib) was deleted
after recurring timeouts caused by a corrupted `lib/emit.sh`. Root causes:

1. Bash scripts via `spawnSync("bash", [script])` on Windows 11: ~50-100ms
   overhead per hook, CRLF corruption risk, jq/perl/grep not guaranteed.
2. 15 of 37 hooks were orphaned (never wired in the bridge).
3. No internal timeout — if a hook hung, the bridge killed it at 10s.
4. No fail-safe — `ERR` trap + `hook_emit_deny` created infinite loops.
5. No tests for hook logic (only 1 schema validation test).

## Decision: TypeScript Native

OpenCode is a Node.js application. The plugin system is TypeScript. Forcing
bash scripts via `spawnSync` fights the platform. The rebuild uses TypeScript
natively inside the plugin.

| Aspect | Previous (bash) | New (TypeScript) |
|--------|-----------------|-------------------|
| Language | Bash via spawnSync | TypeScript native |
| Platform | Git Bash (fragile on Windows) | Node.js (native to OpenCode) |
| CRLF | Recurring corruption | Not applicable |
| Dependencies | jq, perl, grep with specific flags | Node.js built-ins + npm packages |
| Testing | 1 schema test, 0 logic tests | Vitest, each hook with full tests |
| Timeout | 10s external, no internal | Promise.race with 2000ms per hook |
| Fail-safe | ERR trap caused infinite loops | try/catch, default = allow |
| Count | 37 hooks + 1 lib (15 orphaned) | 8 consolidated hooks |
| Performance | ~50-100ms spawn × 37 hooks | <5ms per hook (function call) |

## Architecture

### File structure

```
.opencode/plugins/hooks-bridge/
├── index.ts              # Entry point: registers listeners, routes events
├── types.ts              # HookInput, HookResult, Hook, HookConfig
├── lib/
│   ├── hook-runner.ts    # Executes hooks with timeout + fail-safe
│   └── patterns.ts       # Helpers: regex matchers, file type checks
├── hooks/
│   ├── secrets-guard.ts
│   ├── destructive-command-guard.ts
│   ├── git-conventions.ts
│   ├── code-hygiene.ts
│   ├── solidity-guard.ts
│   ├── design-tokens.ts
│   ├── format-on-save.ts
│   └── commit-quality.ts
└── __tests__/
    ├── hook-runner.test.ts
    ├── secrets-guard.test.ts
    ├── destructive-command-guard.test.ts
    ├── git-conventions.test.ts
    ├── code-hygiene.test.ts
    ├── solidity-guard.test.ts
    ├── design-tokens.test.ts
    ├── format-on-save.test.ts
    └── commit-quality.test.ts
```

### Event flow

```
tool.execute.before(event)
    │
    ▼
┌─────────────┐
│   Router    │  tool === 'edit'/'write' → PRE_EDIT hooks
│   (index)   │  tool === 'bash' → PRE_BASH hooks (with command parsing)
└──────┬──────┘
       │
       ▼
┌─────────────┐
│ HookRunner  │  for each hook in sequence:
│             │    result = await Promise.race([hook(input), timeout(2000)])
│             │    if exception → result = { action: 'allow' }
│             │    if result.action === 'deny' → return immediately
│             │    if result.action === 'warn' → log + continue
└──────┬──────┘
       │
       ▼
   All hooks passed → proceed (return undefined)
   OR deny → return { error: result.message }
```

### Core types

```typescript
export type ToolType = 'edit' | 'write' | 'bash';

export interface HookInput {
  tool: ToolType;
  filePath?: string;
  content?: string;
  command?: string;
  oldContent?: string;
}

export type HookAction = 'allow' | 'warn' | 'deny';

export interface HookResult {
  action: HookAction;
  message?: string;
}

export type Hook = (input: HookInput) => HookResult | Promise<HookResult>;

export interface HookConfig {
  name: string;
  events: ('pre-edit' | 'post-edit' | 'pre-bash' | 'pre-commit' | 'pre-npm')[];
  hook: Hook;
  timeout?: number;  // default 2000
}
```

### HookRunner design

```typescript
export async function runHooks(
  hooks: HookConfig[],
  input: HookInput
): Promise<HookResult | undefined> {
  for (const config of hooks) {
    const start = Date.now();
    try {
      const result = await Promise.race([
        config.hook(input),
        timeout(config.timeout ?? 2000),
      ]);
      const duration = Date.now() - start;
      logExecution(config.name, result, duration);
      if (result.action === 'deny') return result;
    } catch (err) {
      logError(config.name, err);
    }
  }
  return undefined;
}
```

## The 8 Consolidated Hooks

### Hook 1: secrets-guard (CRÍTICA)

| Field | Value |
|-------|-------|
| Events | pre-edit |
| Consolidates | security-gate.sh + output-secrets-scanner.sh |
| Action | deny on match |

**Rules:**
- Private key (64 hex chars with 0x prefix)
- API key patterns (AWS: AKIA..., GitHub: ghp_..., generic: api_key=)
- `eval()` with dynamic content (string concatenation or template literal)
- `innerHTML` assignment with non-static content
- Weak hashes (MD5, SHA1) for password storage

### Hook 2: destructive-command-guard (CRÍTICA)

| Field | Value |
|-------|-------|
| Events | pre-bash |
| Consolidates | bash-pretool-guard.sh + inline-eval-guard.sh |
| Action | deny on match |

**Rules:**
- `rm -rf /` or `rm -rf ~` or `rm -rf /*` (root deletion)
- `git push --force` to main/master
- `git reset --hard` on main/master
- Fork bombs (`:(){ :|:& };:`)
- `npm publish` without --dry-run first (warn)
- `node -e` with `rmSync`, `child_process`, `execSync` in eval
- `DROP TABLE` in inline SQL

### Hook 3: git-conventions (ALTA)

| Field | Value |
|-------|-------|
| Events | pre-bash (git commit/push), pre-npm |
| Consolidates | main-branch-guard.sh + conventional-commit-check.sh + pnpm-enforcement.sh |
| Action | deny on violation |

**Rules:**
- Commit on main/master → deny
- Non-conventional commit message → deny (type(scope): description)
- `npm` or `yarn` instead of `pnpm` → deny
- Push to main/master → deny

### Hook 4: code-hygiene (ALTA)

| Field | Value |
|-------|-------|
| Events | post-edit, pre-commit |
| Consolidates | console-log-guard.sh + todo-fixme-guard.sh + forward-ref-guard.sh + file-size-guard.sh |
| Action | warn (post-edit), deny (pre-commit) |

**Rules:**
- `console.log` in .ts/.tsx (console.error/warn allowed)
- `TODO`, `FIXME`, `XXX`, `HACK` new additions
- `forwardRef` usage (React 19 — pass ref as prop)
- File exceeds 400 lines (AGENTS.md rule)

### Hook 5: solidity-guard (ALTA)

| Field | Value |
|-------|-------|
| Events | pre-edit (on .sol files), post-edit |
| Consolidates | unlimited-approval-guard.sh + randomness-source-guard.sh + bigint-math-order-guard.sh + assert-mock-mode-guard.sh |
| Action | deny on critical, warn on suspicious |

**Rules:**
- `approve(spender, type(uint256).max)` or `MaxUint256` → deny
- `Math.random` as seed → deny
- `block.timestamp` / `block.number` as randomness seed → deny
- BigInt divide-before-multiply pattern → warn
- Mock files without `assertMockMode()` call → warn

### Hook 6: design-tokens (MEDIA)

| Field | Value |
|-------|-------|
| Events | post-edit |
| Consolidates | hex-literal-detector.sh + casino-terminology-guard.sh |
| Action | warn |

**Rules:**
- Hex color literal in .tsx/.ts (`bg-[#...]`, `color: #...`) → warn
- Casino terminology in source code (not in docs/*.md): casino, bet, gamble, wager, jackpot, roulette, slot machine → warn

### Hook 7: format-on-save (MEDIA)

| Field | Value |
|-------|-------|
| Events | post-edit |
| Consolidates | biome-format.sh + typecheck-on-save.sh + solhint-on-sol-edit.sh + solidity-compile-check.sh |
| Action | allow (enhancement, never blocks) |

**Rules:**
- After editing .ts/.tsx/.js/.jsx → run `biome format` via execFile
- After editing .sol → run `solhint` via execFile
- Timeout 3000ms (longer than default, formatting takes time)
- If Biome/solhint not installed → allow silently

### Hook 8: commit-quality (MEDIA)

| Field | Value |
|-------|-------|
| Events | pre-bash (git commit) |
| Consolidates | security-audit-precommit.sh + biome-lint-precommit.sh |
| Action | deny on errors |

**Rules:**
- Run `pnpm audit --audit-level moderate` → deny if vulns found
- Run `biome lint` on staged files → deny if lint errors
- Timeout 5000ms (audit takes time)

## Discarded Hooks (15 + 2 = 17)

| Hook | Reason |
|------|--------|
| file-guard.sh | .agentignore does not exist in OpenCode |
| enforce-skills-reminder.sh | Skill loading is agent responsibility, not a hook |
| scope-drift.sh | Requires external state (plan vs diff), too complex for hook |
| skill-sync-reminder.sh | Cosmetic reminder, not blocking |
| notify-stop.sh | OpenCode does not expose Stop event |
| convention-reminder.sh | Logic moved to git-conventions + code-hygiene |
| auto-test-runner.sh | Requires file→test mapping knowledge, fragile |
| shared-types-change.sh | Edge case, better as warning in code-hygiene |
| session-start-context.sh | OpenCode does not expose SessionStart event |
| identity-reinjection.sh | OpenCode handles identity internally |
| agentation-check.sh | HTTP polling, not a tooling hook |
| evidence-guard.mjs | Review logic, not daily tooling |
| dependency-watch.mjs | Better as CI script than hook |
| console-log-guard.sh (post-edit variant) | Consolidated into code-hygiene |
| biome-lint-precommit.sh | Consolidated into commit-quality |

## Requirements

### Functional

| ID | Requirement |
|----|-------------|
| RF-01 | Plugin TypeScript native in .opencode/plugins/, no spawnSync/execSync |
| RF-02 | Hook contract: (input: HookInput) => HookResult, action allow/warn/deny |
| RF-03 | Fail-safe: exception → allow, never blocks editor |
| RF-04 | Timeout: Promise.race 2000ms per hook, timeout → allow + log |
| RF-05 | Router: edit/write → pre-edit, bash → pre-bash, first deny cortocircuits |
| RF-06 | 8 hooks, each <100 lines, each with unique purpose, no overlap |

### Non-functional

| ID | Requirement |
|----|-------------|
| RNF-01 | <50ms total combined latency p99, <5ms individual p99, no sync I/O |
| RNF-02 | No Git Bash/jq/perl deps, paths via path.join(), no CRLF issues |
| RNF-03 | Vitest tests, 80% coverage min, happy path + edge + error + timeout |
| RNF-04 | JSON log to console.error, deny always logged, allow logged if >10ms |

## Scenarios

| ID | Scenario |
|----|----------|
| ESC-01 | Private key in edited file → secrets-guard denies |
| ESC-02 | Hook throws TypeError → plugin catches, allows edit, logs error |
| ESC-03 | Hook exceeds 2000ms → Promise.race resolves allow, logs timeout |
| ESC-04 | `rm -rf /` command → destructive-command-guard denies |
| ESC-05 | Commit on main → git-conventions denies |
| ESC-06 | console.log in staged file → code-hygiene warns (commit proceeds) |
| ESC-07 | approve MaxUint256 in .sol → solidity-guard denies |
| ESC-08 | Hex literal in .tsx → design-tokens warns |

## Implementation Tasks

### Phase 0: Plan document

| Task | Description |
|------|-------------|
| T0.1 | Write docs/HOOKS-PLAN.md (this file) |

### Phase 1: Infrastructure

| Task | Description |
|------|-------------|
| T1.1 | Create directory structure + types.ts |
| T1.2 | Implement lib/hook-runner.ts (timeout + fail-safe + logging) |
| T1.3 | Write tests for hook-runner.ts |
| T1.4 | Implement lib/patterns.ts (matchRules, isFileType, extractStagedFiles) |
| T1.5 | Implement index.ts (register listeners, router) |

### Phase 2: Critical hooks

| Task | Description |
|------|-------------|
| T2.1 | secrets-guard with TDD |
| T2.2 | destructive-command-guard with TDD |
| T2.3 | git-conventions with TDD |

### Phase 3: Quality hooks

| Task | Description |
|------|-------------|
| T3.1 | code-hygiene with TDD |
| T3.2 | solidity-guard with TDD |

### Phase 4: Enhancement hooks

| Task | Description |
|------|-------------|
| T4.1 | design-tokens with TDD |
| T4.2 | format-on-save with TDD |
| T4.3 | commit-quality with TDD |

### Phase 5: Integration and documentation

| Task | Description |
|------|-------------|
| T5.1 | Connect all hooks in index.ts, verify router |
| T5.2 | Run full test suite, verify 80% coverage |
| T5.3 | Update HOOKS-INVENTORY.md |
| T5.4 | Update AGENTS.md hooks reference |

### Dependency graph

```
T0.1 → T1.1 → T1.2 → T1.3 → T1.4 → T1.5
                                      ↓
                 T2.1 → T2.2 → T2.3
                                    ↓
                         T3.1 → T3.2
                                    ↓
                         T4.1 → T4.2 → T4.3
                                    ↓
                         T5.1 → T5.2 → T5.3 → T5.4
```

### Estimated timeline

| Phase | Tasks | Sessions |
|-------|-------|----------|
| Phase 0 | 1 | 1 |
| Phase 1 | 5 | 1 (3-4h) |
| Phase 2 | 3 | 3 (1 hook/session with TDD) |
| Phase 3 | 2 | 2 |
| Phase 4 | 3 | 3 |
| Phase 5 | 4 | 1 (2h) |
| **Total** | **18** | **~11 sessions, ~21h** |

### Suggested cadence

1 hook per session with full TDD (RED → GREEN → REFACTOR). This allows:
- Careful review of each hook before advancing
- Feedback between sessions (adjust before next hook)
- No context saturation with too much code per session

```
Session 1:  T0.1 + T1.1-T1.5 (plan + infrastructure)
Session 2:  T2.1 (secrets-guard with TDD)
Session 3:  T2.2 (destructive-command-guard with TDD)
Session 4:  T2.3 (git-conventions with TDD)
Session 5:  T3.1 (code-hygiene with TDD)
Session 6:  T3.2 (solidity-guard with TDD)
Session 7:  T4.1 (design-tokens with TDD)
Session 8:  T4.2 (format-on-save with TDD)
Session 9:  T4.3 (commit-quality with TDD)
Session 10: T5.1-T5.4 (integration + docs)
```

## Design Decisions

| Decision | Choice | Reason |
|----------|--------|--------|
| One plugin or many | One plugin, multiple hooks | Single registration point, single timeout budget |
| Sequential or parallel hooks | Sequential | Predictable, first deny short-circuits |
| State between hooks | No state | Each hook is pure function, no side effects |
| External config (JSON rules) | Inline in TS | No I/O, changes versioned with code |
| Logging | console.error JSON | OpenCode captures plugin stderr |
| File content access | input.content parameter | No fs.readFileSync needed |
| Biome execution | execFile async with timeout | Format is enhancement, never blocks |
| Hook order | Critical → quality → enhancement | Deny on critical issues first, warn on quality later |
