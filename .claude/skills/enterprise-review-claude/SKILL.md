---
name: enterprise-review-claude
version: "1.1.0"
verified: 2026-08-27
description: Review PR enterprise en rondas adaptativas (R0 pre-flight + R1..RN until-clean) específica del harness de Claude Code. R1/R2/R3 lanzan el comando nativo /pr-review-toolkit:review-pr (plugin oficial de Claude Code, 6 agentes especializados: code-reviewer, code-simplifier, silent-failure-hunter, type-design-analyzer, comment-analyzer, pr-test-analyzer), iterando sobre el diff incremental para maximizar hallazgos. Al cierre del flujo (post-R3 + fixes, solo si procede) ejecuta /security-review (bundled skill de Claude Code) una única vez como capa de seguridad final. Paths críticos → judgment-day (jd-judge-a, jd-judge-b, jd-fix-agent). Con diff incremental, Semgrep Pro como gate de entrada (R0), rollback protocol entre rondas, AUTO-FIX con ASK checkpoint sincrónico, métricas objetivas por capa (coverage, complexity, mutation, bundle), senior gate final. Mandato enterprise: Google/Microsoft/Apple — sin parches, production-ready. Usar como /enterprise-review-claude [PR-number o branch].  **Auto-discovery**: al invocarse sin args, busca PRs abiertos en la rama actual creados por enforce-skills (mismo branch, título conventional). Usa el primero encontrado. Si no encuentra → ASK al usuario. Trigger: cuando hagas review de PR enterprise o necesites validacion production-ready
disable_model_invocation: false
allowed_tools:
  - Read
  - Edit
  - Write
  - Glob
  - Grep
  - Bash
  - WebFetch
  - WebSearch
  - Task
---

# Enterprise Review Claude — Rondas Adaptativas (harness Claude Code)

Las 4 dimensiones (D1-D4) están definidas en `code-review` — no duplicar aquí.

Variante **específica del harness de Claude Code** de `enterprise-review`: ambos MODERATE y SUBSTANTIAL usan como motor de análisis el comando nativo `/pr-review-toolkit:review-pr` (plugin oficial de Claude Code). Cada ronda R1/R2/R3 relanza el comando sobre el diff incremental — iterar varias veces sobre lo mismo tiende a encontrar más errores por solucionar. Al cierre del flujo, si procede, se ejecuta `/security-review` (bundled skill de Claude Code) una única vez como capa de seguridad final. Los fixes los aplica el orquestador (no el plugin), según la AUTO-FIX policy.

## Mandato Enterprise

> CryptoDuels mueve USDC real. Estándares Google/Microsoft/Apple **al día de 2026**: sin parches, root-cause siempre, production-ready después de cada ronda, escalable a 10x, mantenible.

**Si un fix es parche en lugar de solución correcta, revertir y aplicar la correcta** (ver `references/rollback-protocol.md`).

## Tres principios transversales (aplican a TODAS las rondas)

### 1. Filtro senior continuo — no esperar a R3

El filtro senior **NO** es un gate exclusivo de R3. Es una lente activa en R0, R1, R2 y R3. Pregunta operativa en cada ronda, sobre cada archivo del diff y sobre cada archivo tocado por los fixes:

> "¿Un ingeniero senior de Apple/Microsoft/Google validaría esto **HOY (estándar 2026)**?"

Si la respuesta es no en cualquier ronda → finding clasificado por severidad y **resuelto en la ronda actual**, no diferido. R3 mantiene el gate de cierre formal con las 9 preguntas, pero el espíritu se aplica desde R0.

### 2. Anti-aplazamiento (ponytail: tueste al tocarlo)

Si en cualquier ronda detectas un bug, error, anti-patrón, validación faltante, error handling silencioso o cualquier defecto de calidad en un archivo tocado por el diff o por los fixes que aplicas durante el review:

- **NO** lo etiquetes "pre-existente" para diferir a otro PR.
- **NO** lo etiquetes "fuera del scope del diff" para ignorar.
- **NO** lo etiquetes "no introducido por este batch" para esquivar.

**Lo resuelves en la ronda actual.** El review no es un filtro de "¿el diff introduce regresiones?", es un gate de "¿el código tocado está al estándar enterprise 2026?". Si tocas un archivo, lo dejas mejor de como lo encontraste — esa es la regla más simple y la que evita que la deuda técnica se acumule con intereses compuestos. CryptoDuels demostró que los errores TS se acumulan (57 en PR #966) cuando nadie los paga al tocarlos.

Cualquier excepción (problema demasiado grande para esta ronda) requiere ASK explícito al director con dos opciones: "¿lo arreglo ahora (~X min) o lo registro en tech-debt?" Si el director acepta tech-debt, queda registrado en Engram con `tech-debt/{módulo}/{slug}` y fecha antes de avanzar.

Esto también aplica a la tabla de severidad: aunque MEDIUM diga "fix en ronda siguiente", si bloquea el flujo del review o se cruza con tests/refactor en curso, **se resuelve YA**.

### 3. Context7 prioritario, web complementaria, estándares 2026

Al verificar reglas, APIs, patrones o decisiones de diseño durante el review:

1. **Context7 PRIMERO** — siempre que toque librería, framework, SDK, API o CLI (React 19, Next.js 16, Wagmi v2, Viem, Hardhat, Foundry, Tailwind v4, etc.). Es la doc oficial actualizada.
2. **Web SEGUNDA** — solo cuando Context7 no aporta o el problema es un bug concreto buscable por mensaje de error (issue tracker upstream, Stack Overflow).
3. **Mejores prácticas 2026** — al sintetizar, priorizar siempre la versión más reciente del estándar. Una skill o blog de 2024 contradicha por Context7 actual pierde.

Aplica especialmente al verificar findings: antes de aceptar/rechazar un finding del agente, contrastar contra Context7 si toca una API de librería. Marcar en el dashboard con `[CTX7]` cuando una decisión venga reforzada por doc oficial.

## Pre-requisitos

1. **Branch**: `feature/`, `fix/`, `refactor/` o `chore/`. NUNCA `main`.
2. **PR/Target detection**:
    - Sin args → auto-discover PRs abiertos en la rama actual creados por enforce-skills:
      ```bash
      gh pr list --head $BRANCH --base main --state open --json number,title --jq '.[0].number'
      ```
      Si encuentra PR → usar ese como target. Si no → ASK al usuario.
    - `#N` → usar PR específico.
    - `branch` → usar diff de esa branch vs main.
    - **Stacked PRs** (native, 2026-07-30): GitHub soporta ahora PRs apilados con revisión capa-por-capo. Si la rama actual tiene PRs hermanos apilados en el mismo path, verificar si el review debe aplicar a una sola capa o al stack completo:
      ```bash
      gh pr list --base main --state open --json number,title,headRefName,autoMergeRequest --jq '.[] | select(.headRefName == env.BRANCH) | .number'
      ```
      Si hay PRs apilados → revisar cada capa individualmente siguiendo el orden del stack (de más antiguo a más nuevo). [fuente: https://github.blog/changelog/2026-07-30-stacked-pull-requests-generally-available/]
3. **Diff base**: `git diff main...HEAD --stat`. Sin diff → PARAR.
4. **Engram context**:
    - `mem_context(project: "cryptoduels")` — sesiones recientes.
    - `mem_search("review/{branch}/{HEAD-SHA-7}/state")` — review previo de **este HEAD exacto**.
    - `mem_search("sdd/{change-name}")` — artifacts SDD para cross-ref.
    - **Stale check**: tras recuperar memorias, verificar que las rutas de archivo referenciadas existen en el codebase (`Test-Path` o `git ls-files`). Si una memoria referencia archivos que ya no existen → descartarla e imprimir `[ENGRAM] Stale memory discarded: {topic_key}`. Las memorias vectoriales pueden devolver contexto obsoleto; no actuar sobre él.
5. **Topic key con SHA**: clave Engram **siempre incluye SHA corto** (`review/{branch}/{sha7}/...`) — el reuse de branch-name no debe colisionar.
6. **Enforce-skills inline**: cargar reglas relevantes según archivos del diff.
7. **SDD cross-ref**: si existen specs/design/tasks en Engram, comparar contra implementación. Discrepancias → MEDIUM o HIGH según severidad.
8. **Plugin pr-review-toolkit check**: verificar que el plugin oficial `pr-review-toolkit` esté instalado y disponible (`/pr-review-toolkit:review-pr`). Si no está disponible → fallback: usar `code-review` inline (4D D1-D4) como motor para cualquier complejidad, y marcar el motor en el dashboard final.

## Claude Code Native Integration (pr-review-toolkit)

> El motor de análisis R1-R3 es el comando nativo `/pr-review-toolkit:review-pr` (plugin oficial de Claude Code). A diferencia de la variante agnóstica (que usaba gentle-ai / code-review inline), aquí cada ronda **relanza el plugin** sobre el diff incremental. Iterar varias veces sobre lo mismo tiende a encontrar más errores por solucionar — es el valor de las rondas múltiples. Al cierre del flujo se ejecuta `/security-review` una única vez (ver "Security Review").

### Comando del plugin

Invocación: `/pr-review-toolkit:review-pr`, con aspecto opcional `[review-aspects]` (comma-separated) para afinar la pasada.

```text
/pr-review-toolkit:review-pr              # all aspects (default)
/pr-review-toolkit:review-pr tests errors  # solo coverage + manejo de errores
/pr-review-toolkit:review-pr simplify      # solo simplificación
```

**6 agentes especializados** que lanza el plugin (cubren las 6 vistas que en la variante OpenCode eran 4D + comentarios + tests):

| Agente | Responsabilidad |
|--------|-----------------|
| `code-reviewer` | Bugs, lógica, convenciones AGENTS.md, seguridad |
| `code-simplifier` | Simplificación, claridad, desover-engineering |
| `pr-test-analyzer` | Calidad y cobertura de tests del diff |
| `silent-failure-hunter` | Errores manejados mal, catch vacíos, fallbacks silenciosos |
| `type-design-analyzer` | Encapsulación, invariantes, diseño de tipos |
| `comment-analyzer` | Corrección/precisión de comentarios, comment rot |

Los findings del plugin (con `archivo:línea`) alimentan la tabla de severidad de esta skill y la AUTO-FIX policy (`references/auto-fix-policy.md`). **El plugin analiza, NO edita** — los fixes los aplica el orquestador de esta skill, con sanity check y audit trail.

### Flujo por ronda (R1/R2/R3)

Cada ronda consume del plugin, entonces el orquestador clasifica los hallazgos, aplica fixes (AUTO-FIX policy), hace commit y avanza a la siguiente ronda:

```
R1 Discovery   → /pr-review-toolkit:review-pr          (all aspects sobre git diff main...HEAD)
   ↓ fixes (AUTO-FIX) + 1 commit
R2 Hardening   → /pr-review-toolkit:review-pr          (diff incremental BASELINE→HEAD)
   ↓ fixes (AUTO-FIX) + 1 commit
R3 Polish      → /pr-review-toolkit:review-pr simplify → senior gate (9 preguntas)
   ↓ fixes (AUTO-FIX) + 1 commit
SecurityCheck  → /security-review                       (UNA vez, si procede)
```

### Fallback si el plugin no está disponible

Si `/pr-review-toolkit:review-pr` no responde (plugin no instalado, plugin roto, entorno sin acceso al marketplace): usar `code-review` inline (4D D1-D4) de la skill hermana como motor para cualquier complejidad. Rondas R1-R3 se ejecutan igual, y se marca `motor: code-review-inline (fallback)` en el dashboard final.

**Security-review**: es el bundled skill de `/security-review` de Claude Code — se invoca en la fase de cierre (ver sección `Security Review (cierre)`), NO en cada ronda.

## Clasificación de Complejidad

Antes de iniciar rondas, clasificar el diff mecánicamente. Esto determina qué rondas ejecutar, qué motor de review usar y si judgment-day adversarial aplica.

| Clasificación | Criterio mecánico | Rondas mínimas | Motor de review | Adversarial |
|---|---|---|---|---|
| **MODERATE** | ≤3 archivos AND ningún path crítico | R1 + R3 (R0 sólo si toca `contracts/` o `apps/worker/`) | `/pr-review-toolkit:review-pr` (all aspects) en R1 + R3. Fallback: `code-review` inline (4 dim D1-D4) | No (salvo `--adversarial`) |
| **SUBSTANTIAL** | 4+ archivos, O cualquier path crítico tocado | R0 + R1 + R2 + R3 | `/pr-review-toolkit:review-pr` en cada ronda (all aspects en R1/R2, simplify en R3). Fallback: `code-review` inline | judgment-day (paths críticos) |

**Paths críticos**: `contracts/`, `apps/worker/`, `**/auth/**`, `**/wallet/**`, `**/operator**`.

```bash
FILES_CHANGED=$(git diff main...HEAD --name-only | wc -l)
CRITICAL_PATHS=$(git diff main...HEAD --name-only | grep -E 'contracts/|apps/worker/|auth/|wallet/|operator' | wc -l)
# MODERATE si FILES_CHANGED <= 3 AND CRITICAL_PATHS == 0
# SUBSTANTIAL en caso contrario
```

**Reclasificación**: si durante R1 se detecta que el scope real es mayor del estimado (más archivos tocados por fixes, dependencias no previstas) → reclasificar a SUBSTANTIAL y ejecutar rondas faltantes (R0 si no se ejecutó, R2, judgment-day si toca paths críticos).

## Motor de review

| Complejidad | Motor | Rondas | Adversarial |
|---|---|---|---|
| **MODERATE** (≤3 archivos, sin paths críticos) | `/pr-review-toolkit:review-pr` (all aspects) en R1 + R3 | R1 + R3 | No (salvo `--adversarial`) |
| **SUBSTANTIAL** (≥4 archivos O path crítico) | `/pr-review-toolkit:review-pr` en cada ronda (R1/R2 all aspects, R3 simplify) | R0 + R1 + R2 + R3 | judgment-day (paths críticos) |
| **Paths críticos** | `jd-judge-a` + `jd-judge-b` + `jd-fix-agent` | R0+R1+R2+R3 + JD | Sí |

**Paths críticos**: `contracts/`, `apps/worker/`, `**/auth/**`, `**/wallet/**`, `**/operator**`.

**Regla de selección**: el motor default de R1-R3 es `/pr-review-toolkit:review-pr`. Si el plugin no está disponible o falla → `code-review` inline (4D D1-D4) para cualquier complejidad. No hay selección de lenses manual: el plugin lanza sus 6 agentes según los aspectos del diff. Si falla el plugin (plugin roto, entorno sin marketplace) → error exacto al director + oferta de fallback a `code-review` inline.

## Tablas de soporte (referencias)

- **Fix-First Classification + dry-run + ASK checkpoint**: ver `references/auto-fix-policy.md`.
- **Quality Gates objetivos por capa**: ver `references/quality-gates.md`.
- **Rollback entre rondas**: ver `references/rollback-protocol.md`.

### Severidad enterprise (resumen)

| Severidad | Criterio | Acción |
|-----------|----------|--------|
| **CRITICAL** | Seguridad, fund loss, reentrancy, auth bypass, regresión introducida por ronda anterior | Fix inmediato O rollback |
| **HIGH** | Lógica incorrecta, arquitectura rota, invariante violada | Fix en la ronda actual |
| **MEDIUM** | Code smell, validación no-crítica faltante | Fix en ronda siguiente — **PERO si bloquea el flujo del review o se cruza con tests/refactor en curso, RESOLVER YA en la ronda actual. Nunca diferir por ser pre-existente.** |
| **LOW** | Estilo, simplificación, mejora menor | Fix en última ronda (Polish) — mismo principio: si está en el camino, resolver ya |

> Aclaración: la columna "Acción" describe el momento ideal en un flujo limpio. El principio anti-aplazamiento (sección 2 arriba) **siempre prevalece**: si un MEDIUM o LOW está en el camino del trabajo, se resuelve en la ronda actual.

## Adaptive round loop

> Las 3 rondas históricas (R1/R2/R3) ahora son **plantillas**, no contador fijo. El loop sale cuando se cumple `exit_condition`, con tope duro de 5 rondas.

```
R0 (Pre-flight)  →  R1 (Discovery)  →  R2 (Hardening)  →  R3 (Polish)
                            ↑                                   ↓
                            └─── R4/R5 si exit_condition no se cumple
```

### Exit condition (cualquiera basta)

1. **CLEARED**: 0 CRITICAL + 0 HIGH después de aplicar fixes y AUTO-FIX-REVIEW + ASK respondidos.
2. **STABLE**: la ronda aplicó **0 fixes** Y `code-review` devolvió **0 findings nuevos ≥ MEDIUM**. (Persistir el conteo de findings por ronda en Engram `review/{branch}/{sha7}/Rn/finding-count` y comparar los dos últimos. NO usar "diff incremental vacío" como criterio — el diff crece con cada commit de ronda y nunca queda vacío.)
3. **TOPE DURO**: 5 rondas. Si llega aquí → BLOQUEO + escalación al usuario (síntoma de PR no listo).

### Min rondas obligatorias (según complejidad)

**SUBSTANTIAL** (default si no se clasifica explícitamente):
- R0 + R1 + R3 son **siempre** ejecutadas (R3 contiene senior gate).
- R2 se ejecuta si R1 dejó algún hallazgo MEDIUM o si Semgrep flagueó algo en R0.
- R4/R5 sólo si exit_condition no se cumple.

**MODERATE** (≤3 archivos, sin paths críticos):
- R1 + R3 son **siempre** ejecutadas. El motor `/pr-review-toolkit:review-pr` corre en R1 (all aspects) y R3 (simplify).
- R0 sólo si el diff toca `contracts/` o `apps/worker/`.
- R2 sólo si R1 dejó hallazgos MEDIUM o HIGH.
- Judgment-day: NO (salvo flag `--adversarial`).

---

## R0 — Pre-flight Security + Setup

**Objetivo**: bloquear el pipeline ANTES de cualquier R1 si hay vulnerabilidad o el entorno no está listo. Antes era R2; moverlo a R0 evita invertir trabajo sobre código vulnerable.

### Paso 0.1: Semgrep Pro (gate de entrada)

```bash
if ! command -v semgrep >/dev/null 2>&1; then
  SEMGREP_BIN_DIR="${SEMGREP_BIN_DIR:-$(python -m site --user-scripts 2>/dev/null)}"
  [ -n "$SEMGREP_BIN_DIR" ] && export PATH="$PATH:$SEMGREP_BIN_DIR"
fi
command -v semgrep >/dev/null 2>&1 || { echo "[R0] semgrep no encontrado — instalar con 'pip install semgrep' o definir SEMGREP_BIN_DIR"; exit 1; }
export PYTHONUTF8=1
semgrep scan --pro --config p/security-audit --config p/owasp-top-ten \
  --include "*.ts" --include "*.tsx" --include "*.sol" --include "*.py" \
  --include "*.mjs" --include "*.js" \
  --exclude "node_modules" --exclude ".next" --exclude "dist" \
  --json > /tmp/semgrep-r0.json
```

**Gate mecánico**: cuenta los findings de severidad `ERROR` — `ERRORS=$(jq '[.results[] | select(.extra.severity=="ERROR")] | length' /tmp/semgrep-r0.json)`. Si `ERRORS > 0` → **BLOQUEO** (no continuar a R1). El campo `.results[].extra.severity` (valores `ERROR`/`WARNING`/`INFO`) es el esquema JSON estable de Semgrep. Sin `jq`: abrir el JSON y contar `extra.severity == "ERROR"`.

| Severidad Semgrep | Mapeo | Acción |
|---|---|---|
| ERROR | CRITICAL | **BLOQUEO** — no continuar a R1 hasta resolver |
| WARNING | HIGH | Fix obligatorio antes de R1 |
| INFO | MEDIUM | Reportar, fix en R2 |

### Paso 0.1b: Pwn request + malicious workflow detection (supply-chain)

**Pwn request** (2026-06-18): `actions/checkout` v7+ bloquea por defecto la extracción de código de fork PRs desde `pull_request_target`. [fuente: https://github.blog/changelog/2026-06-18-safer-pull_request_target-defaults-for-github-actions-checkout/]

**Malicious workflow detection** (2026-07-28): GitHub Actions ahora retiene y bloquea flujos de trabajo maliciosos detectados en PRs de forks. [fuente: https://github.blog/changelog/2026-07-28-github-actions-holds-malicious-workflows/]

**Gates mecánicos** (ejecutar TODOS):

1. Exfiltración — verificar NO haya URL externas con `curl`/`wget` inyectando secrets:
```bash
grep -rn -E 'curl.*\$\{.*secrets|wget.*https?://|\.github.*secrets\.' .github/workflows/ 2>/dev/null && \
  echo "[R0] BLOQUEO: Posible exfiltración en workflows — revisar antes de R1"
```

2. Pwn request — detectar `pull_request_target` + `actions/checkout` vulnerable:
```bash
grep -rn 'pull_request_target' .github/workflows/ 2>/dev/null | while read -r line; do
  workflow=$(echo "$line" | cut -d: -f1)
  grep -A 10 'pull_request_target' "$workflow" | grep -E 'ref:.*pull|repository:.*head\.repo\.full_name|head\.sha' && \
    echo "[R0] BLOQUEO: Pwn request pattern en $workflow — requiere fix antes de R1"
done
```

### Paso 0.2: Audit dependencias

**Nota npm v12 security model** (2026-07-08, GA): npm v12 activa por defecto el security model de install-time. `allowScripts` **default OFF** — los lifecycle scripts de dependencias (preinstall, install, postinstall) y builds implicitos de node-gyp ya no corren a menos que se habiliten explicitamente. `--allow-git` y `--allow-remote` tambien default a `none`. [fuente: https://github.blog/changelog/2026-07-08-npm-install-time-security-and-gat-bypass2fa-deprecation/]

**Implicacion para enterprise-review**: si el diff toca `package.json` con nuevas deps que tienen lifecycle scripts, verificar que fueron aprobados via `npm approve-scripts --allow-scripts-pending` y commitados en `package.json.scriptsDependencies` (allowlist). Scripts no aprobados = riesgo de supply-chain inyeccion.

```bash
# npm v12 audit (nuevo modelo de seguridad por defecto)
# Verificar scripts aprobados
npm approve-scripts --check 2>/dev/null && echo "[R0] npm v12 scripts: approved" || echo "[R0] WARN: npm v12 scripts pendientes de approval"

# Audit de vulnerabilidades
pnpm audit --audit-level=high   # exit code != 0  <=>  hay vulnerabilidades HIGH/CRITICAL
```

**Gate mecánico**: usa el **exit code**, NO parsees el JSON (su esquema cambia entre versiones de pnpm/npm). Si `pnpm audit --audit-level=high` sale con código ≠ 0:

1. Extraer los CVE IDs del output de `pnpm audit --json` (sólo los IDs, no el esquema completo).
2. Comprobar contra `.audit-allowlist.json` en la raíz del repo (formato: `{ "CVE-2024-XXXX": { "reason": "transitive via vite, no patch upstream", "reviewDate": "2026-06-25" }, "CVE-2025-YYYY": { "reason": "...", "reviewDate": "..." } }`).
3. Si TODOS los CVEs están en la allowlist Y sus `reviewDate` tienen < 90 días → imprimir `[R0] Known transitive vulnerability ignored: CVE-XXXX — {reason}` por cada uno y **continuar**.
4. Si hay CVEs NO listados O con `reviewDate` > 90 días → **BLOQUEO + ASK** al usuario antes de continuar.

La allowlist NO es permanente: cada entrada debe incluir `reviewDate`. Si han pasado > 90 días sin revisión, tratar como no listada y bloquear.

### Paso 0.2b: Malware de publish-time (npm v12, cross-ref pnpm)

npm activa scanning de malware en publish-time (2026-07-28) — paquetes nuevos se analizan automáticamente al ser publicados en el registry. [fuente: https://github.blog/changelog/2026-07-28-npm-starts-scanning-packages-for-malware-at-publish-time/]

**Implicacion para enterprise-review**: esto cubre el publish, no el install. Para el install-time (lo que importa al review), cross-referenciar con `pnpm audit` (Paso 0.2). Si `pnpm audit --audit-level=high` detecta vulnerabilidades en paquetes nuevos, verificar si npm los marcó como malware en el publish — si es así, reclasificar como CRITICAL y requerir reemplazo del paquete, no actualización.

```bash
# Verificar si paquetes nuevos del diff fueron marcados como malware por npm
npm view <package-name> --json 2>/dev/null | jq 'select(.dist.unverifiedPublish)' && \
  echo "[R0] BLOQUEO: Paquete con publish no verificado — riesgo de malware"
```

```bash
cd contracts && slither . --fail-high   # exit code != 0 si hay >=1 finding de severidad High
```

**Gate mecánico**: `--fail-high` hace que Slither salga con código ≠ 0 si hay ≥1 finding HIGH → **BLOQUEO**. MEDIUM ≤ 1 con justificacion. (`slither` es un CLI de Python en el PATH — no usar `npx`.)

### Paso 0.3b: GitHub Code Quality (opcional — si disponible)

GitHub Code Quality **GA** (2026-07-20) combina CodeQL deterministico con deteccion asistida por IA para issues de mantenibilidad y confiabilidad en PRs. [fuente: https://github.blog/changelog/2026-07-20-github-code-quality-is-now-generally-available/]

**Novedades GA** (post-preview):
- **Org-wide dashboards**: scores de maintainability y reliability a nivel de organizacion.
- **Code coverage metrics**: se renderizan desde test reports en formato Cobertura XML directamente en PRs.
- **Quality gates via rulesets**: thresholds de cobertura configurables con `evaluate` mode para rollout gradual.
- **Management APIs**: endpoints REST para habilitar repos y fetch findings.

**Salteo seguro**: Si no se tiene licencia GitHub Code Quality (producto standalone de pago, $10/active committer/mes) o no se puede acceder a la API de GitHub, saltar esta seccion sin impacto.

```bash
# Verificar si GitHub Code Quality esta habilitado para este repo
gh api repos/{owner}/{repo}/code-scanning/suites 2>/dev/null | jq '.actions[].name' | grep -q 'code-quality' && \
  GITHUB_CODE_QUALITY_AVAILABLE=true || GITHUB_CODE_QUALITY_AVAILABLE=false

if [ "$GITHUB_CODE_QUALITY_AVAILABLE" = true ]; then
  # Ejecutar analisis de calidad de codigo sobre el diff
  gh api repos/{owner}/{repo}/commits/HEAD/check-runs --jq '.check_runs[] | select(.name | contains("Code Quality")) | .status' 2>/dev/null | grep -q 'completed' && \
    echo "[R0] GitHub Code Quality: analisis disponible — revisar findings"
fi
```

**Gate opcional**: Si Code Quality devuelve findings de severidad `blocker` o `error` → reportar como HIGH. Findings `warning` o `suggestion` → reportar como MEDIUM/LOW. A diferencia de Semgrep (que es local), Code Quality corre en infraestructura de GitHub y puede detectar patrones que el scanner local no captura (ej. mantenibilidad a nivel de organizacion).

**Quality gates de Code Quality**: permite definir thresholds de cobertura via rulesets. Si el repo tiene quality gates configurados, verificar que el diff no los viola. [fuente: https://docs.github.com/code-security/concepts/about-code-quality]

**Code coverage from Cobertura XML**: si el repo tiene test reports en formato Cobertura XML, Code Quality los renderiza directamente en PRs como metrics de coverage. Verificar que el diff no reduce el coverage por debajo del threshold configurado.

### Paso 0.3c: Code scanning autofix + AI security detections (opcional — si disponible)

**Agentic Autofix** (public preview, 2026-07-10): AI agents auto-fix code scanning alerts. Asigna alerts a Copilot → explora archivos relevantes, genera fix, re-run CodeQL para validar, abre draft PR. Funciona para alerts de CodeQL y third-party scanning tools. Requiere Code Security/Advanced Security + Copilot license con cloud agent. [fuente: https://github.blog/changelog/2026-07-10-agentic-autofix-for-code-scanning-alerts-in-public-preview/]

**AI Security Detections on PRs** (public preview, 2026-07-14): Detecciones de seguridad con IA para lenguajes fuera del soporte nativo de CodeQL. Findings aparecen en PRs etiquetados con `AI`. Son informativos y NO bloquean merges. [fuente: https://github.blog/changelog/2026-07-14-code-scanning-shows-ai-security-detections-on-pull-requests/]

**Salteo seguro**: Si no se tiene GitHub Code Security/Advanced Security + Copilot license con cloud agent, saltar sin impacto.

```bash
# Verificar si hay alerts de code scanning pendientes
gh api repos/{owner}/{repo}/code-scanning/alerts --jq '.[] | select(.state=="open") | .number' 2>/dev/null | \
  read -r ALERTS_COUNT && echo "[R0] Code scanning alerts abiertos: $ALERTS_COUNT" || echo "[R0] No code scanning alerts abiertos"

# Verificar AI security detections en PRs abiertos
gh api repos/{owner}/{repo}/pulls --jq '.[] | .number' 2>/dev/null | while read -r PR_NUM; do
  gh api repos/{owner}/{repo}/pulls/$PR_NUM/comments --jq '.[] | select(.body | contains("[AI Security]")) | .body' 2>/dev/null | \
    head -1 | grep -q 'AI Security' && echo "[R0] AI security detection en PR #$PR_NUM"
done
```

**Gate opcional**:
- Si hay alerts de code scanning abiertos → reportar como HIGH (vulnerabilidad pre-existente que no se resuelve en este review pero debe registrarse).
- Si se detectan AI security detections en PRs del diff → reportar como MEDIUM (posible vulnerabilidad en lenguaje no cubierto por CodeQL).
- Si se tienen permisos: asignar alerts a Copilot con `gh api repos/{owner}/{repo}/code-scanning/alerts/{alert_number} -X PATCH -d '{"assignees":["copilot-swe-agent[bot]"]}'` para autofix automatizado. [fuente: https://docs.github.com/enterprise-cloud@latest/rest/code-scanning/code-scanning?apiVersion=2026-03-10#update-a-code-scanning-alert]

### Paso 0.4: Diff baseline para rondas incrementales

Capturar `git rev-parse HEAD` como `BASELINE_SHA`. Cada ronda posterior corre el motor sólo sobre `git diff {BASELINE_SHA}...HEAD`, no sobre el diff completo. Esto evita re-analizar código no cambiado entre rondas.

### Paso 0.5: Self-security-audit (condicional)

Si diff toca `contracts/**`, `apps/worker/src/**/auth/**`, `apps/web/src/wallet/**` o `**/operator**` → cargar skill `self-security-audit` para integrar en R2.

### Paso 0.6: Graph risk preview (code-review-graph)

**Salteo seguro + MCP allowlists** (GA 2026-08-06): Enterprise owners pueden usar `allowedMcpServers` / `deniedMcpServers` en `copilot/managed-settings.json` (`copilot/` desde `.github-private`). Las políticas son fail-closed — config maldada se bloquea.

Si estamos en un entorno enterprise donde `code-review-graph` (usado en este review) no está en la allowlist, las MCP tools del grafo fallarán silenciosamente: verificar `Test-Path ".github-private/copilot/managed-settings.json"` → si existe, verificar si `code-review-graph` está en la allowlist. Si no está permitido, saltar el graph y continuar. [fuente: https://github.blog/changelog/2026-08-06-mcp-allowlists-in-enterprise-managed-settings/]

**Salteo seguro**: Si las MCP tools del server `code-review-graph` no están disponibles (enterprise no permite, o server no instalado), saltar toda la sección del grafo. Continuar al Paso 0.7 sin impacto.

Usar las MCP tools del grafo estructural para enriquecer la clasificación y el contexto del review. El grafo revela riesgo estructural que el conteo de archivos no captura:

```
<!-- shared-graph-instructions: enforce-skills (Paso 7.1, 2.7, 10) — misma bloques duplicados conscientes, ver enforce-skills SKILL.md -->
[GRAPH] detect_changes_tool(brief=True)
[GRAPH] → Risk scores (0-10) por archivo del diff
[GRAPH] → Impacto priorizado (bridge nodes tocados, hubs)
[GRAPH] get_affected_flows_tool(changed_files=[...])
[GRAPH] → Flujos de ejecución críticos que toca el diff
[GRAPH] → Si toca "duelo resolution flow" o "deposit flow"
[GRAPH]   → RECLASIFICAR a SUBSTANTIAL (aunque sea ≤3 archivos)
[GRAPH] get_impact_radius_tool(changed_files=[...], max_depth=1)
[GRAPH] → Blast radius cuantificado
[GRAPH] → Si >10 archivos impactados → RECLASIFICAR a SUBSTANTIAL

[GRAPH] get_hub_nodes_tool(top_n=5)
[GRAPH] → Hubs en el camino del cambio
[GRAPH] → Si GameResolver o Vault aparecen → precaución (blast radius grande)
```

**Nota**: Los MCP tools de `code-review-graph` son: `detect_changes_tool`, `get_affected_flows_tool`, `get_impact_radius_tool`, `get_hub_nodes_tool`, `query_graph_tool`, `get_review_context_tool`, `get_surprising_connections_tool`, `find_large_functions_tool`, `refactor_tool`, `get_knowledge_gaps_tool`, entre otros. Schema completo: `code-review-graph serve --help` o listar resources del server MCP.

### Gate R0

Si CRITICAL/HIGH sin resolver tras Paso 0.1-0.3 → **NO avanzar a R1**. Escalar al usuario.

**Reclasificación por grafo**: si el risk score del grafo indica alta criticidad, o si los flujos críticos afectados son >3, reclasificar SUBSTANTIAL aunque el conteo de archivos diga MODERATE. Registrar en `review/{branch}/{sha7}/R0/graph-risk`.

### Paso 0.9: gh CLI version check

`gh` CLI v2.97.0 (2026-07) incluye 4 fixes de seguridad CRÍTICOS. Usar una versión anterior puede producir comportamientos inseguros en las consultas de PR/commit que hace este review. [fuente: https://github.com/cli/cli/releases/tag/v2.97.0]

**Gate mecánico**:
```bash
gh version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1 | \
  read -r GH_VER && echo "[R0] gh CLI version: $GH_VER"
# Si la version es < 2.97.0 → WARN fuerte, pero NO bloquear (las herramientas de review son locales)
```

### Paso 0.10: Copilot Agent Skills (complemento de seguridad GGA)

Copilot Code Review: Agent Skills está **GA** (2026-07-29). Las reglas GGA (security, naming, patterns de CryptoDuels) pueden codificarse como agente skills de Copilot que hacen auto-review de PRs sin intervención humana. [fuente: https://github.blog/changelog/2026-07-29-copilot-code-review-agent-skips-and-mcp-now-generally-available/]

**Integración con enterprise-review**: si el repo tiene Copilot Agent Skills configuradas, ejecutarlas como capa de seguridad complementaria ANTES de R1. Los findings de Copilot Agent Skills son informativos (NO bloquean), pero pueden descubrir patrones que el review local no ve:

```bash
# Verificar si hay agent skills de Copilot configuradas
cat .github/copilot-agent-skills.yaml 2>/dev/null && \
  echo "[R0] Copilot Agent Skills detectadas — auto-review complementario disponible" || \
  echo "[R0] INFO: Copilot Agent Skills no configuradas — capa de seguridad extra no disponible"
```

**Recomendacion**: para repos que mover USDC real, configurar las reglas GGA como agent skills de Copilot reduce la superficie de errores humanos en cada review. Las skills se activan automáticamente al abrir un PR.

### Paso 0.11: Copilot effort levels (Code Review)

**Copilot effort levels GA** (2026-08-07): Los niveles **Lite** y **Balanced** reemplazan a Low y Medium definitivamente.

- **Lite**: feedback rápido para cambios triviales (docs, typos, config).
- **Balanced**: análisis profundo con modelo de mayor razonamiento para lógica compleja, código sensible a seguridad o cambios cross-service.
- **Org-wide defaults**: enterprise admins pueden definir un esfuerzo default que todos los repos heredan.
- Copilot code review ya no se autopopula como reviewer cuando Code Quality se habilita (cambio 2026-08-07) [fuente: https://github.blog/changelog/2026-08-07-github-code-quality-no-longer-adds-copilot-as-a-reviewer/].

**Integración con enterprise-review-claude**: para el review automático de Copilot en PRs de CryptoDuels:

- **MODERATE** → `Lite` (el review local pr-review-toolkit ya cubre las dimensiones críticas).
- **SUBSTANTIAL** → `Balanced` (el código que mueve USDC necesita análisis profundo).
- Nunca pasar `Low`/`Medium` (deprecated) a Copilot.

```bash
# Verificar effort level del default de org (si accesible)
gh api orgs/{owner}/copilot/code-review/settings 2>/dev/null | jq '.default_effort'
# Opciones: "Lite", "Balanced", o null (sin default configurado)
```

---

## R1 — Discovery

**Objetivo**: identificar todos los hallazgos en el diff. Cast wide net.

### Paso 1.0: Graph context enrichment (pre-motor)

Enriquecer contexto con el grafo estructural. Graph context: mismo bloque que R0 Paso 0.6. Aplicar las mismas tools MCP. Pasar resultado a agents como input adicional.

### Paso 1.1: Análisis con motor pr-review-toolkit (con assertion de completion)

**Motor según complejidad** (ver "Motor de review"):

**MODERATE y SUBSTANTIAL**: ejecutar `/pr-review-toolkit:review-pr` como motor de análisis (all aspects, R1). El plugin lanza sus 6 agentes especializados según los archivos del diff. El orquestador **no decide agentes individuales** — el plugin lo hace por el diff. El orquestador SÍ decide: qué findings corregir (AUTO-FIX policy), con qué severidad y en qué ronda.

**Flujo para R1 (ambos tiers):**

1. **Invocar el plugin**: `/pr-review-toolkit:review-pr`. Scope = `git diff main...HEAD` (o base del PR). El plugin devuelve el reporte de los 6 agentes con findings `archivo:línea` organizados en Critical / Important / Suggestions.
2. **El plugin NO edita** — solo analiza. El orquestador toma los findings y los clasifica con la tabla de severidad de esta skill (CRITICAL/HIGH/MEDIUM/LOW) + la AUTO-FIX policy (`references/auto-fix-policy.md`).
3. **Assertion de completion**: tras la invocación, verificar que el reporte tenga hallazgos con referencias `archivo:línea` (patrón `.+:[0-9]+`) o declare explícitamente 0 findings tras escanear todos los aspectos aplicables. Si falta alguna sección del reporte (bugs, tests, errors, types, comments, simplify) sin justificación → reintentar 1 vez.
4. **Fusionar con `code-review` si hace falta profundidad**: si algún finding requiere las 4 dimensiones inline (D1-D4) para confirmar/refutar, cargar la skill hermana `code-review` y aplicarla focalizada sobre ese finding. Los findings del suplemento se fusionan con los del plugin.

**Fallo del plugin** (plugin no instalado, roto, o sin acceso al marketplace): capturar error exacto y reportar al director. **Fallback**: `code-review` inline (4D D1-D4) para cualquier complejidad, marcando `motor: code-review-inline (fallback)` en el dashboard. Ver sección "Motor de review".

**Nota**: a diferencia de gentle-ai, el plugin no requiere consent ni binding nativo — es un comando de Claude Code que responde directamente. No hay risk envelope que presentar; el orquestador procede directo a la clasificación de findings.

Tras invocación (cualquier motor): findings vacíos NO es "OK" automático: confirmar que el plugin escaneó los 6 aspectos aplicables (no saltó por contexto insuficiente).

### Paso 1.1b: LSP diagnostics sobre diff (type-check que el motor no ve)

El motor de review (pr-review-toolkit o code-review inline) analiza lógica y patrones, pero no ejecuta el type-checker. LSP sí. Para cada archivo `.ts`/`.tsx`/`.sol` del diff:

1. **`lsp_diagnostics`** con `severity: "error"` — errores de tipo son findings MEDIUM mínimo (HIGH si tocan fondos/auth/contract).
2. Errores pre-existentes en archivos tocados → **no diferir** (principio 2). Resolver en R1 o registrar tech-debt con ASK.
3. Si LSP no disponible para el lenguaje → fallback a `pnpm type-check` / `npx hardhat compile` (más lento).

```
[LSP] diagnostics: queue.ts → 0; DepositForm.tsx → 1 error TS2322 — MEDIUM
```

### Paso 1.1c: grep_app (validar patrones idiomáticos)

Si un finding cuestiona idiomático de API, validar con grep_app en GitHub. Marcar con `[grep_app]` cuando la decisión viene reforzada por evidencia de uso real (complementa Context7).

### Paso 1.2: Enforce-skills inline + SDD cross-ref + Domain model check

1. Parsear archivos del diff.
2. Match contra índice `AGENTS.md`.
3. Leer skills Core. Conflict precedent en `.opencode/conflict-precedents.md` si 2+ skills concurren.
4. **Transversales obligatorias**: cargar `clean-code` y `ponytail` como skills transversales SIEMPRE (igual que enforce-skills Paso 2C). El senior gate (Paso 3.3) ya captura el espíritu, pero cargar las skills da acceso a las reglas concretas: anti-patrones de clean-code, criterios de sobre-ingenieria de ponytail. No delegar el review sin haberlas leído.
5. SDD check: `mem_search("sdd/{change-name}/spec")` → si existe, cross-ref implementación vs specs.
6. **Domain model check**: si existe `CONTEXT.md` (o `CONTEXT-MAP.md`), verificar consistencia: naming drift → MEDIUM, glossary gap → MEDIUM. ¿Decision arquitectural sin ADR (hard-to-reverse + surprising + real trade-off)? → MEDIUM. Si no existe CONTEXT.md → skip.

### Paso 1.3: Clasificar hallazgos + filtro senior ligero

Aplicar tabla de severidad + tabla AUTO-FIX-SAFE/REVIEW/ASK (`references/auto-fix-policy.md`).

**Lente senior R1** (no esperar a R3): para cada archivo del diff, pasar las 9 preguntas del Senior Gate (Paso 3.3) en modo rapido. Cualquier respuesta "no" se registra como finding propio de R1 con severidad MEDIUM minimo (HIGH si toca seguridad, fondos o invariantes). NO etiquetar "pre-existente" ni "fuera del scope" para diferir — si esta en el archivo tocado, entra en el batch de R1.

**Verificacion via Context7** (cuando toque libreria): si un finding cuestiona el uso de una API de libreria (React, Next.js, Wagmi, Viem, etc.), contrastar contra Context7 ANTES de aplicar fix. Marcar el finding con `[CTX7]` en el dashboard cuando la decision venga reforzada por doc oficial 2026.

### Paso 1.4: Aplicar AUTO-FIX-SAFE (sin checkpoint)

Sólo categoría AUTO-FIX-SAFE de la policy. Cualquier otra cosa va al checkpoint del Paso 1.6.

### Paso 1.5: Gate R1 con retry policy

Tests obligatorios (reintentar 2x antes de fail): `cd contracts && npx hardhat test` · `cd apps/worker && pnpm vitest run --pool=forks --coverage` · `cd apps/web && pnpm vitest run --coverage && pnpm type-check`. 3 fallos → fix obligatorio. 1-2/3 → flaky test (MEDIUM). Quality gates: `references/quality-gates.md` — coverage δ no negativo, complejidad ≤ 20.

### Paso 1.6: Aplicar AUTO-FIX-REVIEW + auto-resolver ASK-MEDIUM/LOW

**Modo autónomo por defecto** (`references/auto-fix-policy.md`):

- **AUTO-FIX-REVIEW**: aplicar el fix → re-ejecutar tests del paquete → si pasan, queda; si rompen, rollback automático granular del fix concreto y reclasificar como ASK-MEDIUM en dashboard.
- **ASK-MEDIUM/LOW**: aplicar la recomendación más conservadora del agente, registrar en Engram + dashboard final.
- **ASK-CRITICAL/HIGH**: ÚNICO punto de bloqueo sincrónico — preguntar al usuario antes de continuar (security, fund-loss, arquitectura, eliminación de API).

Audit trail obligatorio en Engram (`topic_key: review/{branch}/{sha7}/R{N}/auto-fixes`) con diff exacto de cada fix aplicado.

**Flag `--interactive`**: activa el modo legacy donde AUTO-FIX-REVIEW y ASK-MEDIUM también bloquean. No es el default.

### Paso 1.7: Commit + transición

Commit Conventional Commits estricto (sin enums entre paréntesis):

```
fix(review): R1 discovery — resolve N findings

- {N} CRITICAL fixed
- {N} HIGH fixed
- {N} AUTO-FIX-SAFE applied
- {N} ASK items resolved
```

Guardar en Engram con `topic_key: review/{branch}/{HEAD-SHA-7}/R1`.

---

## R2 — Hardening

**Objetivo**: verificar root-cause de R1, resolver MEDIUM, detectar nuevos hallazgos.

### Paso 2.1: Re-scan incremental

Motor seleccionado (ver "Motor de review") con scope = `git diff {BASELINE_SHA}...HEAD` (cubre todos los commits hasta ahora). Ahorra tokens vs re-escanear todo desde cero.

**Iteración R2**: relanzar `/pr-review-toolkit:review-pr` sobre el diff incremental actualizado. El valor de esta segunda ronda es que el plugin **vuelve a analizar lo mismo (ahora con los fixes de R1 aplicados) desde contexto fresco** — iterar sobre el mismo código tiende a encontrar más errores que una sola pasada. El plugin detecta hallazgos nuevos introducidos por los fixes de R1 y re-verifica los corregidos.

Para SUBSTANTIAL en fallback, re-lanzar `code-review` inline con el diff incremental actualizado (4D D1-D4).

### Paso 2.1b: Graph coupling check

Detectar acoplamientos inesperados y hubs en código tocado. Graph coupling check: mismo bloque que R0 Paso 0.6, con foco en surprising_connections y hub_nodes.

### Paso 2.2: Verificar root-cause de fixes R1

Para cada fix de R1:

- ¿Resuelve el problema raíz, no el síntoma?
- ¿Introdujo efectos secundarios?
- ¿El patrón es consistente con el codebase?

Si cualquiera falla → activar **rollback selectivo** (`references/rollback-protocol.md`).

### Paso 2.3: Aplicar fixes MEDIUM + nuevos + lente senior

Misma metodología que R1: leer, fix root-cause, verificar. Modo autónomo (`references/auto-fix-policy.md`) — sólo ASK-CRITICAL/HIGH pausan; el resto se aplica con sanity check + audit trail.

**Lente senior R2**: re-pasar las 9 preguntas del Senior Gate sobre los archivos modificados por R1 (efecto del fix) y sobre los archivos del diff todavía no tocados. Findings nuevos detectados por la lente entran en la ronda actual; **prohibido diferir por ser "pre-existente" o "out of scope"**. La excepción documentada en Engram (`tech-debt/{módulo}/{slug}`) requiere ASK al director.

**Verificación via Context7**: para cada fix MEDIUM que toque una API de librería, validar contra Context7 (estándar 2026) antes de aceptarlo como bueno.

### Paso 2.4: Gate R2

Quality gates R2 (`references/quality-gates.md`): R1 gates + coverage cumple threshold por capa + complejidad ≤ 15.

### Paso 2.5: Commit + transición

```
fix(review): R2 hardening — N MEDIUM resolved, N new findings, N root-cause verifications
```

Guardar en `review/{branch}/{HEAD-SHA-7}/R2`.

---

## R3 — Polish + Senior Gate

**Objetivo**: calidad final + filtro senior + anotar anti-patrones.

### Paso 3.1: Review focalizado + simplificación

Motor seleccionado con foco en simplificación. Relanzar `/pr-review-toolkit:review-pr` una tercera vez sobre el diff incremental: el plugin alterna el foco de sus agentes (simplificación + limpieza en esta ronda), y los agentes `code-simplifier` + `comment-analyzer` barren los archivos tocados en busca de código muerto, duplicación y comentarios que mienten. Con los fixes de R1/R2 aplicados, este es el cierre del ciclo de iteración.

Para SUBSTANTIAL en fallback, focalizar `code-review` inline en readability (D2) + reliability (D4); las otras dimensiones ya se cubrieron en rondas previas.

### Paso 3.1a: Graph quality check (Polish)

Métricas objetivas de calidad en archivos tocados. Graph quality check: mismo bloque que R0 Paso 0.6, con foco en find_large_functions y dead_code.

### Paso 3.1b: LSP find_references (validación de renombrados y cambios de API)

Para cada renombrado, cambio de signature, o eliminación de función/tipo en el diff:

1. **`lsp_find_references`** en el símbolo modificado/eliminado → verificar que todos los call sites están actualizados.
2. Si hay referencias no actualizadas → finding **HIGH** (runtime break garantizado).
3. Si `lsp_prepare_rename` devuelve `false` → el símbolo no es renombrable (macro, generated code) → finding MEDIUM.

```
[LSP] find_references: MatchmakingQueue.add → 3 referencias (queue.ts:45, bot.ts:78, api.ts:112)
[R3] Todas actualizadas en el diff → OK
```

Esto detecta lo que `code-review` no puede: si un renombrado dejó call sites huérfanos que el type-checker capturaría, pero que el review visual puede perder en diffs grandes.

### Paso 3.2: Aplicar fixes LOW + simplificaciones

Modo autónomo: aplicar con sanity check, registrar en Engram + dashboard final. Sin bloqueo (los LOW no requieren decisión humana sincrónica).

### Paso 3.3: Senior gate (cierre formal)

> "¿Un ingeniero senior de Apple, Microsoft o Google validaría este código **HOY (estándar 2026)**?"

Este es el **cierre formal** del filtro senior, que ya se ha aplicado como lente continua en R0/R1/R2. Para CADA archivo del diff aplicar las 9 preguntas:

1. ¿La lógica es la **mínima** necesaria, o hay over-engineering?
2. ¿Los nombres comunican intent o son genéricos (`data`, `result`, `temp`)?
3. ¿Las capas están separadas (no mezcla I/O + lógica + presentación)?
4. ¿Los tipos expresan invariantes o son `any`/`unknown` por comodidad?
5. ¿Los comentarios explican el **porqué** o repiten el **qué**?
6. ¿Hay rollback/recovery path en operaciones que mueven dinero o estado?
7. ¿La complejidad es justificada por el dominio o autoinflingida?

8. **(transversal — no diferir pre-existing)** ¿Quedó algún issue pre-existente detectado durante R0-R3 sin resolver, etiquetado "out of scope" o "no introducido por este batch"? Si sí → **gate FAIL**, volver a la ronda donde se detectó y resolverlo. La única excepción admitida es un ASK explícito al director ya registrado en Engram con `tech-debt/{módulo}/{slug}`.
9. **(estándar 2026 — Context7)** para cada uso de librería/framework cuestionable, ¿está validado contra Context7 como práctica vigente en 2026? Si una API o patrón parece de 2024 y nadie lo ha verificado → marcar como MEDIUM, validar con Context7, fix si procede.

Si CUALQUIERA de las 9 preguntas falla → MEDIUM o HIGH finding según gravedad. Volver a Paso 3.1 hasta pasar el gate.

> **Lista canónica del filtro senior.** Estas 9 preguntas son la **fuente única** del filtro senior en todo el pipeline. Otros pasos referencian subconjuntos nombrados en lugar de duplicar la lista (evita el drift que ya produjo el desajuste "7 vs 9"):
> - **Subconjunto PLAN** (preguntas 1, 3, 7): se aplica al Brief antes de escribir código (`enforce-skills` Paso 5, ver `brief-format.md`). Valida el enfoque, no el código.
> - **Subconjunto CÓDIGO** (preguntas 1-7 + 9): se aplica al cierre del REFACTOR (`enforce-skills` Paso 10). La pregunta 8 (no diferir pre-existing) vive como sección propia en ese paso.
> - **Lista completa** (1-9): este Paso 3.3, cierre formal del review.

### Paso 3.4: Anotar anti-patrones (max 3)

Criterios: 2+ archivos, anti-patrón confirmado, no mencionado en skill relevante. Editar la skill correspondiente añadiendo el anti-patrón.

### Paso 3.5: Quality gates R3

R2 gates + mutation score (si aplica, scope = diff-only SUTs, timeout 5min → SKIPPED con tech-debt) + type coverage 99%+ + bundle size dentro de threshold.

### Paso 3.6: Commit + Engram

```
fix(review): R3 polish — N LOW resolved, N anti-patterns annotated, senior gate passed
```

Guardar en `review/{branch}/{HEAD-SHA-7}/R3`.

---

## Judgment-Day (paths críticos)

**Obligatorio** cuando diff toca `contracts/**`, `**/auth/**`, `**/wallet/**`, `**/operator**`. Flag `--adversarial` para forzar en otros paths.

Motor: `jd-judge-a` + `jd-judge-b` (dos jueces ciegos, fresh context) + `jd-fix-agent`. Ver skill `judgment-day` para protocolo completo.

**Reglas clave**:
- Sin findings de R1-R3 → fresh context rompe sesgo de anclaje
- Evidence tiers: TIER-A (código directo), TIER-B (patrón sin PoC), TIER-C (sospecha)
- Reconciliación: solo JD → MEDIUM mínimo; ambos → max severidad; contradictorio → escalación
- Max 2 iteraciones fix + re-judge → preguntar al usuario

---

## Security Review (cierre)

**Una sola invocación**, tras R3 + fixes + quality gates, y SOLO si el flujo procede (no se aborta). Es la capa de seguridad final del pipeline — un barrido nativo de Claude Code (`/security-review`) sobre el estado final del diff.

- Ejecutar `/security-review` exactamente **una vez** al cierre (post-R3 + fixes + tests verdes).
- Scope = el diff final consolidado. El comando corre como skill bundled de Claude Code (no requiere archivo en repo).
- Findings que aparezcan aquí se tratan como hallazgos de la ronda en curso (misma política AUTO-FIX / ASK que R1-R3).
- No re-ejecutar el comando: está demostrado que repetir sobre lo mismo añade ruido, no señal.

> **Ubicación**: esta sección vive entre la fase de rondas (R3) y el cierre formal. Es distinta de los paths críticos (→ judgment-day), que se ejecutan **durante** las rondas cuando el diff toca `contracts/**`, `auth/**`, `wallet/**` o `operator`.

## Resumen Final + Dashboard

Tras la última ronda (R3 mínimo, R5 máximo) + security-review, generar resumen + dashboard + narrativa.

```
+====================================================================+
| REVIEW DASHBOARD — R{N}                                             |
| Round | Timestamp | SHA | Status | Gates                           |
| R0    | {ISO}     | {s} | {S}   | sec OK                          |
| ...                                                                   |
| VERDICT: {CLEARED|ESCALATED} — {summary}                            |
| Motor: pr-review-toolkit (6 agents) + security-review              |
+====================================================================+
```

Persistir en `review/{branch}/{HEAD-SHA-7}/state`.

## Narrativa final

Estructura fija de 5 secciones antes de Fase Final (ver `references/narrative-example.md` para ejemplo completo):

1. **Contexto**: qué diff se revisó, rama, complejidad, paths críticos, por qué importaba para CryptoDuels.
2. **Cómo se abordó**: motor de review usado (pr-review-toolkit + security-review, o code-review inline de fallback), rondas ejecutadas, qué encontraron los agents, qué fixes se aplicaron.
3. **Qué se arregló**: ejemplos concretos — antes vs ahora, qué findings se encontraron, qué impacto tenía.
4. **Cómo se verificó**: tests pasando (N/N), Semgrep 0 findings, pnpm audit 0, quality gates, security-review limpió, judgment-day APPROVED si aplica.
5. **Fuentes consultadas**: Context7, web (URL concreto), skills cargadas.

La narrativa es un relato, no un listado técnico. Si el director puede leerla y explicársela a otro humano, cumple su propósito. Ver tabla diferenciación con dashboard en `references/narrative-example.md`.

## Fase Final: Sprint Journal + Interactive Decision

### F.0: Sprint Journal

Generar con skill `sprint-journal`: decisiones, hallazgos por severidad, scope drift, security grade, métricas. Guardar en `sprint/{branch}/{HEAD-SHA-7}`.

### F.1: Verificación post-review

Verificar que todos los quality gates pasan y el diff final está en verde (tests, type-check, lint). Si el repositorio usa review nativo de gentle-ai: `gentle-ai review validate --gate <g> --cwd .` puede ejecutarse como verificacion informativa opcional (rc.1: solo sintaxis y politica, NUNCA es aprobación). Delivery = política ordinaria del repo.

### F.2: Decisión interactiva post-review

**OBLIGATORIO** — usar `question` tool. Mostrar dashboard + `git diff --stat` + narrativa. Opciones:

| Opción | Acción |
|--------|--------|
| **Ship (crear PR)** | `/ship` — push + PR + post-merge verification |
| **Ship (dry-run)** | `/ship --dry-run` |
| **Re-review** | Volver a R1 con diff incremental |
| **Aplicar fixes pendientes** | Resolver items ASK/WARNING restantes |
| **Detener** | Cerrar review; reanudar con `/enterprise-review` |

**Flujo**: CLEARED → Ship/Re-review/Detener. ESCALATED → Fixes/Re-review/Detener (sin Ship). Si Ship → validar gates/security-review → `/ship`. Si Detener → guardar Engram `status: paused`.

**Soft Gate**: confirmación humana obligatoria para ship (salvo `--auto-ship` registrado en Engram con justificación).

## Reglas duras

- **Adaptive loop**: salir por `exit_condition`, no por número de rondas. Máx 5 rondas (tope duro, escalación si alcanza).
- **Filtro senior continuo**: aplicarse desde R0. R3 = cierre formal (9 preguntas). Findings entran en ronda del descubrimiento.
- **NO diferir pre-existing**: resolver en ronda actual. Excepción: ASK + Engram `tech-debt/{módulo}/{slug}`.
- **Context7 prioritario, web complementaria**: [CT] cuando la decisión viene de doc oficial.
- **Un commit por ronda** (audit trail). **Root cause siempre**: parche → rollback. **Max 2 intentos** de fix por finding → 3º intento = revert al estado GREEN + ASK-HIGH.
- **Modo autónomo por defecto**: solo ASK-CRITICAL/HIGH bloquean. Flag `--interactive` → modo legacy (bloqueo en cada categoría).
- **Topic key con SHA** `review/{branch}/{sha7}/...`. **Stacked PRs** (2026-07-30): revisar cada capa de más antiguo a más nuevo. [fuente: https://github.blog/changelog/2026-07-30-stacked-pull-requests-generally-available/]
- **Motor**: `/pr-review-toolkit:review-pr` (plugin nativo Claude Code, 6 agentes) para R1-R3 + `/security-review` (bundled skill) una vez al cierre. Fallback si el plugin no está disponible: `code-review` inline (4D D1-D4). Paths críticos → judgment-day (durante las rondas).
- **Pr-review-toolkit**: iterar sobre el diff incremental en cada ronda (relanzar bind up). No re-ejecutar security-review (una vez basta).


