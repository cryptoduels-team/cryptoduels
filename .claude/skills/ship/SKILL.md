---
name: ship
description: >-
  Automated shipping pipeline — merge base, run tests, check review gate,
  push, create PR, and triage sibling PRs so nothing is left open.
  Non-interactive by default: only stops for merge conflicts, test failures,
  missing review on large diffs (>100 lines), or sibling PRs that need a human
  decision. Use as /ship [--skip-review] [--draft] [--no-push].
version: 2.2.0
verified: 2026-05-02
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
  - qa-visual
metadata:
  filePattern: null
  bashPattern: "ship|/ship"
---

# Ship

Shipping pipeline que mergea base, corre tests, crea PR y **triaga los PRs hermanos para que el repo no se deje PRs colgando**.

## Principio de diseño

**No-interactivo por defecto.** El pipeline solo se detiene para:
- Conflictos de merge (no se pueden auto-resolver)
- Fallos de tests (requieren corrección)
- Sin review previo + diff > 100 líneas (safety gate)
- **Triage de PRs hermanos: cada PR abierto necesita decisión del usuario**

Todo lo demás procede automáticamente.

## Flags

| Flag | Efecto |
|------|--------|
| `--skip-review` | Saltar el gate de review |
| `--draft` | Crear PR como draft |
| `--no-push` | Parar tras tests, no push ni PR |
| `--skip-triage` | No revisar PRs hermanos al final |

## Pipeline

### Step 1: Pre-flight

```bash
git branch --show-current  # STOP si es "main"
git status
git diff --stat
```

Verificar estado de review en Engram: `review/{branch-name}/state`.

### Step 2: Merge base

```bash
git fetch origin main
git merge origin/main
```

| Resultado | Acción |
|-----------|--------|
| Merge limpio | Continuar |
| Conflictos | **STOP** — listar archivos en conflicto, pedir resolución |
| Already up-to-date | Continuar |

### Step 3: Tests

Correr tests SOLO para los paquetes con cambios:

```bash
git diff --name-only origin/main...HEAD
```

| Paquete | Condición | Comando | On Failure |
|---------|-----------|---------|------------|
| `contracts/` | Cambios en contracts/ | `cd contracts && npx hardhat test` | **STOP** |
| `apps/web/` | Cambios en apps/web/ | `cd apps/web && npx vitest run && pnpm run build` | **STOP** |
| `apps/worker/` | Cambios en apps/worker/ | `cd apps/worker && npx vitest run && pnpm run build` | **STOP** |
| `packages/shared/` | Cambios en packages/shared/ | Correr tests downstream | **STOP** |

**Timeout**: 10 min por suite. Si timeout → **STOP** con warning.

**Vitest 4.1 `agent` reporter (auto-detect)**: Cuando Vitest corre dentro de un AI coding agent y NO hay `reporters` configurados en `vitest.config.ts`, se activa automáticamente el reporter `agent` (omite tests verdes, solo lista failures + summary). Ahorra tokens. **Gotcha**: si el `vitest.config.ts` define `reporters` custom, la auto-detección **se desactiva** — añadir `'agent'` manualmente al array. Forzar manualmente con `--reporter=agent` si la salida es ruidosa.

### Step 3b: Dependency audit

```bash
pnpm audit --audit-level=high
```

| Resultado | Acción |
|-----------|--------|
| Sin high/critical | Continuar |
| High/critical con fix disponible | Aplicar override en `pnpm.overrides`, re-instalar, re-correr tests |
| High/critical sin auto-fix | **STOP** — documentar en PR body, pedir confirmación al usuario |

**Principio**: No dejar vulns por medio incluso si son "pre-existentes". Si el audit lo flagea, se arregla aquí o se aborta el ship con explicación.

**Gotcha pnpm**: Overrides de paquetes que son peer-dep-only de transitivos NO se aplican con `pnpm install` solo. Añadir el paquete como root `devDependency` explícito (`pnpm add -D -w <pkg>@<version>`) para forzar la resolución.

### Step 4: Review gate

Consultar Engram `review/{branch-name}/state`:

| Review Status | Diff Size | Acción |
|---------------|-----------|--------|
| CLEARED en HEAD actual | Cualquiera | Continuar |
| CLEARED pero stale (HEAD cambió) | Cualquiera | WARN — "Review stale, N commits desde", continuar |
| NOT RUN | ≤ 100 líneas | WARN — "Sin review, diff pequeño", continuar |
| NOT RUN | > 100 líneas | **STOP** — "Ejecuta `/enterprise-review` primero" |
| `--skip-review` flag | Cualquiera | Saltar (anotar en PR body) |

### Step 5: Push

```bash
git push -u origin {branch-name}
```

| Resultado | Acción |
|-----------|--------|
| Éxito | Continuar |
| Rechazado (behind remote) | `git pull --rebase` y retry una vez |
| Auth failure | **STOP** — pedir al usuario revisar credenciales |

### Step 6: Crear PR

Usar `gh pr create` con el body en **formato narrativo** (ver sección "PR body en lenguaje natural").

Título: Conventional Commit, <70 caracteres.

### Step 7: Triage de PRs hermanos

> **Nuevo en v2.0**: El pipeline no termina hasta que no haya PRs abiertos colgando. Cada PR hermano requiere decisión del usuario (merge, close, esperar, o ignorar).

```bash
gh pr list --state open --json number,title,headRefName,author,mergeable,mergeStateStatus,statusCheckRollup
```

**Por cada PR hermano** (los que NO son el recién creado):

1. **Leer el contenido**:
   ```bash
   gh pr view {number} --json title,body,files,additions,deletions,author
   ```
2. **Analizar**:
   - Qué cambia (archivos, paquetes, scope)
   - Quién lo abrió (dependabot, bot, humano)
   - Estado de CI (verde/rojo/pending)
   - Conflictos con el PR recién mergeado
   - Si introduce una regresión conocida (ej: bump a versión incompatible)
   - **Supply-chain cooldown** (Dependabot/Renovate, post-Axios/Trivy 2026): si el bump apunta a una versión publicada **hace menos de 48h**, marcar como **ESPERAR** por defecto. Las cadenas de ataque recientes (Axios marzo 2026: 5 minutos entre publish malicioso y primer Dependabot PR; Trivy marzo 2026: force-push a 75 tags; LiteLLM; Checkmarx abril 2026) inyectan código en versiones recién publicadas; los tools auto-bump propagan el compromise antes de que sea flagged. Verificar fecha con `npm view <pkg>@<version> time.modified` o `gh pr view {N} --json createdAt`.
   - **Dependabot impersonation check** (campaña activa 2026): atacantes con PATs robados pushean commits firmados como "dependabot[bot]". Verificar siempre el author real con `gh pr view {N} --json author,commits` — si el `author.login` NO es exactamente `dependabot[bot]` o `app/dependabot` (con el badge de GitHub App), tratar como PR humano sospechoso. Cualquier PR de "Dependabot" que añada un nuevo paquete (no un bump) o que toque archivos fuera de `package.json`/`pnpm-lock.yaml` → **STOP** y escalar.
   - **GitHub Actions pinning** (tangencial pero relevante para CI futuro): si el PR añade/modifica `.github/workflows/*.yml`, exigir SHA pinning (`uses: org/action@<40-char-sha>`) en vez de tags mutables. Trivy demostró en marzo 2026 que un atacante puede force-push 75 tags de una acción.
3. **Presentar al usuario un resumen narrativo**:
   ```
   ━━━ PR #{N}: {título} ━━━
   Autor: {autor}
   Archivos: {lista corta}
   Diff: +{add}/-{del}
   CI: {estado}

   Qué hace este PR: {1-2 frases en lenguaje natural}
   Por qué es relevante: {1 frase}
   Riesgo detectado: {ninguno | descripción del riesgo}

   Recomendación: MERGE | CLOSE | REBASE | ESPERAR
   Razón: {explicación en lenguaje natural}

   ¿Qué hago con este PR?
     > merge   — fast-forward squash
     > close   — cerrar con comentario explicativo
     > rebase  — rebasear sobre main y reintentar
     > skip    — dejar abierto, seguir con el siguiente
   ```
4. **Actuar según la decisión**:
   - `merge`: `gh pr merge {N} --squash --delete-branch`
   - `close`: `gh pr close {N} --comment "{razón auto-generada}"`
   - `rebase`: checkout local, rebase contra main, resolver conflictos, push force-with-lease, esperar CI, merge
   - `skip`: anotar en el resumen final como "dejado abierto por petición"

**Regla dura**: **Nunca auto-cerrar ni auto-mergear sin confirmación del usuario**. El valor del triage es que el humano vea qué hay y decida. La IA aporta la recomendación razonada, no la decisión.

**Con `--skip-triage`**: Saltar este paso. Útil si el usuario solo quiere publicar la rama actual sin tocar el resto del backlog.

### Step 8: Resumen final en lenguaje natural

Ver sección "Resumen final en lenguaje natural".

## PR body en lenguaje natural

El body del PR **NO es una tabla de test results**. Es una narrativa que explica:

1. **Qué problema ataca** (1-2 párrafos)
2. **Qué solución aplica** (1-2 párrafos, con nivel técnico)
3. **Qué soluciones enterprise-grade se usaron** (bullet narrativo: patrones, revisiones, validaciones)
4. **Validación** (tests + builds + audits, en prosa compacta)
5. **Riesgos residuales** (si los hay)

### Plantilla

```markdown
## Qué problema ataca

{1-2 párrafos en español explicando el problema de negocio/técnico. Enlazar
advisories CVE, issues, o decisiones de arquitectura cuando aplique.}

## Qué solución aplica

{1-2 párrafos describiendo la solución en prosa. Mencionar los archivos
clave y el razonamiento, no listarlos como tabla. Si hay tradeoffs, nombrarlos.}

## Soluciones enterprise-grade aplicadas

- **{Patrón/técnica 1}** — {explicación de por qué se aplicó y qué mitiga}
- **{Patrón/técnica 2}** — {explicación}
- **{Revisión/validación}** — {explicación}

Ejemplos de lo que va en esta sección (elegir los que apliquen):
  - Enterprise Review R1-R3 (Discovery, Hardening, Polish)
  - TDD RED → GREEN → REFACTOR con N tests
  - Fix-First Classification en review findings
  - Slither/Aderyn/Semgrep sin hallazgos
  - Invariantes formales verificadas (sum(balances)+escrow == USDC.balanceOf)
  - Checks-effects-interactions en funciones que mueven fondos
  - Custom errors con contexto en vez de require strings
  - Idempotencia en handlers que tocan on-chain
  - Property-based tests / mutation testing
  - Circuit breaker / retry con backoff / graceful degradation

## Validación

{Prosa compacta, no tabla. Ejemplo:}
Todos los tests verdes — 253 de contracts (21 nuevos + 232 pre-existentes),
632 del worker, 359 del web. `pnpm audit --audit-level=high` limpio tras
parchear 3 advisories transitivas. Web build OK. Semgrep sin findings.

## Riesgos residuales

{Si hay alguno, describirlo. Si no: "Ninguno identificado."}

---
🤖 Generated with [Claude Code](https://claude.com/claude-code)
```

### Prohibido en el PR body

- ❌ Tablas de "Test Results" con PASS/FAIL columnas
- ❌ Listas planas de archivos tocados sin explicación
- ❌ Emojis en el header (solo ✅/❌ puntuales en prosa si aportan claridad)
- ❌ Títulos en inglés si el contexto es en español (el proyecto es ES)

### Permitido

- ✅ Prosa explicando el *por qué* de cada decisión
- ✅ Tablas *solamente* si comparan alternativas o muestran diffs de valores (ej: antes/después de bumps)
- ✅ Enlaces a advisories, issues, commits, documentación
- ✅ Bullets cuando listan técnicas aplicadas (no cuando listan archivos)

## Resumen final en lenguaje natural

Al terminar el pipeline, mostrar al usuario un resumen **narrativo**, NO tabular:

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
                         SHIP COMPLETADO
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Rama: {branch} → {N} commits aplicados sobre main.

Qué se atacó en este ship:
  {1-3 frases en prosa explicando los problemas que este ship resuelve.
  Ejemplo: "Se cerraron 5 gaps CRITICAL de cobertura en el vault y se
  parcharon 3 vulnerabilidades pre-existentes (vite, axios, hono) que
  bloqueaban el audit gate."}

Qué soluciones enterprise-grade se aplicaron:
  - {Lista narrativa de las técnicas/patrones usados. Ejemplos:}
  - TDD estricto (RED → GREEN → REFACTOR) con 22 tests nuevos cubriendo
    autorización de upgrades, zero-address guards, VRF callback safety,
    rounding dust y accounting invariant multi-tier.
  - Enterprise Review R1-R3 (Discovery, Hardening, Polish) con 12 fixes
    aplicados antes del merge.
  - Overrides globales en pnpm para parchar advisories transitivos sin
    esperar a que upstream publique.
  - Validación cruzada: test suite completa + build Next.js + pnpm audit
    + Semgrep Pro + GGA.

Estado del backlog de PRs:
  {Descripción en prosa de qué se hizo con los PRs hermanos. Ejemplo:}
  Tres PRs abiertos encontrados. El de Dependabot #159 (undici 7→8) se
  cerró porque rompe jsdom@29 y ya está mitigado con pin a ^7.24.5.
  El #158 (Next 16.2.3 + React 19.2.5) se superseded por #161, regenerado
  limpio tras el merge de esta rama. #161 mergeado tras checks verdes.
  Quedan 0 PRs abiertos.

Validación:
  {1-2 frases sobre tests, builds, audits. Ejemplo:}
  253 tests de contracts verdes, 632 del worker, 359 del web.
  Build Next.js OK. Audit limpio. Semgrep sin findings.

PR creado: {URL}
Mergeado en: {commit SHA}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

### Qué NO incluir en el resumen

- ❌ Tablas ASCII con columnas "Step / Status / Details"
- ❌ Listas de paths de archivos
- ❌ Duraciones de tests con precisión de milisegundos
- ❌ Contador de líneas añadidas/borradas sin contexto

### Qué SÍ incluir

- ✅ Qué problema se resolvió, contado como una historia
- ✅ Qué decisiones de arquitectura/seguridad se tomaron
- ✅ Qué quedó fuera del scope y por qué
- ✅ Estado del backlog de PRs tras el triage
- ✅ Enlaces a PR mergeado y commit final

## Error Recovery

| Error | Recovery |
|-------|----------|
| Merge conflict | Mostrar archivos, pedir resolución, `/ship` de nuevo |
| Test failure | Mostrar output, usuario corrige, `/ship` de nuevo |
| Push rechazado | Auto-rebase una vez, si sigue fallando → STOP |
| Creación de PR falla | Mostrar error, sugerir `gh pr create` manual |
| Engram no disponible | Saltar review check, WARN en output |
| Vulns sin auto-fix | STOP y pedir confirmación del usuario — no auto-ignorar |
| PR hermano con conflicto | Presentar opciones (rebase/close/skip), nunca silenciar |

## Integration

- **enterprise-review**: El ship consulta el estado de review via Engram. Correr `/enterprise-review` antes de `/ship` para cobertura completa.
- **qa-visual**: Si hay resultados de QA visual en Engram, incluirlos en la narrativa del PR body y en el resumen final.
- **Fix-First**: Los findings auto-corregidos en review se reflejan en el estado guardado en Engram, que el ship consulta en el gate.

## Conventions

- Usa `gh` CLI para PRs (no GitHub API directa).
- Conventional Commits para generar título.
- Scopes desde CLAUDE.md: `contracts`, `vault`, `resolver`, `worker`, `ws`, `frontend`, `lobby`, `games`, `wallet`, `shared`, `deploy`.
- PR body siempre termina con atribución de Claude Code.
- **NUNCA** force-push. Si push rechazado, rebase y retry una vez.
- **NUNCA** auto-cerrar/auto-mergear PRs hermanos sin confirmación explícita.
- PR body y resumen final **SIEMPRE en español**, **SIEMPRE en lenguaje natural**.
- **NUNCA** dejar un pipeline de ship terminado con PRs abiertos sin triage (salvo `--skip-triage`).
- **Auto-merge breaking change 2026-03-25**: `gh pr merge --auto` ya **NO** se puede habilitar sobre un PR recién creado — GitHub ahora rechaza con HTTP 422 hasta que **todos los requisitos** (checks requeridos, approvals) estén ya cumplidos (cambio no documentado, ver `community/discussions/190610`). El patrón viejo `gh pr create && gh pr merge --auto` falla. Secuencia correcta:
  1. `gh pr create ...` → guardar URL
  2. Esperar a que los checks corran (`gh pr checks {N} --watch`)
  3. Esperar approval si hay branch protection (puede ser self-approval si la política lo permite)
  4. `gh pr merge {N} --squash --delete-branch` síncrono
  Para mergear sin checks (ej: repos sin CI como CryptoDuels post-#205), saltar al paso 4 directamente.
- **gh CLI v2.89+ gotcha (legado, sigue vigente)**: si la branch protection permite auto-merge tras el cambio anterior, `gh pr merge --auto --squash` puede mergear pero dejar el PR técnicamente "open" hasta el siguiente refresh (issue conocido en `cli/cli#3367`). Verificar estado con `gh pr view {N} --json state,mergedAt` antes de declarar éxito.
