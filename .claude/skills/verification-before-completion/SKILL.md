---
name: verification-before-completion
description: Use when about to claim work is complete, fixed, or passing, before committing or creating PRs - requires running verification commands and confirming output before making any success claims; evidence before assertions always
trigger: "cuando vayas a afirmar que el trabajo esta completo, ANTES de commit o PR"
scope: shared
auto_invoke:
  - "verificar antes de commit"
  - "confirmar que tests pasan"
  - "validar antes de crear PR"
  - "evidencia antes de afirmaciones"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# Verification Before Completion

> Verificado: 2026-05-01 (Vitest 4.1+ `--reporter=agent`, Biome 2.4, Hardhat 3 — principios EVERGREEN)

## Overview

Claiming work is complete without verification is dishonesty, not efficiency.

**Core principle:** Evidence before claims, always.

**Violating the letter of this rule is violating the spirit of this rule.**

## The Iron Law

```
NO COMPLETION CLAIMS WITHOUT FRESH VERIFICATION EVIDENCE
```

If you haven't run the verification command in this message, you cannot claim it passes.

## The Gate Function

```
BEFORE claiming any status or expressing satisfaction:

1. IDENTIFY: What command proves this claim?
2. RUN: Execute the FULL command (fresh, complete)
3. READ: Full output, check exit code, count failures
4. VERIFY: Does output confirm the claim?
   - If NO: State actual status with evidence
   - If YES: State claim WITH evidence
5. ONLY THEN: Make the claim

Skip any step = lying, not verifying
```

## Common Failures

| Claim | Requires | Not Sufficient |
|-------|----------|----------------|
| Tests pass | Test command output: 0 failures | Previous run, "should pass" |
| Linter clean | Linter output: 0 errors | Partial check, extrapolation |
| Build succeeds | Build command: exit 0 | Linter passing, logs look good |
| Bug fixed | Test original symptom: passes | Code changed, assumed fixed |
| Regression test works | Red-green cycle verified | Test passes once |
| Agent completed | VCS diff shows changes | Agent reports "success" |
| Requirements met | Line-by-line checklist | Tests passing |

## Red Flags - STOP

- Using "should", "probably", "seems to"
- Expressing satisfaction before verification ("Great!", "Perfect!", "Done!", etc.)
- About to commit/push/PR without verification
- Trusting agent success reports
- Relying on partial verification
- Thinking "just this once"
- Tired and wanting work over
- **ANY wording implying success without having run verification**

## Rationalization Prevention

| Excuse | Reality |
|--------|---------|
| "Should work now" | RUN the verification |
| "I'm confident" | Confidence ≠ evidence |
| "Just this once" | No exceptions |
| "Linter passed" | Linter ≠ compiler |
| "Agent said success" | Verify independently |
| "I'm tired" | Exhaustion ≠ excuse |
| "Partial check is enough" | Partial proves nothing |
| "Different words so rule doesn't apply" | Spirit over letter |

## Key Patterns

**Tests:**
```
✅ [Run test command] [See: 34/34 pass] "All tests pass"
❌ "Should pass now" / "Looks correct"
```

CryptoDuels — comandos canonicos para verificacion (en este orden):
```bash
# Worker (Vitest 4.1+)  -- usar reporter=agent para output token-efficient
cd apps/worker && npx vitest run --reporter=agent

# Frontend (Vitest + React Testing Library)
cd apps/web && npx vitest run --reporter=agent

# Contratos (Hardhat 3 + node:test)
cd contracts && npx hardhat test           # solidity + nodejs
cd contracts && npx hardhat test nodejs    # solo TS/node:test
cd contracts && npx hardhat test solidity  # solo .t.sol

# Lint (Biome 2.4) -- exit code != 0 si hay errores
pnpm exec biome check .
# CI mode (mas estricto, falla en warnings con --error-on-warnings):
pnpm exec biome ci .

# Build (frontend + worker)
cd apps/web && pnpm run build
cd apps/worker && pnpm run build
```

Nota Vitest 4: el reporter `agent` (alias de `minimal`) se auto-activa cuando detecta entorno AI agent y reduce drasticamente tokens. Si no lo detecta, pasarlo explicito.

**Regression tests (TDD Red-Green):**
```
✅ Write → Run (pass) → Revert fix → Run (MUST FAIL) → Restore → Run (pass)
❌ "I've written a regression test" (without red-green verification)
```

**Build:**
```
✅ [Run build] [See: exit 0] "Build passes"
❌ "Linter passed" (linter doesn't check compilation)
```

**Requirements:**
```
✅ Re-read plan → Create checklist → Verify each → Report gaps or completion
❌ "Tests pass, phase complete"
```

**Agent delegation:**
```
✅ Agent reports success → Check VCS diff → Verify changes → Report actual state
❌ Trust agent report
```

**Smart contracts (CryptoDuels) — runtime > tests:**
```
✅ Tests verdes  + invariante on-chain verificada:
   sum(playerBalances) + sum(escrows) == USDC.balanceOf(contract)
   (post-deploy Saigon o en test stateful/foundry invariant)
❌ "Tests pasan" sin verificar la invariante de fondos
```
La invariante de contabilidad es la unica garantia de solvencia. Los tests unitarios pueden pasar y aun asi haber un leak. Si la skill se aplica a contracts/, exigir esta invariante antes de declarar el trabajo "completo".

## Why This Matters

From 24 failure memories:
- your human partner said "I don't believe you" - trust broken
- Undefined functions shipped - would crash
- Missing requirements shipped - incomplete features
- Time wasted on false completion → redirect → rework
- Violates: "Honesty is a core value. If you lie, you'll be replaced."

## When To Apply

**ALWAYS before:**
- ANY variation of success/completion claims
- ANY expression of satisfaction
- ANY positive statement about work state
- Committing, PR creation, task completion
- Moving to next task
- Delegating to agents

**Rule applies to:**
- Exact phrases
- Paraphrases and synonyms
- Implications of success
- ANY communication suggesting completion/correctness

## The Bottom Line

**No shortcuts for verification.**

Run the command. Read the output. THEN claim the result.

This is non-negotiable.

## Cross-References

| Skill | Relacion | Cuando leer |
|-------|----------|-------------|
| `test-driven-development` | Red-green-refactor — la verificacion es el paso final del ciclo | Verificar ciclo TDD completo |
| `testing-patterns` | Suite completa de tests unitarios/integracion a correr | Verificar cobertura antes de PR |
| `solidity-testing` | Comandos de verificacion para contratos Hardhat | Pre-deploy verificacion |
| `e2e-testing-patterns` | Flujos E2E para verificar funcionalidad end-to-end | Antes de release |
| `systematic-debugging` | Si la verificacion falla, volver a investigar root cause | Cuando un test no pasa |
