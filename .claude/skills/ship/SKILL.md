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
version: 3.1.0
verified: 2026-05-15
trigger: "cuando hagas ship, publiques rama, crees PR, o quieras publicar cambios"
scope: all
auto_invoke: false
allowed-tools:
  - Bash
  - Read
  - Glob
  - Grep
cross-references:
  - enterprise-review
  - github-pr
  - qa-visual
  - secrets-management
  - deployment-strategies
  - skills/ship/references/triage-policies
  - skills/ship/references/post-merge-verification
  - skills/ship/references/supply-chain-tiers
metadata:
  filePattern: null
  bashPattern: "ship|/ship"
---

# Ship

Pipeline de shipping autónomo con verificación post-merge y triage de PRs hermanos.

## Principio de diseño

**Autonomía por defecto.** El pipeline sólo se detiene para casos donde la decisión humana es estrictamente necesaria:

- Conflictos de merge (no auto-resolubles).
- Fallos de tests o audit que requieren corrección de código.
- Sin review previo + diff > 100 líneas (safety gate).
- PRs hermanos con identidad sospechosa, bump major sin migration guide, workflow CI sin SHA-pinning, o casos no cubiertos por las default policies (`references/triage-policies.md`).

Path feliz (mergeable, CI verde, cooldown OK, no impersonation) ejecuta sin preguntar.

**NEVER-PAUSE en producción.** El ship nunca bloquea operaciones activas de `withdraw` o `cancelDuel` del usuario. Si detecta que hay una operación de fondos en curso (estado en Engram `ship/production-block`), pospone el merge y notifica en lugar de competir con la transacción.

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

### Step 1: Pre-flight + merge target assertion

```bash
# Branch
git branch --show-current  # STOP si es "main"

# Remote esperado
EXPECTED_REMOTE_HOST="github.com"
ACTUAL_REMOTE=$(git remote get-url origin)
echo "$ACTUAL_REMOTE" | grep -q "$EXPECTED_REMOTE_HOST" || {
  echo "STOP — origin remote inesperado: $ACTUAL_REMOTE"
  exit 1
}

# Base branch
BASE_BRANCH=$(gh repo view --json defaultBranchRef --jq .defaultBranchRef.name)
echo "Base esperado: $BASE_BRANCH (si no es 'main', confirmar antes de continuar)"

git status
git diff --stat
```

Verificar estado de review en Engram con clave SHA-aware: `review/{branch}/{HEAD-SHA-7}/state`.

**Engram unavailable**: si la llamada a Engram **devuelve error o resultado vacío** (un agente no puede medir "5 segundos" — usa la condición error/vacío), tratarlo como unavailable y dar **WARN explícito** al usuario: "Review gate no verificable, qa-visual no consultable, audit trail no persistirá. Continuar requiere `--skip-review` o restaurar conexión." NO degradar silenciosamente.

### Step 2: Merge base

```bash
git fetch origin "$BASE_BRANCH"
git merge "origin/$BASE_BRANCH"
```

Conflictos → STOP listando archivos. Already up-to-date → continuar. Limpio → continuar.

### Step 3: Tests + audit con threshold por contexto

Detectar paquetes afectados:

```bash
git diff --name-only "origin/$BASE_BRANCH"...HEAD
```

Correr tests SOLO para paquetes con cambios:

- `contracts/` → `cd contracts && npx hardhat test`
- `apps/web/` → `cd apps/web && pnpm vitest run && pnpm type-check`
- `apps/worker/` → `cd apps/worker && pnpm vitest run --pool=forks && pnpm type-check`
- `packages/shared/` → correr los tests de SUS consumidores. En este monorepo los consumidores son `apps/web` y `apps/worker` (ambos importan de `packages/shared`); correr los tests de los dos. (Si el monorepo cambia, confirmar con `pnpm -r why <nombre-del-paquete-shared>`.)

Cualquiera fallando → STOP.

**Timeout**: configurable por suite via `SHIP_TEST_TIMEOUT_MS` (default 10 min). Antes de matar el proceso por timeout, escalar al usuario con: "{paquete} tarda > {N} min — ¿extender o abortar?". No matar silenciosamente.

#### Audit dependencias (threshold moderate)

```bash
pnpm audit --audit-level=moderate
```

Threshold **moderate** (no high) porque CryptoDuels mueve USDC real — MEDIUM exploitable bajo composición es riesgo aceptable sólo con justificación documentada.

> **Nota build**: el pipeline NO ejecuta `pnpm build` local (regla global "Never build after changes"). El type-check (`pnpm type-check` = `tsc --noEmit`) cubre errores de compilación; el `pnpm build` completo y el bundle-size se verifican en CI post-merge (Step 8, V4).

| Resultado | Acción |
|-----------|--------|
| Sin moderate/high/critical | Continuar |
| Con fix disponible | Aplicar override en `pnpm.overrides`, re-instalar, re-correr tests |
| Sin auto-fix | STOP — documentar en PR body bajo "Excepciones de audit" + ASK confirmación |

### Step 4: Review gate (con stale-detection y re-validación HEAD)

Consultar Engram `review/{branch}/{HEAD-SHA-7}/state`:

- **CLEARED en HEAD actual** → continuar.
- **CLEARED para HEAD distinto** (HEAD avanzó tras el review) → comparar el timestamp del clear con ahora. Procedimiento: leer `cleared_at` de `review/{branch}/{OLD-SHA-7}/state`; ahora = `date +%s` (o `[DateTimeOffset]::UtcNow.ToUnixTimeSeconds()` en PowerShell). Si `(now - cleared_at) > 1800` (>30 min) → **re-validar**: cargar la skill `enterprise-review` e invocarla con scope = `git diff {OLD-SHA}...HEAD` (solo los commits nuevos); si no acepta scope parcial, review completo. Si ≤ 30 min → WARN y continuar. Si no hay `cleared_at` → asumir > 30 min y re-validar (conservador).
- **NOT RUN** + diff ≤ 100 líneas → WARN, continuar.
- **NOT RUN** + diff > 100 líneas → STOP, sugerir invocar la skill `enterprise-review` (cargarla e invocarla sobre el diff) antes de continuar. No usar sintaxis de slash-command — no existe en hosts sin Claude Code.
- `--skip-review` → saltar, anotar en PR body bajo "Excepciones de review".

### Step 5: Push (force-with-lease permitido)

```bash
git push -u origin "$(git branch --show-current)"
```

Si rechazado por behind remote → `git pull --rebase` + retry.

**Force-with-lease permitido** (no `--force` raw):

```bash
git push --force-with-lease origin "$(git branch --show-current)"
```

Cuándo: tras rebase intencional o squash de commits propios de la rama. NUNCA contra `main`/base. Cada force-with-lease se registra en Engram `topic_key: ship/{branch}/force-pushes`.

### Step 6: Crear PR

```bash
gh pr create --title "{conventional title <70ch}" --body "{narrativa según plantilla abajo}"
```

Guardar URL y `{N}` (número de PR) para verificación post-merge.

### Step 7: Triage autonomous (default policies)

**(0) Obtener los PRs hermanos abiertos** (sin esto, R1-R12 no tienen sobre qué operar): `gh pr list --state open --json number,title,author,headRefName,mergeable,updatedAt,labels --limit 50`. Excluir el PR recién creado (`{N}`). Para cada hermano, evaluar R1-R12 en orden, primer match gana; para datos extra usar `gh pr view {hermano} --json author,statusCheckRollup`.

Ver `references/triage-policies.md`. Reglas R1-R12 deciden auto MERGE/CLOSE/REBASE/WAIT/SKIP/ESCALATED por PR hermano. Sólo casos genuinamente ambiguos escalan al usuario:

- Identidad sospechosa o impersonation (R1, R2)
- Bump major sin migration guide (R8)
- Workflow CI sin SHA-pinning (R9)
- PR del propio usuario (R10)
- Caso no cubierto (R12)

Cooldown evaluado por tier según `references/supply-chain-tiers.md` (Tier 0 = 7 días, Tier 1 = 72h, Tier 2 = 48h, Tier 3 = 24h). Si `npm view` falla → fallback a `gh pr createdAt` (conservador).

`--skip-triage` para saltarlo entero. `--triage-policy=interactive` para modo legacy.

### Step 8: Merge + post-merge verification (obligatoria)

**(0) NEVER-PAUSE check — ANTES del merge**: `mem_search("ship/production-block")`. Si existe y es truthy → hay una operación de fondos (`withdraw`/`cancelDuel`) en curso. NO ejecutar `gh pr merge`. Notificar: "Operación de fondos en curso — merge pospuesto. Reinvocar cuando `ship/production-block` esté vacío." STOP.

Ver `references/post-merge-verification.md`. Tras `gh pr merge --squash --delete-branch`, verificar **en orden V1→V5**:

- **V1**: `gh pr view {N} --json state` → `MERGED`. Si no → FAILED.
- **V2**: `git rev-parse origin/main` matchea `mergeCommit.oid`. Si no → race condition, investigar.
- **V3**: `git ls-remote --heads origin {branch}` vacío. Si no → WARN reintentando borrado.
- **V4**: tras 30s, `gh run list --branch main --limit 5` no contiene workflow `failure` sobre el commit nuevo. Si rojo → CRITICAL WARN, ship FAILED.
- **V5**: `git checkout main && git pull origin main && git rev-parse HEAD` matchea `mergeCommit.oid`.

El ship NO declara éxito hasta V1+V2+V4+V5 verdes (V3 puede ser WARN).

### Step 9: Resumen final narrativo

Tras Step 8 OK, presentar resumen narrativo en español (ver "Resumen final" abajo).

## PR body — plantilla enterprise

```markdown
## Qué problema ataca

{1-2 párrafos en español sobre el problema. Enlazar advisories CVE, issues, o decisiones de arquitectura.}

## Qué solución aplica

{1-2 párrafos describiendo la solución en prosa. Mencionar archivos clave y el razonamiento. Si hay tradeoffs, nombrarlos.}

## Soluciones enterprise-grade aplicadas

- **{Patrón/técnica}** — {por qué se aplicó y qué mitiga}
- ...

(Ejemplos: Enterprise Review R0..RN, TDD RED→GREEN→REFACTOR, Slither/Aderyn/Semgrep limpio, invariantes formales, checks-effects-interactions, custom errors, idempotencia, property-based tests, circuit breaker, etc.)

## Validación

{Prosa compacta. Tests verdes por paquete + type-check + audits + post-merge verification (V1..V5).}

## Plan de rollback

{Obligatorio. Cómo revertir si algo falla post-merge:
- Comando exacto: `git revert {merge-commit-sha}` o `gh pr revert {N}`
- Estado a verificar tras revert
- Riesgos del rollback (e.g., proxy upgrade rollback requiere consideraciones extra)
- Quién aprueba el rollback}

## Riesgos residuales

{Si hay alguno, describirlo. Si no: "Ninguno identificado."}

## Excepciones documentadas

{Sólo si aplica:
- Audit moderate sin fix → cuál y por qué
- Cooldown override → razón
- Review skip → razón}

---
🤖 Generated with [Claude Code](https://claude.com/claude-code)
```

### Reglas del PR body

- Prosa explicando el **por qué** de cada decisión.
- Tablas sólo si comparan alternativas o muestran diffs de valores.
- Enlaces a advisories, issues, commits, documentación.
- Plan de rollback **obligatorio** — sin él el PR queda en draft.
- Sin emojis en headers (✅/❌ puntuales en prosa si aportan claridad).

## Resumen final narrativo

Al terminar Step 8, presentar resumen en prosa, sin tablas ASCII:

```
Rama: {branch} → {N} commits aplicados sobre {base}.

Qué se atacó: {1-3 frases prosa}.

Soluciones enterprise-grade aplicadas: {prosa con bullets si aporta claridad}.

Verificación post-merge: V1..V5 todos verdes (PR state: MERGED, SHA matchea, rama remota borrada, CI post-merge sin failures, local main sincronizado).

Estado del backlog de PRs: {prosa describiendo qué se hizo con cada hermano: triage rules aplicadas, mergeados/cerrados/escalados, cuántos quedan abiertos}.

Validación: {tests + type-check + audit threshold moderate + Semgrep si aplica}.

PR creado: {URL}
Mergeado en: {commit SHA}
Plan de rollback documentado en el PR body.
```

### Qué NO incluir

- Tablas ASCII con columnas Step/Status (incluido Error Recovery — usar prosa).
- Listas planas de paths.
- Duraciones con precisión de ms.
- Contadores `+N/-N` sin contexto.

## Error Recovery

En prosa (no tabla):

- **Conflicto de merge en Step 2**: listar archivos en conflicto, pedir resolución, reiniciar este pipeline desde Step 1.
- **Test failure en Step 3**: mostrar output, usuario corrige, reinvocar.
- **Push rechazado en Step 5**: auto-rebase una vez; si sigue fallando → STOP.
- **Creación de PR falla en Step 6**: mostrar error de `gh`, sugerir `gh pr create` manual con título y body ya generados.
- **Engram unavailable**: WARN explícito con qué se pierde (review gate, audit trail, qa-visual lookup). Continuar requiere `--skip-review`.
- **Vulns sin auto-fix en audit**: STOP + ASK confirmación con justificación obligatoria en PR body.
- **PR hermano que escala**: presentar contexto al usuario y preguntar acción concreta; nunca silenciar.
- **V1 fallo (state != MERGED)**: NO continuar al triage, reportar diagnóstico (`mergeStateStatus`, `reviews`, `statusCheckRollup`).
- **V4 CI rojo post-merge**: CRITICAL — reportar al usuario inmediatamente con enlace al run, sugerir revert o forward-fix.

## Integration

- **enterprise-review**: ship consulta `review/{branch}/{HEAD-SHA-7}/state` en Engram. Re-valida si HEAD avanzó > 30 min tras el clear.
- **qa-visual**: si hay resultados de QA visual en Engram, incluirlos en PR body y resumen.
- **Fix-First**: findings auto-resueltos en review aparecen en el dashboard del review, ship los lee como contexto.

## Conventions

- `gh` CLI para PRs (no API directa).
- Conventional Commits para título.
- **Scopes**: leer dinámicamente de CLAUDE.md sección "Scopes" — no hardcoded en este skill. Si CLAUDE.md no define la lista, fallback a `contracts`, `vault`, `resolver`, `worker`, `ws`, `frontend`, `lobby`, `games`, `wallet`, `shared`, `deploy`.
- PR body **siempre en español**, **siempre en prosa**.
- **NUNCA** force-push raw. **`--force-with-lease` permitido** sobre rama propia (no `main`/base) con audit trail.
- **NUNCA** auto-mergear PRs hermanos fuera de la regla R11 de `triage-policies.md`.
- Verificación post-merge **obligatoria** — el ship no declara éxito sin V1+V2+V4+V5.
- **Auto-merge breaking change 2026-03-25**: `gh pr merge --auto` falla con HTTP 422 hasta que todos los requisitos del branch protection se cumplan. Secuencia: create → checks → approval (si aplica) → `gh pr merge {N} --squash --delete-branch` síncrono. Para repos sin CI, ir directo al merge síncrono.
- **gh CLI v2.89+ gotcha**: tras auto-merge en branch protection permisiva, el PR puede aparecer "open" hasta el siguiente refresh (`cli/cli#3367`). Verificar con V1 (`state,mergedAt`) antes de declarar éxito.

## Commit mechanics (GGA hook v2.8.1+)

El GGA hook valida los mensajes de commit antes de que lleguen a `git push`. Reglas operativas que el ship debe cumplir:

### Scope con comas — PROHIBIDO

El hook rechaza `fix(skills,docs): mensaje` con error de validación. Un commit → un scope. Si el cambio toca varios dominios, priorizar el scope principal o hacer commits separados.

```bash
# CORRECTO
git commit -m "fix(skills): update ship pipeline"
git commit -m "fix(docs): update references"

# RECHAZADO por GGA hook
git commit -m "fix(skills,docs): update ship and docs"
```

### HEREDOC en Windows — usar múltiples `-m`

En Git Bash sobre Windows 11, los HEREDOC (`<<'EOF'`) dentro de `git commit` son frágiles. Usar múltiples flags `-m` en su lugar:

```bash
git commit \
  -m "feat(worker): add graceful shutdown" \
  -m "Implements SIGTERM handler with 30s draining period." \
  -m "Closes #42."
```

Cada `-m` se convierte en un párrafo del mensaje. El primero es el subject; los siguientes son el body.

### Supply-chain Wave 4 (mayo 2026)

`npm audit signatures` no garantiza integridad tras el compromiso CVE-2026-45321 (mayo 2026). Paquetes firmados pueden seguir siendo maliciosos si el signing key fue comprometido a nivel de registry. Cross-referenciar con `secrets-management` Q2 para la guía completa. En la práctica: el threshold `moderate` del audit sigue siendo correcto, pero no confiar en `signatures` como señal única de confianza.

## Cuándo NO usar este skill

- PR de 1-3 archivos triviales con review trivial → `gh pr create` manual.
- Cambios sólo en docs sin código → no necesita pipeline.
- Draft WIP → esperar a estado listo.
