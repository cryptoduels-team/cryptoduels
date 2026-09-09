---
name: ship
description: >-
  Pipeline de shipping autónomo — pre-flight con assertion de remote/base,
  merge de origin/main, tests con audit moderate-level y timeouts configurables,
  push (force-with-lease permitido con auditoría), creación de PR con plantilla
  enterprise (incluye rollback plan), verificación post-merge obligatoria
  (state, SHA, branch deletion, CI post-merge, local sync), y triage de PRs
  hermanos con default policies autonomous (no fricción humana en path feliz).
  Sólo escala al usuario en casos genuinamente ambiguos.
  Usar como /ship [--skip-review] [--draft] [--no-push] [--triage-policy=auto].
   gentle-ai v2.4.0: RDD opt-in (no default), background subagents, clone-scoped reset.
   Windows execution: verified (primer release con superficie real en win32).
version: 3.6.0
verified: 2026-08-18
trigger: "cuando hagas ship, publiques rama, crees PR, o quieras publicar cambios"
scope: all
auto_invoke: false
allowed-tools:
  - Bash
  - Read
  - Glob
  - Grep
  - Agent
  - TodoWrite
cross-references:
  - enterprise-review
  - github-pr
  - qa-visual
  - secrets-management
  - deployment-strategies
  - skills/ship/references/triage-policies
  - skills/ship/references/post-merge-verification
  - skills/ship/references/supply-chain-tiers
  - skills/ship/references/pr-body-template
metadata:
  filePattern: null
  bashPattern: "ship|/ship"
---

# Ship

Pipeline de shipping autónomo con verificación post-merge y triage de PRs hermanos.

## Principio de diseño

**Autonomía por defecto.** El pipeline sólo se detiene para casos donde la decisión humana es estrictamente necesaria: conflictos de merge, fallos de tests/audit, sin review previo + diff > 100 líneas, o PRs hermanos sospechosos (`references/triage-policies.md`). Path feliz ejecuta sin preguntar.

**NEVER-PAUSE en producción.** El ship nunca bloquea operaciones activas de `withdraw` o `cancelDuel`. Si detecta operación de fondos en curso (Engram `ship/production-block`), pospone merge y notifica.

## Flags

| Flag | Efecto |
|------|--------|
| `--skip-review` | Saltar el gate de review |
| `--draft` | Crear PR como draft |
| `--no-push` | Parar tras tests, no push ni PR |
| `--skip-triage` | No triage de PRs hermanos |
| `--triage-policy=auto\|interactive\|conservative` | Modo del triage (default: `auto`) |
| `--override-cooldown=PKG@VERSION:reason` | Override de supply-chain cooldown (no aplica a Tier 0) |

## Pipeline

### Step 1: Pre-flight

```bash
# 1. Branch — STOP si main
BRANCH=$(git branch --show-current)
[ "$BRANCH" = "main" ] && echo "STOP: estás en main" && exit 1

# 2. Remote — solo github.com
git remote get-url origin | grep -q "github.com" || { echo "STOP: remote inesperado"; exit 1; }

# 3. Working directory limpio
[ -n "$(git status --porcelain)" ] && echo "STOP: working directory sucio" && exit 1

# 4. Base branch
BASE_BRANCH=$(gh repo view --json defaultBranchRef --jq .defaultBranchRef.name)
git status && git diff --stat
```

Verificar review en Engram: `review/{branch}/{HEAD-SHA-7}/state`. Si Engram no responde en 5s → WARN + requiere `--skip-review`.

**Autoridad nativa (preferida)**: si `gentle-ai` está disponible, el estado de review lo gobierna el facade nativo, NO solo Engram:
```bash
gentle-ai review status --cwd "$(pwd)" --contract gentle-ai.review-integration/v2 --next-transition
```
- RDD **opt-in** (v2.4.0): si `reason_code=disabled/unmanaged` o no se devuelve envelope, RDD no está activado → no es bloqueo; continuar (el kill switch del usuario no está activo).
- Si RDD está activado (`enabled`) y `stop` con `reason_code` → el PR no tiene receipt aprobado → STOP, no ship.
- `execute`/`collect` pendientes → review incompleto → STOP, sugerir `/enterprise-review`.
- Engram `state` + facade nativo `review.validate` alineados → continuar.
- Si Engram dice CLEARED pero el facade nativo bloquea (RDD activado) → divergencia: STOP, reportar. Si RDD no está activado, Engram CLEARED es suficiente.

### Step 2: Merge base

```bash
git fetch origin "$BASE_BRANCH"
git merge --no-edit "origin/$BASE_BRANCH"
```

Conflictos → STOP listando archivos. Already up-to-date → continuar.

### Step 3: Tests + audit

```bash
DIFF=$(git diff --name-only "origin/$BASE_BRANCH"...HEAD)
echo "$DIFF" | grep -q "^contracts/" && (cd contracts && npx hardhat test)
echo "$DIFF" | grep -q "^apps/web/" && (cd apps/web && pnpm vitest run && pnpm build)
echo "$DIFF" | grep -q "^apps/worker/" && (cd apps/worker && pnpm vitest run --pool=forks && pnpm build)
```

Cualquiera fallando → STOP. Timeout configurable via `SHIP_TEST_TIMEOUT_MS` (default 10 min) — escalar al usuario antes de matar.

**Audit**:
```bash
AUDIT_OUTPUT=$(pnpm audit --audit-level=moderate 2>&1)
AUDIT_EXIT=$?
# Distinguir causa: red/registry caído vs vulnerabilidades reales vs error de config.
# Casos excluyentes: if/elif/else — el WARN de red NO debe caer al STOP desconocido.
if [ $AUDIT_EXIT -ne 0 ]; then
  if echo "$AUDIT_OUTPUT" | grep -qiE "ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network|registry"; then
    echo "WARN: audit falló por red, documentar en PR body"
  elif echo "$AUDIT_OUTPUT" | grep -qE "severity|vulnerabilit|high|critical"; then
    echo "STOP: audit encontró vulnerabilidades — aplicar política de abajo"
    exit 1
  else
    echo "STOP: audit falló por causa desconocida (ver output) — no asumir red"
    echo "$AUDIT_OUTPUT" | tail -5
    exit 1
  fi
fi
```

> **npm v12 note** (Jul 8): if the workspace uses npm directly (not pnpm), verify `allowScripts` is explicitly configured — npm v12 defaults to `off`. For CI deploys: `npm install --ignore-scripts` for build step, `npm approve-scripts` selectively.

| Resultado | Acción |
|-----------|--------|
| Sin moderate/high/critical | Continuar |
| Con fix disponible | Aplicar override en `pnpm.overrides`, re-instalar, re-correr tests |
| Pre-existing (no introducido por este PR) + fix disponible | Aplicar override, re-instalar, anotar en PR body, continuar |
| Pre-existing (no introducido por este PR) + sin fix | Documentar en PR body, registrar `tech-debt/supply-chain/{CVE-ID}` en Engram, continuar con WARN |
| Sin auto-fix Y es nuevo (introducido por este PR) | STOP — documentar en PR body + ASK confirmación |
| Red/registry caído (confirmado por output) | WARN — documentar en PR body, continuar con verificación manual de `pnpm audit` en CI |
| Causa desconocida | STOP — no asumir red cuando el output no lo confirma |

**LSP diagnostics** (antes de push): `lsp_diagnostics` con `severity: "error"` sobre cada archivo del diff. 0 errores → continuar. 1+ → STOP. Fallback: `pnpm type-check` si LSP no disponible.

### Step 4: Review gate

Consultar Engram `review/{branch}/{HEAD-SHA-7}/state` Y la autoridad nativa cuando esté disponible:

```bash
# 1. Autoridad nativa (preferida) — facade gentle-ai
gentle-ai review status --cwd "$(pwd)" --contract gentle-ai.review-integration/v2 --next-transition
#    RDD opt-in (v2.4.0): disabled/unmanaged = no activado, NO es bloqueo; usar Engram como fuente de verdad.
#    enabled + stop con reason_code → NO hay receipt → STOP.
#    enabled + execute/collect pendientes → review incompleto → STOP.

# 2. Fallback Engram (si facade no disponible o disabled/unmanaged)
#    review/{branch}/{HEAD-SHA-7}/state
```

- **CLEARED en HEAD actual** (Engram) Y facade sin bloqueos → continuar.
- **Facade disabled/unmanaged** (RDD no activado) + Engram CLEARED → continuar. RDD es opt-in, no activado no es fallo.
- **Facade enabled** + no blocked → continuar (review aprobado nativamente).
- **CLEARED para HEAD distinto** + > 30 min → re-validar con `enterprise-review` completo (no hay modo incremental). < 30 min → WARN y continuar.
- **NOT RUN** + diff ≤ 100 → WARN. diff > 100 → STOP, sugerir `/enterprise-review` o `--skip-review`.
- **Divergencia** entre Engram CLEARED y facade nativo bloqueado (RDD activado) → STOP: la autoridad nativa manda, reportar. Si RDD no activado → Engram CLEARED basta, continuar.
- **Dismiss reviews ruleset** (Jul 7, 2026): si el repo tiene ruleset restringiendo quién puede dismiss reviews, el reviewer automático puede verse bloqueado por "review not found" si el actor no está en la whitelist. En ese caso: WARN + escaladar al usuario con la url del PR.
- `--skip-review` → saltar, anotar en PR body.

### Step 5: Push

```bash
PUSH_OUTPUT=$(git push -u origin "$BRANCH" 2>&1)
PUSH_EXIT=$?
if [ $PUSH_EXIT -ne 0 ]; then
  # Distinguir non-fast-forward (rebase legítimo) de otros fallos (auth/red/permisos)
  echo "$PUSH_OUTPUT" | grep -qiE "reject|non-fast-forward|fetch first|updates were rejected" && {
    git pull --rebase origin "$BASE_BRANCH" || { git rebase --abort; echo "STOP: rebase conflict"; exit 1; }
    git push -u origin "$BRANCH"
  } || {
    echo "STOP: push falló por causa no-rebase (ver output) — no hacer rebase ciego"
    echo "$PUSH_OUTPUT" | tail -5
    exit 1
  }
fi
```

Force-with-lease permitido (no `--force` raw) sobre rama propia, nunca contra main. Cada force-with-lease se registra en Engram `ship/{branch}/force-pushes`.

### Step 6: Crear PR

```bash
gh pr create --title "{conventional title <70ch}" --body "$(cat references/pr-body-template.md)"
```

### Step 7: Triage autonomous

Ver `references/triage-policies.md`. Reglas R1-R14. Sólo escalan: impersonation (R1/R2), bump major sin migration (R8), workflow CI sin SHA-pinning (R9), PR propio (R10), default (R14).

**Pre-check para R11** (merge auto): verificar `gh pr view {N} --json reviewDecision` — si requiere approval → SKIP, no MERGE.

Cooldown por tier: `references/supply-chain-tiers.md`. Si `npm view` falla → fallback `gh pr createdAt`.

### Step 8: Post-merge verification

Ver `references/post-merge-verification.md`. Ejecutar V1-V5. El ship NO declara éxito hasta V1+V2+V4+V5 verdes (V3 puede ser WARN).

**V4 CI check con retry** (detalle y filtro por commit en `references/post-merge-verification.md`):
```bash
sleep 30
PR_SHA=$(gh pr view {N} --json mergeCommit --jq .mergeCommit.oid)
CI_RESULT=$(gh run list --branch main --limit 20 --json headSha,conclusion 2>&1)
if [ -z "$CI_RESULT" ] || [ "$CI_RESULT" = "[]" ]; then
  echo "WARN: no se detectaron workflows — verificar CI manualmente antes de declarar éxito"
elif echo "$CI_RESULT" | grep -qiE "error|failed to|not authenticated"; then
  echo "STOP: gh run list falló (auth/API) — no confundir con 'sin workflows', verificar manualmente"
  echo "$CI_RESULT" | tail -5
  exit 1
else
  echo "$CI_RESULT" | grep "$PR_SHA" | grep -q '"failure"' && { echo "CRITICAL: CI rojo post-merge (commit $PR_SHA)"; exit 1; }
fi
```

**V5 checkout seguro**:
```bash
# Fail-closed: Step 1 ya exigió árbol limpio; si hay cambios aquí, NO stash ciego
# (un stash sin pop entierra cambios). Parar y resolver manualmente.
[ -n "$(git status --porcelain)" ] && { echo "STOP: working tree sucio — commit o stash manual antes de V5"; exit 1; }
git checkout main
git pull --ff-only origin main
# Si --ff-only falla → hay commits locales en main (viola AGENTS.md) → STOP
```

### Step 9: Resumen

Presentar resumen narrativo en español (ver `references/narrative-summary.md`). Incluir: qué se atacó, soluciones aplicadas, verificación V1-V5, backlog de PRs hermanos, PR creado/mergeado, rollback documentado.

## Conventions

- `gh` CLI para PRs. Conventional Commits para título. PR body **siempre en español, siempre en prosa**.
- **Scopes**: leer de AGENTS.md. Fallback: `contracts`, `vault`, `resolver`, `worker`, `ws`, `frontend`, `lobby`, `games`, `wallet`, `shared`, `deploy`.
- **NUNCA** force-push raw. **NUNCA** auto-mergear PRs hermanos fuera de R11.
- Verificación post-merge **obligatoria** — sin V1+V2+V4+V5 = sin éxito.
- **Anti-aplazamiento (ponytail): si durante el ship encuentras un bug, error, o vulnerabilidad en un archivo del diff, lo arreglas en este PR.** No lo etiquetes "pre-existente" para diferir. La auditoría de supply-chain ya sigue esta regla (pre-existing con fix → override, sin fix → tech-debt en Engram). Para bugs de código en el diff: mismo principio — si estás tocando el archivo, lo dejas mejor de lo que estaba. Excepción: ASK al usuario si el fix es demasiado grande.
- **gh CLI v2.97.0 critical security patch** (Jul 31, 2026): 4 CVEs — escape sequence injection ([GHSA-3m3g-3wcr-px46](https://github.com/cli/cli/security/advisories/GHSA-3m3g-3wcr-px46)), URL path component escaping ([GHSA-4fjg-2h4q-fwg3](https://github.com/cli/cli/security/advisories/GHSA-4fjg-2h4q-fwg3)), PAT/enterprise token plaintext leak ([GHSA-cg6r-mpgc-h9mm](https://github.com/cli/cli/security/advisories/GHSA-cg6r-mpgc-h9mm)), attestation matcher regex bypass ([GHSA-mm27-mwq9-fr5g](https://github.com/cli/cli/security/advisories/GHSA-mm27-mwq9-fr5g)). **Obligar actualización a v2.97.0+ ANTES de cualquier deploy** — `gh` maneja PATs y tokens directamente.
- **Native Stacked PRs public preview** (Jul 30, 2026): `gh extension install github/gh-stack` — PRs apilados nativos con merge queue. El ship debe detectar stacks y ajustar triage: un stack de 5 PRs hermanos no es 5 PRs independientes (R12), es un cambio unitario ordenado. Ver regla R13 en `triage-policies.md`.
- **Review dismissal rulesets** (Jul 7, 2026): reglas de ruleset pueden restringir quién puede dismiss reviews. Si un ruleset activa esto, el review de `gentle-ai` o `enterprise-review` puede quedar atascado si el actor que lo hizo no está en la whitelist. Mencionar en Step 4.
- **Auto-merge breaking change 2026-03-25**: `gh pr merge --auto` falla HTTP 422 con branch protection. Usar merge síncrono.
- **gh CLI v2.89+ gotcha**: PR puede aparecer "open" tras auto-merge. Verificar V1 antes de declarar éxito.
- **Copilot CLI no PAT** (Jul 2, 2026): Copilot CLI en Actions usa `GITHUB_TOKEN` con `copilot-requests: write` permission. **Necesita policy habilitada a nivel org**: "Allow use of Copilot CLI billed to the organization".
- **Dependabot cooldown default** (Jul 14, 2026): 3-días antes de abrir PRs actualizacion de versiones de paquetes. Security updates siguen inmediatos.
- **Dependabot branch names customize** (Aug 4, 2026): Dependabot permite personalizar el nombre de rama para los PRs de actualizacion. Formato configurable vía `directory` config `versioning-strategy` o global `commit-message` con `branch-name` option. El ship debe detectar esta config en `dependabot.yml` para no tratar PRs de Dependabot como PRs hermanos normales si el nombre fue modificado (evita false positive en R10 "PR propio").
- **Copilot code review effort levels GA** (Aug 7, 2026): `Lite` y `Balanced` reemplazan a `Low` y `Medium` (nombres nuevos, misma semantica). Organizacion puede setear default por repository. El ship al crear PRs (Step 6) debe verificar si el repo tiene Copilot code review configurado con `Automatically request Copilot code review` enabled — si es asi, los reviews automaticos ahora usan `Lite` para changes pequeños y `Balanced` para security-sensitive o cross-service. El Step 4 (review gate) no bloquea por effort level, pero si el repo esta en `Balanced` mode y el diff es grande, el ship NOTIFICA que el review Copilot puede tardar mas.
- **GitHub Code Quality no-auto-review** (Aug 7, 2026): Code Quality Ya NO crea ni activa rulesets automaticos para solicitar reviews de Copilot a los PRs. Si el repo tenia el ruleset `Code Quality Copilot review for default branch`, los 3 settings (auto-request, review new pushes, review draft PRs) estan apagados now. Los owners del repo deben activar manualmente si lo desean. El ship en Step 4 (review gate) no asume que hay review automatica de Copilot — solo verifica gentle-ai/Engram. Si el repo no tiene Copilot review activado manualmente, el ship NOTIFICA al usuario que configure las ruleset manualmente si desea reviews automaticos.

## gentle-ai v2.4.0 — Cambios recientes (2026-08-18)

- **RDD opt-in**: `gentle-ai review mode status` → `disabled/unmanaged` ya NO es bloqueo. RDD se activa explícitamente con `enable`. Ver Step 1 y Step 4 para lógica de decision.
- **No breaking changes**: el facade nativo y `review-integration/v2` siguen vigentes.
- **Background subagents**: `--opencode-background-subagents=on` al instalar — los agentes de review corren en segundo plano sin bloquear el thread principal. Útil para enterprise-review sin freeze del pipeline ship.
- **Clone-scoped reset**: `gentle-ai review store reset --scope clone` — limpia el review store del clone específico sin afectar repos globales.
- **Non-blocking findings on approved receipts**: cuando un receipt ya fue aprobado, los nuevos findings son informativos y NO bloquean el deploy.
- **Windows execution**: verificado (primer release con superficie real de ejecucion en win32).
- **Provider contract bundle v1.0.0**: el contrato de provider estable.

## Integration

- **enterprise-review**: consulta `review/{branch}/{HEAD-SHA-7}/state`. Re-valida si HEAD avanzó > 30 min. Si el repo esta configurado con ruleset de **Copilot code review** activado manualmente (post Aug 7, 2026), el enterprise-review usa el effort level configured por la org (`Lite` o `Balanced`); si no esta especificado, el ship asume `Balanced` y NOTIFICA que la review automata de Copilot puede ser mas lenta. Si el repo no tiene ruleset de Copilot review (por defecto post Aug 7), el enterprise-review no espera review automatica de Copilot — solo usa `gentle-ai` facade.
- **qa-visual**: incluir resultados en PR body si existen en Engram.

## Cuándo NO usar este skill

- PR trivial (1-3 archivos) → `gh pr create` manual.
- Solo docs → no necesita pipeline.
- Draft WIP → esperar a estado listo.
