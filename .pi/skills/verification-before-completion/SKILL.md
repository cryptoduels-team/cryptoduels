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
verified: 2026-11-17
---

# Verification Before Completion

> Verificado: 2026-11-17 — gate de registro `pnpm ci:local`, pnpm 12.5.1 único (nunca `npx`), Vitest 5.1.0 resuelto en repo (latest 5.1.1), Biome 2.6.6 (latest 2.6.8), Hardhat 3.21.2 + rocketh 0.26.2, viem 2.57.16, Stryker 10.1.1, Zod 4.6.7, pino 10, jscpd 5.4, TS 7.0.2 root / 6.0.2 en `apps/web` — principios EVERGREEN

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

## Gate de registro — `pnpm ci:local`

En este repo "terminado" se contrasta contra el gate completo, no contra un test suelto. `AGENTS.md`
lo nombra como el gate a correr antes de declarar algo terminado.

```bash
pnpm ci:local          # pipeline completo antes de declarar terminado
pnpm ci:local --list   # ver los stages sin ejecutarlos
```

Stages que ejecuta (`scripts/ci-local.mjs`, con cap de 4 en paralelo y salida reproducible en orden):
`type-check` (`pnpm -w turbo run type-check`) · `lint` (`pnpm biome check .`) · `layers` · `test-hygiene` ·
`alerts` · `redis-keyspace` · `web-tests` (`pnpm --filter web test:coverage`) · `worker-tests`
(`pnpm --filter worker test:coverage`) · `shared-tests` (`pnpm --filter @cryptoduels/shared test:coverage`) ·
`property-tests` · `bundle-gate` · `contracts` (`pnpm hardhat test`) · `forge` (`forge test`) ·
`contracts-coverage` (`pnpm --filter @cryptoduels/contracts test:coverage`) ·
`slither` (`slither . --fail-high --exclude-dependencies`) · `subgraph`.

Loop corto mientras trabajas — **no sustituye** al gate:

```bash
pnpm lint                       # biome check --error-on-warnings . (más estricto que el stage `lint` de ci:local)
pnpm type-check
pnpm --filter web test:run
pnpm --filter worker test:run
pnpm --filter contracts test
```

Contratos, si tocas storage o ABI:

```bash
pnpm --filter contracts storage:check   # storage layout drift (scripts/storage-layout/cli.ts --check)
pnpm check:abi-parity                   # snapshot ABI vs contratos compilados
```

Skills, si tocas `.pi/skills/`:

```bash
pnpm validate:skills && pnpm test:skills && pnpm check:rules
```

Regla derivada: correr tres stages no es evidencia de "pasa". O corres `pnpm ci:local` completo, o dices
exactamente qué stages corriste y cuáles no.

Un solo package manager y un solo runtime: `pnpm` 12.5.1 y Node 24. `npx` ignora `pnpm-workspace.yaml`
y deja un `node_modules` que ningún gate valida; para herramientas puntuales es `pnpm dlx`.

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

Un test con `it(...)` sin ningún matcher **no puede fallar**, así que no es evidencia de nada: es lo que
caza la regla `no-assertion` de `pnpm test:hygiene`. Y un test cuyo único matcher es `toHaveBeenCalled*`
es un detector de cambios, no de comportamiento (`call-only-assertions`).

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
# 1. Tests automatizados (Hardhat 3.21.2)
pnpm --filter contracts test        # hardhat test: .t.sol + node:test
pnpm --filter contracts test:gas    # forge test --gas-report

# 2. Análisis estático — los mismos comandos que corre ci:local
pnpm --filter contracts security:aderyn   # aderyn --highs-only -x test,mocks,node_modules (config: contracts/aderyn.toml)
(cd contracts && slither . --fail-high --exclude-dependencies)   # stage `slither` de ci:local

# 3. Mutation testing de Solidity — harness propio (Gambit), NO Aderyn
pnpm --filter contracts mutation:vault      # gambit-config-vault.json
pnpm --filter contracts mutation:resolver   # gambit-config-resolver.json

# 4. Deploy en Saigon (testnet real — obligatorio antes de declarar "listo")
pnpm --filter contracts deploy:saigon    # preflight + compile + hardhat deploy (rocketh 0.26.2)

# 5. Smoke test manual: deposit/withdraw de importe pequeño en Saigon
#    Verificar que el evento on-chain coincide con lo esperado (ver §On-chain)
```

**No es suficiente**: tests en verde. **Es suficiente**: tests + slither/aderyn + deploy Saigon + smoke manual.

Aderyn y Slither son análisis estático; el mutation testing de Solidity es `scripts/mutation/cli.ts`
(`mutation:vault`, `mutation:resolver`). Confundirlos produce la ilusión de haber mutado cuando solo se linteó.

#### Worker (`apps/worker/`)

```bash
# 1. Tests automatizados — Vitest 5.1.0 (pool 'forks' ya fijado en vitest.config.ts, no es un flag)
pnpm --filter worker test:run        # vitest run
pnpm --filter worker test:agent      # --reporter=agent (output reducido)

# Re-verificación barata tras un fix (Vitest 5.1.0+, flags aditivos):
pnpm --filter worker exec vitest run --last-failed      # solo los que fallaron la última vez
pnpm --filter worker exec vitest run --since-last-run   # solo lo afectado desde la última corrida (cachea el árbol de deps, no necesita git)

# 2. Mutation testing (Stryker 10.1.1) — la puerta la fija el config, no una cifra copiada de un blog:
#    apps/worker/stryker.config.json -> thresholds.break = 100 (cualquier mutante superviviente
#    injustificado rompe el gate; los justificados van inline).
#    coverageAnalysis=perTest: re-ejecutar la suite entera por mutante tarda horas.
#    Si rompe: NO declarar worker verificado.

# 3. Verificación de concurrencia: 2 clientes WS simultáneos local
#    Conectar dos clientes en paralelo, ejecutar flujos que compartan estado
#    (ej: matchmaking simultáneo, operación de escrow concurrente)
#    Cross-ref: vitest-worker-testing §real WS harness
```

**Anti-pattern**: correr solo 1 cliente WS no detecta race conditions en mutex/nonce queue.

Nota Vitest 5.1.x: `--last-failed` y `--since-last-run` entran en 5.1.0; 5.1.1 es patch (env vars del fs
module cache, fixes de retry/shard/fixtures). Fuentes:
https://github.com/vitest-dev/vitest/releases/tag/v5.1.0 y
https://github.com/vitest-dev/vitest/releases/tag/v5.1.1

Ninguno de los dos flags sustituye al gate: `--last-failed` sobre una caché vieja te dice qué falló
*entonces*, no si el código de hoy pasa.

**Worker pre-startup checks:**
```bash
# Env validation (Zod 4.6.7) — fall-fast pattern en apps/worker/src/config/env-validator.ts
# Zod 4: stricter string formats, __proto__ removal, JSON Schema __proto__ hardening
# Si el worker arranca sin env validation, los valores por defecto son silenciosos
# Verificar (rg / tgrep: el grep recursivo lo deniega hooks-guard en este árbol):
rg -n "env-validator" apps/worker/src/
```

**pino 10 logging** (`apps/worker/package.json`):
```bash
# El worker usa pino para wide events; console.log en code path de producción = bug
rg -n "console\." apps/worker/src/ -g '!*.test.ts' -g '!*.d.ts' || true
```

#### Frontend (`apps/web/`)

```bash
# 1. Tests automatizados (Vitest 5.1.0 + React Testing Library)
pnpm --filter web test:run
pnpm --filter web test:property    # property-based
pnpm --filter web test:mutation    # Stryker, thresholds.break = 75 (apps/web/stryker.config.json)

# 2. Bundle gate (stage `bundle-gate` de ci:local)
pnpm check:bundle

# 3. Flujo manual completo en Saigon (rocketh 0.26.2):
#    connect wallet → deposit USDC → crear duelo → completar duelo → withdraw
#    Cada paso: verificar evento on-chain + balance UI coincide con contrato
```

`react-doctor` es advisory local, **no** es stage de `pnpm ci:local` ni tiene gate propio en CI:

```bash
pnpm dlx react-doctor@latest apps/web --score   # el floor lo define la skill `react-doctor` (95), no esta
```

Úsalo como señal de regresión al tocar `.tsx`; no lo presentes como verificación bloqueante si ningún
workflow lo corre. Overrides en `apps/web/react-doctor.config.json`.

#### Lint y Build (todos los paquetes)

```bash
# Lint (Biome 2.6.6; latest 2.6.8) -- exit code != 0 si hay errores
pnpm lint            # biome check --error-on-warnings . (script root)
pnpm biome check .   # lo que corre el stage `lint` de ci:local

# Biome 2.6.7/2.6.8 son patch: solo añaden reglas nursery (noBufferConstructor,
# noConfusingArraySplice, noDynamicRequire, noMisusedSpread…), sin cambio de CLI ni de gate.
# Fuente: https://github.com/biomejs/biome/blob/main/packages/@biomejs/biome/CHANGELOG.md

# Gates de higiene estructural (los tres están en CI)
pnpm test:dry:gate          # jscpd: solo bloquea CLONES NUEVOS vs origin/main
pnpm check:dead-code:gate   # knip: exports/deps muertas vs baseline
pnpm test:hygiene           # ratchet vs baseline: mocks de source/Redis/viem/logger, ioredis-mock,
                            # call-only assertions, tests >45 líneas y tests sin ningún matcher

# Type-check (dual TypeScript: 7.0.2 root/worker/contracts/shared; 6.0.2 en apps/web)
pnpm type-check

# Build
pnpm build   # turbo build (web: next build, worker: tsup)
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
   sum(balances) + totalEscrow + sum(accumulatedFees) == USDC.balanceOf(vault)
   (contracts/test/invariants/accounting.test.ts vía assertAccountingInvariant,
    y contracts/foundry/invariant/AccountingInvariant.t.sol)
❌ "Tests pasan" sin verificar la invariante de fondos
```
La variante sin `accumulatedFees` es una invariante **distinta**: con fees acumuladas en el vault da falso
negativo, y deja pasar la desaparición de fees sin detectarla.
La invariante de contabilidad es la única garantía de solvencia. Los tests unitarios pueden pasar y aun así haber un leak. Si la skill se aplica a `contracts/`, exigir esta invariante **después de cada test que mueva fondos** antes de declarar el trabajo "completo".

**On-chain verification — evento vs receipt (viem 2.57.16, pin del repo):**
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
expect(events[0]?.args.winner).toBe(expectedWinner)
expect(events[0]?.args.amount).toBe(expectedAmount) // BigInt: toBe compara valor, no referencia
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
| `defi-security` | Invariant checks — `sum(balances) + totalEscrow + sum(accumulatedFees) == USDC.balanceOf(vault)` | Después de cualquier test que mueva fondos |
| `react-doctor` | Score floor y triage del scan React (advisory, fuera de `ci:local`) | Al tocar `.tsx` en `apps/web` |
