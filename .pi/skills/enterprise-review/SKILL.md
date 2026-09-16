---
name: enterprise-review
version: "2.5.3"
verified: 2026-08-27
description: >-
  Review PR enterprise en rondas adaptativas (R0 pre-flight + R1..RN until-clean):
  Discovery, Hardening, Polish. MODERATE y SUBSTANTIAL usan native facade gentle-ai
  (el CLI asigna 0/1/4 lenses según riesgo; los lenses corren con binding nativo
  GENTLE_AI_REVIEW_BINDING). TRIVIAL usa code-review inline (4 dim D1-D4).
  Paths críticos → judgment-day (jd-judge-a, jd-judge-b, jd-fix-agent).
  Diff incremental, Semgrep Pro como gate de entrada (R0), rollback protocol entre
  rondas, AUTO-FIX con dry-run + ASK checkpoint sincrónico, métricas objetivas por
  capa (coverage, complexity, mutation, bundle), senior gate final.
  Mandato enterprise: Google/Microsoft/Apple — sin parches, production-ready.
  Usar como /enterprise-review [PR-number o branch]. Auto-discovery: sin args busca
  PRs abiertos en la rama actual creados por enforce-skills; si no encuentra → ASK.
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
    - `engram context(project: "cryptoduels")` — sesiones recientes.
    - `engram search("review/{branch}/{HEAD-SHA-7}/state")` — review previo de **este HEAD exacto**.
    - `engram search("odd/{feature-name}/tasks")` — el documento ODD del feature: artefacto de intención por defecto. `engram search("sdd/{change-name}")` — artifacts SDD, solo si el usuario eligió esa lane.
    - **Stale check**: tras recuperar memorias, verificar que las rutas de archivo referenciadas existen en el codebase (`Test-Path` o `git ls-files`). Si una memoria referencia archivos que ya no existen → descartarla e imprimir `[ENGRAM] Stale memory discarded: {topic_key}`. Las memorias vectoriales pueden devolver contexto obsoleto; no actuar sobre él.
5. **Topic key con SHA**: clave Engram **siempre incluye SHA corto** (`review/{branch}/{sha7}/...`) — el reuse de branch-name no debe colisionar.
6. **Enforce-skills inline**: cargar reglas relevantes según archivos del diff.
7. **Cross-ref de intención**: contrastar la implementación contra el artefacto ODD (`odd/tasks/<feature-name>.md`, espejo Engram `odd/<feature-name>/tasks`) y, si existe, contra los artifacts SDD. Discrepancias → MEDIUM o HIGH según severidad.
        - Bajo ODD el documento declara objetivo, alcance, criterios de aceptación y checks. Una tarea marcada completa **sin evidencia observada** es un finding de reliability.
        - Tareas `failed`/`skipped`/`pending` registradas honestamente **no** son findings: es el contrato. Marcarlas como hechas sí lo es.
        - Un finding **nunca** autoriza expandir el alcance ni aceptar trabajo: ampliar scope es decisión del director.
8. **Gentle-AI review mode check**: ejecutar `gentle-ai review mode status --cwd .` antes de empezar.
    - RDD **opt-in** (v2.4.0): `disabled/unmanaged` = no activado, NO es bloqueo — continuar (el kill switch del usuario no está activo).
    - `enabled` = RDD activado, normal.

## Gentle-AI Native Integration

> gentle-ai v2.5.0 **gobierna el lifecycle de review**: inmutabilidad, bounding de correcciones. **Desde rc.1:** `review finalize` fue retirado; el review se cierra y quema la lineage en el evento causal final (la última `capture-result` admitida). No hay receipt — la delivery sigue la política ordinaria del repo. `enterprise-review` orquesta rondas humanas (R0-R3) + judgment-day sobre el mismo frozen target. `gentle-ai review validate --gate <g>` sobrevive solo como verificación informativa de sintaxis/política (nunca es aprobación ni lee authority).

> **Cambios v2.4.0 (compatibilidad histórica):**
> - RDD ahora **opt-in** (antes default): `disabled/unmanaged` no es bloqueo.
> - `--bare` removido del transport del reviewer (drop en commit f6dc2b2).
> - Background subagents: `--opencode-background-subagents=on` (subagents en segundo plano).
> - Clone-scoped reset: `gentle-ai review store reset --scope clone`.
> - Non-blocking findings on approved receipts (nuevos findings no bloquean si ya hay receipt aprobado).
> - Correction scope killswitch advisory (PR #3402).
> - Windows execution: verificado (primer release con superficie real de ejecucion en win32).
> - Provider contract bundle v1.0.0.

### Flujo nativo (MODERATE y SUBSTANTIAL comparten motor)

El CLI asigna lenses según risk tier: **0** (low/docs), **1** (medium, focus lens default `reliability`), **4R** (high: auth/security/payments/webhook/update). Nunca se fuerzan 4R — el CLI las decide por evidencia del diff.

| Paso | Comando | Condición |
|------|---------|-----------|
| **P1** `status` | `gentle-ai review status --cwd . --contract gentle-ai.review-integration/v2 --agent <runtime> --next-transition` | Siempre primero |
| **P2** `start` | El START invocation **exacto** que devuelva el `next_transition` del STATUS (verbatim) | Si `execute.operation = "review.start"` |
| **P2.1** | *Consent relay* (Lossless Blocking Prompt) | Solo si medium/high risk envelope devuelto |
| **P3** `capture-result` | `gentle-ai review capture-result --preflight` → `--input <fichero>` (schema `gentle-ai.review-result-artifact/v2`) | Si `kind: collect` |
| **P4** `burn` | *Cierre automático al completar todas las captures* | Después de la última `capture-result` admitida |

**Identidad de runtime (`--agent`)**: declarar SIEMPRE el runtime en el que se ejecuta el review — `--agent <runtime>` (en Pi el valor es `pi`), `--agent claude-code` solo en Claude Code, `opencode` en OpenCode (retirado). La identidad declarada NO es una constante (fuente: `review_facade.go` — "the identity the caller itself declared, never a constant"): gobierna el binding del envelope consent/v3 y las invocaciones `declined` del propio envelope (regresión `TestNegotiatedConsentEnvelopeBindsTheDeclaredRuntimeIdentity`). Hardcodear un runtime ajeno produce envelopes con transport equivocado.

**P2.1 — Consent relay**: Si el CLI devuelve un envelope de consentimiento `gentle-ai.review-integration.consent/v3`, presentarlo al director como **Lossless Blocking Prompt** sin resumir: target exacto, diff hash, evidencia de riesgo, cada choice label con consecuencias. Tras `granted` se ejecuta el START invocation **exacto** que el STATUS devolvió (incluye `--consent=relay` cuando el consentimiento es requerido — verificado en `TestNegotiatedV2FreshStatusIncludesExactConsentRelay`). `declined` = ejecutar la invocation de decline del propio envelope, scoped al candidato.
> **Non-blocking findings (v2.4.0)**: si ya existe un receipt aprobado, los nuevos findings son informativos y NO bloquean el deploy.
> **Closure (desde rc.1):** después de la última `capture-result` admitida (lens, refuter, validator o correction-plan), el CLI CIERRA el review y QUEMA la lineage en ese evento causal final. Verificar estado terminal con `review status` (lineage closed/burned).

**P3 — Lens agents** (review-risk / review-readability / review-reliability / review-resilience — mapeados a 4R):
- `review-risk` → R1: seguridad, auth, fund-loss
- `review-readability` → R2: naming, complejidad, mantenibilidad
- `review-reliability` → R3: tests, coverage, determinism
- `review-resilience` → R4: fallbacks, retry/backoff, observability

Input transport: binding literal `GENTLE_AI_REVIEW_BINDING ` + JSON de `artifact_subject` / `base_tree` / `candidate_tree` / manifiesto. Lenses operan sobre árboles Git inmutables (solo lectura).

#### Fallback: `suplemento 4R` post-native

Si el CLI asignó < 4 lenses y se quiere cobertura extra, suplementar con `code-review` inline (skill local, sin binding). Esto cubre las dimensiones faltantes sin requerir binding nativo.

### Fallback agnóstico

Si `gentle-ai` no está disponible (CI limpio, host sin CLI, `mode status` error): usar `code-review` inline (4D D1-D4) para cualquier complejidad. Rondas R1-R3 se ejecutan igual.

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

| Complejidad | Motor | Rondas | Adversarial |
|---|---|---|---|
| **MODERATE** (≤3 archivos, sin paths críticos) | Native facade gentle-ai (CLI asigna lens) + suplemento `code-review` inline | R1 + R3 | No (salvo `--adversarial`) |
| **SUBSTANTIAL** (≥4 archivos O path crítico) | Native facade gentle-ai (4R si riesgo; 1 lens si no) + suplemento `code-review` inline | R0 + R1 + R2 + R3 | judgment-day (paths críticos) |
| **Paths críticos** | `jd-judge-a` + `jd-judge-b` + `jd-fix-agent` | R0+R1+R2+R3 + JD | Sí |

**Paths críticos**: `contracts/`, `apps/worker/`, `**/auth/**`, `**/wallet/**`, `**/operator**`.

**Regla de selection**: El CLI determina tier/lenses automáticamente (0/low, 1/medium, 4R/high). NUNCA se fuerzan 4R — si el CLI asigna < 4, suplementar con `code-review` inline. Sin native facade → `code-review` inline (4D D1-D4) para cualquier complejidad. Detectar disponibilidad con `gentle-ai review status --next-transition` (contrato P1 de la tabla siguiente; verificado en v2.5.0. `review capabilities` volvió a existir en v2.5.0 estable como superficie de compatibilidad con envelope `v1` — no usar como detector del contrato `v2`) (single-linier PowerShell):
```powershell
$g = $false; try { $c = & gentle-ai review status --cwd . --contract gentle-ai.review-integration/v2 --agent <runtime> --next-transition 2>&1 | Out-String; if ($LASTEXITCODE -eq 0 -and ($c | ConvertFrom-Json).next_transition) { $g = $true } } catch {}
```
Si fallo del native facade (binding, lineage corrupto, consent denegado) → error exacto al director + oferta de fallback.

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

**Salteo seguro**: `code-review-graph` es un CLI local (Python, `uv tool install code-review-graph`). Si el binario no está en PATH, saltar la sección del grafo y continuar al Paso 0.7 sin impacto.

Usar los comandos del grafo estructural para enriquecer la clasificación y el contexto del review. El grafo revela riesgo estructural que el conteo de archivos no captura.

**Orden ponytail (tgrep primero)**: para reconnaisance textual del diff (¿dónde aparece este símbolo?, ¿qué archivos lo mencionan?) usar `tgrep` primero — skill `tgrep-exploration`, índice pre-construido, ~0.02s. El grafo entra SOLO para lo que el texto no responde con certeza: impacto real, flujos críticos, acoplamiento, dead code. Si tgrep falla → `rg` para texto (el grafo nunca sustituye búsqueda textual: responde otra pregunta y es más caro).

```
<!-- shared-graph-instructions: enforce-skills (Paso 7.1, 2.7, 10) — misma bloques duplicados conscientes, ver enforce-skills SKILL.md -->
code-review-graph detect-changes --brief                 # risk scores por archivo del diff
code-review-graph flows                                  # flujos de ejecución que toca el diff
code-review-graph impact --depth 1                       # blast radius cuantificado
code-review-graph architecture --detail-level standard   # comunidades + aristas cross-community
```

Si el diff toca un flujo crítico (resolución de duelo, depósito) → RECLASIFICAR a SUBSTANTIAL aunque sean ≤3 archivos. Blast radius >10 archivos → igual.

**Nota**: los nombres con sufijo `_tool` (`detect_changes_tool`, `query_graph_tool`, `find_large_functions_tool`, `get_hub_nodes_tool`, `get_surprising_connections_tool`, …) son la superficie **MCP** del servidor (`code-review-graph serve`), que en v2.3.8 sigue viva pero este pipeline no usa. Ninguno existe como subcomando del CLI; la superficie CLI vigente se consulta con `code-review-graph --help`.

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

**Integración con enterprise-review**: para el review automático de Copilot en PRs de CryptoDuels:

- **MODERATE** → `Lite` (el review local gentle-ai + code-review inline ya cubre las dimensiones críticas).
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

Enriquecer contexto con el grafo estructural. Graph context: mismo bloque que R0 Paso 0.6. Aplicar los mismos comandos del CLI. Pasar resultado a agents como input adicional.

### Paso 1.1: Análisis con motor seleccionado (con assertion de completion)

**Motor según complejidad** (ver "Review Motor Selection"):

**MODERATE y SUBSTANTIAL**: ejecutar el facade nativo de gentle-ai como motor de análisis. El CLI determina tier/lenses/presupuesto según el risk real del diff. El orquestador **no decide las lenses** — sigue exactamente lo que `next_transition` devuelva.

**Modelo de riesgo del CLI (decide las lenses):**
- **Low** (solo docs pasivos, sin config): 0 lenses, structural readback silencioso
- **Medium** (cambio normal): **1 lens** (focus, default `reliability`; se puede elegir con `--focus risk|resilience|readability|reliability`)
- **High** (path con señal de riesgo: `auth`, `security`, `webhook`, `payments`, `update`, `internal/reviewtransaction/*`): **canonical 4R** completo

**No hay forma de forzar 4R**: el CLI las decide por evidencia del diff. Una review MODERATE sin paths críticos recibe 1 lens; los 4R solo se activan con señales de riesgo.

**Flujo nativo para R1 (ambos tiers):**

1. **`review status`**: determinar next_transition. Declara el runtime EN EL QUE corres — `--agent <runtime>` (el valor es la identidad CLI del runtime activo; en Pi es `pi`). La identidad declarada gobierna el binding consent/v3; jamás hardcodear un runtime ajeno.
   ```bash
   gentle-ai review status --cwd <repo-root> --contract gentle-ai.review-integration/v2 --agent <runtime> --next-transition
   ```
   Rutea SOLO desde el `next_transition` devuelto. No hardcodees pasos.

2. Si `execute` con `operation = "review.start"`: iniciar review ejecutando el START invocation **verbatim** que el STATUS devolvió. **Para revisar un PR** (evita el error de "live edits"), el flujo nativo debe congelar un candidato estable: usa el selector que `next_transition` devuelva. Si el workspace tiene cambios sin commit que el CLI rechaza, commitearlos o usar `--base-ref origin/main --committed-only`.
   ```bash
   # Paso 1 (obligatorio): el base-ref se pasa al STATUS — es quien deriva el snapshot committed-only
   gentle-ai review status --cwd <repo-root> --contract gentle-ai.review-integration/v2 --agent <runtime> --projection workspace --base-ref origin/main --committed-only --next-transition
   # Paso 2: ejecutar VERBATIM el review.start que ese STATUS devuelva (incluye --target, --projection y --consent=relay cuando aplique)
   ```
   Armar el START a mano (sin pasar antes por el STATUS con el base-ref) produce `invalid_request` (falta `--target`/`--projection`) o `stale_target_identity` (target derivado sin el scope del base-ref) — verificado empíricamente en rc.1. El argumento `--consent=relay` aparece solo cuando el STATUS lo emite (consentimiento requerido en medium/high risk) — ejecutarlo tal cual llega, ni añadirlo ni quitarlo. Si el CLI devuelve un envelope de consentimiento (medium/high risk): presentarlo al director como Lossless Blocking Prompt (traducido al español, sin resumir). `granted` = proceed; `declined` = ejecutar la invocation de decline del envelope, scoped a este candidato. En v2.5.0 el STATUS devuelve la operación de re-entrada exacta (`next_transition` con comando y argumentos tokens) lista para ejecutar verbatim — no reconstruir el comando desde prosa ni memoria transcrita.

3. **`review status`** → si `kind: collect`: ejecutar `capture-result` con los lens agents del collect input (`repository_context`, `expected-revision`, `lineage`, `target`, `lens`, `order`).

   Para CADA lens: lanzar reviewer via el mecanismo de sub-agentes del runtime con prefix `GENTLE_AI_REVIEW_BINDING ` + JSON de una línea con `{lineage, target, lens, order, revision, repository_context, subject_hash}`. En Pi, el relay de gentle-pi (tools `gentle_review`/`gentle_review_capture`) es el único dueño del binding: intercepta el resultado, extrae `repository_context` y valida contra los árboles Git inmutables (base_tree, candidate_tree) — nunca reconstruirlo ni editarlo a mano. Sin este prefix exacto, NO se obtiene binding. El resultado JSON se persiste a fichero y se admite con `gentle-ai review capture-result --input <fichero>` (schema `gentle-ai.review-result-artifact/v2`; el subject_hash es PER-SLOT — cada lens lleva el suyo).

4. Repetir `status` hasta que el CLI indique captura completa. Si asignó 1 lens → solo 1 collect.
5. **Suplemento 4R**: si el CLI asignó < 4 lenses, suplementar con `skill("code-review")` inline sobre el mismo candidato (D1-D4). findings del suplemento se fusionan con los del native facade.
6. Findings = resultados de `capture-result` + suplemento 4R. Sintetizar por lens.

**Fallo del native facade** (binding error, lineage corrupto, consent denegado, timeout): capturar error exacto del CLI y reportar al director. **Fallback**: `code-review` inline (4D D1-D4) para cualquier complejidad. Ver sección "Motor de review".

> **Tasa medida en UN host de Pi, una sesión, un día (2026-09-16)**: 5 fallos de 5 en candidatos `high`/4R, 4 aciertos de 4 en `medium`/1 lens. **No es una propiedad del transporte 4R** — es lo observado aquí; 4R sí se completó en otros hosts y sesiones. Firma constante: `pi-empty-output`, ~65-70 s, `exit_code: 0`, `timed_out: false`, `prepared_reviewers: 0`, `host_relay.reviewers: []`. Los revisores **nunca se preparan** — el fallo está en el lanzamiento del relay, antes de que corra ningún modelo. Para un candidato `high` en este host, ir **directo al fallback 4D**: reintentar no ha cambiado el resultado ninguna vez, y cada intento cuesta ~70 s más un linaje que hay que abandonar. Es un recuento, no un diagnóstico: **no** está probado que la causa sea el 4R (grupos 4R sí se completaron en hosts/sesiones previos).

**Nota**: el native facade pregunta al director solo si el CLI determina risk medium/high. Para MODERATE trivial (1-2 archivos), risk puede ser low → no pregunta. Para MODERATE que toca lógica sensible o SUBSTANTIAL, el consent es esperado. Correcto: deja que el CLI evalúe riesgo real.

Tras invocación (cualquier motor): output debe contener las 4D D1-D4. Si falta alguna sección → reintentar 1 vez. Findings vacíos → check mecánico: debe haber al menos una referencia `archivo:línea` (patrón `.+:[0-9]+`), sino → fallo + reintentar.

### Paso 1.1b: LSP diagnostics sobre diff (type-check que code-review no ve)

`code-review` analiza lógica y patrones, pero no ejecuta el type-checker. LSP sí. Para cada archivo `.ts`/`.tsx`/`.sol` del diff:

1. **Type-check** (`pnpm -w turbo run type-check` o equivalente por paquete) — errores de tipo son findings MEDIUM mínimo (HIGH si tocan fondos/auth/contract). Si el runtime expone `lsp_diagnostics`, correrlo además sobre los archivos del diff.
2. Errores pre-existentes en archivos tocados → **no diferir** (principio 2). Resolver en R1 o registrar tech-debt con ASK.
3. Si LSP no disponible para el lenguaje → fallback a `pnpm type-check` / `npx hardhat compile` (más lento).

```
[LSP] diagnostics: queue.ts → 0; DepositForm.tsx → 1 error TS2322 — MEDIUM
```

### Paso 1.1c: grep_app (validar patrones idiomáticos)

Si un finding cuestiona idiomático de API, validar con grep_app en GitHub. Marcar con `[grep_app]` cuando la decisión viene reforzada por evidencia de uso real (complementa Context7).

### Paso 1.2: Enforce-skills inline + cross-ref de intención + Domain model check

1. Parsear archivos del diff.
2. Match contra índice `AGENTS.md`.
3. Leer skills Core. Conflict precedent en `.pi/conflict-precedents.md` si 2+ skills concurren.
4. **Transversales obligatorias**: cargar `clean-code` y `ponytail` como skills transversales SIEMPRE (igual que enforce-skills Paso 2C). El senior gate (Paso 3.3) ya captura el espíritu, pero cargar las skills da acceso a las reglas concretas: anti-patrones de clean-code, criterios de sobre-ingenieria de ponytail. No delegar el review sin haberlas leído.
5. SDD check: `engram search("sdd/{change-name}/spec")` → si existe, cross-ref implementación vs specs.
6. **Evidence-driven cross-ref (enforce-skills P11.5)**: si existe evidence checklist en Engram (`odd/{feature-name}/tasks`, o `sdd/{change-name}/evidence` en la lane SDD), para cada fila: requisito con test declarado que NO existe en el diff → finding MEDIUM mínimo (HIGH si módulo financiero: wallet/duels/pagos); Status FAIL/FIXED sin fix correspondiente en el diff → finding HIGH; checklist ausente → skip (P11.5 no se ejecutó).
7. **Domain model check**: si existe `CONTEXT.md` (o `CONTEXT-MAP.md`), verificar consistencia: naming drift → MEDIUM, glossary gap → MEDIUM. ¿Decision arquitectural sin ADR (hard-to-reverse + surprising + real trade-off)? → MEDIUM. Si no existe CONTEXT.md → skip.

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

Commit Conventional Commits estricto (sin enums entre paréntesis). El subject va en **minusculas**: `@commitlint/config-conventional` prohibe sentence-case, start-case, pascal-case y upper-case, asi que `R1 discovery — ...` es rechazado por el propio gate del repo:

```
fix(review): resolve N r1 findings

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

Para el diff actualizado tras R1, NO se reinicia el lifecycle de gentle-ai (el lineage sigue abierto hasta que el último capture-result cierre y queme el review en v2.5.0). En su lugar:
- Si el lineage sigue abierto → usar `review status` → verificar si hay correcciones pendientes o re-ejecutar lenses sobre el candidato actualizado
- Si el lineage se cerró (por la última capture-result) → usar el motor fallback correspondiente para R2 (code-review inline o lectura de findings del receipt)

Para SUBSTANTIAL en fallback, usar `code-review` inline con el diff incremental actualizado.

### Paso 2.1b: Graph coupling check

Detectar acoplamientos inesperados y hubs en código tocado. Graph coupling check: mismo bloque que R0 Paso 0.6, con foco en `architecture` (aristas cross-community) y `communities --sort cohesion`.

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
fix(review): resolve N r2 findings
```

Guardar en `review/{branch}/{HEAD-SHA-7}/R2`.

---

## R3 — Polish + Senior Gate

**Objetivo**: calidad final + filtro senior + anotar anti-patrones.

### Paso 3.1: Review focalizado + simplificación

Motor seleccionado con foco en simplificación. Para MODERATE/SUBSTANTIAL con native facade, los findings de las lenses ya están capturados en el lineage — R3 se enfoca en aplicar simplificaciones y pasar el senior gate sin re-ejecutar el lifecycle completo.

Para SUBSTANTIAL en fallback, focalizar `code-review` inline en readability (D2) + reliability (D4); las otras dimensiones ya se cubrieron en rondas previas.

### Paso 3.1a: Graph quality check (Polish)

Métricas objetivas de calidad en archivos tocados. Graph quality check: mismo bloque que R0 Paso 0.6, con foco en `large-functions --min-lines 50` y `refactor dead_code`.

### Paso 3.1b: LSP find_references (validación de renombrados y cambios de API)

Para cada renombrado, cambio de signature, o eliminación de función/tipo en el diff:

1. **Referencias**: `Grep` del símbolo en el repo (+ `lsp_find_references` si el runtime lo expone) → verificar que todos los call sites están actualizados.
2. Si hay referencias no actualizadas → finding **HIGH** (runtime break garantizado).
3. Si el símbolo es generado o de macro (no renombrable de forma segura) → finding MEDIUM (sin tools LSP del runtime, validar con type-check).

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

R2 gates + mutation score de P11 (si aplica: scope = diff-only SUTs, financiero >= 80% → BLOQUEO, resto >= 70% → WARNING, timeout 5min → SKIPPED con tech-debt; NUNCA inventar score) + type coverage 99%+ + bundle size dentro de threshold.

### Paso 3.6: Commit + Engram

```
fix(review): resolve N r3 findings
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

Tras la última ronda (R3 mínimo, R5 máximo), generar resumen + dashboard + narrativa.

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

Persistir en `review/{branch}/{HEAD-SHA-7}/state`.

## Narrativa final

Estructura fija de 5 secciones antes de Fase Final (ver `references/narrative-example.md` para ejemplo completo):

1. **Contexto**: qué diff se revisó, rama, complejidad, paths críticos, por qué importaba para CryptoDuels.
2. **Cómo se abordó**: motor de review usado (native facade gentle-ai + 4R, o code-review inline), rondas ejecutadas, qué encontraron los agents, qué fixes se aplicaron.
3. **Qué se arregló**: ejemplos concretos — antes vs ahora, qué findings se encontraron, qué impacto tenía.
4. **Cómo se verificó**: tests pasando (N/N), Semgrep 0 findings, pnpm audit 0, quality gates, judgment-day APPROVED si aplica.
5. **Fuentes consultadas**: Context7, web (URL concreto), skills cargadas.
6. **expect-cli (browser adversarial, opcional)**: si el PR toca `apps/web/**` y hay dev server o preview URL disponible, un actor fresh ejecutó `expect-cli tui -m "<instrucción desde el diff>" -a <runtime-agent> -y -u <url> --browser-mode headless --timeout 600000`. Sus hallazgos (bloques `ASSERTION_FAILED` con `category/domain/expected/actual/evidence/repro/next-agent-prompt`) entran como evidencia aquí: expect-cli NUNCA autoriza PASS ni sustituye a las lentes nativas. Si no hay servidor/preview o el binario no está → `expect unavailable → no block` y continuar (evidence opcional, no gate).

La narrativa es un relato, no un listado técnico. Si el director puede leerla y explicársela a otro humano, cumple su propósito. Ver tabla diferenciación con dashboard en `references/narrative-example.md`.

## Fase Final: Sprint Journal + Interactive Decision

### F.0: Sprint Journal

Generar con skill `sprint-journal`: decisiones, hallazgos por severidad, scope drift, security grade, métricas. Guardar en `sprint/{branch}/{HEAD-SHA-7}`.

### F.1: Verificación post-review

Antes de ship: verificar quality gates y diff final en verde (tests, type-check, lint). `gentle-ai review validate --gate <g>` puede ejecutarse como verificacion informativa opcional (v2.5.0: solo sintaxis y politica, NUNCA es aprobación ni lee authority). Sin native facade → `delivery: manual` (política ordinaria del repo gobierna delivery).

### F.2: Decisión interactiva post-review

**OBLIGATORIO** — usar `question` tool. Mostrar dashboard + `git diff --stat` + narrativa. Opciones:

**Human checkpoint (QA funcional humana)** — para diffs que tocan UI visible, antes de la decisión de cierre presentar al director 3 preguntas: (1) ¿el flujo principal funciona en el browser real, no solo en el headless del agente? (2) ¿los mensajes y estados en pantalla dicen lo que el sistema realmente hace? (3) ¿hay un camino de error que la automatización no recorrió? El usuario no ve la cobertura de tests ni la explicación del modelo: ve una acción y una consecuencia. N/A si el diff es backend/contracts only.

| Opción | Acción |
|--------|--------|
| **Ship (crear PR)** | `/ship` — push + PR + post-merge verification |
| **Ship (dry-run)** | `/ship --dry-run` |
| **Re-review** | Volver a R1 con diff incremental |
| **Aplicar fixes pendientes** | Resolver items ASK/WARNING restantes |
| **Detener** | Cerrar review; reanudar con `/enterprise-review` |

**Flujo**: CLEARED → Ship/Re-review/Detener. ESCALATED → Fixes/Re-review/Detener (sin Ship). Si Ship → validar gates → `/ship`. Si no hay review nativo disponible → `delivery: manual` (política ordinaria del repo). Si Detener → guardar Engram `status: paused`.

**Soft Gate**: confirmación humana obligatoria para ship (salvo `--auto-ship` registrado en Engram con justificación).

## gentle-ai v2.4.0 — Notas de cambio (2026-08-18)

- **RDD opt-in**: `gentle-ai review mode status` → `disabled/unmanaged` ya NO es bloqueo por defecto. RDD se activa explícitamente con `gentle-ai review mode enable`. Ver Pre-requisito 8, P2.1, F.1, F.2 y Reglas duras para logica de decision.
- **--bare removido**: el transport del reviewer Claude perde el flag `--bare` (commit f6dc2b2). No usar en ninguna invocacion.
- **Background subagents**: `--opencode-background-subagents=on` al instalar — subagents de review corren en fondo sin bloquear el thread principal.
- **Clone-scoped reset**: `gentle-ai review store reset --scope clone` — limpia review store del clone sin afectar repos globales.
- **Non-blocking findings**: con receipt ya aprobados, nuevos findings son informativos (no bloquean deploy).
- **Correction killswitch**: PR #3402 — advisory de scope para correcciones.
- **Windows execution**: verificado (primer release con superficie real de ejecucion en win32).
- **Provider contract bundle v1.0.0**.
- **SDD verify through native settlement**.

## gentle-ai v2.5.0-rc.1 — Notas de cambio (2026-08-27)

- **`review finalize` retirado**: el review se cierra y quema la lineage en el evento causal final (la última `capture-result` admitida). Ya no existe `review finalize --captured-results/--captured-evidence`.
- **Receipts retirados**: no hay receipt, no hay "allow" como precondicion de merge. Delivery = política ordinaria del repo.
- **`review validate --gate` informativo-only**: solo verificacion sintaxis y politica. NUNCA es aprobación ni lee authority.
- **Envelope consent/v3**: `gentle-ai.review-integration.consent/v3` reemplaza a v2.
- **Nuevos subcomandos**: `store-reset`, `inspect-authority`, `inspect-candidate`, `dispose-result`, `reopen-results`, `capabilities`, `opencode-transport`, `preserve-result`, `repair --preflight`, `mode <enable|disable|status> [--scope global|clone]`.
- **SDD Research lane**: opcional tras `sdd-explore` (v2 via `/sdd-research`).

## Reglas duras

- **Adaptive loop**: salir por `exit_condition`, no por número de rondas. Máx 5 rondas (tope duro, escalación si alcanza).
- **Filtro senior continuo**: aplicarse desde R0. R3 = cierre formal (9 preguntas). Findings entran en ronda del descubrimiento.
- **NO diferir pre-existing**: resolver en ronda actual. Excepción: ASK + Engram `tech-debt/{módulo}/{slug}`.
- **Context7 prioritario, web complementaria**: [CT] cuando la decisión viene de doc oficial.
- **Un commit por ronda** (audit trail). **Root cause siempre**: parche → rollback. **Max 2 intentos** de fix por finding → 3º intento = revert al estado GREEN + ASK-HIGH.
- **Modo autónomo por defecto**: solo ASK-CRITICAL/HIGH bloquean. Flag `--interactive` → modo legacy (bloqueo en cada categoría).
- **Topic key con SHA** `review/{branch}/{sha7}/...`. **Stacked PRs** (2026-07-30): revisar cada capa de más antiguo a más nuevo. [fuente: https://github.blog/changelog/2026-07-30-stacked-pull-requests-generally-available/]
- **Motor**: gentle-ai native (CLI asigna 0/1/4 lenses) + suplemento code-review inline. 4R sub-agents SOLO via binding nativo (`GENTLE_AI_REVIEW_BINDING`). Fallback: code-review inline. Paths críticos → judgment-day. Sin `--bare` (removido en v2.4.0).
- **gentle-ai validate --gate**: `gentle-ai review validate --gate <g> --cwd .` puede ejecutarse como verificacion informativa solo (v2.5.0: sintaxis y politica, NUNCA lectura de authority). Delivery sigue política ordinaria del repo.

## gentle-ai v2.5.0-rc.3 — Notas de cambio (2026-08-30)

- **Re-entrada exacta (fix rc.2):** el STATUS devuelve el comando EXACTO de re-entrada (`next_transition` con tokens) listo para ejecutar verbatim. rc.2 daba prosa que el propio sistema rechazaba — rc.3 lo arregla de raíz. Verificado: `review status` rc.3 emite `next_transition.collect` con `capture_operation` y argumentos exactos.
- **Rechazos de validator:** si el validador rechaza una corrección, el intento se CIERRA completo y la evidencia del rechazo queda persistida (antes podía quedar a medio abrir y sin registro).
- **Sin Git:** modo global funciona (y se declara honesto) fuera de repos git; workspace sin versionar recibe Git local preparado antes de la primera revisión.
- **Windows first-class:** los 19 tests que fallaban en Windows están arreglados; la suite completa corre ahí.
- **Comandos:** `capabilities` ya NO existe en rc.3 (delta vs rc.1); `upgrade` existe pero no acepta `--help`. `sdd-attempt acquire|settle` siguen en COMMANDS; `status|begin|finish|reset|repair` quedaron como superficies de compatibilidad/diagnóstico.
- **No verificado en calle:** re-entrada en Pi/Codex (no aplica a OpenCode); builds publicados de gentle-pi aún no entienden el formato nuevo.

## gentle-ai v2.5.0 estable — Notas de cambio (2026-09-01)

- **Contrato estable consolidado** (212 commits desde 2.4.0, 3 candidatas): el ciclo de revisión de rc.3 es ahora contrato estable (ver detalles en RDD estable abajo).
- **Delta verificado vs rc.3 (2026-09-02)**: `review capabilities` fue restaurado en v2.5.0 estable (en rc.3 no existía). Envelope `gentle-ai.review-integration.capabilities/v1.5` sobre el contrato `v1` — superficie de compatibilidad; el lifecycle `v2` se opera via `review status --next-transition`. Detector de disponibilidad en este skill usa `status`.
- **RDD estable**: congelar candidato una vez, revisar esos bytes congelados, máximo una corrección, cierre en el último evento causal. Sin FINALIZE, sin receipt compacto, sin delivery gate posterior. Opt-in: nada revisa hasta activarlo.
- **Registro único**: un registro por repo y lineage es dueño de todo el ciclo.
- **Re-entrada exacta**: el review devuelve el comando exacto para volver a entrar; el orquestador corre lo que el proveedor devolvió, nunca reconstruye desde texto.
- **Acknowledge antes de quemar**: la captura final devuelve token; solo esa invocación exacta cierra el lineage. Si el host no recibió la respuesta, el review no desaparece en silencio.
- **SDD Research**: lane opcional de evidencia externa auditable (preguntas, fuentes, afirmaciones mapeadas, contradicciones); si se selecciona, el proposal no avanza hasta evidencia completa + decisiones confirmadas.
- **Cross-runtime**: Claude Code, Codex, OpenCode y Pi comparten el mismo contrato. Funciona fuera de Git con bootstrap local. Suite completa verde en Windows.
- **Temas visuales**: Gentleman y Gentleman-Cute para Claude Code y OpenCode.


