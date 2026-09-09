# AUTO-FIX Policy — Autonomous con Audit Trail

Política para fixes automáticos durante el review. **Modo por defecto: autónomo** — el review aplica fixes sin interrumpir, registra cada uno en Engram + dashboard final, y sólo bloquea para decisiones que mueven dinero o tocan arquitectura.

## Principios

1. **Autonomía por defecto** — el review no interrumpe el flujo del usuario salvo en casos donde la decisión humana es estrictamente necesaria.
2. **Audit trail completo** — cada fix aplicado se documenta con diff exacto, justificación y reversibilidad. El usuario lo ve en el dashboard final, no entre rondas.
3. **Bloqueo sólo para CRITICAL/HIGH ASK** — security, fund-loss, cambios arquitecturales y eliminación de funcionalidad siguen requiriendo decisión humana sincrónica.
4. **MEDIUM/LOW ASK auto-resuelven** con la recomendación más conservadora del agente y quedan en el dashboard para review post-merge.

## Clasificación

| Categoría | Default | Comportamiento |
|-----------|---------|----------------|
| **AUTO-FIX-SAFE** | Aplicado en silencio, listado en dashboard | Cambios mecánicos verificables (rename import, eliminar variable no usada, reemplazar `h-screen` → `min-h-[100dvh]`) |
| **AUTO-FIX-REVIEW** | Aplicado en silencio + sanity check post-fix; rollback automático si tests rompen; diff completo en dashboard | Cambios mecánicos pero con riesgo semántico (extraer magic number, simplificación condicional) |
| **ASK-CRITICAL** | **BLOQUEA siempre** — pregunta sincrónica al usuario | Findings de seguridad, fund-loss, reentrancy, auth bypass |
| **ASK-HIGH** | **BLOQUEA siempre** — pregunta sincrónica | Cambios arquitecturales, eliminación de API pública, cambios a state machines críticas |
| **ASK-MEDIUM** | Auto-resuelve con recomendación conservadora; reportado en dashboard | Race conditions menores, cambios de lógica con confidence < 0.7 |
| **ASK-LOW** | Auto-resuelve; sólo dashboard | Naming, estilo, simplificaciones marginales |

### AUTO-FIX-SAFE (lista cerrada)

- Imports no usados, variables no usadas, `console.log` residual.
- Reemplazos 1:1 con regla del proyecto: `h-screen` → `min-h-[100dvh]`, Lucide → Phosphor, barrel → directo.
- Trailing whitespace, EOL inconsistente, comentarios duplicados o vacíos.

### AUTO-FIX-REVIEW (con sanity check + escalado visual frontend)

- Migración Sonner → Sileo (biblioteca de toast): cargar skill `sileo-toast-notifications` antes de aplicar — la API de provider y de llamada difiere; no es un reemplazo 1:1. Sanity check post-fix obligatorio.

**Escalado visual frontend**: si el fix toca `apps/web/` Y modifica archivos `.tsx` con cambios en CSS/Tailwind classes, componentes visuales, o estructura de layout (flex, grid, positioning):

- **NO aplicar en silencio** — los tests unitarios de Vitest no garantizan integridad visual. Un cambio de `flex-col` a `flex-row` pasa los tests pero puede romper el layout.
- **Escalar a ASK-MEDIUM** — el fix se reporta en el dashboard para revisión humana post-merge, no se aplica automáticamente.
- **Sanity check ampliado**: además de tests, ejecutar `pnpm type-check` en `apps/web/`.

Tras aplicar el fix (para fixes que NO tocan CSS/Tailwind/componentes visuales):

1. Re-ejecutar tests del paquete afectado. Para `apps/web/`, también ejecutar `pnpm type-check`.
2. Si pasan → fix queda. Diff exacto se registra en Engram con `topic_key: review/{branch}/{sha7}/auto-fixes`.
3. Si rompen → rollback automático del fix concreto (no de toda la ronda), marcar como `ASK-MEDIUM` para reporte en dashboard.

Esto sustituye al modelo viejo de "checkpoint sincrónico bloqueante". El audit trail vive en Engram + dashboard, no en preguntas durante el review.

### ASK-CRITICAL / ASK-HIGH (bloqueo sincrónico — único punto de fricción)

Estos son los **únicos** findings que pausan el review:

- Findings de seguridad: auth, XSS, reentrancy, fund loss, IDOR.
- Race conditions y concurrencia que mueven estado crítico.
- Cambios arquitecturales (capa nueva, dependencia nueva, cambio de patrón establecido).
- Eliminación de funcionalidad o cambio a API pública.
- Findings con confidence ≥ 0.85 del agente judgment-day (TIER-A).

El review pausa, presenta el finding con contexto, y espera respuesta del usuario:

```
+====================================================================+
|                   ASK CRITICAL/HIGH — R{N}                          |
+====================================================================+
| Finding: {1 línea}                                                  |
| Archivo: {ruta}:{línea}                                             |
| Severidad: {CRITICAL | HIGH}                                        |
| Confidence agente: {N}%                                             |
|                                                                     |
| Contexto: {2-3 líneas}                                              |
| Riesgo si se ignora: {fund-loss | data-loss | regression | etc}     |
|                                                                     |
| Opciones:                                                           |
|   a) Fix automático sugerido (diff abajo)                          |
|   b) Custom fix (escribe la solución)                              |
|   c) Aceptar el riesgo (justificar en PR body)                     |
|   d) Bloquear merge (issue tracker)                                |
+====================================================================+
```

### ASK-MEDIUM / ASK-LOW (autonomía conservadora)

El agente aplica la recomendación más conservadora **automáticamente** y registra:

- En Engram: `topic_key: review/{branch}/{sha7}/medium-low-auto-resolved`.
- En el dashboard final: lista resumida con diff resumen para review post-merge.

Si el usuario discrepa, puede revertir manualmente. El coste de revertir un MEDIUM es bajo; el coste de pausar el review en cada uno es alto.

## Flags

| Flag | Efecto |
|------|--------|
| `--interactive` | Activa el modo legacy: AUTO-FIX-REVIEW pasa a checkpoint sincrónico, ASK-MEDIUM también bloquea |
| `--no-auto-fix` | Desactiva todos los fixes automáticos. Todo se reporta como ASK |
| `--strict-security` | Sube ASK-MEDIUM con security context a ASK-HIGH (bloquea) — recomendado para `contracts/`, `auth/`, `wallet/` |

Por defecto el review es **autónomo** (no `--interactive`). El usuario sólo aparece para decisiones críticas.

## Audit trail (sustituye al checkpoint)

Tras cada ronda, antes del commit, el review escribe en Engram:

```
engram save(
  title: "Auto-fixes R{N} — {branch} — {sha7}",
  topic_key: "review/{branch}/{sha7}/R{N}/auto-fixes",
  type: "decision",
  content: |
    Round: R{N}
    AUTO-FIX-SAFE applied: {N}
      - {archivo}:{linea} — {1 línea descripción}
      - ...
    AUTO-FIX-REVIEW applied: {N}
      - {archivo}:{linea} — {1 línea descripción} — sanity check: PASSED
      - ...
    AUTO-FIX-REVIEW rolled back: {N}
      - {archivo}:{linea} — {razón rollback}
      - ...
    ASK-MEDIUM auto-resolved: {N}
      - {archivo}:{linea} — {recomendación aplicada}
      - ...
    ASK-CRITICAL/HIGH resolved by user: {N}
      - {archivo}:{linea} — {decisión del usuario}
)
```

Esto da audit trail completo sin bloquear. El usuario revisa el dashboard al final.

## Reglas duras

1. **Findings de seguridad NUNCA son AUTO-FIX**, incluso si la corrección es trivial. Toda decisión de seguridad pasa por humano (ASK-CRITICAL).
2. **Sanity check post-fix obligatorio** para AUTO-FIX-REVIEW — sin él, el modo autónomo se desactiva para esa ronda.
3. **Rollback automático granular** — si un fix rompe tests, sólo ese fix se revierte; la ronda continúa.
4. **Confidence < 0.7 sube de categoría** — REVIEW → ASK-MEDIUM (auto-resuelve), SAFE → REVIEW.
5. **Confidence ≥ 0.85 en finding de seguridad** sube a ASK-CRITICAL incluso si la heurística inicial lo clasificó MEDIUM.

## Anti-patrones

| Anti-patrón | Por qué está mal |
|-------------|------------------|
| Aplicar AUTO-FIX-REVIEW sin sanity check post-fix | Pierde la garantía de no-regresión que hace el modo autónomo seguro |
| Bloquear el review en MEDIUM/LOW por "ser cuidadoso" | Coste de fricción supera el coste de revertir un MEDIUM post-merge |
| Auto-resolver findings de seguridad porque "el agente recomendó algo" | El blast radius de un fix incorrecto en seguridad es enorme — humano siempre |
| Saltar el audit trail en Engram por velocidad | Sin trail, las decisiones del review son irreproducibles entre sesiones |
| `--no-auto-fix` como default permanente | Desactiva el valor del review — el usuario termina ignorando los findings |

## Agentic Autofix (extension GitHub)

GitHub Agentic Autofix (public preview desde 2026-07-10) es un agente que asigna alerts de code scanning a Copilot SWE, explora archivos, propone fix, rerun CodeQL para validar, y abre un draft PR. [fuente: https://github.blog/changelog/2026-07-10-agentic-autofix-for-code-scanning-alerts-in-public-preview/]

**Integracion con AUTO-FIX-REVIEW**: cuando un finding de seguridad (Slither, Semgrep, CodeQL) se clasifica como `ASK-CRITICAL` y el repo tiene GitHub Code Security + Copilot license con cloud agent enabled:

1. En lugar de pausar manualmente, asignar el alert a `copilot-swe-agent[bot]` via REST API:
   ```bash
   gh api repos/{owner}/{repo}/code-scanning/alerts/{alert_number} \
     -X PATCH \
     -H "Accept: application/vnd.github+json" \
     -d '{"assignees":["copilot-swe-agent[bot]"]}'
   ```
2. El agente genera un draft PR automaticamente (2-4 min).
3. El review verifica el draft PR con las mismas reglas que AUTO-FIX-REVIEW: sanity check + tests + audit trail.
4. Si el draft PR pasa la validacion → merge manual con `--auto` flag. Si falla → reclasificar como ASK-HIGH con el diff del draft PR como contexto.

**Limitaciones**:
- Requiere GitHub Code Security o Advanced Security + Copilot license con cloud agent enabled.
- Consume AI Credits y GitHub Actions minutes.
- Solo funciona para alerts generados por CodeQL y herramientas de scanning de terceros.
- Si no esta disponible, volver al flujo ASK-CRITICAL tradicional (pausar + esperar decision humana).
