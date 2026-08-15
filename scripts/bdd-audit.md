## BDD Audit Summary (2026-08-13)

### Current State
- **45 features in report** (out of 47 on disk — 2 excluded due to tag filter)
- **408 scenarios** total (out of ~425 on disk)
- **1,786 steps passed**
- **45 undefined steps** (no matching step def)
- **12 failed steps** (def exists but threw error)
- **100 skipped** (likely @skip tags)
- **30 ambiguous steps** (multiple regex matches)

### Auth Module (55 scenarios, 34 undefined, 34 skipped, 12 ambiguous)
- auth-balance.feature: 34 undefined steps — pseudo-Gherkin / spec-bypass pattern
  - e.g. `se llama readContract({ contract: Vault, function: balanceOf(...) })`
  - e.g. `el worker lo convierte a formato humano: formatUnits(balance, 6) = "42.500000"`
  - These don't call production code, just describe expected output
  - Need to either rewrite to use real step defs or add to auth-when.ts / auth-then.ts
- auth-deposit-errors.feature: NOT IN REPORT — needs @bdd tag
- auth-withdraw-errors.feature: NOT IN REPORT — needs @bdd tag

### Game-Resolution (73 scenarios, 1 undefined, 3 failed, 8 skipped, 9 ambiguous)
- FAILED:
  - Chess game moves (valid/invalid) — ChessGameManager.when() not wired to steps
  - Chess timeout draw — same issue
- UNDEFINED:
  - Chess anti-cheat timing detection — step def missing
- AMBIGUOUS:
  - 9 ambiguous steps — need to fix regex patterns

### Matchmaking (99 scenarios, 5 undefined, 2 failed, 16 skipped)
- ~5 undefined steps need step def implementation
- 2 failed steps need fix
- 16 skipped likely need implementation or keep as @skip

### Monitoring-Reliability (55 scenarios, 5 undefined, 7 failed, 42 skipped, 9 ambiguous)
- FAILED: All 7 are from graceful-shutdown.feature — pseudo-Gherkin steps about shutdown
  - e.g. "Shutdown detiene el reaper de duelos", "Shutdown se registra como completo"
- UNDEFINED:
  - Shutdown balance monitor, HTTP server, saga circuit breaker, saga compensation
- 42 skipped — large skip rate, need to implement or justify @skip

### Missing from report (need @bdd tag)
- auth-deposit-errors.feature (9 scenarios, tags: @critical @auth-deposit)
- auth-withdraw-errors.feature (8 scenarios, tags: @critical @auth-withdraw)

### Fix Priority
1. Add @bdd tags to auth-error features (2 files, 17 scenarios)
2. Fix undefined steps in auth-balance (34 steps) — rewrite to use real production code
3. Fix chess game-resolution failed steps (3 steps)
4. Fix monitoring-reliability gracefull shutdown (7 failed + 5 undefined)
5. Investigate ambiguous steps across domains
6. Investigate skipped scenarios