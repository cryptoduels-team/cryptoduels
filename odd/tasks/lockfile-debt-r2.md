# lockfile-debt-r2 — cierre de los 8 advisories del candidato final (PR #1355)

> Estado: **in_progress**
> Creado: 2026-09-30
> Continuación de `lockfile-guard-debt` (PR #1354, merge `df28713c`).
> Receipt de la review: `74f4fb01` — 8 hallazgos informativos, "separate
> later work"; el director ordena resolverlos ahora en PR #1355.

## Fuentes consultadas (2026-09-30, HTTP 200)

- **GHSA-5j98-mcp5-4vw2 / CVE-2025-64756** (GitHub Advisory Database):
  glob CLI `-c/--cmd` command injection. Afectado `>=11.0.0 <11.1.0` y
  `>=10.2.0 <10.5.0`; **parcheado en `11.1.0` y `10.5.0`**; solo la CLI
  (`src/bin.mts`), la librería (`glob()`, `globSync`) NO está afectada.
  → El override `^12.0.0` era un salto de major INNECESARIO: `^11.1.0`
  es el fix mínimo en el major que graph-cli declara.
- **pnpm.io/settings/dependency-resolution** (doc oficial de overrides):
  no documenta precedencia cuando VARIOS selectores casan el mismo paquete
  → selectores solapados = comportamiento no especificado → consolidar a
  un único selector por paquete. (También confirma convergence overrides,
  `parent>pkg`, `minimumReleaseAgeExclude` versionado.)
- **pnpm.io/cli/audit**: `audit.ignore` es el mecanismo saneado para
  tolerar advisories; `ignorePrune` evita acumulación.
- **Política propia del repo**: `.audit-allowlist.json` — "cada entrada
  expira a los 90 días de reviewDate" con campos `reason` + `reviewDate`.
- **Decisión de CI del director** (commit `42204da5`): todos los jobs de
  check están gated a `github.event_name == 'schedule'` (cron cada 4 días)
  para proteger la cuota de 2000 min; los triggers push/PR existen solo
  para mostrar un SKIPPED visible a coste cero. **No tocar esos `if:`.**
  El header de `subgraph.yml` está desactualizado respecto a esa política
  → corregir SOLO comentarios.

## Mapeo de los 8 findings → acciones

| Finding | Señalado | Acción |
|---|---|---|
| `R1-002` (risk WARN), `R3-glob-major-override` (WARN), `R4-glob-major-override` (SUG) | override `glob` (pnpm-workspace 104-108) | Retarget `^12.0.0` → `^11.1.0` (mismo major, fix oficial) + comentarios con GHSA/CVE, CLI-only, validación real (codegen/build/tests locales + Subgraph CI programado cada 4 días por política `42204da5`) |
| `R1-001` (risk WARN), `R3-audit-ignore-critical` (SUG), `R4-audit-ignore-critical` (WARN) | `audit.ignore` (115-129) | Gobernanza: fecha de revisión 90 días por entrada (`2026-12-29`), condición de escalamiento (si algún GHSA aparece en cadena `--prod` la tolerancia queda anulada), y poblar `.audit-allowlist.json` (el registro documentado del repo, hoy vacío) con los 4 GHSAs |
| `R2-naming-lens-tags` (SUG) | tests 310-330 | Renombrar a nombres por comportamiento (sin ids de lente) |
| `R3-bareop-multibare` (SUG) | lockfile-rules 197-199 | Dedupe de paths resueltos (varios operadores bare → un solo target) + comentario del borde `>>>` (bash: error de sintaxis → bloqueo conservador aceptado) + test de regresión del operador `>\|` (sin cobertura actual) |

Mejora adicional justificada por la doc (no señalada): consolidar los dos
selectores `immutable@…` solapados (109-110) en uno único
`>=5.0.0-beta.1 <5.1.8: ^5.1.8` (unión de ambos advisories; la precedencia
entre selectores solapados no está especificada).

## Tareas

- [x] R1 — Tracking (este doc + engram + todo).
- [x] R2 — Writer delegado + correcciones del parent (parser con lookbehind
      en vez de +41 líneas, typo de URL, nombre de test `>|`, shorthand,
      newline final).
- [x] R3 — Verificación independiente: **PASS, 31/31 checks**.
- [x] R4 — Commits work-unit.
- [ ] R5 — Review nativa del nuevo candidato.
- [ ] R6 — Push + PR #1355 + merge + V1-V5.

## Evidencia

| Tarea | Commit | Checks |
|-------|--------|--------|
| R2+R3 | (en este commit) | 140/140 tests · biome 0 · tsc clean · LoC 355+395 · audit total exit 0 (4 ignored) · audit --prod exit 0 · frozen-lockfile OK · graph codegen/build OK · subgraph tests 5/5 · glob@11.1.0 ×2 / glob@12.0.0 ×0 · verify independiente PASS 31/31 |
