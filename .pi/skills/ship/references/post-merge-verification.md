# Post-Merge Verification

Tras `gh pr merge` (squash O merge commit — la modalidad la determina la convención del repo/PR; la verificación es agnóstica y usa `mergeCommit.oid`), el ship NO termina hasta verificar que el merge realmente sucedió y main sigue sano. Sin esto, un fallo silencioso deja main roto sin que el usuario lo sepa.

## Checks obligatorios post-merge

### V1: Estado del PR

```bash
gh pr view {N} --json state,mergedAt,mergeCommit,headRefName --jq '.'
```

| Campo | Esperado |
|-------|----------|
| `state` | `MERGED` |
| `mergedAt` | timestamp ISO no nulo |
| `mergeCommit.oid` | SHA del squash commit en main |
| `headRefName` | rama (puede seguir referenciada aunque borrada en remote) |

Si `state != "MERGED"` → **FALLO** — el merge no completó. No declarar éxito.

### V2: Commit en main

```bash
git fetch origin main
EXPECTED_SHA=$(gh pr view {N} --json mergeCommit --jq .mergeCommit.oid)
git rev-parse origin/main
```

Comparar `git rev-parse origin/main` con `EXPECTED_SHA`. Si no matchea, hubo race condition (otro merge llegó después). Reportar al usuario y verificar que su commit está en `git log origin/main`.

### V3: Rama remota borrada

```bash
git ls-remote --heads origin {branch-name}
```

Si devuelve líneas, la rama remota sigue existiendo a pesar del flag `--delete-branch`. Esto pasa con repos con branch protection que prohíbe delete. **WARN**, no fallo — el merge sí ocurrió.

Si la rama NO debería seguir existiendo (configuración esperada permite delete), reintentar borrado:

```bash
git push origin --delete {branch-name}
```

### V4: CI post-merge no rojo

```bash
sleep 30  # dar tiempo a que CI arranque sobre el commit nuevo
# Filtrar por commit del PR (mergeCommit.oid) — NO evaluar failures de otros merges
PR_SHA=$(gh pr view {N} --json mergeCommit --jq .mergeCommit.oid)
gh run list --branch main --limit 20 --json databaseId,headSha,conclusion,workflowName \
  | jq -c --arg PR_SHA "$PR_SHA" '.[] | select(.headSha == $PR_SHA)' || \
  gh run list --branch main --limit 20 --json databaseId,headSha,conclusion,workflowName
```

Si hay un workflow con `conclusion: "failure"` cuyo `headSha` es el squash recién mergeado → **CRITICAL WARN**: main está rojo por culpa de este merge. Reportar al usuario inmediatamente con enlace al run que falló. NO declarar ship "completado".

> **Nota sobre `--limit 20`**: evaluar solo runs cuyo `headSha` matchee el commit del PR. Si `gh run list` no expone `headSha` en la instalación, fallback conservador: reportar TODOS los failures visibles y verificar manualmente cuál corresponde a este merge antes de declarar éxito.

(Nota CryptoDuels: CI activo hoy = `Aderyn` + `BDD Tests` (`.github/workflows/aderyn.yml`, `bdd.yml`; `type-check.yml` está `.disabled`). Este check aplica SIEMPRE que `gh run list --branch main --limit 1` devuelva runs — si devuelve vacío, omitir y anotar WARN en el resumen, nunca asumir éxito sin verificar.)

### V5: Local main sincronizado

```bash
# Fail-closed: NO stash ciego — un stash sin pop entierra cambios. Parar si hay working tree sucio.
[ -n "$(git status --porcelain)" ] && { echo "STOP: working tree sucio — commit o stash manual antes de V5"; exit 1; }
git fetch origin main
git checkout main
git pull --ff-only origin main
git rev-parse HEAD  # debe matchear EXPECTED_SHA
```

`--ff-only` es obligatorio: si hay commits locales sobre `main` (lo cual viola AGENTS.md), el pull falla en lugar de hacer merge silencioso. Esa detección temprana es intencional.

Si tras `git pull --ff-only` el HEAD local no matchea `EXPECTED_SHA`, hubo merges adicionales — informar al usuario que main avanzó más allá del PR recién mergeado.

## Procedimiento en caso de fallo

### V1 fallo (state != MERGED)

```bash
# Diagnóstico
gh pr view {N} --json state,mergeable,mergeStateStatus,reviews,statusCheckRollup
```

Causas comunes:
- `mergeable: CONFLICTING` — surgió conflicto entre el create y el merge.
- `mergeStateStatus: BLOCKED` — branch protection requiere approval/checks que no se cumplieron.
- `state: CLOSED` no MERGED — alguien cerró el PR manualmente.

Acción: reportar causa exacta al usuario y NO continuar el ship. El triage no aplica si el merge no sucedió.

### V2 fallo (SHA mismatch)

Race condition. Verificar:

```bash
git log origin/main --oneline | head -10 | grep {short-sha-of-PR}
```

Si el commit del PR está en main aunque main avanzó más → OK, simplemente reportar al usuario que main avanzó adicionalmente. Si el commit NO está en main → **CRÍTICO**, el merge no llegó. Investigar.

### V3 warn (rama no borrada)

Reintentar `git push origin --delete`. Si falla por permisos → reportar como WARN no-bloqueante en resumen final. El merge sí ocurrió, sólo queda housekeeping.

### V4 fallo (CI rojo post-merge)

```bash
# Identificar el run que falló
gh run view {databaseId} --log-failed
```

Reportar al usuario con:
- Workflow que falló
- Job/step específico que falló
- Sugerencia: revertir o forward-fix

NO continuar al triage. Main rojo es prioridad sobre PRs hermanos.

### V5 fallo (local desincronizado)

```bash
git fetch origin main
git status
git log HEAD..origin/main --oneline  # qué falta local
git log origin/main..HEAD --oneline  # qué tiene local que no está en remote
```

Reportar al usuario. Si hay commits locales no pusheados sobre main, ALERTA — el usuario está trabajando directamente en main, lo cual viola AGENTS.md.

## Audit trail

Tras la verificación, registrar en Engram:

```
engram save(
  title: "Ship verification — {branch} — {action}",
  topic_key: "ship/{branch}/{HEAD-SHA-7}/post-merge-verification",
  type: "decision",
  content: |
    PR: #{N}
    V1 state: {MERGED | other}
    V2 SHA match: {true | false} — local={local-sha} expected={merge-sha}
    V3 branch deleted: {true | false}
    V4 CI status: {green | red | n/a}
    V5 local synced: {true | false}
    Final verdict: {SUCCESS | WARN | FAILURE}
    Notes: {1-2 frases}
)
```

## Reglas duras

1. **El ship NO declara éxito hasta V1, V2, V4, V5 verdes** (V3 puede ser WARN).
2. **CI post-merge rojo = ship FAILED**, sin importar que el PR aparezca como MERGED.
3. **Si V1 falla, NO continuar al triage**. El triage asume que el actual mergeó.
4. **`--delete-branch` no implica éxito de borrado** — verificar V3 explícitamente.
5. **30s sleep antes de V4** — los CI runners necesitan tiempo para arrancar; verificar antes da false-negative.

## Anti-patrones

| Anti-patrón | Por qué está mal |
|-------------|------------------|
| Asumir éxito porque `gh pr merge` retornó código 0 | El comando puede tener éxito mientras el merge subyacente falla en branch protection |
| Saltar V4 porque "el repo no tiene CI" | El día que activen CI, los ships fallarán silenciosamente — verificar incluso vacío |
| Saltar V5 porque "el usuario sincroniza luego" | El usuario sigue en su rama — debe poder asumir main local está actualizado |
| Reportar `state: CLOSED` como `MERGED` | El usuario cree que ship funcionó cuando en realidad alguien cerró manualmente |
