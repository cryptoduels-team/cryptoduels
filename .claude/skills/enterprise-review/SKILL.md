---
name: enterprise-review
description: >-
  Review PR enterprise en 3 rondas automaticas: Discovery, Hardening, Polish.
  Usa /pr-review-toolkit:review-pr como motor de analisis en cada ronda,
  Semgrep Pro (security-audit + OWASP Top 10) en R2 Hardening,
  /simplify en R3 Polish, aplica enforce-skills para cargar conocimiento
  relevante, cross-ref contra specs si existen, y anota anti-patrones
  confirmados en skills.
  Mandato enterprise: Google/Microsoft/Apple — sin parches, production-ready.
  Usar como /enterprise-review [PR-number o branch].
trigger: "cuando hagas review de PR enterprise o necesites validacion production-ready"
scope: root
auto_invoke:
  - "review PR enterprise"
  - "validar production-ready"
  - "auditar calidad de codigo"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, WebFetch, WebSearch
cross-references:
  - skills/qa-visual
  - skills/ship
---

# Enterprise Review — 3 Rondas Automaticas

## Fix-First Classification

Before reporting findings in any round, classify each one:

| AUTO-FIX (apply silently) | ASK (requires human judgment) |
|---------------------------|-------------------------------|
| Dead code, unused vars/imports | Security: auth, XSS, reentrancy, fund loss |
| Stale/misleading comments | Race conditions, concurrency |
| Magic numbers → named constants | Architecture/design decisions |
| Missing explicit return types | Large changes (>20 lines) |
| Barrel imports → direct imports | Remove functionality |
| `h-screen` → `min-h-[100dvh]` | Change public API |
| Lucide → Phosphor icons | Business logic changes |
| Sonner → Sileo refs | Enum completeness (state machines) |
| `console.log` residual | |
| N+1 queries obvios | |

**Protocol**: AUTO-FIX items are applied silently during each round. ASK items are collected and reported to the user between rounds. Reference this table in steps that involve finding/fixing issues.

## Mandato Enterprise

> **CryptoDuels es un proyecto serio, no un proyecto local para cuatro gatos o de clase. Exijo soluciones Enterprise-grade (escalables, seguras y mantenibles) al nivel de estándares de Google, Microsoft y Apple. Descarta cualquier parche, solución temporal o código de baja calidad. Queremos siempre Production-ready.**

Este review aplica estandares de ingenieria de Google, Microsoft y Apple:

- **Sin parches**: cada fix resuelve root cause, no sintomas
- **Production-ready**: el codigo debe ser deployable despues de cada ronda
- **Escalable**: las soluciones deben funcionar a 10x escala actual
- **Seguro**: OWASP Top 10, RBAC verificado, sin IDOR, sin secrets expuestos
- **Mantenible**: max 400 lineas, nombres descriptivos, capas claras

> Si un hallazgo requiere "parche rapido" vs "solucion correcta", siempre elegir la solucion correcta.

## Pre-requisitos

Antes de empezar el review:

1. **Branch**: debe ser una rama `feature/`, `fix/`, `refactor/` o `chore/` (NUNCA `main`)
2. **Diff base**: obtener el diff contra `main` para entender el scope del PR

```
git diff main...HEAD --stat
git diff main...HEAD
```

Si no hay diff (branch = main), PARAR y pedir al usuario que cree una rama.

3. **Enforce-skills**: antes de R1, ejecutar enforce-skills inline sobre los archivos del diff.
   Esto carga las reglas relevantes de las skills del proyecto Y verifica que los cambios
   tienen SDD artifacts asociados (si es código nuevo, no fixes).

4. **SDD cross-reference**: si el diff corresponde a un cambio con SDD artifacts en engram,
   verificar que la implementación cumple con las specs. Incluir en R1 Discovery:
   - ¿Los archivos creados coinciden con el file tree del design?
   - ¿Las interfaces implementadas coinciden con las specs?
   - ¿Se completaron todos los tasks del breakdown?

5. **Engram context**: cargar contexto previo antes de empezar
   - `mem_context(project: "cryptoduels")` — sesiones recientes
   - `mem_search(query: "review/{branch-name}")` → si ya existe un review para este branch, mostrar dashboard y preguntar si re-review
   - `mem_search(query: "sdd/{change-name}")` → artifacts SDD para cross-reference

## Ronda 1 — Discovery

**Objetivo**: encontrar todos los problemas. Cast wide net.

### Paso 1.1: Analisis con pr-review-toolkit

Invocar `/pr-review-toolkit:review-pr` que lanza agentes especializados:
- code-reviewer (bugs, logica, seguridad)
- code-simplifier (claridad, mantenibilidad)
- silent-failure-hunter (errores silenciosos)
- type-design-analyzer (tipos, interfaces)

Esperar el reporte consolidado.

### Paso 1.2: Enforce-skills + SDD cross-reference

1. Parsear archivos del diff
2. Match contra el indice de CLAUDE.md (misma logica que enforce-skills Paso 2)
3. Leer skills Core
4. Compilar reglas aplicables al diff

### Conflict precedent check

Si el diff toca codigo donde 2+ skills tienen jurisdiccion (ej: security + clean-code
en un error handler), consultar `.claude/conflict-precedents.md` antes de clasificar
el hallazgo. Aplicar la resolucion pre-definida, no la opinion del reviewer.
5. **SDD check**: buscar artifacts en engram (`sdd/{change-name}/spec`, `design`, `tasks`)
   - Si existen, cross-reference: ¿la implementación cumple las specs?
   - Reportar discrepancias como findings MEDIUM o HIGH según severidad

**No invocar `/enforce-skills` como skill separada** — ejecutar su logica inline.

### Security audit check (condicional)

Si el diff toca capas críticas, cargar `self-security-audit` para R2 Hardening:

| Patrón de archivo | Acción |
|-------------------|--------|
| `contracts/**` | Cargar skill — ejecutar Fase 2 (static analysis checklist) en R2 |
| `apps/worker/src/**/auth/**` | Cargar skill — revisar vectores de auth/session |
| `apps/web/src/wallet/**` | Cargar skill — revisar vectores de flujo de fondos |
| `**/operator**` | Cargar skill — revisar vectores de operator wallet |

Si el diff NO toca estas capas → no cargar (evitar ruido en cambios de UI/docs).

Cuando se carga, integrar en R2 Hardening:
- Ejecutar los comandos de static analysis del playbook contra los archivos del diff
- Cross-reference findings contra los 12 vectores de ataque del skill
- Incluir security grade en el sprint journal (Paso F.0)

### Paso 1.3: Clasificar hallazgos enterprise

| Severidad | Criterio | Accion |
|-----------|----------|--------|
| **CRITICAL** | Seguridad, fund loss, reentrancy, auth bypass | Fix inmediato |
| **HIGH** | Logica incorrecta, violacion arquitectura, invariante rota | Fix en esta ronda |
| **MEDIUM** | Code smell, naming, falta de validacion no-critica | Fix en R2 |
| **LOW** | Estilo, simplificacion, mejora menor | Fix en R3 |

> Apply Fix-First Classification: AUTO-FIX items silently, report ASK items.

### Paso 1.4: Aplicar fixes CRITICAL + HIGH

Para cada fix:
1. Leer el archivo completo antes de editar (Read tool)
2. Aplicar la solucion correcta (root cause, no parche)
3. Verificar que el fix no rompe otros archivos

### Paso 1.5: Gate R1

```bash
# Contratos
cd contracts && npx hardhat test

# Frontend (si aplica)
cd apps/web && npm run build

# Backend (si aplica)
cd apps/worker && npm run build
```

- Si pasa: continuar al paso 1.6
- Si falla: corregir errores antes de continuar

### Paso 1.6: Commit + Resumen R1

Commit con mensaje `fix(review): R1 discovery — N fixes (C:X H:Y)`

Continuar directamente a R2 (sin pedir confirmacion).

---

## Ronda 2 — Hardening

**Objetivo**: verificar que los fixes de R1 son root-cause, resolver MEDIUM.

### Paso 2.1: Re-scan con pr-review-toolkit

Invocar `/pr-review-toolkit:review-pr` de nuevo sobre el diff actualizado.

### Paso 2.2: Semgrep Security Scan

Ejecutar Semgrep sobre los archivos del diff para detectar vulnerabilidades que el analisis estatico de pr-review-toolkit no cubre (injection, OWASP, crypto misuse, etc.):

```bash
export PATH="$PATH:/c/Users/chris/AppData/Roaming/Python/Python314/Scripts" && export PYTHONUTF8=1 && semgrep scan --pro --config p/security-audit --config p/owasp-top-ten --include "*.ts" --include "*.tsx" --include "*.sol" --include "*.py" --include "*.mjs" --include "*.js" --exclude "node_modules" --exclude ".next" --exclude "dist" --text
```

**Clasificacion de hallazgos Semgrep**:

| Severidad Semgrep | Severidad Enterprise Review | Accion |
|--------------------|----------------------------|--------|
| **ERROR** | **CRITICAL** | Fix inmediato antes de continuar |
| **WARNING** | **HIGH** | Fix en esta ronda (R2) |
| **INFO** | **MEDIUM** | Fix en esta ronda (R2) o R3 si es menor |

**Si Semgrep reporta hallazgos**:
1. Clasificar cada hallazgo segun la tabla anterior
2. Para CRITICAL y HIGH: corregir usando enforce-skills (SDD) — leer archivo, aplicar fix root-cause, verificar
3. Para MEDIUM: incluir en el lote de fixes de Paso 2.4
4. Re-ejecutar Semgrep despues de los fixes para confirmar que los hallazgos se resolvieron
5. Si quedan hallazgos CRITICAL sin resolver, **NO avanzar a R3** — el gate bloquea

**Si Semgrep no reporta hallazgos**: continuar al siguiente paso normalmente.

### Paso 2.3: Verificar root-cause de fixes R1

Para cada fix de R1, verificar:
- El fix resuelve el problema raiz, no solo el sintoma?
- Se introdujeron efectos secundarios?
- El patron aplicado es consistente con el resto del codebase?

### Paso 2.4: Aplicar fixes MEDIUM + nuevos hallazgos

Misma metodologia que R1: leer, fix root-cause, verificar. Incluir hallazgos MEDIUM de Semgrep en este lote.

> Apply Fix-First Classification: AUTO-FIX items silently, report ASK items.

### Paso 2.5: Gate R2

Mismos gates que R1. Si pasa, commit: `fix(review): R2 hardening — N fixes (M:X new:Y semgrep:Z)`

Continuar directamente a R3 (sin pedir confirmacion).

---

## Ronda 3 — Polish

**Objetivo**: calidad final, simplificacion, anotar anti-patrones descubiertos.

### Paso 3.1: Review focalizado

Invocar `/pr-review-toolkit:review-pr` una ultima vez.
Foco en: code-simplifier (claridad), type-design-analyzer (tipos finales).

### Paso 3.2: Simplificacion con /simplify

Invocar `/simplify` sobre los archivos del diff para detectar oportunidades de:
- Reutilizacion de codigo (DRY)
- Reduccion de complejidad ciclomatica
- Extraccion de funciones/componentes
- Eliminacion de abstracciones innecesarias

Integrar los hallazgos de `/simplify` en el lote de fixes LOW.

### Paso 3.3: Aplicar fixes LOW + simplificaciones

Solo cambios que mejoran legibilidad sin alterar comportamiento. Incluir hallazgos de `/simplify`.

> Apply Fix-First Classification: AUTO-FIX items silently, report ASK items.

### Paso 3.4: Anotar anti-patrones en skills

**Criterios para anotar**:
- El patron aparecio en **2+ archivos** (no es un one-off)
- Es un anti-patron **confirmado** (se corrigio y la correccion es mejor)
- La skill relevante **no lo menciona** ya

**Proceso**:
1. Identificar max 3 anti-patrones
2. Abrir la skill relevante con Read tool
3. Agregar a su seccion de anti-patrones

### Paso 3.5: Gate R3 + Commit

Commit: `fix(review): R3 polish — N fixes + M anti-patterns annotated`

---

## Resumen Final

Despues de R3, generar resumen ejecutivo en espanol natural.

```markdown
# Enterprise Review — Resumen Final

## Metricas

| Metrica | R1 | R2 | R3 | Total |
|---------|----|----|-----|-------|
| Hallazgos encontrados | | | | |
| CRITICAL corregidos | | | | |
| HIGH corregidos | | | | |
| MEDIUM corregidos | | | | |
| LOW corregidos | | | | |
| Semgrep hallazgos | — | | — | |
| Skills cargadas | | | | |
| Anti-patrones anotados | — | — | | |

## Narrativa

[Parrafo en espanol natural explicando que se hizo, que se encontro,
y como quedo el codigo. Dirigido a un tech lead que quiere entender
el estado del PR en 30 segundos.]

## Commits del review

1. `fix(review): R1 discovery — ...`
2. `fix(review): R2 hardening — ...`
3. `fix(review): R3 polish — ...`

## Recomendaciones post-merge

[Items que no se pudieron resolver en el review.]
```

## Review Dashboard

### Persistence (Engram)

After completing each round, save state to Engram:
- **Topic key**: `review/{branch-name}/state`
- **Data**: branch, commit SHA, timestamp, findings by severity, round status

### Pre-Review Check

When starting `enterprise-review` or `ship`:
1. Query Engram for `review/{branch-name}/state`
2. If review exists for current HEAD → show "Already reviewed" + dashboard, skip
3. If review exists but HEAD changed → show "Stale review — N commits since last review"
4. If no review → proceed normally

### Dashboard Format

After final round, display:

```
+====================================================================+
|                    REVIEW READINESS DASHBOARD                       |
+====================================================================+
| Review          | Last Run            | Commit   | Status           |
|-----------------|---------------------|----------|------------------|
| Enterprise R1   | {timestamp}         | {sha7}   | CLEARED/ISSUES   |
| Enterprise R2   | {timestamp}         | {sha7}   | CLEARED/ISSUES   |
| Enterprise R3   | {timestamp}         | {sha7}   | CLEARED/ISSUES   |
+--------------------------------------------------------------------+
| VERDICT: {CLEARED/BLOCKED} — {summary}                              |
+====================================================================+
```

### Persistencia en Engram

Al completar cada ronda, guardar estado:

```
mem_save(
  title: "Enterprise review R{N} — {branch}",
  type: "decision",
  topic_key: "review/{branch-name}/R{N}",
  content: findings, fixes applied, build status
)
```

Al completar R3, guardar resumen ejecutivo:

```
mem_save(
  title: "Enterprise review complete — {branch}",
  type: "decision",
  topic_key: "review/{branch-name}/state",
  content: full dashboard + metrics + narrative + commits
)
```

Esto permite que futuras sesiones detecten si un branch ya fue reviewed y a qué commit.

## Fase Final: Ship (opcional)

Despues de completar las 3 rondas y generar el Resumen Final + Dashboard, evaluar si el PR esta listo para ship.

### Paso F.0: Sprint Journal

Antes de ofrecer ship, generar un sprint journal (skill `sprint-journal`) con:
- Decisiones tomadas durante el review
- Hallazgos por severidad (tabla R1+R2+R3)
- Scope drift (ejecutar `bash .claude/hooks/scope-drift.sh`)
- Security grade (Semgrep + GGA results)
- Metricas (tests antes/despues, TS errors)

Guardar en engram con topic_key `sprint/{branch-name}`.

### Paso F.1: Verificar issues CRITICAL pendientes

Revisar el dashboard final y los hallazgos de R1-R3:
- Contar issues CRITICAL que quedaron sin resolver (ASK items rechazados por el usuario, o items que no se pudieron corregir)
- Contar issues HIGH que quedaron sin resolver

### Paso F.2: Decision de ship

| Situacion | Accion |
|-----------|--------|
| **0 CRITICAL sin resolver** | Ir a Paso F.3 — ofrecer ship |
| **1+ CRITICAL sin resolver** | Ir a Paso F.4 — reportar bloqueo |

### Paso F.3: Ofrecer ship al usuario

Si no quedan issues CRITICAL sin resolver, mostrar checkpoint:

```
+====================================================================+
|                         SHIP CHECKPOINT                             |
+====================================================================+
| VERDICT: CLEARED — Review completado sin issues criticos.           |
|                                                                     |
| Quieres que ejecute /ship para crear el PR?                        |
|   > Si  — invoco /ship ahora                                       |
|   > No  — termino el review aqui                                    |
+====================================================================+
```

- Si el usuario responde **si** → invocar `/ship` para crear el PR
- Si el usuario responde **no** → terminar normalmente con el Resumen Final ya generado

### Paso F.4: Bloqueo por issues criticos

Si quedan issues CRITICAL sin resolver, NO ofrecer ship. En su lugar, reportar:

```
+====================================================================+
|                         SHIP BLOCKED                                |
+====================================================================+
| VERDICT: BLOCKED — {N} issue(s) CRITICAL sin resolver.              |
|                                                                     |
| Issues pendientes:                                                  |
|   1. {descripcion del issue CRITICAL}                               |
|   2. ...                                                            |
|                                                                     |
| Resolver estos issues antes de hacer ship.                          |
+====================================================================+
```

Terminar el review reportando los issues pendientes. El usuario puede resolver manualmente y re-ejecutar `/enterprise-review` o invocar `/ship` por su cuenta.

## Cross-Model Adversarial Review (Optional)

### Trigger

Activate when:
- Flag `--adversarial` is passed
- OR diff touches `contracts/`, `auth/`, `wallet/` directories

### Process

1. Launch sub-agent with **different model** (if main review used Opus → use Sonnet, and vice versa)
2. Sub-agent receives clean diff only — NO findings from R1-R3
3. Focus areas: security, logic errors, edge cases, fund loss potential
4. Each finding includes a confidence score (0-100%)

### Reconciliation

After cross-model review completes:

| Situation | Label |
|-----------|-------|
| Finding only in cross-model | `CROSS-MODEL FINDING` — new perspective |
| Finding in both reviews | `CONFIRMED (both models)` — high confidence |
| Contradictory findings | `CONFLICTING` — flag for human review |

### Integration with Fix-First

Cross-model findings follow the same Fix-First Classification table. AUTO-FIX items are applied; ASK items are reported with their confidence scores.

## Reglas del skill

- **Secuencial**: R1 → R2 → R3. No saltar rondas. No paralelizar rondas
- **Gate obligatorio**: tests/build deben pasar antes de cada commit. Sin excepciones
- **Un commit por ronda**: audit trail del viaje de mejora
- **Root cause siempre**: si un fix es un parche, revertir y aplicar solucion correcta
- **Respetar scope del PR**: no refactorizar codigo fuera del diff
- **Sin confirmacion entre rondas**: R1 → R2 → R3 ejecutan de corrido sin pedir OK
- **Max 3 anti-patrones**: para prevenir skill bloat. Solo patrones en 2+ archivos
- **Espanol para resumenes**: todo output al usuario en espanol natural

## Cuando NO usar este skill

- PR de 1-3 archivos con cambios triviales → usar `/pr-review-toolkit:review-pr` directamente
- Typos, docs, configs → no necesita 3 rondas
- Draft PRs o WIP → esperar a que el PR este listo
