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

> Verificado: 2026-10-06 (Vitest ^5.0.1 GA, Biome ^2.5.14, TypeScript ~6.0.3, Hardhat ^3.17.0 + rocketh ^0.21.0, viem ^2.56.x (repo pin: 2.56.7; npm latest: 2.57.3 — gap documented), Zod ^4.6, pino 10, jscpd 5.4 DRY gate, Stryker ^10.0.0 — principios EVERGREEN)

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

### Failing Tests Policy — No `.skip` sin issue

```
❌ test.skip("this fails, will fix later")   // prohibido sin ticket
✅ // TODO(#123): fix race condition — temporarily skipped
   // Ticket: https://github.com/cryptoduels/cryptoduels/issues/123
   test.skip("race condition in escrow release", ...)
```

Si un test falla: (1) fix inmediato, o (2) abrir issue y linkear en el `.skip`. Nunca esconder fallos silenciosamente.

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
| **"It compiles"** | **Compile ≠ correct behavior** |
| **"Type check passes"** | **Type correctness ≠ runtime correctness** |
| **"receipt.status === 1"** | **TX receipt ≠ expected on-chain state** |

**Anti-pattern crítico TypeScript/Solidity:**
```
❌ tsc --noEmit exits 0  →  "funciona"
❌ pnpm build exits 0   →  "listo para producción"
❌ receipt.status === 1 →  "la transacción hizo lo esperado" · no verifica valores del evento

✅ tsc exits 0  +  tests pasan  +  output revisado  +  edge cases cubiertos
✅ receipt.status === 1  +  parseEventLogs confirma valores esperados
```

## Key Patterns

**Tests:**
```
✅ [Run test command] [See: 34/34 pass] "All tests pass"
❌ "Should pass now" / "Looks correct"
```

### CryptoDuels — Verificación por capa

Cada capa tiene su propia secuencia obligatoria. Tests pasan ≠ capa verificada: hay un paso de runtime que los tests no cubren.

#### Contracts (`contracts/`)

```bash
# 1. Tests automatizados (Hardhat ^3.17.0)
cd contracts && npx hardhat test           # solidity + nodejs
cd contracts && npx hardhat test nodejs    # solo TS/node:test
cd contracts && npx hardhat test solidity  # solo .t.sol

# 2. Mutation testing en Solidity — Aderyn (Cyfrin) post Hardhat test
#    cd contracts && npx @cyfrin/aderyn --config aderyn-config.json
#    Thoughtworks Radar Vol 34: Aderyn como análisis estático complementario
#    Cross-ref: aderyn-analysis, solidity-testing

# 3. Deploy en Saigon (testnet real — obligatorio antes de declarar "listo")
cd contracts && npx hardhat run scripts/deploy.ts --network saigon  # rocketh ^0.21.0 handle deploy

# 4. Smoke test manual: deposit/withdraw de importe pequeño en Saigon
#    Verificar que el evento on-chain coincide con lo esperado (ver §On-chain)
```

**No es suficiente**: tests en verde. **Es suficiente**: tests + mutate + deploy Saigon + smoke manual.

#### Worker (`apps/worker/`)

```bash
# 1. Tests automatizados (Vitest ^5.0.1 GA con pool=forks obligatorio)
cd apps/worker && npx vitest run --pool=forks --reporter=agent

# 2. Mutation testing (Stryker ^10.0.0) — domain logic crítico
#    Ranear antes de PR sobre el diff (config: testRunner=vitest, mutate=src/**/*.ts)
#    Mutation score ≥ 80% en código de fundos (matchmaking, nonce queue, saga).
#    Thoughtworks Radar Vol 34 (Mutating — Adopt): mutation testing como sensor de calidad.
#    Si no pasa: NO declarar worker verificado.
#    Nota: stryker.run puede tardar 3-10min en workspace grande; aceptable pre-PR.
#    Stryker 10: mutation filtering por diff-scoped, fixtures, concurrent worker pools.

# 3. Verificación de concurrencia: 2 clientes WS simultáneos local
#    Conectar dos clientes en paralelo, ejecutar flujos que compartan estado
#    (ej: matchmaking simultáneo, operación de escrow concurrente)
#    Cross-ref: vitest-worker-testing §real WS harness (Q2 2026)
```

**Anti-pattern**: correr solo 1 cliente WS no detecta race conditions en mutex/nonce queue.

Nota Vitest 5.0 GA: el reporter `agent` se activa con `--reporter=agent` (alias de `minimal`). Features GA: Soft Nav support, `mockThrow`, `vi.when()`, `toMatchTextContent`, `--repeats`, `detect-async-leaks` (ver vitest-worker-testing para details).

**Worker pre-startup checks:**
```bash
# Env validation (Zod ^4.6) — fall-fast pattern
# apps/worker/src/config/env-validator.ts usa z.object() con Zod 4
# Zod 4: stricter string formats, __proto__ removal, JSON Schema __proto__ hardening
# Si el worker arranca sin env validation, los valores por defecto son silenciosos
# Verificar: grep -r "env-validator" apps/worker/src/ — debe existir y ejecutarse al startup
```

**pino 10 logging** (apps/worker/package.json):
```bash
# Pino 10: structured logging con pino 10 — verificar que no hay console.log en prod
grep -r "console\." apps/worker/src/ --include="*.ts" | grep -v test | grep -v "\.d\.ts" || true
# El worker usa pino para wide events; console.log en code path de producción = bug
```

#### Frontend (`apps/web/`)

```bash
# 1. Tests automatizados (Vitest + React Testing Library)
cd apps/web && npx vitest run --reporter=agent

# 2. React Doctor — score floor 100 (obligatorio antes de PR)
pnpm dlx react-doctor@latest apps/web --score
# Si score < 100: NO declarar frontend verificado

# 3. Flujo manual completo en Saigon (rocketh ^0.21.0):
#    connect wallet → deposit USDC → crear duelo → completar duelo → withdraw
#    Cada paso: verificar evento on-chain + balance UI coincide con contrato
```

**Anti-pattern**: `react-doctor` con score 85 "es suficiente" — el floor es 100, sin excepciones. Ver Vitest ^5.0.1 GA con `--reporter=agent` para output agente optimizado. Vitest 5 GA: `inlineProjects` extiende root config por defecto, `vi.when()` API, `mockThrow`, `toMatchTextContent`, `--repeats`, `detect-async-leaks` (ver vitest-worker-testing para details).

#### Lint y Build (todos los paquetes)

```bash
# Lint (Biome ^2.5.14) -- exit code != 0 si hay errores
pnpm exec biome check .
pnpm exec biome ci .   # CI mode: falla en warnings (más estricto)
pnpm exec biome check . --reporter=concise  # modo agente: output reducido (ahorra tokens)

# Reglas promoted desde nursery (v2.5.x → v2.5.14 stable):
#   noUndeclaredClasses, noUnusedClasses, use-error-cause, no-unnecessary-conditions
#   73+ reglas promovidas de nursery a stable
#   noRestrictedDependencies: detecta deps reemplazables (e18e/replacements.fyi)
#   Biome v2.5.x promoted 73 rules from nursery to stable (noUndeclaredClasses, noUnusedClasses, etc.)
#   Regla extra pre-commit: verificar reglas "unused" sin efectos
#     pnpm exec biome check . --diagnostic-level warn 2>&1 | grep -i "unused\|deprecated" || true

# DRY gate (jscpd 5.4) — CLONES NUEVOS bloquean PR (CI workflow dry-gate.yml)
# Pre-existing ~110 clones tolerated: gate solo bloquea NEW clones
pnpm test:dry:gate   # --fail-on-new-clones vs origin/main baseline

# Build
cd apps/web && pnpm run build
cd apps/worker && pnpm run build
```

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
La invariante de contabilidad es la única garantía de solvencia. Los tests unitarios pueden pasar y aun así haber un leak. Si la skill se aplica a `contracts/`, exigir esta invariante **después de cada test que mueva fondos** antes de declarar el trabajo "completo".

**On-chain verification — evento vs receipt (viem 2.55.x → 2.56.x):**
```typescript
// ❌ Confiar solo en receipt.status
const receipt = await publicClient.waitForTransactionReceipt({ hash })
if (receipt.status === 'success') { /* NO es suficiente */ }

// ✅ Verificar valores del evento on-chain con parseEventLogs
// Cross-ref: usdc-erc20-approval-flows §3.2
import { parseEventLogs } from 'viem'

const receipt = await publicClient.waitForTransactionReceipt({ hash })
const events = parseEventLogs({
  abi: CryptoDuelsAbi,
  logs: receipt.logs,
  eventName: 'DuelSettled', // o el evento esperado
})
// Verificar que los valores del evento coinciden con lo esperado:
expect(events[0].args.winner).toBe(expectedWinner)
expect(events[0].args.amount).toBe(expectedAmount)
```

`receipt.status === 'success'` solo confirma que la TX no revirtió. No confirma que los valores transferidos sean los esperados. Solo `parseEventLogs` da evidencia de comportamiento correcto. Cross-ref: `defi-security` §invariant checks.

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
| `slither-analysis` | Slither static analysis — post-compilacion | Pre-deploy verificacion |
| `aderyn-analysis` | Aderyn (Cyfrin) static analysis — complemento a Slither | Pre-deploy verificacion |
| `e2e-testing-patterns` | Playwright 1.63.x — WebP screenshots, AbortSignal, isolated retries, waitForFunction | Antes de release |
| `systematic-debugging` | Si la verificacion falla, volver a investigar root cause | Cuando un test no pasa |
| `vitest-worker-testing` | Real WS harness Q2 2026 — setup para 2 clientes WS simultáneos | Verificación runtime Worker |
| `usdc-erc20-approval-flows` | §3.2: `parseEventLogs` para confirmar evento vs expected en transfers USDC | Verificación on-chain post-TX |
| `playwright-best-practices` | v1.63.x: AbortSignal, WebP screenshots, isolated retries, waitForFunction, scroll:none, test locks, aria traces | E2E con auth y storage |
| `defi-security` | Invariant checks — `sum(balances) + sum(escrows) == USDC.balanceOf` pattern | Después de cualquier test que mueva fondos |
