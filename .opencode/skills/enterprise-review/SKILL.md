---
name: enterprise-review
description: >-
  Review PR enterprise en rondas adaptativas (R0 pre-flight + R1..RN until-clean):
  Discovery, Hardening, Polish. MODERATE y SUBSTANTIAL usan native facade
  gentle-ai (el CLI asigna 0/1/4 lenses según riesgo; los lenses se ejecutan con
  binding nativo GENTLE_AI_REVIEW_BINDING). TRIVIAL usa code-review inline (4 dim D1-D4).
  Paths críticos → judgment-day (jd-judge-a, jd-judge-b, jd-fix-agent).
  Sin dependencia de plugins, con diff incremental, Semgrep Pro
  como gate de entrada (R0), rollback protocol entre rondas, AUTO-FIX con
  dry-run + ASK checkpoint sincrónico, métricas objetivas por capa (coverage,
  complexity, mutation, bundle), senior gate final.
  Mandato enterprise: Google/Microsoft/Apple — sin parches, production-ready.
  Usar como /enterprise-review [PR-number o branch].

  **Auto-discovery**: al invocarse sin args, busca PRs abiertos en la rama actual creados por enforce-skills (mismo branch, título conventional). Usa el primero encontrado. Si no encuentra → ASK al usuario.
trigger: "cuando hagas review de PR enterprise o necesites validacion production-ready"
scope: root
auto_invoke:
  - "review PR enterprise"
  - "validar production-ready"
  - "auditar calidad de codigo"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, WebFetch, WebSearch, Task
cross-references:
  - skills/qa-visual
  - skills/ship
  - skills/enterprise-review/references/rollback-protocol
  - skills/enterprise-review/references/auto-fix-policy
  - skills/enterprise-review/references/quality-gates
---

# Enterprise Review v2 — Rondas Adaptativas (agnóstico, host-independiente)

Las 4 dimensiones (D1-D4) están definidas en `code-review` — no duplicar aquí.

Variante agnóstica de `enterprise-review`: ambos MODERATE y SUBSTANTIAL usan native facade gentle-ai; el CLI asigna 0/1/4 lenses según riesgo y los lenses se ejecutan con binding nativo. TRIVIAL usa `code-review` (4 dimensiones inline-first). Sin dependencia de plugins.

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
8. **Gentle-AI review mode check**: ejecutar `gentle-ai review mode status --cwd .` antes de empezar. Si `disabled/unmanaged` → continuar (review sigue siendo válido), pero marcar `delivery: disabled/unmanaged` en el dashboard final. Si `enabled` → normal. Si `gentle-ai` no está disponible → saltar.

## Gentle-AI Native Integration

> gentle-ai v2.3.x **governa el lifecycle de review**: inmutabilidad del diff, bounding de correcciones, y receipt de calidad. enterprise-review orquesta rondas de calidad humana (R1-R3) + judgment-day adversarial **sobre el mismo frozen target de gentle-ai**. `gentle-ai review validate` en los gates de delivery como **paso final obligatorio** (receipt = prueba de que el review se cumplió).

### Flujo nativo del facade (motor único para MODERATE y SUBSTANTIAL)

**Ambos** MODERATE y SUBSTANTIAL usan el facade nativo de gentle-ai como motor de review principal. El CLI asigna las lenses según el risk tier real del diff (0 para low, 1 para medium, 4R para high con señales de riesgo). Los 4R sub-agents (`review-risk`, etc.) se despliegan SOLO a través del binding nativo: el orquestador lanza el task con el prefix `GENTLE_AI_REVIEW_BINDING` y el plugin de OpenCode lo intercepta e inyecta el contexto. Si el CLI asigna menos de 4 lenses, enterprise-review suplementa las dimensiones faltantes con `code-review` inline (nunca con task() sueltos a review-* agents, que no tendrían binding).

Cuando `gentle-ai` está instalado y CLI funcional, el motor de review sigue este flujo:

**P1 — `review status`**: determinar next_transition.
```bash
gentle-ai review status --cwd <repo-root> --contract gentle-ai.review-integration/v2 --agent claude-code --next-transition
```
> **Flags obligatorios**: `--cwd <repo>`, `--contract gentle-ai.review-integration/v2`, `--agent claude-code`, `--next-transition`. Todos son necesarios para la negociación v2.1. Sin ellos, el CLI no puede determinar la transición correcta.
Devuelve JSON con `kind: execute` (→ `review.start`), `kind: collect` (→ `capture-result`), o `kind: stop`. **Rutea SOLO desde `next_transition`** — nunca hardcodees pasos del lifecycle.

**P2 — `review.start`** (solo si `kind: execute` con `execute.operation = "review.start"`):
```bash
gentle-ai review start --contract="gentle-ai.review-integration/v2" --target=<sha256> --projection=workspace
```

**P2.1 — Consentimiento del director (Lossless Blocking Prompt):**
Puede devolver un envelope de consentimiento `gentle-ai.review-integration.consent/v2` (para medium/high risk). Cuando ocurra, este paso se ejecuta ANTES de que el comando `review.start` proceda. El orquestador:
1. Presenta el envelope completo al director como **Lossless Blocking Prompt**: todas las opciones, labels, y answer tokens originales en español. **NO resume** — el director debe ver el target exacto, el diff hash, evidencia de riesgo, y cada choice label con sus consecuencias explicitadas.
2. Solo tras `granted` explícito del director se ejecuta el comando `review.start` (sin `--consent=relay`, que es interno).
3. `declined` = scoped to that exact candidate only; no persiste entre candidatos.

**P3 — `capture-result`** (solo si `kind: collect`):
```bash
gentle-ai review capture-result --preflight
```
Colecciona los resultados de los lens agents. Para SUBSTANTIAL en high risk → 4 lens agents (canonical 4R). Para standard → 1 focus lens. Para low → zero lenses. El CLI determina tier/lenses/presupuesto.

Los lens agents son los agent types de OpenCode mapeados a los 4R de gentle-ai:
- `review-risk` → R1 Risk (seguridad, autenticación, fund-loss)
- `review-readability` → R2 Readability (naming, complejidad, intención, mantenibilidad)
- `review-reliability` → R3 Reliability (tests, coverage, edge cases, determinism)
- `review-resilience` → R4 Resilience (fallbacks, retry/backoff, graceful degradation, observability)

Reviewer input transport es provider-owned: binding literal `GENTLE_AI_REVIEW_BINDING ` + JSON de `artifact_subject`, `base_tree`, `candidate_tree`, y manifiesto ordenado. Los lens agents operan sobre árboles Git inmutables (solo lectura). OpenCode preflight inyecta el binding y descart el task body.

**P4 — `finalize`**:
```bash
gentle-ai review finalize
```
Cierre con manifests ordenados por lens.

**P5 — `review validate`** (gates de delivery, Fase Final):
```bash
gentle-ai review validate --gate pre-commit --cwd <repo-root>
gentle-ai review validate --gate pre-push    --cwd <repo-root>
gentle-ai review validate --gate pre-pr      --cwd <repo-root>
```
`exit 0` = receipt OK → continuar. `exit != 0` = receipt missing/invalid/invalidated → NO ship por ese gate.

**P6 — `review capabilities`** (verificar disponibilidad):
```bash
gentle-ai review capabilities
```
Operations esperadas: `review.bind_sdd`, `review.capabilities`, `review.finalize`, `review.repair`, `review.retry_final_verification`, `review.start`, `review.status`, `review.validate`.

### Fallback agnóstico

Si `gentle-ai` no está disponible (CI limpio, host sin CLI, `mode status` error): el motor fallback usa los subagentes específicos de OpenCode vía `task()` (ver "Motor de review" tabla). Las rondas R1-R3 se ejecutan igual; solo el lifecycle de inmutabilidad/corrección/bounded-fix de gentle-ai se omite. El review sigue siendo válido.

### Reglas del motor nativo

- **NUNCA inventes comandos o flags no listados arriba**. Solo los 6 comandos documentados.
- El CLI determina automáticamente tier/lenses/budget — nunca overridees.
- El binding provider-owned (`GENTLE_AI_REVIEW_BINDING`) es inmutable — no intentas editarlo.
- `gentle-ai review validate` en pre-commit/pre-push/pre-pr es **paso final obligatorio** para receipt cuando native está disponible.

## Clasificación de Complejidad

Antes de iniciar rondas, clasificar el diff mecánicamente. Esto determina qué rondas ejecutar, qué motor de review usar y si judgment-day adversarial aplica.

| Clasificación | Criterio mecánico | Rondas mínimas | Motor de review | Adversarial |
|---|---|---|---|---|
| **MODERATE** | ≤3 archivos AND ningún path crítico | R1 + R3 (R0 sólo si toca `contracts/` o `apps/worker/`) | Native facade gentle-ai (CLI asigna 1 lens en medium; 4R si el diff toca señales de riesgo). Suplemento: `code-review` inline para dimensiones faltantes. Fallback: `code-review` inline (4 dim D1-D4) | No (salvo `--adversarial`) |
| **SUBSTANTIAL** | 4+ archivos, O cualquier path crítico tocado | R0 + R1 + R2 + R3 | Native facade gentle-ai (4R si el diff toca señales de riesgo: auth/security/webhook/payments; si no, 1 lens). Suplemento `code-review` inline para dimensiones faltantes. Fallback: `code-review` inline | judgment-day (paths críticos) |

**Paths críticos**: `contracts/`, `apps/worker/`, `**/auth/**`, `**/wallet/**`, `**/operator**`.

```bash
FILES_CHANGED=$(git diff main...HEAD --name-only | wc -l)
CRITICAL_PATHS=$(git diff main...HEAD --name-only | grep -E 'contracts/|apps/worker/|auth/|wallet/|operator' | wc -l)
# MODERATE si FILES_CHANGED <= 3 AND CRITICAL_PATHS == 0
# SUBSTANTIAL en caso contrario
```

**Reclasificación**: si durante R1 se detecta que el scope real es mayor del estimado (más archivos tocados por fixes, dependencias no previstas) → reclasificar a SUBSTANTIAL y ejecutar rondas faltantes (R0 si no se ejecutó, R2, judgment-day si toca paths críticos).

## Motor de review

| Complejidad | Motor | Cuándo |
|---|---|---|
| **MODERATE** | Native facade gentle-ai (CLI asigna 1 lens en medium). Suplemento `code-review` inline | ≤3 archivos, sin paths críticos |
| **SUBSTANTIAL** | Native facade gentle-ai (4R si señales de riesgo; si no 1 lens). Suplemento `code-review` inline | 4+ archivos O paths críticos |
| **Paths críticos** | judgment-day (`jd-judge-a` + `jd-judge-b` + `jd-fix-agent`) | `contracts/`, `auth/`, `wallet/`, `operator` |

### Motor nativo: ambos MODERATE y SUBSTANTIAL

Ambas clasificaciones usan el facade nativo como vía principal. La diferencia está en el **risk tier que el CLI asigna automáticamente** (basado en el contenido del diff) y en las **rondas enterprise-review que se ejecutan**:

| Aspecto | MODERATE | SUBSTANTIAL |
|---|---|---|
| Lentes | CLI asigna 1 lens (medium) + suplemento `code-review` inline | CLI asigna 4R si hay señales de riesgo; suplemento `code-review` inline si asigna menos |
| Rondas | R1 + R3 (R0 condicional) | R0 + R1 + R2 + R3 |
| Fallback si no hay gentle-ai | `code-review` inline (4D D1-D4) | `code-review` inline (4D D1-D4) |
| Consent relay | Medium/high risk → pregunta al director | Medium/high risk → pregunta al director |

### Ruta nativa (preferente)

Cuando `gentle-ai` está instalado y CLI responde con `review.start` en capabilities, el motor ES el facade nativo de `gentle-ai` (`review status` → `review.start` → `capture-result` con los lens agents → `finalize` → `validate`). El CLI determina tier/lenses/presupuesto automáticamente. El orquestador **no decide los lenses** — sigue lo que `next_transition` devuelva, y suplementa faltantes con `code-review` inline para cobertura 4R completa.

### Ruta agnóstica (fallback)

Cuando `gentle-ai` NO está disponible, se usa `code-review` inline (4 dimensiones D1-D4) para cualquier complejidad:

```bash
# scope = diff incremental: git diff {BASELINE_SHA}...HEAD
# invocar la skill code-review (4 dimensiones D1-D4, inline-first)
# Un solo task() con general si el diff es grande (>3 archivos)
# NO task() con review-* agents — esos sub-agentes requieren el binding nativo
# de gentle-ai y no están disponibles sin el lifecycle nativo.
```

### Fallback detection

La detección de disponibilidad del facade nativo se hace **antes de cada ronda R1**, no solo al inicio. El modo RDD (`enabled`/`disabled`/`off`) es independiente — solo afecta si los delivery gates exigen receipt, NO si el lifecycle de review funciona.

```powershell
# Verificar si gentle-ai native facade está disponible (Windows PowerShell 5.1+)
$gentleAiAvailable = $false
$gentleAiCmd = Get-Command gentle-ai -ErrorAction SilentlyContinue
if ($gentleAiCmd) {
  $capabilities = & gentle-ai review capabilities 2>&1 | Select-String -Pattern "review.start" | Measure-Object | Select-Object -ExpandProperty Count
  if ($capabilities -gt 0) {
    $gentleAiAvailable = $true
  }
}

# Si disponible → usar native facade (review status/start/capture-result/finalize/validate)
# Si no → usar fallback según complejidad
```

**Regla**: si `gentle-ai` está instalado y `review capabilities` reporta `review.start`, el facade nativo está disponible. No importa si RDD está `off`/`disabled`/`enabled`. El modo solo determina si los delivery gates (`review validate`) exigen receipt o reportan `disabled/unmanaged`.

Si el native facade falla durante el lifecycle (binding error, lineage corrupto, consent denegado) → reportar el error exacto del CLI al director y ofrecer continuar con el fallback correspondiente.

### MODERATE con native facade

Para MODERATE, el facade nativo corre el lifecycle completo pero con menos rondas enterprise-review (R1 + R3 solamente). El CLI determina los lenses según el risk tier del diff — puede ser 0, 1 o 4. Los lenses asignados se ejecutan con binding nativo (prefix `GENTLE_AI_REVIEW_BINDING`); las dimensiones faltantes se suplementan con `code-review` inline.

### Fallback MODERATE

Cuando gentle-ai no está disponible, MODERATE usa `code-review` inline:

```bash
# Invocar code-review inline (4 dimensiones D1-D4 sobre el diff incremental)
# scope = git diff {BASELINE_SHA}...HEAD
```

### Fallback SUBSTANTIAL

Cuando gentle-ai no está disponible, cualquier complejidad usa `code-review` inline:

```bash
# Invocar code-review inline (4 dimensiones D1-D4 sobre el diff incremental)
# scope = git diff {BASELINE_SHA}...HEAD
# Un solo task() con general si el diff es grande (>3 archivos)
# NO usar task() con review-* agents — no tienen binding nativo fuera del lifecycle
```

Delegar 4R vía task() gasta tokens sin aportar valor: los review-* agents requieren el binding nativo de gentle-ai. Usar `code-review` inline cubre las 4 dimensiones sin depender del CLI.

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
- R1 + R3 son **siempre** ejecutadas. El motor native facade corre en R1 (el CLI determina lenses según risk).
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

**Salteo seguro**: Si las MCP tools del server `code-review-graph` no están disponibles, saltar toda la sección del grafo. Continuar al Paso 0.7 sin impacto en la clasificación.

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

**Reclasificación por grafo**: si el risk score del grafo indica alta criticidad, o si los flujos/flujos críticos afectados son >3, reclasificar SUBSTANTIAL aunque el conteo de archivos diga MODERATE. Registrar en `review/{branch}/{sha7}/R0/graph-risk`.

### Gate R0

Si CRITICAL/HIGH sin resolver tras Paso 0.1-0.3 → **NO avanzar a R1**. Escalar al usuario.

### Paso 0.8: gh CLI version check

`gh` CLI v2.97.0 (2026-07) incluye 4 fixes de seguridad CRÍTICOS. Usar una versión anterior puede producir comportamientos inseguros en las consultas de PR/commit que hace este review. [fuente: https://github.com/cli/cli/releases/tag/v2.97.0]

**Gate mecánico**:
```bash
gh version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1 | \
  read -r GH_VER && echo "[R0] gh CLI version: $GH_VER"
# Si la version es < 2.97.0 → WARN fuerte, pero NO bloquear (las herramientas de review son locales)
```

### Paso 0.9: Copilot Agent Skills (complemento de seguridad GGA)

Copilot Code Review: Agent Skills está **GA** (2026-07-29). Las reglas GGA (security, naming, patterns de CryptoDuels) pueden codificarse como agente skills de Copilot que hacen auto-review de PRs sin intervención humana. [fuente: https://github.blog/changelog/2026-07-29-copilot-code-review-agent-skips-and-mcp-now-generally-available/]

**Integración con enterprise-review**: si el repo tiene Copilot Agent Skills configuradas, ejecutarlas como capa de seguridad complementaria ANTES de R1. Los findings de Copilot Agent Skills son informativos (NO bloquean), pero pueden descubrir patrones que el review local no ve:

```bash
# Verificar si hay agent skills de Copilot configuradas
cat .github/copilot-agent-skills.yaml 2>/dev/null && \
  echo "[R0] Copilot Agent Skills detectadas — auto-review complementario disponible" || \
  echo "[R0] INFO: Copilot Agent Skills no configuradas — capa de seguridad extra no disponible"
```

**Recomendacion**: para repos que mover USDC real, configurar las reglas GGA como agent skills de Copilot reduce la superficie de errores humanos en cada review. Las skills se activan automáticamente al abrir un PR.

---

## R1 — Discovery

**Objetivo**: identificar todos los hallazgos en el diff. Cast wide net.

### Paso 1.0: Graph context enrichment (pre-motor)

Enriquecer contexto con el grafo estructural. Graph context: mismo bloque que R0 Paso 0.6. Aplicar las mismas tools MCP. Pasar resultado a agents como input adicional.

### Paso 1.1: Análisis con motor seleccionado (con assertion de completion)

**Motor según complejidad** (ver "Review Motor Selection"):

**MODERATE y SUBSTANTIAL**: ejecutar el facade nativo de gentle-ai como motor de análisis. El CLI determina tier/lenses/presupuesto según el risk real del diff. El orquestador **no decide las lenses** — sigue exactamente lo que `next_transition` devuelva.

**Modelo de riesgo del CLI (decide las lenses):**
- **Low** (solo docs pasivos, sin config): 0 lenses, structural readback silencioso
- **Medium** (cambio normal): **1 lens** (focus, default `reliability`; se puede elegir con `--focus risk|resilience|readability|reliability`)
- **High** (path con señal de riesgo: `auth`, `security`, `webhook`, `payments`, `update`, `internal/reviewtransaction/*`): **canonical 4R** completo

**No hay forma de forzar 4R**: el CLI las decide por evidencia del diff. Una review MODERATE sin paths críticos recibe 1 lens; los 4R solo se activan con señales de riesgo.

**Flujo nativo para R1 (ambos tiers):**

1. **`review status`**: determinar next_transition. Usa `--agent claude-code` (runtime requerido por el contrato v2.1).
   ```bash
   gentle-ai review status --cwd <repo-root> --contract gentle-ai.review-integration/v2 --agent claude-code --next-transition
   ```
   Rutea SOLO desde el `next_transition` devuelto. No hardcodees pasos.

2. Si `execute` con `operation = "review.start"`: iniciar review. **Para revisar un PR** (evita el error de "live edits"), el flujo nativo debe congelar un candidato estable: usa el selector que `next_transition` devuelva. Si el workspace tiene cambios sin commit que el CLI rechaza, commitearlos o usar `--base-ref origin/main --committed-only`.
   ```bash
   # Ejemplo: revisar solo los commits de la rama (sin workspace dirty)
   gentle-ai review start --contract="gentle-ai.review-integration/v2" --agent claude-code --base-ref origin/main --committed-only --consent=relay
   ```
   Si el CLI devuelve un envelope de consentimiento (medium/high risk): presentarlo al director como Lossless Blocking Prompt (traducido al español, sin resumir). `granted` = proceed; `declined` = scoped a este candidato.

3. **`review status`** de nuevo → si `kind: collect`: el collect input de `review.capture-result` trae `repository_context`, `expected-revision`, `lineage`, `target`, `lens`, `order`, y `artifact_subject`. **Este es el punto CRÍTICO donde se despliegan los 4R**:
   ```bash
   # Para CADA lens que el collect pida, lanzar el reviewer vía task() con el prefix EXACTO:
   # subagent_type = "review-<lens>" (review-risk, review-readability, review-reliability, review-resilience)
   # prompt = "GENTLE_AI_REVIEW_BINDING " + JSON de UNA línea con:
   #   {"lineage": <lineage>, "target": <target>, "lens": <lens>, "order": <order>,
   #    "revision": <expected-revision>, "repository_context": <repository_context>,
   #    "subject_hash": <artifact_subject.subject_hash>}
   #
   # El plugin de OpenCode (review-result-artifacts.ts) intercepta el task ANTES de ejecutarlo,
   # extrae el repository_context, llama a `gentle-ai review lens-context` y REEMPLAZA el prompt
   # con el bloque del provider (base_tree, candidate_tree, manifest, patches).
   # Sin ese prefix exacto, el plugin NO reconoce el task y el reviewer no tiene binding.
   ```
   **El orquestador NO lanza `capture-result` directamente**: primero ejecuta el reviewer task con el binding (paso de arriba), recoge el resultado JSON, y DESPUÉS ejecuta:
   ```bash
   gentle-ai review capture-result --repository-context <handle> --expected-revision <rev> --lineage <lineage> --target <target> --lens <lens> --order <order> --input <resultado.json>
   ```

4. Repetir `status` → seguir transiciones hasta que el CLI indique que la captura está completa. Si el CLI asignó 1 lens (medium), solo hay 1 collect — no inventar lenses adicionales.

5. **Suplemento 4R** (solo si se quiere cobertura extra en medium/low): si el CLI asignó < 4 lenses y se necesita cubrir las dimensiones faltantes, suplementar con `code-review` inline (skill local, sin binding nativo):
   ```bash
   # Cargar skill code-review y ejecutar inline desde el orquestador
   skill("code-review")
   # scope: diff incremental sobre el mismo candidato
   # D1 (risk/seguridad), D2 (readability), D3 (tests/reliability), D4 (resilience)
   # NO usar task() con review-* agents — ya se ejecutaron (si el CLI los asignó) con binding nativo
   ```
   Los findings del suplemento se fusionan con los del native facade. Esto asegura **cobertura 4R completa** para MODERATE and SUBSTANTIAL sin depender del risk tier que el CLI asigne y sin requerir binding nativo para el suplemento.

6. Los findings totales se obtienen de: resultados de `capture-result` + resultados del suplemento 4R. Sintetizar findings por lens.

**Si el native facade falla en cualquier paso** (binding error, lineage corrupto, consent denegado, timeout del CLI):
   - Capturar el mensaje de error EXACTO del CLI
   - Reportar al director con el error y ofrecer continuar con fallback
- **Fallback MODERATE**: `code-review` inline (4 dimensiones D1-D4)
    - **Fallback SUBSTANTIAL**: `code-review` inline (4 dimensiones D1-D4)

**Fallback único** (solo si native facade no disponible):
```bash
# scope = diff incremental: git diff {BASELINE_SHA}...HEAD
# invocar la skill code-review (4 dimensiones D1-D4, inline-first)
```



**Nota sobre el consent relay**: el native facade pregunta al director solo cuando el CLI determina que el risk es medium/high. Para MODERATE con diff realmente pequeño (1-2 archivos triviales), el risk puede ser low → no pregunta, corre directo. Para MODERATE con diff que toca lógica sensible o SUBSTANTIAL, el consent es esperado. Esto es correcto: deja que el CLI evalúe el riesgo real, no la clasificación de enterprise-review.

Tras invocación (cualquier motor):

1. Verificar que el output contiene las 4 dimensiones D1-D4 de `code-review`. Si falta alguna sección → reintentar UNA vez.
2. Si segunda vez falla → BLOQUEO + reportar al usuario.
3. Findings vacíos NO es señal de "OK" automático. **Check mecánico**: el output debe contener al menos una referencia `archivo:línea` (patrón `.+:[0-9]+`) de un fichero del diff. Si no contiene ninguna → tratar como fallo y reintentar (aplica la lógica de retry de los puntos 1-2).

### Paso 1.1b: LSP diagnostics sobre diff (type-check que code-review no ve)

`code-review` analiza lógica y patrones, pero no ejecuta el type-checker. LSP sí. Para cada archivo `.ts`/`.tsx`/`.sol` del diff:

1. **`lsp_diagnostics`** con `severity: "error"` — errores de tipo son findings MEDIUM mínimo (HIGH si tocan fondos/auth/contract).
2. Errores pre-existentes en archivos tocados → **no diferir** (principio 2). Resolver en R1 o registrar tech-debt con ASK.
3. Si LSP no disponible para el lenguaje → fallback a `pnpm type-check` / `npx hardhat compile` (más lento).

```
[LSP] diagnostics: apps/worker/src/matchmaking/queue.ts → 0 errores
[LSP] diagnostics: apps/web/src/wallet/DepositForm.tsx → 1 error: TS2322 type mismatch
[R1] LSP finding: DepositForm.tsx:45 — MEDIUM — type mismatch en amount prop
```

### Paso 1.1c: grep_app (validar patrones idiomáticos)

Si un finding de `code-review` cuestiona si un uso de API es idiomático, validar con grep_app buscando patrones reales en GitHub:

```
[grep_app] Buscando: useSimulateContract( en TypeScript → 47 repos usan este patrón
[grep_app] Hallazgo: el patrón { args, value } es correcto en Wagmi v2 — finding RECHAZADO
```

Complementa Context7 (doc oficial) con código real en producción. Marcar finding con `[grep_app]` en dashboard cuando la decisión viene reforzada por evidencia de uso real.

### Paso 1.2: Enforce-skills inline + SDD cross-ref + Domain model check

1. Parsear archivos del diff.
2. Match contra índice `AGENTS.md`.
3. Leer skills Core. Conflict precedent en `.opencode/conflict-precedents.md` si 2+ skills concurren.
4. **Transversales obligatorias**: cargar `clean-code` y `ponytail` como skills transversales SIEMPRE (igual que enforce-skills Paso 2C). El senior gate (Paso 3.3) ya captura el espíritu, pero cargar las skills da acceso a las reglas concretas: anti-patrones de clean-code, criterios de sobre-ingenieria de ponytail. No delegar el review sin haberlas leído.
5. SDD check: `mem_search("sdd/{change-name}/spec")` → si existe, cross-ref implementación vs specs.
6. **Domain model check**: si existe `CONTEXT.md` en el repo (o `CONTEXT-MAP.md` para multi-context), verificar consistencia del diff contra el glossary:
   - ¿El código usa terminos inconsistentes con CONTEXT.md? → finding MEDIUM (naming drift).
   - ¿El diff introduce terminos de dominio nuevos no documentados en CONTEXT.md? → finding MEDIUM (glossary gap). Sugerir añadirlos.
   - ¿El diff implementa una decision arquitectural que cumple los 3 criterios ADR (hard-to-reverse + surprising + real trade-off) pero no tiene ADR? → finding MEDIUM. Sugerir crearlo en `docs/adr/`.
   - Si no existe CONTEXT.md → skip (no es bloqueante; la disciplina de crearlo vive en enforce-skills Paso 2C/6.5, no en el review).

### Paso 1.3: Clasificar hallazgos + filtro senior ligero

Aplicar tabla de severidad + tabla AUTO-FIX-SAFE/REVIEW/ASK (`references/auto-fix-policy.md`).

**Lente senior R1** (no esperar a R3): para cada archivo del diff, pasar las 9 preguntas del Senior Gate (Paso 3.3) en modo rapido. Cualquier respuesta "no" se registra como finding propio de R1 con severidad MEDIUM minimo (HIGH si toca seguridad, fondos o invariantes). NO etiquetar "pre-existente" ni "fuera del scope" para diferir — si esta en el archivo tocado, entra en el batch de R1.

**Verificacion via Context7** (cuando toque libreria): si un finding cuestiona el uso de una API de libreria (React, Next.js, Wagmi, Viem, etc.), contrastar contra Context7 ANTES de aplicar fix. Marcar el finding con `[CTX7]` en el dashboard cuando la decision venga reforzada por doc oficial 2026.

### Paso 1.4: Aplicar AUTO-FIX-SAFE (sin checkpoint)

Sólo categoría AUTO-FIX-SAFE de la policy. Cualquier otra cosa va al checkpoint del Paso 1.6.

### Paso 1.5: Gate R1 con retry policy

Tests obligatorios según diff:

```bash
# contracts (si aplica)
cd contracts && npx hardhat test

# worker (si aplica)
cd apps/worker && pnpm vitest run --pool=forks --coverage

# web (si aplica) — type-check en vez de build (regla "Never build after changes"; bundle-size se mide en CI)
cd apps/web && pnpm vitest run --coverage && pnpm type-check
```

**Retry policy**: si un test falla, reintentar 2 veces antes de declarar failure. Si las 3 ejecuciones fallan → fix obligatorio. Si 1-2 fallan pero la 3ª pasa → flaky test detectado, reportar como MEDIUM finding.

Quality gates (ver `references/quality-gates.md`): coverage delta no negativo + complejidad ≤ 20 en archivos del diff.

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

Motor seleccionado (ver "Review Motor Selection") con scope = `git diff {BASELINE_SHA}...HEAD` (cubre todos los commits hasta ahora). Ahorra tokens vs re-escanear todo desde cero.

Para el diff actualizado tras R1, NO se reinicia el lifecycle de gentle-ai (el lineage de R1 sigue activo a menos que `finalize` se haya ejecutado). En su lugar:
- Si el lineage sigue abierto → usar `review status` → verificar si hay correcciones pendientes o re-ejecutar lenses sobre el candidato actualizado
- Si el lineage se finalizó → usar el motor fallback correspondiente para R2 (code-review inline o lectura de findings del receipt)

Para SUBSTANTIAL en fallback, usar `code-review` inline con el diff incremental actualizado.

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

Motor seleccionado con foco en simplificación. Para MODERATE/SUBSTANTIAL con native facade, los findings de las lenses ya están capturados en el lineage — R3 se enfoca en aplicar simplificaciones y pasar el senior gate sin re-ejecutar el lifecycle completo.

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

## Resumen Final + Dashboard

Tras la última ronda (R3 mínimo, R5 máximo), generar resumen ejecutivo en español + dashboard:

```
+====================================================================+
| REVIEW DASHBOARD — R{N}                                             |
| Round | Timestamp | SHA | Status | Gates                           |
| R0    | {ISO}     | {s} | {S}   | sec OK                          |
| ...                                                                   |
| VERDICT: {CLEARED|ESCALATED} — {summary}                            |
| Motor: {code-review|4R|judgment-day}                                |
+====================================================================+
```

Persistir en `review/{branch}/{HEAD-SHA-7}/state` con dashboard, métricas, narrativa, commits.

## Narrativa final en lenguaje simple

Tras el dashboard, generar una narrativa en español simple que el director pueda leer de principio a fin y entender qué pasó, cómo se abordó, qué se arregló, y cómo se verificó. Esta narrativa va **antes** de la Fase Final: Ship y es el último output que el director lee antes de decidir si hace ship.

Ver `references/narrative-example.md` para un ejemplo completo aplicado a CryptoDuels (PR #730 — 14 NOT_IMPL design items).

Estructura fija de 5 secciones (misma filosofía que `enforce-skills` Paso 12):

```
[OUTPUT] Narrativa final del review

### Contexto: qué pasaba
<Narrativa de 3-5 frases. Qué diff se revisó, qué rama, qué complejidad, qué paths
críticos tocaba. Por qué importaba para CryptoDuels — qué riesgo había para los
jugadores, los fondos, o la seguridad.>

### Cómo se abordó
<Narrativa contando el proceso: qué motor de review se usó (code-review inline para
MODERATE/SUBSTANTIAL → native facade gentle-ai + 4R completos (suplemento code-review inline), judgment-day para paths críticos), qué rondas
se ejecutaron (R0 pre-flight, R1 discovery, R2 hardening, R3 polish), qué encontraron
los agents, qué fixes se aplicaron, qué se consultó en Context7 o web. Contar la
historia de las rondas, no listar bullets.>

### Qué se arregló
<Ejemplos concretos aplicados a CryptoDuels. Antes vs. ahora. Qué findings se
encontraron (CRITICAL, HIGH, MEDIUM, LOW), qué código estaba mal, qué impacto tenía
en el proyecto, y cómo quedó después del fix. Escenarios reales: "En R1 el agente
review-risk encontró que X. Antes, esto significaba que Y. Ahora, Z.">

### Cómo se verificó
<Evidencia concreta: tests pasando (N/N), Semgrep 0 findings, pnpm audit 0, senior
gate 9/9, quality gates aprobados, judgment-day APPROVED si aplica. Datos que el
director pueda comprobar.>

### Fuentes consultadas (si aplica)
- Context7: <librería> <feature>
- Web: <URL/issue concreto>
- Skills: <skills cargadas para el review>
```

### Principio sobre vocabulario

Cualquier término de dominio (Semgrep, Slither, CRITICAL, judgment-day, etc.) se define una vez entre paréntesis la primera vez. El director es informático pero quiere entender — simple pero preciso.

### Principio sobre narrativa

La narrativa NO es un listado de bullets ni un resumen técnico denso. Es un relato que cuenta la historia del review: qué se encontró, cómo se investigó, cómo se arregló, y cómo se verificó. Si el director puede leerla y explicarle a otro humano qué pasó y por qué, cumple su propósito.

### Diferencia con el Dashboard

| Aspecto | Dashboard | Narrativa final |
|---------|-----------|-----------------|
| Formato | Tabla compacta (rondas, SHAs, gates) | Relato en lenguaje simple |
| Audiencia | revisión técnica rápida | comprensión humana completa |
| Contenido | estado y métricas | historia con ejemplos CryptoDuels |
| Cuando | durante el review (cada ronda) | al final, antes de ship |

## Fase Final: Sprint Journal + Interactive Decision

### F.0: Sprint Journal

Generar con skill `sprint-journal`: decisiones, hallazgos por severidad, scope drift, security grade, métricas. Guardar en `sprint/{branch}/{HEAD-SHA-7}`.

### P.1: Receipt validation (gentle-ai native)

**Antes de cualquier ship**: verificar receipt.

```bash
gentle-ai review validate --gate pre-commit --cwd <repo-root>
# exit 0 → receipt OK (CLEARED)
# exit != 0 → receipt missing/invalid/invalidated → NO SHIP
# disabled/unmanaged → delivery: disabled/unmanaged (ver F.1 flujo paso 3)
```

Si `gentle-ai` no está disponible: el review sigue siendo válido, se marca `delivery: manual` en el dashboard y se continúa sin validación automática.

### F.1: Decisión interactiva post-review

**OBLIGATORIO** — usar `question` tool para preguntar al director qué hacer después del review. El review termina con una decisión humana, no con un "done" silencioso.

**Pre-condición**: mostrar el dashboard final + `git diff --stat` + narrativa ANTES de la pregunta. El director necesita ver el resultado completo antes de decidir.

```
┌─────────────────────────────────────────────────────────┐
│  REVIEW COMPLETADO                                      │
│                                                         │
│  Veredicto: CLEARED / ESCALATED                        │
│  Rondas ejecutadas: R0 + R1 + R2 + R3                  │
│  Findings resueltos: N BLOCKER, N CRITICAL, N WARNING  │
│  Judgment-day: N/A | APPROVED | ESCALATED               │
│                                                         │
│  [mostrar dashboard + diff stat + narrativa aquí]       │
└─────────────────────────────────────────────────────────┘
```

Usar `question` tool con estas opciones:

| Opción | Acción |
|--------|--------|
| **Ship (crear PR)** | Ejecutar `/ship` — push + PR + post-merge verification |
| **Ship (dry-run)** | Ejecutar `/ship --dry-run` — simular sin hacer push |
| **Re-review** | Volver a R1 con diff incremental (nuevo ciclo) |
| **Aplicar fixes pendientes** | Si quedaron items ASK/WARNING, resolverlos ahora |
| **Detener** |Cerrar el review sin hacer ship. El director puede reanudar después con `/enterprise-review` |

**Flujo**:

1. Si veredicto = **CLEARED** (0 CRITICAL + 0 HIGH): opciones = Ship, Ship (dry-run), Re-review, Detener
2. Si veredicto = **ESCALATED** (1+ CRITICAL/HIGH): opciones = Aplicar fixes pendientes, Re-review, Detener. **NO ofrecer Ship** — no está listo.
3. Si el director elige **Ship**:
   a. Si receipt no se validó aún → ejecutar `gentle-ai review validate --gate pre-commit --cwd .` (P.1).
   b. Si receipt OK → ejecutar `/ship` (push + PR + post-merge verification).
   c. Si receipt missing/invalid → NO ship. Opciones: Re-review o Detener.
   d. Si disabled/unmanaged → delivery: disabled/unmanaged, continuar con política de repo ordinaria.
4. Si el director elige **Re-review**: volver a R1 con `BASELINE_SHA` actualizado
5. Si el director elige **Detener**: guardar estado en Engram `review/{branch}/{sha7}/state` con `status: paused` para poder reanudar

**Soft Gate**: por defecto, el humano debe confirmar antes del ship. Ningún agente hace merge automático a main/producción sin validación humana final — un LLM puede haber alucinado un test que pasa pero valida un comportamiento incorrecto.

Flag `--auto-ship`: omite el gate para CI/CD desatendido. Requiere registrar en Engram `review/{branch}/{sha7}/auto-ship` con justificación del contexto automatizado.

## Reglas duras

- **Adaptive loop, no contador fijo**: salir por exit_condition, no por número de rondas.
- **Filtro senior continuo**: la lente senior se aplica desde R0, no espera a R3. R3 es el cierre formal con las 9 preguntas, pero los findings de calidad detectados por la lente entran en la ronda donde se descubrieron.
- **NO diferir pre-existing**: prohibido etiquetar findings "pre-existente", "out of scope" o "no introducido por este batch" para diferir. Si está en el código tocado, se resuelve en la ronda actual. Excepción solo via ASK explícito al director + registro en Engram (`tech-debt/{módulo}/{slug}`).
- **Context7 prioritario, web complementaria, estándares 2026**: al verificar APIs de librería/framework, Context7 PRIMERO. Web SEGUNDA solo cuando Context7 no aporta o el bug es buscable por mensaje exacto. Marcar findings reforzados con `[CTX7]` en el dashboard.
- **Gate obligatorio**: tests + quality gates + Semgrep deben pasar antes de cada commit. Sin excepciones.
- **Un commit por ronda**: audit trail.
- **Root cause siempre**: si un fix es parche → rollback (`references/rollback-protocol.md`).
- **Max 2 intentos de fix por finding**: si un fix falla 2 veces (tests no pasan tras aplicar), revertir al último estado GREEN (`git checkout -- .` del último commit de ronda) y reportar `Fix no seguro tras 2 intentos — revertido al estado GREEN`. No loop infinito. El finding se reclasifica como ASK-HIGH con el contexto de los 2 intentos fallidos para que el director decida.
- **Modo autónomo por defecto**: el review aplica fixes con audit trail en Engram + dashboard final. Sólo ASK-CRITICAL/HIGH bloquean. Flag `--interactive` activa el modo legacy con bloqueo en cada categoría.
- **Topic key con SHA**: `review/{branch}/{sha7}/...` siempre — el reuse de branch no debe colisionar.
- **Stacked PRs** (2026-07-30): revisar cada capa individualmente de más antiguo a más nuevo — git diff no entiende apilamiento. [fuente: https://github.blog/changelog/2026-07-30-stacked-pull-requests-generally-available/]
- **Judgment-day OBLIGATORIO** en `contracts/`, `auth/`, `wallet/`, `operator` — via dual blind (`jd-judge-a` + `jd-judge-b` + `jd-fix-agent`).
- **Motor según complejidad**: Ambos MODERATE y SUBSTANTIAL → native facade gentle-ai. El CLI asigna 0/1/4 lenses según risk tier; los lenses asignados se ejecutan con binding nativo (prefix `GENTLE_AI_REVIEW_BINDING`, plugin de OpenCode inyecta el contexto). Las dimensiones faltantes se suplementan con `code-review` inline. Fallback: `code-review` inline. Paths críticos → judgment-day. No usar `code-review` inline para SUBSTANTIAL con paths críticos (fresh-context judgment es objetivamente superior). El fallback solo se activa cuando gentle-ai no está disponible o `mode: disabled`. Los 4R sub-agents (`review-risk`, `review-readability`, `review-reliability`, `review-resilience`) se despliegan SOLO a través del binding nativo del lifecycle (`task` con prefix `GENTLE_AI_REVIEW_BINDING` que el plugin intercepta); NUNCA como task() sueltos sin binding desde el orquestador.
- **Rollback documentado**: cada revert se registra en Engram con razón y plan de re-ejecución.
- **Conventional Commits estricto**: `fix(review): R{N} {phase} — {prosa}`. Sin enums entre paréntesis.
- **Max 3 anti-patrones por R3**: prevenir skill bloat.
- **Español natural** en todo output al usuario.
- **gentle-ai receipt validation**: antes de ship, ejecutar `gentle-ai review validate --gate pre-commit --cwd .`. receipt missing/invalid → NO ship. disabled/unmanaged → delivery: disabled/unmanaged.


