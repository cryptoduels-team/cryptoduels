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