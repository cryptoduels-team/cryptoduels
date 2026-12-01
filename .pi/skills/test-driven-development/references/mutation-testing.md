# Mutation Testing con Stryker

> Verificado: 2026-11-17 (Stryker 10.1.1 — 2026-10-23, repo `^10.1.1`; fast-check 4.10.2; Biome 2.6.8 última / repo 2.6.6; Vitest 5.1.0)
> Stack CryptoDuels: Vitest 5.1.0 (worker + frontend), Hardhat 3 + mocha y Foundry (contratos)

## Overview

**Mutation testing mide la calidad de los tests, no del código.** Stryker introduce cambios pequeños (mutantes) al source — `>` → `>=`, `+` → `-`, `true` → `false` — y verifica si tus tests los detectan.

- **Mutante killed** = al menos 1 test falló = tests funcionan
- **Mutante survived** = todos los tests pasaron con código mutado = blind spot en tus tests
- **Mutation score** = killed / total mutants

**Critical:** 100% line coverage NO garantiza que los tests atrapen bugs. Stryker prueba si los tests realmente discriminan.

## Versiones (2026-11)

| Pkg | Versión | Notas |
|---|---|---|
| `@stryker-mutator/core` | **10.1.1** (2026-10-23) | 10.1.1 = bump de versión; el contenido está en 10.1.0 |
| `@stryker-mutator/vitest-runner` | 10.1.x matching | Vitest v5 soportado desde 10.1.0 ([#6214](https://github.com/stryker-mutator/stryker-js/pull/6214)) |
| `fast-check` | **4.10.2** (2026-09-19) | Property-based testing complementario; 4.10.0 deprecó `timeout`, `reporter`/`asyncReporter` |

### Stryker 10.1.0 — para el runner de este repo

- **Vitest v5 soportado** [#6214](https://github.com/stryker-mutator/stryker-js/pull/6214)
- **`duration` por mutante** en el report [#6252](https://github.com/stryker-mutator/stryker-js/pull/6252) + timing por fase opt-in con sidecar reporter [#5866](https://github.com/stryker-mutator/stryker-js/pull/5866)
- **Vitest pool options** [#6268](https://github.com/stryker-mutator/stryker-js/pull/6268), test locations [#6188](https://github.com/stryker-mutator/stryker-js/pull/6188)
- Un fallo de recolección ya no se reporta como mutante superviviente [#6269](https://github.com/stryker-mutator/stryker-js/pull/6269) — sin este fix el score mentía al alza

### Stryker 10.0.0 — Breaking y cambios clave

- **Node.js 20 removido**: requiere Node.js 22+ [PR#6002](https://github.com/stryker-mutator/stryker-js/pull/6002)
- **Babel v8**: major bump de instrumentación [PR#6104](https://github.com/stryker-mutator/stryker-js/pull/6104)
- **`empty-expression-mutator`** nuevo: muta expresiones vacías, captura guards ausentes en async code [PR#6012](https://github.com/stryker-mutator/stryker-js/pull/6012)
- **Mutant filtering experimental**: filtrar mutantes por categoría, tag o patrón — útil para PR gates rápidos [PR#6010](https://github.com/stryker-mutator/stryker-js/pull/6010)
- **Experimental TypeScript@7 support** [PR#6099](https://github.com/stryker-mutator/stryker-js/pull/6099)
- **Vitest runner improvements**: noisy warnings eliminadas [PR#6098](https://github.com/stryker-mutator/stryker-js/pull/6098)

### Features conservados desde versiones menores

- **Concurrency percentage-based** (conservado de v9.6.0): workers como % de CPU, no count fijo. PR [#5818](https://github.com/stryker-mutator/stryker-js/pull/5818)
- **`--testFiles` flag** (conservado de v9.5.1): mutation testing diff-scoped — solo mutar tests que tocan archivos cambiados, reduce runtime CI en 70%+. PR [#5713](https://github.com/stryker-mutator/stryker-js/pull/5713)
- **Vitest fixtures** (`test.extend`) soporte nativo. PR [stryker-js/#5721](https://github.com/stryker-mutator/stryker-js/pull/5721)
- **`vitest related`** (conservado de v9.1.0): solo mutar tests relacionados con archivos cambiados — ideal para PR gates. PR [#5466](https://github.com/stryker-mutator/stryker-js/pull/5466)
- **MSP** — Mutation Server Protocol (conservado de v9.1.0): arquitectura servidor para instrumentación eficiente. PR [#5086](https://github.com/stryker-mutator/stryker-js/pull/5086)
- Mutation switching mejora performance 20-70% vs implementación previa
- Soporte para extensiones `.mts` y `.cts`
- Ignora por defecto `.next/`, `.nuxt/`, `.svelte-kit/`
- Nuevo paquete `create-stryker` para init scaffold (`npm create stryker`)
- Mutación de script tags en `.html` y `.vue`

## Setup CryptoDuels Worker

```bash
cd apps/worker && pnpm add -D @stryker-mutator/core @stryker-mutator/vitest-runner
pnpm exec stryker init
```

`stryker.config.json` mínimo:

```json
{
  "$schema": "./node_modules/@stryker-mutator/core/schema/stryker-schema.json",
  "packageManager": "pnpm",
  "testRunner": "vitest",
  "vitest": { "configFile": "vitest.config.ts" },
  "reporters": ["html", "clear-text", "progress"],
  "coverageAnalysis": "perTest",
  "mutate": [
    "src/games/**/*.ts",
    "src/matchmaking/**/*.ts",
    "src/auth/**/*.ts",
    "!**/*.test.ts"
  ],
  "thresholds": { "high": 80, "low": 70, "break": 60 },
  "concurrency": 4
}
```

Run: `pnpm exec stryker run`

## Critical Mutation Targets en CryptoDuels

| File | Por qué crítico |
|---|---|
| `apps/worker/src/auth/origin-validator.ts` | Surviving `.endsWith()` mutant = bypass de origin → CSWSH |
| `apps/worker/src/operator/nonce-queue.ts` | Off-by-one en nonce increment = transacciones stuck |
| `apps/worker/src/games/*/resolver.ts` | Flip winner/loser = fondos a la persona equivocada |
| `apps/worker/src/matchmaking/queue.ts` | Boundary mutants en `tryMatch` = self-match o duplicados |
| `packages/shared/money.ts` | Off-by-one en decimals = pérdida de precisión USDC |
| `contracts/CryptoDuelsVault.sol` | Fee arithmetic, `inDuel` guards (ver Gambit, abajo) |

**Target GGA**: **≥75%** en estos paths críticos (`rules/testing.md`, REQUIRE). No hay gate de 80% ni de 70% overall en este repo; lo que no esté en la lista no tiene umbral.

## Workflow

```
1. Run tests con coverage normal — todo verde, 100% líneas
2. Run Stryker — descubre que 23 mutantes sobrevivieron
3. Cada mutante survivor = un test faltante
4. Add tests para killear esos mutantes
5. Re-run Stryker — score sube
```

## Limitaciones / Costos

- **Lento**: cada mutante = un run de la suite. Worker con 200 tests + 500 mutantes = ~30min en local
- **CI cost**: correr Stryker en cada PR es prohibitivo. Patrón: nightly + on-demand para PRs críticos
- **False positives**: mutantes equivalentes (cambios sintácticos sin efecto semántico) — Stryker los marca pero requiere review humano
- **Coverage analysis `perTest`** acelera mucho — usa siempre que sea posible

## CI Integration

```yaml
# .github/workflows/mutation-nightly.yml
name: Mutation Testing Nightly
on:
  schedule:
    - cron: '0 3 * * *'  # 03:00 UTC daily
  workflow_dispatch:
jobs:
  stryker:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v3
        with: { version: 9 }
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: cd apps/worker && pnpm exec stryker run
      - uses: actions/upload-artifact@v4
        with: { name: stryker-report, path: apps/worker/reports/mutation }
```

> Nota: Stryker 10 requiere Node 22+. Actualizar `actions/setup-node` node-version a 22.
> CI postponed en CryptoDuels por límites del free tier (ver memoria `project_ci_postponed.md`). Cuando se reactive, esto va.

## Solidity (Gambit)

Stryker NO mutea Solidity. Para contratos usar **Gambit** (Certora) o **vertigo-rs**.

```bash
# Gambit
cargo install --git https://github.com/Certora/gambit.git
gambit mutate --filename contracts/src/CryptoDuelsVault.sol
```

Targets en contratos:
- `_resolveDuel` — flip winner/loser, off-by-one en montos
- `withdraw` / `deposit` — comparadores `>` vs `>=` en límites
- `_calculateFee` — boundaries de fee math
- `inDuel[player] = true/false` — flip de guard

Detalle completo: ver skill `foundry-fuzz-testing` y `contract-invariant-testing`.

## Quick Reference

| Comando | Acción |
|---|---|
| `pnpm exec stryker init` | Genera config inicial |
| `pnpm exec stryker run` | Ejecuta mutation testing |
| `pnpm exec stryker run --mutate src/auth/**` | Solo paths específicos |
| `pnpm exec stryker run --concurrency 8` | Más paralelismo |
| `pnpm exec stryker run --logLevel debug` | Debug surviving mutants |

## Anti-patterns

- Aplicar Stryker a todo el repo desde día 1 → run de horas, abandono garantizado. Empieza por critical paths
- Ignorar surviving mutants sin justificación → si decides no testearlo, documenta por qué (`stryker.config.json` `ignoredMutations`)
- Optimizar tests SOLO para subir mutation score → tests vacíos que solo "asertean por asertear" (anti-pattern del filtro)
- Correr en CI por defecto → costo prohibitivo, usar nightly o on-demand

## Fuentes

- [Stryker Mutator official](https://stryker-mutator.io/)
- [@stryker-mutator/core npm](https://www.npmjs.com/package/@stryker-mutator/core)
- [Stryker JS GitHub](https://github.com/stryker-mutator/stryker-js)
- [Mutation testing with Stryker (oneuptime, 2026)](https://oneuptime.com/blog/post/2026-01-25-mutation-testing-with-stryker/view)
- [Stryker 10.0.0 release — changelog](https://github.com/stryker-mutator/stryker-js/releases/tag/v10.0.0)
