# lockfile-guard-debt — cierre de deuda: advisories ronda 3 + audit dev + PR Dependabot #1353

> Estado: **in_progress**
> Creado: 2026-09-30
> Continuación directa de `lockfile-edit-guard` (PR #1352, mergeado en `1aa00753`).
> Nota: "el mismo PR" del director es físicamente imposible (#1352 merged,
> rama borrada) → se ejecuta como PR follow-up en la misma línea.

## Fuentes consultadas (2026-09-30, HTTP 200)

- **pnpm.io/cli/audit** (doc oficial): `--fix=update` (v11+, re-resuelve en el
  lockfile, sin overrides — modo quirúrgico), `--fix=override` (overrides con
  selector de rango en `pnpm-workspace.yaml`), `--interactive`; con
  `minimumReleaseAge` activo, `--fix` añade la versión parcheada **mínima** a
  `minimumReleaseAgeExclude` (diff auditable); `patched_versions: null` = sin
  fix; `audit.ignore` es el mecanismo saneado para advisories tolerados.
- **Charpeni, "Surgical Transitive Updates with pnpm: audit --fix"
  (2026-08-06)**: workflow recomendado = `--fix=update` por defecto →
  `--fix=override` solo cuando el update en rango no puede, siempre acotado al
  rango vulnerable (`"pkg@<x.y.z": ">=x.y.z"`) → re-audit → tests.
- Reviews nativas tier-high (receipts `review-47f780450bacce3b`): 14
  advisories informativos sobre `lockfile-rules.ts` (ids + ubicaciones).

## Contexto de los 15 vulns dev (audit actual, todos fuera de `--prod`)

| Grupo | Vulns | Fix |
|---|---|---|
| `subgraph>@graphprotocol/graph-cli` | decompress ×4 (**patched: None**), cross-spawn ≥7.0.5, glob ≥12.0.0, semver ≥7.5.2, immutable ×3, ejs ≥3.1.10, yaml ≥2.8.3, stream-json ≥3.5.0 | en rango la mayoría; glob puede exigir override; decompress **sin fix** |
| `.>@commitlint/...` | fast-uri ≥4.1.5 ×2 | en rango (4.1.4 → 4.1.5+) |

El CI gatea solo `--prod` (ya verde desde #1352); este trabajo deja también
`pnpm audit` total en verde o documenta lo no-fixeable.

## Tareas

- [x] D1 — `pnpm audit --fix=update` intentado (refrescó tooling ajeno
      turbo/railway <7d → revertido); vía mínima `pnpm update fast-uri -r`
      + `pnpm audit --fix=override` (8 selectores con rango) + `audit.ignore`
      para los 4 decompress sin fix. Audit total exit 0.
- [x] D2 — `.deepsec`: `pnpm update brace-expansion` en su workspace →
      5.0.9→5.0.12, 4 líneas, audit exit 0 (causa raíz de los fallos de
      Dependabot Updates resuelta).
- [x] D3 — PR #1353 MERGED (`8f5e0810`, bump group fast-uri + hono + jose…).
- [x] D4 — Ronda 3: los 14 advisories resueltos (TDD rojo observado en
      tokenizer-tab y bare-target-index).
- [x] D5 — Verificación + commits work-unit.
- [ ] D6 — Review nativa del nuevo candidato.
- [ ] D7 — Push + PR follow-up + merge + V1-V5.

## Evidencia

| Tarea | Commit | Checks |
|-------|--------|--------|
| D1 | `f93779b6` fix(deps): clear the dev audit with scoped overrides | audit total exit 0 (4 ignorados reportados aparte) · audit --prod exit 0 · frozen-lockfile OK · graph codegen/build OK · subgraph tests 5/5 · todas las versiones >7d |
| D2 + D3 | `8f5e0810` (merge PR #1353) + commit de brace-expansion .deepsec | audit .deepsec exit 0 · diff 4 líneas |
| D3 | PR #1353 MERGED (bump group: fast-uri + hono + jose + …) | checks verdes: Socket ✓ semgrep ✓ Vercel ✓, sin review requerida |
| D4 | (pendiente en este commit) | 138/138 tests (RED previo en R4-tab + R2-bareop) · biome 0 · tsc clean · 391+352 LoC · verificación independiente ALL PASS (14/14 findings) |
