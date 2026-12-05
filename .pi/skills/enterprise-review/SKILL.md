---
name: enterprise-review
version: "3.6.1"
verified: 2026-12-05
description: >-
  Review PR enterprise en rondas adaptativas (R0 pre-flight + R1..RN until-clean):
  Discovery, Hardening, Polish. R1-R3 despachan el toolkit de 6 subagentes personales
  read-only (code-reviewer, silent-failure-hunter, pr-test-analyzer,
  type-design-analyzer, code-simplifier, comment-analyzer) en paralelo y sintetizan
  con dedupe. Al salir limpio, R4-K: el ledger de permanencia y la knowledge factory
  (flags `knowledge-gap` → curador único → jueces ciegos). Puerta de evidencia del
  autor en R0 y refutación de findings ≥ HIGH por `finding-refuter` antes de tocar
  código. Review independiente: NO gestiona la review nativa de gentle-shell (flujo aparte
  del director). Paths críticos → sugerir judgment-day standalone.
  Diff incremental, Semgrep Pro gate en R0, rollback protocol, AUTO-FIX con dry-run +
  ASK checkpoint, métricas objetivas, senior gate verificado por jueces ciegos
  (jd-judge-a/b), narrativa final FIJA por ronda en términos simples. Usar como
  /enterprise-review [PR-number o branch].
trigger: "cuando hagas review de PR enterprise o necesites validacion production-ready"
scope: root
auto_invoke:
  - "review PR enterprise"
  - "validar production-ready"
  - "auditar calidad de codigo"
cross-references:
  - skills/qa-visual
  - skills/ship
  - skills/enterprise-review/references/verification-loop
  - skills/enterprise-review/references/rollback-protocol
  - skills/enterprise-review/references/auto-fix-policy
  - skills/enterprise-review/references/quality-gates
---

# Enterprise Review v3 — Rondas Adaptativas (agnóstico, host-independiente)

Las 4 dimensiones (D1-D4) están definidas en `code-review` — no duplicar aquí.

Variante agnóstica de `enterprise-review`: el toolkit de 6 subagentes (v3.0) reemplaza las lentes nativas en R1-R3; MODERATE y SUBSTANTIAL usan el mismo loop adaptativo. TRIVIAL usa `code-review` inline (4 dim D1-D4). Sin dependencia de plugins ni de la review nativa de gentle-shell (flujo aparte).

## Mandato Enterprise

> CryptoDuels mueve USDC real. Estándares Google/Microsoft/Apple **al día de 2026**: sin parches, root-cause siempre, production-ready después de cada ronda, escalable a 10x, mantenible.

**Si un fix es parche en lugar de solución correcta, revertir y aplicar la correcta** (ver `references/rollback-protocol.md`).

## Tres principios transversales (aplican a TODAS las rondas)

### 1. Filtro senior continuo — no esperar a R3

El filtro senior **NO** es un gate exclusivo de R3. Es una lente activa en R0, R1, R2 y R3. Pregunta operativa en cada ronda, sobre cada archivo del diff y sobre cada archivo tocado por los fixes:

> "¿Un ingeniero senior de Apple/Microsoft/Google validaría esto **HOY (estándar 2026)**?"

Si la respuesta es no en cualquier ronda → finding clasificado por severidad y **resuelto en la ronda actual**, no diferido. R3 mantiene el gate de cierre formal con las 9 preguntas, pero el espíritu se aplica desde R0.

### 2. Anti-aplazamiento

Si en cualquier ronda detectas un bug, error, anti-patrón, validación faltante, error handling silencioso o cualquier defecto de calidad en un archivo tocado por el diff o por los fixes que aplicas durante el review:

- **NO** lo etiquetes "pre-existente" para diferir a otro PR.
- **NO** lo etiquetes "fuera del scope del diff" para ignorar.
- **NO** lo etiquetes "no introducido por este batch" para esquivar.

**Lo resuelves en la ronda actual.** El review no es un filtro de "¿el diff introduce regresiones?", es un gate de "¿el código tocado está al estándar enterprise 2026?". Si tocas un archivo, lo dejas mejor de como lo encontraste — esa es la regla más simple y la que evita que la deuda técnica se acumule con intereses compuestos. CryptoDuels demostró que los errores TS se acumulan (57 en PR #966) cuando nadie los paga al tocarlos.

Cualquier excepción (problema demasiado grande para esta ronda) requiere ASK explícito al director con dos opciones: "¿lo arreglo ahora (~X min) o lo registro en tech-debt?" Si el director acepta tech-debt, queda registrado en Engram con `tech-debt/{módulo}/{slug}` y fecha antes de avanzar.

Esto también aplica a la tabla de severidad: aunque MEDIUM diga "fix en ronda siguiente", si bloquea el flujo del review o se cruza con tests/refactor en curso, **se resuelve YA**.

### 3. Docs oficiales primero, web complementaria, estándares 2026

Al verificar reglas, APIs, patrones o decisiones de diseño durante el review:

1. **Docs oficiales PRIMERO** — siempre que toque librería, framework, SDK, API o CLI (React 19, Next.js 16, Wagmi v2, Viem, Hardhat, Foundry, Tailwind v4, etc.). Se obtiene con `web_search` + `fetch_content` de la URL del vendor, nunca de memoria.
2. **Web SEGUNDA** — solo cuando la doc oficial no aporta o el problema es un bug concreto buscable por mensaje de error (issue tracker upstream, Stack Overflow).
3. **Mejores prácticas 2026** — al sintetizar, priorizar siempre la versión más reciente del estándar. Una skill o blog de 2024 contradicha por la doc oficial actual pierde.

Aplica especialmente al verificar findings: antes de aceptar/rechazar un finding del agente, contrastar contra la doc oficial si toca una API de librería. Marcar en el dashboard con `[DOCS]` cuando una decisión venga reforzada por doc oficial.

## Pre-requisitos

1. **Branch**: `feature/`, `fix/`, `refactor/` o `chore/`. NUNCA `main`.
2. **PR/Target detection**:
    - Sin args → auto-discover PRs abiertos en la rama actual:
      ```bash
      gh pr list --head $BRANCH --base main --state open --json number,title --jq '.[0].number'
      ```
      Si encuentra PR → usar ese como target. Si no → ASK al usuario.
    - `#N` → usar PR específico.
    - `branch` → usar diff de esa branch vs main.
    - **Stacked PRs** (native, 2026-07-30): GitHub soporta ahora PRs apilados con revisión capa-por-capítulo. Si la rama actual tiene PRs hermanos apilados en el mismo path, verificar si el review debe aplicar a una sola capa o al stack completo:
      ```bash
      gh pr list --base main --state open --json number,title,headRefName,autoMergeRequest --jq '.[] | select(.headRefName == env.BRANCH) | .number'
      ```
      Si hay PRs apilados → revisar cada capa individualmente siguiendo el orden del stack (de más antiguo a más nuevo). [fuente: https://github.blog/changelog/2026-07-30-stacked-pull-requests-generally-available/]
3. **Diff base**: `git diff main...HEAD --stat`. Sin diff → PARAR.
4. **Engram context**:
    - `mem_context` (proyecto `cryptoduels`) — sesiones recientes.
    - `mem_search("review/{branch}/{HEAD-SHA-7}/state")` — review previo de **este HEAD exacto**.
    - **Stale check**: tras recuperar memorias, verificar que las rutas de archivo referenciadas existen en el codebase (`Test-Path` o `git ls-files`). Si una memoria referencia archivos que ya no existen → descartarla e imprimir `[ENGRAM] Stale memory discarded: {topic_key}`. Las memorias vectoriales pueden devolver contexto obsoleto; no actuar sobre él.
5. **Topic key con SHA**: clave Engram **siempre incluye SHA corto** (`review/{branch}/{sha7}/...`) — el reuse de branch-name no debe colisionar.

## Carga de skills para resolver (transversal, antes de R0)

Igual que `enforce-skills`: el review no opina con lo que recuerda, resuelve las skills del
diff y las lee completas. Sin esto, cada agente revisa con sus propias reglas.

**Selección** — leer `.atl/skill-registry.md` (índice; si falta, el frontmatter de
`.pi/skills/*/SKILL.md`) y quedarse con:

- **Match por trigger**: el título y el cuerpo del PR nombran el concepto.
- **Match por archivo**: la `scope` de la skill y sus `bashPattern`/`filePattern` cubren
  los archivos del diff. Las skills de librería con versión exacta en `package.json` van
  primero.
- **UI visible** (`*.tsx` con pantalla) → `design-taste-frontend` y
  `apple-experience-design` entran al set.

**Siempre, haya o no match** (se leen completas y actúan como lente en R0-Rx, no como
ronda aparte):

- `.pi/skills/clean-code/SKILL.md` — estándar de código del repo.
- `ponytail` — skill global del arnés (`~/.pi/agent/git/github.com/DietrichGebert/ponytail/skills/ponytail/SKILL.md`):
  ¿esto necesita existir? el cambio más pequeño que resuelve; deleción antes que adición;
  abstracción solo si se paga.

**Quién las lee**: el orquestador para clasificar y aplicar fixes, y **cada agente del
toolkit recibe los paths** en su prompt (`## Skills to load before work`): un revisor sin
las reglas del stack se inventa las suyas. Se pasa el path, nunca un resumen. Path
inexistente → WARN y continuar (fail-forward), nunca inventar contenido.

El set se registra en el dashboard (`Skills: {n} — {ids}`) y en Engram
`review/{branch}/{sha7}/R0/skills`.

## Subagentes del toolkit (v3.0)

Los 6 agentes del equipo viven en `.pi/agents/` (scope del proyecto), son estrictamente read-only; el modelo y el `thinking` de cada uno se declaran en su archivo de `.pi/agents/` (no se fijan aquí), y se instancian vía el mecanismo de subagentes del runtime de Pi. Un séptimo agente, `finding-refuter`, no pertenece a ninguna ronda: se lanza uno por cada finding ≥ HIGH (Paso 1.2b).

**Team composition por ronda:**

| Ronda | Equipo | Agentes |
|-------|--------|---------|
| R1 Discovery | **THOROUGH** (todos en paralelo) | code-reviewer, silent-failure-hunter, pr-test-analyzer, type-design-analyzer, code-simplifier, comment-analyzer |
| R2 Hardening | **STANDARD** (incremental) | code-reviewer, silent-failure-hunter, pr-test-analyzer, code-simplifier |
| R3 Polish | **STANDARD + senior gate (jueces ciegos)** | code-reviewer, silent-failure-hunter, pr-test-analyzer, code-simplifier + las 9 preguntas las VERIFICAN `jd-judge-a` + `jd-judge-b` (véase Paso 3.3) |
| Rx (si aplica) | **STANDARD** | code-reviewer, silent-failure-hunter, pr-test-analyzer, code-simplifier |
| R4-K Knowledge (tras salida limpia) | curador + jueces | knowledge-curator + jd-judge-a/b (ciegos sobre su diff) |

**Reglas de ejecución:**

- **Parallelismo**: R1 lanza los 6 agentes en paralelo (THOROUGH team). R2+ lanza el STANDARD team sobre el diff incremental `git diff {BASELINE_SHA}...HEAD`.
- **No confíes en las claims de los agentes**: findings from agents are ALWAYS verified against the real working tree before acceptance. Agent claims are not evidence — verify with `git grep`, `read`, or `bash`.
- **Dedup by root cause**: tras recopilar los outputs de todos los agentes, deduplicar por root cause (no por título). Si dos agentes reportan el mismo problema, consolidar en un único finding.
- **VERDICT aggregation**: el VERDICT final es la agregación de severidad máxima de todos los findings deduplicados.
- **Output contract**: cada agente produce findings con formato unificado: severity, file:line, quoted evidence, why it matters, fix direction. Final line: `VERDICT: CLEARED` o `VERDICT: FINDINGS — X blocker(s), Y high, Z medium, W low/nit`.
- **Cláusula knowledge-gap**: además del output contract de findings, los agentes del
  toolkit reciben en su prompt la cláusula del §R4.2: pueden añadir ítems
  `knowledge-gap: <qué está roto o falta> — <fuente path:line>` cuando detectan
  conocimiento compartido roto o desactualizado. No corrigen nada; el orquestador los
  acumula en el dashboard de cada ronda y los entrega a R4-K. Un flag sin fuente leíble
  en el repo se descarta.

## Independencia del flujo nativo (gentle-shell)

`enterprise-review` es la primera review, propia del repo: rondas R0-R3 con el toolkit de subagentes read-only. NO invoca, inicia ni gestiona la review nativa de gentle-shell (`gentle_review` y su lifecycle). Ese es un flujo aparte, que el director ejecuta por separado cuando lo pide. Si el runtime ofrece un comando de review nativa durante el pipeline, no se sigue aquí: se anota como paso posterior independiente.

## Clasificación de Complejidad

Antes de iniciar rondas, clasificar el diff mecánicamente. Esto determina qué rondas ejecutar, qué equipo del toolkit usar y si judgment-day aplica.

| Clasificación | Criterio mecánico | Rondas mínimas | Equipo toolkit | Adversarial |
|---|---|---|---|---|
| **TRIVIAL** | Documentación, config, typografías | Ninguna | N/A (inline `code-review`) | No |
| **MODERATE** | ≤3 archivos AND ningún path crítico | R1 + R3 | STANDARD en R3 (R0 sólo si toca `contracts/` o `apps/worker/`) | No (salvo `--adversarial`) |
| **SUBSTANTIAL** | 4+ archivos, O cualquier path crítico tocado | R0 + R1 + R2 + R3 | THOROUGH en R1, STANDARD en R2/R3 | Sugerir judgment-day (paths críticos) — el director decide |

**Paths críticos** — por consecuencia, no por carpeta: `contracts/`, `apps/worker/`,
`**/auth/**`, `**/wallet/**`, `**/operator**`, `packages/shared/src/constants/`
(direcciones y fee caps) y la superficie de entrega y guardas: `.github/workflows/`,
`scripts/hooks/`, `.pi/extensions/`, `turbo.json`, `pnpm-workspace.yaml`.

```bash
FILES_CHANGED=$(git diff main...HEAD --name-only | wc -l)
CRITICAL_PATHS=$(git diff main...HEAD --name-only | grep -E 'contracts/|apps/worker/|auth/|wallet/|operator|packages/shared/src/constants/|\.github/workflows/|scripts/hooks/|\.pi/extensions/|turbo\.json|pnpm-workspace\.yaml' | wc -l)
# MODERATE si FILES_CHANGED <= 3 AND CRITICAL_PATHS == 0
# SUBSTANTIAL en caso contrario
```

La lista es el mínimo, no el techo: un archivo fuera de ella puede ser crítico igual, y
el radio de impacto de codegraph (Gate R0) puede reclasificar de MODERATE a SUBSTANTIAL.

**SUBSTANTIAL exige además**, en F.1: plan de rollback de producción y SLI a vigilar.

**Reclasificación**: si durante R1 se detecta que el scope real es mayor del estimado (más archivos tocados por fixes, dependencias no previstas) → reclasificar a SUBSTANTIAL y ejecutar rondas faltantes (R0 si no se ejecutó, R2, judgment-day si toca paths críticos).

## Fallback: sin subagentes del runtime

Si el mecanismo de subagentes del runtime está indisponible (Pi sin capacidad de subagentes, error de configuración): ejecutar las 4 dimensiones de review inline usando la skill `code-review` (como hasta v2.x). Rondas R0-R3 se ejecutan igual, pero sin paralelismo ni toolkit de agentes.

## Motor de review

El toolkit de subagentes reemplaza el motor de lentes nativas. Las rondas R1-R3 instancian los agentes del toolkit vía el runtime de Pi. Si el runtime no proporciona subagentes, el fallback es `code-review` inline (4D D1-D4) para cualquier complejidad.

## Tablas de soporte (referencias)

- **Fix-First Classification + dry-run + ASK checkpoint**: ver `references/auto-fix-policy.md`.
- **Quality Gates objetivos por capa**: ver `references/quality-gates.md`.
- **Rollback entre rondas**: ver `references/rollback-protocol.md`.

### Severidad enterprise (resumen)

| Severidad | Criterio | Acción |
|-----------|----------|--------|
| **CRITICAL** | Seguridad, fund loss, reentrancy, auth bypass, regresión introducida por ronda anterior | Fix inmediato O rollback |
| **HIGH** | Lógica incorrecta, arquitectura rota, invariante violada | Fix en la ronda actual |
| **MEDIUM** | Code smell, validación no-crítica faltante | Fix en ronda siguiente (principio 2 prevalece: si está en el camino, resolver ya) |
| **LOW** | Estilo, simplificación, mejora menor | Fix en última ronda (Polish) |

## Adaptive round loop

> Las rondas son **plantillas**, no contador fijo. El loop sale cuando se cumple `exit_condition`, con tope duro de 5 rondas.

```
R0 (Pre-flight)  →  R1 (Discovery/THOROUGH)  →  R2 (Hardening/STANDARD)  →  R3 (Polish/STANDARD+senior)
                            ↑                                                           ↓
                            └─── Rx: R4/R5 por ordinal si exit_condition no se cumple (STANDARD team)
                            (la ronda de conocimiento R4-K corre aparte, tras salir limpio: §R4-K)
```

### Exit condition (cualquiera basta)

1. **CLEARED**: 0 HIGH+ después de aplicar fixes y AUTO-FIX-REVIEW + ASK respondidos.
2. **STABLE**: la ronda aplicó **0 fixes** Y el team del toolkit devolvió **0 findings nuevos ≥ MEDIUM**. (Persistir el conteo de findings por ronda en Engram `review/{branch}/{sha7}/Rn/finding-count` y comparar los dos últimos. NO usar "diff incremental vacío" como criterio.)
3. **TOPE DURO**: 5 rondas. Si llega aquí → BLOQUEO + escalación al usuario (síntoma de PR no listo).

### Min rondas obligatorias (según complejidad)

**SUBSTANTIAL** (default si no se clasifica explícitamente):
- R0 + R1(THOROUGH) + R2(STANDARD incremental) + R3(STANDARD + senior gate) son **siempre** ejecutadas.
- Rx (R4/R5 por ordinal) sólo si exit_condition no se cumple.
- + **R4-K** (ronda de conocimiento, ver más abajo) cuando hubo ≥1 finding corregido o ≥1
  flag `knowledge-gap`; no cuenta contra el tope de 5 rondas.

**MODERATE** (≤3 archivos, sin paths críticos):
- R1 + R3 son **siempre** ejecutadas (R1 con STANDARD team o THOROUGH según riesgo).
- R0 sólo si el diff toca `contracts/` o `apps/worker/`.
- R2 sólo si R1 dejó hallazgos MEDIUM o HIGH.
- R4-K sólo si hubo findings corregidos o flags.
- Judgment-day: NO (salvo flag `--adversarial`).

### Rx — Re-enfoque obligatorio

El tope de 5 rondas frena, pero no corrige. Si `exit_condition` no se cumple al terminar
R3, Rx **no empieza con fixes**:

1. Nota de re-enfoque, 10 líneas máximo: qué patrón comparten los hallazgos que siguen
   saliendo, dónde nace (diseño, contrato de tipos, test que falta, requisito mal
   entendido) y qué cambia de estrategia.
2. La nota va al dashboard (`Rx | re-enfoque`) y a Engram `review/{branch}/{sha7}/R{ordinal}/reapproach` (el ordinal real de la ronda: `R4/reapproach`, `R5/reapproach`).
3. Solo después se ejecuta la ronda con la estrategia nueva.

Si el patrón es «requisito mal entendido» o «el PR es demasiado grande», la salida correcta
es parar y escalar al director, no una quinta ronda. Detalle en
`references/verification-loop.md` Sección 3.

---

## R0 — Pre-flight Security + Setup

**Objetivo**: bloquear el pipeline ANTES de cualquier R1 si hay vulnerabilidad o el entorno no está listo.

### Paso 0.0: Evidencia del autor (gate de entrada)

El review no empieza en el diff: empieza comprobando que el autor ya demostró que su
cambio funciona. Sin eso, el revisor se convierte en el primer ejecutor de la app.

Exigir, leído del cuerpo del PR o de la respuesta de quien implementó: **cómo se
ejecuta** (comando exacto o ruta de clics), **qué se observa** (exit code, log, mensaje
en pantalla, fila en DB, mensaje WS) y **qué evidencia queda** (captura, nombre del
test, salida pegada). Criterios de invalidez y caso contrario en
`references/verification-loop.md` Sección 1.

Si falta cualquiera de los tres para el cambio principal → **BLOQUEO** (`R0 | EVIDENCIA
AUSENTE`) y no se abre R1. Nombra qué falta; nunca WARN silencioso, y no lo sustituye el
gate de tests del revisor (Paso 1.5), que prueba otra cosa.

Excepción única: diff TRIVIAL sin ejecución posible (documentación, config, tipografías)
→ registrar `N/A` con la razón. Un cambio de UI sin captura no es TRIVIAL.

### Paso 0.1: Semgrep Pro (gate de entrada)

```bash
if ! command -v semgrep >/dev/null 2>&1; then
  SEMGREP_BIN_DIR="${SEMGREP_BIN_DIR:-$(python -m site --user-scripts 2>/dev/null)}"
  [ -n "$SEMGREP_BIN_DIR" ] && export PATH="$PATH:$SEMGREP_BIN_DIR"
fi
if ! command -v semgrep >/dev/null 2>&1; then
  echo "[R0] SKIP REGISTRADO: semgrep no disponible (instalar con 'pip install semgrep' o definir SEMGREP_BIN_DIR) — anotar en dashboard; nunca silencioso"
else
  export PYTHONUTF8=1
  semgrep scan --pro --config p/security-audit --config p/owasp-top-ten \
    --include "*.ts" --include "*.tsx" --include "*.sol" --include "*.py" \
    --include "*.mjs" --include "*.js" \
    --exclude "node_modules" --exclude ".next" --exclude "dist" \
    --json > /tmp/semgrep-r0.json
fi
```

**Gate mecánico**: cuenta los findings de severidad `ERROR` — `ERRORS=$(jq '[.results[] | select(.extra.severity=="ERROR")] | length' /tmp/semgrep-r0.json)`. Si `ERRORS > 0` → **BLOQUEO** (no continuar a R1). Si el skip fue registrado (tooling ausente) → este gate es N/A con constancia en el dashboard.

### Paso 0.1b: Pwn request + malicious workflow detection (supply-chain)

Gates mecánicos para exfiltración y pwn request pattern en workflows de GitHub Actions. Ver sección original de v2.6.0 (Paso 0.1b) para los comandos exactos — no han cambiado.

### Paso 0.2: Audit dependencias

npm v12 security model (2026-07-08): `allowScripts` default OFF. Verificar scripts aprobados via `npm approve-scripts` y CVEs en `.audit-allowlist.json`. Ver sección original de v2.6.0 (Paso 0.2) para los comandos exactos — no han cambiado.

### Paso 0.2b: Malware de publish-time

npm scanning de malware en publish-time. Ver sección original de v2.6.0 (Paso 0.2b) — no han cambiado.

### Paso 0.3: Slither (contracts — condicional)

Si el diff toca `contracts/**` → ejecutar slither. Ver sección original de v2.6.0 (Paso 0.3) — no ha cambiado.

### Paso 0.3b-0.11: Integraciones GitHub condicionales

Ver sección original de v2.6.0 (Paso 0.3b-0.11) — no han cambiado.

### Paso 0.4: Diff baseline para rondas incrementales

Capturar `git rev-parse HEAD` como `BASELINE_SHA`. Cada ronda posterior corre el toolkit solo sobre `git diff {BASELINE_SHA}...HEAD`.

### Paso 0.5: Self-security-audit (condicional)

Si diff toca `contracts/**`, `apps/worker/src/**/auth/**`, `apps/web/src/wallet/**` o `**/operator**` → cargar skill `self-security-audit` para integrar en R2.

### Paso 0.6: Graph risk preview (codegraph)

Evaluar el impacto estructural del diff con codegraph (la herramienta nativa del repositorio, no un MCP):

```bash
codegraph affected <files...>   # tests afectados por los archivos tocados
codegraph impact <symbol>       # radio de impacto de un simbolo
codegraph callers <symbol>      # demostrar acoplamiento inesperado (sin callers desde capas externas)
```

No existe un "risk score" numérico con la herramienta actual de grafo. La guia es la combinacion:
diff review + affected test set + impact radius + visual inspection del grafo.

### Gate R0

Si CRITICAL/HIGH sin resolver tras Paso 0.1-0.3 → **NO avanzar a R1**. Escalar al usuario.

**Reclasificación por grafo**: si el radio de impacto (codegraph impact) o los tests afectados (codegraph affected) indican alta criticidad, reclasificar SUBSTANTIAL aunque el conteo de archivos diga MODERATE. Registrar en `review/{branch}/{sha7}/R0/graph-risk`.

---

## R1 — Discovery (THOROUGH team)

**Objetivo**: identificar todos los hallazgos en el diff. Cast wide net.

### Paso 1.0: Graph context enrichment

Enriquecer contexto con el grafo estructural via codegraph (mismo bloque que R0 Paso 0.6).

### Paso 1.1: Lanzar THOROUGH team (todos en paralelo)

Lanzar los 6 agentes del toolkit en paralelo vía el mecanismo de subagentes del runtime:

- **code-reviewer**: arquitectura, patrones, calidad, security, performance
- **silent-failure-hunter**: errores silenciosos, validaciones faltantes, race conditions
- **pr-test-analyzer**: cobertura de tests, calidad, CI status
- **type-design-analyzer**: type safety, API surface, interfaces, breaking changes
- **code-simplifier**: complejidad innecesaria, legibilidad, redundancia
- **comment-analyzer**: comments de PR existentes, threads no resueltos, consenso

Cada agente opera sobre el diff completo (`git diff main...HEAD`) y produce findings con el output contract definido en su archivo.

**Recopilación**: tras recibir los outputs de los 6 agentes, deduplicar por root cause, consolidar severidades máximas, y generar el dashboard de R1.

### Paso 1.1b: LSP diagnostics sobre diff

Type-check sobre archivos `.ts`/`.tsx`/`.sol` del diff. Errores de tipo son findings MEDIUM mínimo. Ver sección original de v2.6.0 (Paso 1.1b) — no ha cambiado.

### Paso 1.1c: grep_app (validar patrones idiomáticos)

Ver sección original de v2.6.0 (Paso 1.1c) — no ha cambiado.

### Paso 1.1d: DRY gate (jscpd)

Gate mecánico de duplicación **candidate-caused**: `pnpm test:dry:gate` corre jscpd
con `--baseline-from-ref origin/main --fail-on-new-clones` — sólo señala clonación
**nueva introducida por este PR**; la deuda pre-existente no bloquea (ver
`.jscpd.json` para thresholds e ignores).

```bash
pnpm test:dry:gate
```

- **Clones nuevos detectados** → findings en el dashboard con severidad:
  - **MEDIUM** por defecto (clone detectado por encima del threshold de `.jscpd.json`).
  - **HIGH** si el clon cruza paths críticos (`contracts/`, `apps/worker/`,
    `**/auth/**`, `**/wallet/**`, `**/operator**`) o supera ~50 líneas clonadas.
- **Indisponible** (jscpd ausente o sin `origin/main`) → skip registrado en el
dashboard, nunca silencioso (mismo patrón que Semgrep en R0).
- La resolución correcta de un clon nuevo es extraer el módulo compartido (root
cause), no ajustar el threshold ni añadir ignores.

### Paso 1.2: Domain model check

Aplicar la lente `clean-code` ya cargada en «Carga de skills para resolver» y el domain model check. Ver sección original de v2.6.0 (Paso 1.2) — no han cambiado.

### Paso 1.2b: Refutación de findings ≥ HIGH

Los agentes del toolkit **encuentran**; no validan. Antes de clasificar y tocar nada, cada
finding ≥ HIGH pasa por `finding-refuter`: un subagente read-only con contexto fresco que
recibe **solo** la evidencia citada (un finding, sin diff, sin el resto de hallazgos) y
devuelve `CONFIRMED`, `REFUTED` o `UNKNOWN`.

- **Default REFUTED**: sin cita reproducible que se sostenga en el archivo, el hallazgo no
  entra al dashboard. Un refuter que confirma todo no ha refutado nada.
- `REFUTED` → se descarta y se registra el motivo (auditoría de falsos positivos).
- `UNKNOWN` → se trata como HIGH sin resolver, nunca como descartado.
- Se refutan también los hallazgos de R2-Rx: el sesgo del orquestador no cambia por ronda.

Se lanzan en paralelo; cuestan menos que una ronda de fixes sobre un falso positivo.
Protocolo completo en `references/verification-loop.md` Sección 2. El dashboard registra el
recuento (`refuter: N confirmed / M refuted / K unknown`).

### Paso 1.3: Clasificar hallazgos + filtro senior ligero

Aplicar tabla de severidad + AUTO-FIX-SAFE/REVIEW/ASK. Lente senior R1: pasar las 9 preguntas del Senior Gate en modo rápido sobre cada archivo del diff.

### Paso 1.4: Aplicar AUTO-FIX-SAFE (sin checkpoint)

Sólo categoría AUTO-FIX-SAFE de la policy. Ver sección original de v2.6.0 (Paso 1.4) — no ha cambiado.

### Paso 1.5: Gate R1 con retry policy

Tests obligatorios: `cd contracts && npx hardhat test` · `cd apps/worker && pnpm vitest run --pool=forks --coverage` · `cd apps/web && pnpm vitest run --coverage && pnpm type-check`. Quality gates: `references/quality-gates.md`.

### Paso 1.6: Aplicar AUTO-FIX-REVIEW + auto-resolver ASK-MEDIUM/LOW

Modo autónomo por defecto. Ver sección original de v2.6.0 (Paso 1.6) — no ha cambiado.

### Paso 1.7: Commit + transición

```
fix(review): resolve N r1 findings

- {N} CRITICAL fixed
- {N} HIGH fixed
- {N} AUTO-FIX-SAFE applied
- {N} ASK items resolved
```

Guardar en Engram con `topic_key: review/{branch}/{HEAD-SHA-7}/R1`.

---

## R2 — Hardening (STANDARD team)

**Objetivo**: verificar root-cause de R1, resolver MEDIUM, detectar nuevos hallazgos.

### Paso 2.1: Lanzar STANDARD team (incremental)

Lanzar los 4 agentes del STANDARD team en paralelo sobre el diff incremental `git diff {BASELINE_SHA}...HEAD`:

- code-reviewer
- silent-failure-hunter
- pr-test-analyzer
- code-simplifier

(No se incluye `comment-analyzer` en R2 — las discussion threads ya se procesaron en R1.)

### Paso 2.1b: Graph coupling check

Detectar acoplamientos inesperados y hubs en código tocado con `codegraph callers <symbol>` para verificar que ningun simbolo del dominio recibe callers desde capas externas.

### Paso 2.1c: Clones semánticos (advisory, opcional)

Escaneo asesor sobre worker y shared — **no es gate**: `pnpm check:semantic`
(jscpd semántico sobre `apps/worker` + `packages/shared`). El modo semántico
produce falsos positivos; sus resultados entran como findings LOW/MEDIUM
informativos y nunca bloquean la ronda.

### Paso 2.2: Verificar root-cause de fixes R1

Verificar que cada fix de R1 resolvió la raíz y no el síntoma. Rollback selectivo si aplica. Ver sección original de v2.6.0 (Paso 2.2) — no ha cambiado.

### Paso 2.3: Aplicar fixes MEDIUM + nuevos + lente senior

Lente senior R2: re-pasar las 9 preguntas del Senior Gate sobre archivos modificados por R1 y archivos del diff no tocados. Ver sección original de v2.6.0 (Paso 2.3) — no ha cambiado.

### Paso 2.4: Gate R2

Quality gates R2: coverage cumple threshold por capa + complejidad ≤ 15. Ver `references/quality-gates.md`.

### Paso 2.5: Commit + transición

```
fix(review): resolve N r2 findings
```

Guardar en `review/{branch}/{HEAD-SHA-7}/R2`.

---

## R3 — Polish + Senior Gate

**Objetivo**: calidad final + filtro senior + anotar anti-patrones.

### Paso 3.1: Review focalizado + simplificación

Lanzar el STANDARD team con foco en simplificación y polish.

### Paso 3.1a: Graph quality check (Polish)

Métricas objetivas de calidad. Verificar que no se han introducido hubs o acoplamientos circulares con codegraph.

### Paso 3.1b: LSP find_references

Detectar call sites huérfanos tras renombrados. Ver sección original de v2.6.0 (Paso 3.1b) — no ha cambiado.

### Paso 3.2: Aplicar fixes LOW + simplificaciones

Modo autónomo: aplicar con sanity check, registrar en Engram + dashboard final.

### Paso 3.3: Senior gate (cierre formal)

Las 9 preguntas del Senior Gate sobre CADA archivo del diff. **Quien responde no es el
orquestador**: se pasan el diff (o su stat con los puntos de decisión) a `jd-judge-a` y
`jd-judge-b` — los mismos jueces ciegos del protocolo judgment-day, contexto fresco, sin los
hallazgos previos para no heredar sesgo — y cada uno emite un veredicto por pregunta
(PASS/FINDINGS con file:line). El orquestador sintetiza: divergencia A≠B en la misma
pregunta → la pregunta se resuelve con evidencia antes de cerrar la ronda; cualquier `no`
 confluye en la pregunta adicional.

Pregunta adicional obligatoria (la única que puede invalidar una ronda limpia) — la responden
 los mismos jueces, y un `no` de cualquiera de los dos cuenta:

> **¿El enfoque es el correcto?** Si mañana aparece otro defecto de la misma familia, ¿el
> diseño lo impide o vuelve a pasar?

Un `no` no se arregla con más fixes: dispara el re-enfoque de Rx o la escalada al director.

### Paso 3.4: Anotar anti-patrones (max 3)

**La fuente es `docs/escaped-defects.md`, no la intuición de la ronda.** Leer el registro
antes de proponer nada. Cada anti-patrón cita su fuente: **una entrada del registro**, o un
finding que se repitió en 2+ rondas de este review. Lo que no tenga fuente no se escribe.

**Un escape repetido dos veces deja de ser anti-patrón y pasa a gate mecánico** (test,
hook o pregunta obligatoria del senior gate): la prosa no se recuerda, un gate sí. Si el
registro está vacío, no se inventan anti-patrones: se reporta `escaped-defects: 0`.

Editar la skill correspondiente añadiendo el anti-patrón. Ver sección original de v2.6.0
(Paso 3.4) para el formato — no ha cambiado.

#### Cada corrección es permanente

Todo finding aplicado —no solo el escape repetido— responde antes de cerrar la ronda: *¿cómo
impido que un agente lo repita sin que nadie lo cace a mano?* Cuatro preguntas en orden —
rediseñar para que sea imposible, linter o tipo, verificación ejecutable, y solo al final una
regla escrita — y cinco salidas, ninguna predeterminada: [`references/permanencia.md`](references/permanencia.md).
La salida entra en este mismo PR; si el rediseño es caro se dice su precio y se decide, no se
sustituye por prosa.

### Paso 3.5: Quality gates R3

Mutation score + type coverage 99%+ + bundle size dentro de threshold. Ver sección original de v2.6.0 (Paso 3.5) — no ha cambiado.

### Paso 3.6: Commit + Engram

```
fix(review): resolve N r3 findings
```

Guardar en `review/{branch}/{HEAD-SHA-7}/R3`.

---

## Judgment-Day (paths críticos)

**Obligatorio** cuando diff toca `contracts/**`, `**/auth/**`, `**/wallet/**`, `**/operator**`. Flag `--adversarial` para forzar en otros paths.

**Sugerir judgment-day standalone** para paths críticos — el director decide si ejecutar. No auto-ejecutar.

Motor: `jd-judge-a` + `jd-judge-b` (dos jueces ciegos, fresh context) + `jd-fix-agent`. Ver skill `judgment-day` para protocolo completo.

---

## R4-K — Permanencia + Knowledge Factory

**Cuándo corre**: una sola vez, después de que el loop adaptativo salga limpio (CLEARED o
STABLE) y de que su precondición de adversarialidad se cumpla: judgment-day `APPROVED`
**o** judgment-day no aplicable a este diff (MODERATE sin `--adversarial`, sin paths
críticos). Si el review escaló o el diff era adversarial y judgment-day quedó
`ESCALATED`, R4-K **no corre**: los hallazgos abiertos no tienen permanencia decidida. No
cuenta contra el tope de 5 rondas. **Excepción ejecutable explícita**: R4.2 **sí
auto-lanza** `jd-judge-a`/`jd-judge-b` sobre el diff del curador aunque el resto del
pipeline no auto-ejecute judgment-day — el curador es el único que escribe conocimiento
compartido y ese diff necesita un gate que no dependa del orquestador. Detalle del
circuito en
[`references/knowledge-factory.md`](references/knowledge-factory.md).

**Objetivo**: que lo aprendido en este review no muera en el dashboard. Lo arreglado deja un
mecanismo que impide repetirlo (R4.1) y lo que los agentes vieron roto en skills/docs se
convierte en conocimiento compartido (R4.2).

### R4.1 — Ledger de permanencia

Fuente: el dashboard consolidado (todas las rondas, tras refutación) + los commits de fix.
Una fila por finding confirmado y corregido:

```
| # | Error (qué fallaba) | Severidad | Fix aplicado (ronda) | Salida permanente | Dónde queda | Verificado |
```

La **salida permanente** responde: ¿cómo impido que este error vuelva sin que nadie lo cace a
mano? La escalera canónica es [`references/permanencia.md`](references/permanencia.md) (4
preguntas, 5 salidas: rediseño → lint/tipo → verificación ejecutable → regla escrita →
revisión humana); esta tabla solo la especializa con el significado de este repo, respetando
su orden — un hook es una forma de verificación ejecutable, no una salida aparte:

| Salida | En CryptoDuels significa |
|---|---|
| **Rediseño** | tipos, schema zod o state machine que hacen imposible el estado inválido; `scripts/check-layer-imports.mjs`; React Compiler prohibiendo memo manual |
| **Lint / tipo** | regla de Biome en `error` (`biome.json`) o entrada en `references/rules.yaml` del área; nunca un warn suelto |
| **Verificación ejecutable** | `scripts/check-*.mjs` con su propio test · property tests (`*.property.test.ts`) · invariantes de Foundry · el script dentro de `pnpm ci:local` · un hook en `scripts/hooks/` cuando hay que atraparlo antes del commit/push |
| **Regla escrita** | ADR en `docs/adr/` (con su sección PER, verificada por `scripts/check-adr-per.mjs`) + la skill del área; `docs/escaped-defects.md` si escapó a producción. Sale legítima según `permanencia.md`, no deuda |
| **Revisión humana** | la pregunta obligatoria del senior gate en R3 · judgment-day · el ASK al director cuando la decisión es de producto |

**"Verificado" no es decorativo.** La fila solo se cierra cuando se escribió la violación
real y se observó al gate marcarla: `pnpm lint` fallando por la regla nueva, `pnpm ci:local`
rojo por el check nuevo, el hook rechazando el commit de prueba. Un gate que nunca se ha visto
fallar no cuenta; sin esa evidencia la celda dice `no verificado` y el finding no se cierra.

Si el error fue puntual, sin clase reutilizable: `salida permanente: N/A — error puntual, sin
patrón reproducible`. Guardar el ledger en el dashboard final y en Engram
`review/{branch}/{sha7}/R4-K/ledger`.

### R4.2 — Knowledge Factory

Los 6 agentes del toolkit son read-only. No emiten flags por contrato propio: **reciben la
cláusula en su prompt** (ver «Reglas de ejecución» → cláusula knowledge-gap). Cuando
detectan conocimiento compartido roto o
faltante —una skill que contradice el código, un doc/ADR desactualizado, una regla de
`rules.yaml` muerta o demasiado estrecha, un procedimiento que habría atrapado el finding y no
existe— añaden a su output un ítem con flag:

```
knowledge-gap: <qué está roto o falta> — <fuente path:line>
```

No lo corrigen: el orquestador los acumula en el dashboard de cada ronda y los entrega en R4.2.
Un flag sin fuente citada (y leíble en el repo) se descarta.

**Curador**: un único subagente `knowledge-curator` (`.pi/agents/knowledge-curator.md`) es el
único escritor de los flags `knowledge-gap` del review. No es el único escritor de
conocimiento compartido — otras superficies existen y son legítimas: el Paso 3.4 de esta
skill edita la anti-patrón de un escape repetido, y `skill-updater` refresca skills desde
sus fuentes. La salida mecánica del ledger (regla de Biome, `scripts/check-*.mjs`, hook)
no la materializa el curador (sin shell, y porque podría debilitar los gates que lo juzgan):
escribe la propuesta y la registra en el ledger bajo «Dónde queda», y la ejecuta el
**orquestador o el director**, que tienen `bash` y pegan la salida real en el ledger. Nunca
toca código de producto.

**Jueces ciegos**: el diff del curador pasa por `jd-judge-a` + `jd-judge-b` con el protocolo de
`judgment-day` (ven solo el diff y el repo, nunca las motivaciones del review). Los jueces
emiten `VERDICT: CLEARED | FINDINGS` en cada pase y el gate terminal es
`JUDGMENT: APPROVED | ESCALATED`. Mapeo:

- Ambos jueces sin findings (`CLEARED`) → `APPROVED` → el conocimiento actualizado se
  commitea.
- Algún judge con `FINDINGS` → confirmar cada finding contra fuente primaria (los jueces
  también se equivocan) y devolver al curador una ronda de corrección acotada, **máx 2
  re-judgments**. Si persiste → `ESCALATED` y el flag queda `open — curador no convergió`
  en el dashboard para el siguiente review: el conflicto se
  registra, nunca se resuelve por insistencia.
- **El orquestador nunca hace de curador**: si el subagente no se instancia tras 1 reintento,
  el dashboard marca `curator unavailable` y se para; los flags quedan pendientes.

**Commit y memoria**: un commit único `docs(knowledge): curator sync — R4-K` con el ledger y los
cambios del curador; Engram `review/{branch}/{sha7}/R4-K/curator` con flags recibidos, cambios
aplicados y veredictos. Fronteras y detalle del circuito:
[`references/knowledge-factory.md`](references/knowledge-factory.md).

---

## Resumen Final + Dashboard

Tras la última ronda (R3 mínimo, R5 máximo), generar resumen + dashboard + narrativa.

```
+====================================================================+
| REVIEW DASHBOARD — R{N}                                             |
| Round | Timestamp | SHA | Status | Gates                           |
| R0    | {ISO}     | {s} | {S}   | sec OK                          |
| R1    | {ISO}     | {s} | {S}   | THOROUGH (6 agents) + refuter    |
| R2    | {ISO}     | {s} | {S}   | STANDARD (4 agents)             |
| R3    | {ISO}     | {s} | {S}   | STANDARD + senior gate          |
| R4-K   | {ISO}     | {s} | {S}   | ledger flags curator jueces      |
| ...                                                                   |
| VERDICT: {CLEARED|ESCALATED} — {summary}                            |
| Motor: toolkit (v3.0) / code-review inline                        |
| Skills: {n} — {ids}                                               |
+====================================================================+
```

Detalle de la fila R4-K (no cabe en el borde del bloque):
`ledger={N} filas, {V} verificadas · flags={M} · curator={aplicados}/{recibidos} · judges: a={APPROVED|FINDINGS} b={APPROVED|FINDINGS}` (jueces: `VERDICT: CLEARED | FINDINGS` por pase; gate terminal: `JUDGMENT: APPROVED | ESCALATED`).
Si R4-K no corrió, la fila dice `R4-K | {ISO} | {s} | N/A | {motivo}`.

Persistir en `review/{branch}/{HEAD-SHA-7}/state`.

## Narrativa final (OUTPUT FIJO)

Al terminar todo el trabajo, la narrativa en términos simples es **obligatoria y fija**. No
es un extra: si falta, el review no está cerrado. Formato: **una entrada por ronda
ejecutada, en orden (R0, R1, R2, …, R4-K)**, cada una contando en lenguaje llano qué
encontraron los agentes en esa ronda y cómo se arregló — antes vs. después, con el impacto
concreto para CryptoDuels:

> R1: Los agentes encontraron que un botón que debía estar centrado se salía de la pantalla
> porque el contenedor tenía un ancho fijo que no contemplaba pantallas pequeñas; lo arreglé
> haciendo el ancho relativo [fichero] y lo verifiqué con el test X.
>
> R2: Había un bug en el selector de wallets que permitía que un atacante… y lo arreglé
> mirando las skills de seguridad que tenemos (cita skills: blockchain-game-security,
> siwe-authentication) y la propia documentación oficial de… [URL].

Reglas de la narrativa (sintetizadas de [`references/narrative-example.md`](references/narrative-example.md)):

1. **Por ronda, en orden cronológico** — cada ronda empieza con `R{n}:` y va seguida de lo
   suyo. Nada de la ronda A se cuenta dentro de la ronda B.
2. **Qué encontraron los agentes** — «los agentes encontraron que…» con el síntoma visible.
3. **Antes vs. después** — qué pasaba antes y cómo queda ahora, con escenario concreto.
4. **Cómo se arregló y con qué fuentes** — la skill del área consultada (nombre exacto), la
   doc oficial (URL), el test que lo pinnea. «Lo arreglé mirando las skills de X y la doc
   oficial de Y».
5. **Lenguaje simple** — todo término técnico se explica entre paréntesis la primera vez
   (Semgrep = escáner estático de seguridad, oklch = modelo de color moderno, etc.).
6. **El director puede recontarla** — si la lee y no puede explicársela a otro humano en
   dos frases, no cumple: se reescribe más simple.

La narrativa es un relato, no un listado técnico. El dashboard (tabla de arriba) suma
números; la narrativa cuenta la historia; cumplen los dos, y la narrativa va SIEMPRE detrás
del dashboard y antes de la Fase Final. Ver ejemplo completo en
[`references/narrative-example.md`](references/narrative-example.md).

## Fase Final: Sprint Journal + Interactive Decision

### F.0: Sprint Journal

Generar con skill `sprint-journal`: decisiones, hallazgos por severidad, scope drift, security grade, métricas. Guardar en `sprint/{branch}/{HEAD-SHA-7}`.

**Tres números obligatorios** en el journal:

```
review-metrics: rounds={N} findings={B}/{H}/{M}/{L} escapes={N}
```

`findings` cuenta tras la refutación; `escapes` se corrige al registrar el escape en
`docs/escaped-defects.md`. Sin estos números no se sabe si el pipeline sirve. Detalle en
`references/verification-loop.md` Sección 4.

### F.1: Verificación post-review

Antes de ship: verificar quality gates y diff final en verde (tests, type-check, lint). Ver sección original de v2.6.0 (Paso F.1) — no ha cambiado.

Si la clasificación es SUBSTANTIAL o el diff toca paths críticos, exigir además:

- **Plan de rollback de producción**: comando o upgrade exacto, estado a verificar tras
  revertir y quién aprueba. No confundir con `references/rollback-protocol.md`, que
  revierte **entre rondas** de review.
- **SLI a vigilar post-merge**: métrica, umbral y ventana.

Falta uno de los dos → no se propone ship: se reporta como bloqueo.

### F.2: Decisión interactiva post-review

**OBLIGATORIO** — usar `question` tool. Mostrar dashboard + `git diff --stat` + narrativa.

| Opción | Acción |
|--------|--------|
| **Ship (crear PR)** | `/ship` — push + PR + post-merge verification |
| **Ship (dry-run)** | `/ship --dry-run` |
| **Re-review** | Volver a R1 con diff incremental |
| **Aplicar fixes pendientes** | Resolver items ASK/WARNING restantes |
| **Detener** | Cerrar review; reanudar con `/enterprise-review` |

**Soft Gate**: confirmación humana obligatoria para ship (salvo `--auto-ship` registrado en Engram con justificación).

## Reglas duras

- **Adaptive loop**: salir por `exit_condition`, no por número de rondas. Máx 5 rondas (tope duro, escalación si alcanza).
- **Sin evidencia del autor no hay R1** (Paso 0.0): el gate de tests del revisor no la sustituye.
- **Skills resueltas antes de R0**: `clean-code` y `ponytail` siempre; las del diff por trigger o archivo, con sus paths pasados a cada agente.
- **Riesgo por consecuencia**: la lista de paths críticos es el mínimo; manda el radio de impacto.
- **Un commit por ronda** (audit trail). **Root cause siempre**: parche → rollback. **Max 2 intentos** de fix por finding → 3º intento = revert al estado GREEN + ASK-HIGH.
- **Rx empieza con re-enfoque**, no con fixes; si el enfoque está mal, se escala.
- **Escape repetido dos veces → gate mecánico**, no otra nota en prosa.
- **Modo autónomo por defecto**: solo ASK-CRITICAL/HIGH bloquean. Flag `--interactive` → modo legacy (bloqueo en cada categoría).
- **Topic key con SHA** `review/{branch}/{sha7}/...`.
- **Stacked PRs**: revisar cada capa de más antiguo a más nuevo.
- **R4-K corre una vez**, tras salida limpia y la precondición adversarial (judgment-day `APPROVED` o no aplicable al diff), y no cuenta contra el tope de rondas.
- **Un gate nuevo sólo existe si se le vio fallar**: el "Verificado" del ledger lo exige.
- **El orquestador nunca hace de curador**: sin `knowledge-curator`, los flags quedan pendientes.