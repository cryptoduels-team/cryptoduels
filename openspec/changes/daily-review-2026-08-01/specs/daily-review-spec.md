# Delta: hooks-bridge + worker matchmaking

## ADDED Requirements

### Requirement: SEC-HOOKS-001 — Security guard fail-closed

The system MUST return `{ action: 'deny' }` when a hook with `isSecurityGuard: true` throws an exception. Non-security guards MUST retain fail-safe behavior — returning `{ action: 'allow' }` on exception. The function MUST short-circuit (prevents remaining hooks from executing) and emit a structured log with hook name and error.

Security-relevant guards (post-proposal follow-up): `secrets-guard`, `destructive-command-guard`, `git-conventions-guard`. Flag is opt-in.

#### Scenario: Security guard exception → deny

- GIVEN a guard with `isSecurityGuard: true` throws an Error
- WHEN `runHooks(hooks, input)` is called
- THEN returns `{ action: 'deny', message: 'Security guard exception: ...' }`
- AND remaining hooks are NOT executed

#### Scenario: Non-security guard exception → allow

- GIVEN a guard without `isSecurityGuard` flag throws an Error
- WHEN `runHooks(hooks, input)` is called
- THEN returns `{ action: 'allow' }` (fail-safe)
- AND remaining hooks continue executing

### Requirement: DCD-002 — npm publish regex deny

The system MUST use pattern `/^npm\s+publish\b(?!\s+--dry-run\b)/` to match npm publish commands except `--dry-run`. Matched commands return `{ action: 'deny' }` (previously `warn`).

Catches: bare `npm publish`, `npm publish --tag beta`, `npm publish @scope/pkg`.
Does not match: `npm publish --dry-run`, `npm publish --dry-run --tag beta`.

#### Scenario: npm publish → deny

- GIVEN command is `"npm publish --tag beta"`
- WHEN `matchRules(command, rules)` is evaluated
- THEN result is `{ action: 'deny' }`

#### Scenario: npm publish --dry-run → allow

- GIVEN command is `"npm publish --dry-run"`
- WHEN `matchRules(command, rules)` is evaluated
- THEN result is `undefined` (no rule matches)

### Requirement: SEC-003 — innerHTML XSS detection

Detect `innerHTML` assignments with dynamic content including function calls.
Pattern: `/innerHTML\s*(?:=\s*(?:[a-zA-Z_$][\w$]*(?:\s*\([^)]*\))?|\+=\s*\S)|\+=\s*\S)/`

#### Scenario: innerHTML = fn() → deny

- GIVEN content contains `element.innerHTML = getValue()`
- WHEN `matchRules(content, rules)` is evaluated
- THEN result is `{ action: 'deny', message: 'innerHTML with dynamic content...' }`

#### Scenario: innerHTML = "static" → allow

- GIVEN content contains `element.innerHTML = "safe static text"`
- WHEN `matchRules(content, rules)` is evaluated
- THEN result is `undefined`

### Requirement: GCC-004 — git push origin/main detection

The system MUST detect `git push` targeting `main`/`master` including slash notation.
Pattern: `(?:(?<=origin\/)|(?<![\w/]))` alternation — consistent with `destructive-command-guard.ts` line 17.

#### Scenario: git push origin/main → deny

- GIVEN command is `"git push origin/main"`
- WHEN `matchRules(command, rules)` is evaluated
- THEN result is `{ action: 'deny', message: 'Push to protected branch...' }`

#### Scenario: git push feature/main → allow

- GIVEN command is `"git push feature/main"`
- WHEN `matchRules(command, rules)` is evaluated
- THEN result is `undefined` (`e` before `/main` is not a protected ref)

---

## ADDED Requirements (Worker)

### Requirement: TYP-005 — DuelEntry.partner typed address

`DuelEntry.partner`: `` `0x${string}` `` instead of `string`. Caller already use `normalizeAddress()` → source-compatible. No scenarios — verified by TypeScript compilation.

### Requirement: LOG-006 — Unknown tier warning

The system MUST emit `logger.warn('waiting-time-unknown-tier', { tierId })` when `tierIdToTierUsdc` receives an unknown tierId. The fallback value of `1` (T1 shortest timeout) is still returned — fail-closed safety preserved.

#### Scenario: Unknown tierId → warn + fallback 1

- GIVEN `tierIdToTierUsdc(99)` is called (tier not in TIERS)
- THEN `logger.warn('waiting-time-unknown-tier', { tierId: 99 })` is called
- AND function returns `1`

- GIVEN `tierIdToTierUsdc(1)` is called (tier exists)
- THEN `logger.warn` is NOT called
- AND function returns the correct USDC value

### Requirement: DOC-007 — gameType invariant JSDoc

The system MUST document that `gameType: GameType | undefined` on `IMatchmakingQueue` signifies instant-mode (random game at pair time). No code changes — documentation only. (0 scenarios — doc-only change verified by inspection.)

---

## Verification Criteria (per Test Plan seams)

1. `runHooks` — SEC-HOOKS-001: unit tests (security guard throws → deny)
2. `matchRules` — DCD-002, SEC-003, GCC-004: unit tests with new regexes
3. `DuelEntry.partner` — TYP-005: TypeScript compilation
4. `tierIdToTierUsdc` — LOG-006: `logger.warn` spy; returns 1
5. `IMatchmakingQueue` JSDoc — DOC-007: interface inspection