# Task: Advisories from native review + CI gap mitigation + credential hardening

## Lineage

Review de branch `fix/review-advisories` → lineage `review-26cd09df00409e7f` → aprobada
y burned (ninth candidate, review-09). Los seis findings fueron **advisory / informational
/ no-blocking** — no bloquearon merge pero el director los aprobó para corrección en
un PR separado.

Además, dos gates de CI (Aderyn, Slither) fallan estructuralmente en este repositorio
porque el runner self-hosted es **Windows** (`CHRISTIAN-W11`), lo que hizo que cada PR
que toca `contracts/` muestre estos jobs como fail cuando en realidad son **skip**
(no son fail real, son imposibles de ejecutar).

## Advisories corregidos

### R2-003 — Comentario erróneo en brands.test-d.ts (`packages/shared/src/types/brands.test-d.ts:31`)

**Problema:** El comentario afirmaba "confirm DuelId is not assignable to plain string",
pero la aserción `DuelId extends string ? false : true` evalúa a `false` (y el test
`toEqualTypeOf<false>()` confirma), lo que significa que `DuelId` SÍ extiende a `string`.

**Causa:** Zod `.brand()` produce `string & $brand<"DuelId">` — es una intersección
estructural con el tipo base, no un reemplazo. Por lo tanto `DuelId extends string`
es `true`, y el comentario era falso.

**Cambio:** El comentario ahora describe correctamente lo que la aserción prueba: que
`DuelId` permanece assignable a `string` porque `.brand()` del tipo base de Zod, no
lo reemplaza.

### R3-002 — Prueba de compilacion faltante (`packages/shared/src/types/brands.test-d.ts:83-95`)

**Problema:** Se reemplazó una prueba `@ts-expect-error` con
`expectTypeOf(_address).not.toMatchTypeOf<DuelId>()`, que solo prueba asignabilidad
en runtime, no una prueba de compilacion real.

**Cambio:** Se agregaron dos directives `@ts-expect-error` bidireccionales asignando
un valor `Address` a variable `DuelId` y viceversa. Si las directives sobran (el
compiler no se queja), `tsc` fallará con "Unused '@ts-expect-error' directive", lo
cual se reportará como hallazgo en lugar de borrar la prueba.

### R2-001 — Estilo inconsistente en type-check.yml (`type-check.yml:93`)

**Problema:** Tres pasos de type-check mezclan estilos: dos usan
`working-directory: <pkg>` + `run: pnpm run type-check`, el tercero usa
`pnpm --filter @cryptoduels/shared run type-check`.

**Cambio:** El tercer paso ahora usa `working-directory: packages/shared` +
`run: pnpm run type-check`, igualando el estilo de los otros dos y manteniendo
el script de cada workspace (incluyendo `next typegen` para web).

### R2-002 — Teardown sin explicacion (`game-manager.ts:396`)

**Problema:** Las cuatro llamadas `clear()` seguidas no explican por qué se vacía
cada colección por-duel.

**Cambio:** Se agregó un comentario de una línea explicando que un manager de
larga vida no debe retener referencias a juegos finalizados, y que el teardown
es idempotente.

### R3-003 — Invariant sin explicacion de enforcement (`groups.yaml:10`)

**Problema:** El comentario describe la regla (una skill en un grupo) pero no
dice qué la aplica ni qué sucede si se reintroduce un overlap.

**Cambio:** Se agregó que `scripts/skills/validate-skills.mjs` falla con
`skill-in-multiple-groups` o `duplicate-skill-in-group`, y que el job
"Skills Layer" lo ejecuta en cada PR, de modo que un overlap reintroducido
falla el mismo dia en CI en lugar de surfear como conflicto de merge.

## Gap en CI: Aderyn y Slither

### Aderyn (`.github/workflows/aderyn.yml`)

**Causa:** `@cyfrin/aderyn` 0.6.x publica binarios solo para:
- `aarch64-apple-darwin`
- `aarch64-unknown-linux-gnu`
- `x86_64-apple-darwin`
- `x86_64-unknown-linux-gnu`

No hay build para Windows. El `postinstall` del paquete npm falla en este runner.

**Solucion:** Se agregó `if: runner.os == 'Linux'` al job. El job se skip
visible en cualquier OS que no sea Linux (skip, no passing). Para re-enable:
un runner Linux o WSL2.

### Slither (`.github/workflows/slither.yml`)

**Causa:** `slither-analyzer==0.11.6` se instala con `uv tool install`
(no necesita Python del sistema), pero al ejecutarlo sobre los artefactos
de OpenZeppelin falla parseando el JSON y sale con exit 120. El workflow ya
tenia la nota "pip + slither-analyzer requires Linux".

**Solucion:** Idem Aderyn — `if: runner.os == 'Linux'` al job. Skip visible
en Windows. Re-enable con runner Linux o WSL2.

## R3-001 — Hardening de credenciales (repository-wide)

**Problema:** En un runner self-hosted persistente, el token de workflow (`GITHUB_TOKEN`)
se escribe en `.git/config` del checkout, lo que significa que cualquier siguiente paso
en el workflow puede leerlo y, en teoria, exponerlo.

**Verificacion:** Se ejecutó `grep -rn "git push\|gh pr\|git commit" .github/workflows/`
→ 0 matches. Ningun workflow usa el token para operaciones git ni crea PRs.

**Cambio:** Se agregaron `persist-credentials: false` a los `with:` blocks de TODOS
los `actions/checkout` en `.github/workflows/*.yml` (19 checkouts en 14 archivos).
11 archivos tenian checkout sin `with:` (se creo el bloque); 2 archivos (e2e.yml,
security-audit.yml) tenian `with:` existentes a los que se anexó la propiedad.

**Archivos existentes que ya lo tenian:**
- `secret-scan.yml` — ya tenia `persist-credentials: false`
- `security-audit.yml` (tercer checkout) — ya tenia `persist-credentials: false`

**Recomendacion fuera de alcance:** El runner deberia registrarse con `--ephemeral`
(para que cada job cree un runner nuevo y destruya el anterior, eliminando
cualquier posible filtracion de credenciales entre ejecuciones). Esto es un cambio
de config del runner, fuera del scope de este PR.

## Files changed

- `packages/shared/src/types/brands.test-d.ts` — R2-003 (corregir comentario), R3-002
  (agregar @ts-expect-error bidireccional)
- `.github/workflows/type-check.yml` — R2-001 (unificar estilo), R3-001 (persist-creds)
- `.github/workflows/aderyn.yml` — R3-001, Aderyn Linux gate (persist-creds + if: Linux)
- `.github/workflows/slither.yml` — R3-001, Slither Linux gate (persist-creds + if: Linux)
- `apps/worker/src/games/pong/game-manager.ts` — R2-002 (comentario teardown)
- `.pi/skills/update-skills/groups.yaml` — R3-003 (invariant con enforcement)
- `.github/workflows/bdd.yml` — R3-001
- `.github/workflows/bdd-mutation.yml` — R3-001
- `.github/workflows/contracts-tests.yml` — R3-001
- `.github/workflows/deploy-worker.yml` — R3-001
- `.github/workflows/echidna.yml` — R3-001
- `.github/workflows/e2e.yml` — R3-001
- `.github/workflows/env-sync.yml` — R3-001
- `.github/workflows/hooks.yml` — R3-001
- `.github/workflows/property-tests.yml` — R3-001
- `.github/workflows/skills.yml` — R3-001
- `.github/workflows/subgraph.yml` — R3-001
- `.github/workflows/security-audit.yml` — R3-001 (2 checkouts)
## Cambios de este PR (advisories adicionales)

### Type-check.yml — filtro de paths

**Problema:** El job de type-check se ejecutaba en cada PR sin filtro de paths,
incluso en PRs de solo-documentacion o solo-skills. Dado que el runner es
single-threaded, cada PR de solo-documentacion desperdicia el tiempo de runner
en un type-check innecesario.

**Cambio:** Se agregò una lista `paths:` al trigger `pull_request` que cubre
las tres workspaces (apps/web, apps/worker, packages/shared), los tsconfigs,
pnpm-lock.yaml, pnpm-workspace.yaml, turbo.json y el propio workflow.
Un PR de solo-documentacion no toca ninguno de estos paths y skip este job.

### skills.yml — cobertura de AGENTS.md

**Problema:** El job "Skills Layer" valida AGENTS.md (generado desde SKILL.md
frontmatter), pero el trigger no incluía `AGENTS.md` en su lista de paths.
Una edicion manual de AGENTS.md no desencadenaba el job de validacion.

**Cambio:** Se agregó `AGENTS.md` a las listas de paths tanto de `pull_request`
como de `push`. Ahora una edicion manual de AGENTS.md desencadena la validacion
del skill-sync en CI.

### security-audit.yml — tres jobs en uno

**Problema:** El workflow "Security Audit" tenia tres jobs separados (pnpm-audit,
sbom, trufflehog), cada uno repitiendo checkout, pnpm setup, node setup, y
`pnpm install --frozen-lockfile`. En el runner single-threaded esto significa
que tres jobs secuenciales cuestan tres checkouts, tres setups de toolchain y
tres instaleaciones de dependencias para una sola puerta logica.

**Cambio:** Los tres jobs se fusionaron en un unico job "Security Audit" con
tres pasos internos (pnpm audit, SBOM generation, TruffleHog). El checkout,
pnpm setup, node setup y `pnpm install` se ejecutan UNA sola vez. Se comparte
el árbol de dependencias y el store de pnpm entre los tres pasos.

### aderyn.yml y slither.yml — skip visible

**Problema:** Ambos workflows tenian `if: runner.os == 'Linux'` a nivel de job,
lo que los hacia skip silently en el runner Windows. Un observador externo
ve el checkmark verde del PR y asume que la auditoría está pasando, cuando
en realidad el job ni siquiera se ejecutò.

**Evidencia:**
- Hosted runners estan indisponibles: cada historico `ubuntu-latest` muestra
  `runner=""` y `steps=0` (nunca inicio). No es una preferencia, es evidencia.
- Aderyn: `@cyfrin/aderyn` 0.6.x publica binarios solo para darwin/linux.
  No hay Windows asset. El postinstall del npm rechaza esta plataforma.
- Slither: `slither-analyzer==0.11.6` via `uv tool install` funciona, pero
  crytic-compile falla con exit 120 parseando el AST Foundry (solc 0.8.28).
  El path Hardhat requiere `artifacts|out/build-info` que Hardhat 3 no produce
  aqui (y `hardhat compile` falla con HHE905).

**Cambio:** Se agrego un primer paso "Detect platform" que corre en non-Linux
y emite `::warning::` con la razon y la remediacion concreta. El job en si
mantiene `if: runner.os == 'Linux'` en cada step. El header del workflow
documenta la evidencia completa: que hosted runners estan indisponibles, que
el gate queda skip (no passing), y la remediacion (WSL2 o runner Linux).

**Remediacion:** `wsl --install` + una distro en el runner, o agregar un runner
Linux dedicado. `ubuntu-latest` no es viable (no arranca en esta cuenta).

### Type gate — exclusion del Contracts workspace

**Problema:** El type-check.yml excluye explìcitamente el workspace `contracts`
de su turbo run. Los 29 errores de tsc en `contracts/` estan todos en un solo
archivo: `test/commit-reveal-resolver.test.ts` (24 × TS2322 + 5 × TS18046,
todos por viem arg/inference classes).

**Evidencia:** `tsc --noEmit` en `contracts/` reporta 29 errores, todos en
`test/commit-reveal-resolver.test.ts`. `deploy/002-commit-reveal-resolver.ts`
esta limpio (0 errores, 0 `any`).

**Cambio en este PR:** `contracts/deploy/002-commit-reveal-resolver.ts` se
corrigio para eliminar `hre: any` y usar interfaces locales minimas con
una unica assertion estrecha (comentando que hardhat-deploy no augments HRE
en Hardhat 3). El archivo ahora tiene cero errores de tsc y cero coincidencias
con `: any`, `as any`, o `as unknown as`.

**Decision:** Excluir el workspace `contracts` del type-check.yml sigue siendo
correcto mientras los 29 errores del test file no se resuelvan. La exclusion
ahora esta documentada con evidencia exacta: 29 errores, todos en un solo
test file, 24 × TS2322 + 5 × TS18046.
