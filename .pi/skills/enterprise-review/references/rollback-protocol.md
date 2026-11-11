# Rollback Protocol — Entre Rondas

> Este protocolo revierte **entre rondas de review**. El rollback de **producción**
> (comando o upgrade exacto, estado tras revertir, SLI a vigilar) es de F.1 y del PR;
> no se resuelve aquí.

Protocolo de reversión cuando una ronda posterior demuestra que un fix de ronda anterior fue incorrecto. Sin esto, el pipeline acumula errores compuestos.

## Cuándo activar rollback

| Trigger | Acción |
|---------|--------|
| R2 detecta que un fix de R1 introdujo regresión funcional (test verde antes, rojo después) | **Rollback forzado** — revertir commit R1, re-ejecutar R1 sin ese fix |
| R2 detecta que un fix de R1 fue parche, no root-cause (la skill `code-review` lo flaggea de nuevo) | **Rollback selectivo** — revertir el fix concreto, aplicar solución correcta dentro de R2 |
| R3 detecta arquitectura inconsistente entre fixes de R1 y R2 | **Rollback parcial** — revertir el fix arquitecturalmente débil, justificar en commit |
| Semgrep R0 falla post-R1 cuando estaba limpio antes | **Rollback inmediato + bloqueo** — el fix introdujo vulnerabilidad |

## Procedimiento de rollback

### Rollback forzado (regresión funcional)

```bash
# 1. Identificar SHA del commit a revertir
git log --oneline | grep "fix(review): R{N}"

# 2. Crear revert commit con mensaje Enterprise en un solo paso (NUNCA reset --hard
#    sobre commits commiteados; NUNCA --amend, que reescribe historia ya creada).
#    --no-commit aplica el revert sin commitear; luego commiteamos con el mensaje.
git revert --no-commit {SHA}
git commit -m "revert(review): R{N} fix — {razón} [auto-rollback]"

# 3. Re-ejecutar la ronda desde cero, excluyendo el fix problemático
```

### Rollback selectivo (parche, no root-cause)

```bash
# 1. Crear commit que SOLO revierte el fix problemático (no toda la ronda)
git checkout {SHA}^ -- {archivo}

# 2. Aplicar la solución correcta
# 3. Commit con conventional commits estricto
git commit -m "fix(review): replace R{N} patch with root-cause fix in {archivo}"
```

### Rollback inmediato + bloqueo (Semgrep regression)

```bash
# 1. Revertir TODA la ronda (commit completo)
git revert {SHA} --no-edit

# 2. Marcar el branch como BLOQUEADO en Engram
engram save(
  topic_key: "review/{branch-name}/{SHA}/state",
  content: "BLOCKED: Semgrep regression in R{N}. Fix introduced vulnerability.",
  type: "decision"
)

# 3. Reportar al usuario y PARAR. No continuar a siguiente ronda.
```

## Reglas duras

1. **NUNCA `reset --hard`** sobre commits ya creados — usar `revert` para preservar audit trail.
2. **NUNCA `--no-verify`** en commits de revert — los hooks deben pasar.
3. **Cada rollback se commitea independientemente** — no fusionar revert con nuevo fix en el mismo commit.
4. **Documentar en Engram** el rollback con `topic_key: review/{branch}/{SHA}/rollback`.
5. **Re-ejecución obligatoria** — tras rollback, la ronda se reinicia desde su Paso .1 (no se puede saltar).
6. **Límite de rollbacks por ronda**: 2. Si una ronda requiere ≥3 rollbacks, activar **Escape Route** (ver abajo).

## Escape Route — Lienzo Limpio tras Límite de Rollbacks

Cuando se alcanza el límite de 2 rollbacks en una ronda y se necesita un tercero, el pipeline NO deja el repo en estado híbrido. Ejecuta automáticamente:

```bash
# 1. Volver al estado exacto anterior al review — lienzo limpio
git reset --hard {BASELINE_SHA}

# 2. Limpiar archivos no commiteados (sólo los del diff, no todo el repo)
git clean -fd -- $(git diff --name-only {BASELINE_SHA}..HEAD)
```

Tras el reset, el agente:

1. **Guarda análisis en Engram** — por qué el PR fue irrecuperable:
   ```
   engram save(
     title: "Rollback limit reached — {branch} — {sha7}",
     type: "decision",
     topic_key: "review/{branch}/{sha7}/rollback-limit",
     content: |
       Round: R{N}
       BASELINE_SHA: {sha}
       Rollback count: {N}
       Rollbacks attempted:
         1. {razón rollback 1}
         2. {razón rollback 2}
       Root cause analysis: {por qué el PR no pudo ser estabilizado — patrón recurrente, dependencia circular de fixes, etc.}
       Recommended action: {qué debe hacer el director antes de re-abrir review — refactor previo, dividir PR, etc.}
   )
   ```
2. **Reporta al usuario** con el análisis y recomendaciones.
3. **PARAR** — no reintentar. El director necesita un lienzo limpio para re-pensar la estrategia, no un campo de batalla de commits revertidos.

**Por qué `reset --hard` aquí y no `revert`**: la regla "NUNCA reset --hard" aplica a commits ya pusheados o de ronda anterior. El escape route se ejecuta sobre commits LOCALES del review en curso (no pusheados), volviendo al BASELINE_SHA capturado en R0. Es seguro porque preserva el estado pre-review exacto.

## Audit trail

Cada rollback registra en Engram:

```
engram save(
  title: "Rollback R{N} — {branch} — {razón corta}",
  type: "decision",
  topic_key: "review/{branch}/{SHA}/rollback",
  content: |
    Round: R{N}
    Reverted SHA: {original SHA}
    Revert SHA: {nuevo SHA}
    Trigger: {regression | non-root-cause | semgrep}
    Reason: {1 párrafo en español}
    Re-run plan: {qué se hizo después}
)
```

## Anti-patrones

| Anti-patrón | Por qué está mal |
|-------------|------------------|
| `git commit --amend` sobre commit pusheado o de ronda anterior | Reescribe historia compartida — rompe audit trail |
| Revertir + nuevo fix en el mismo commit | Imposible bisect el origen del problema |
| Saltarse la documentación en Engram porque "el rollback fue rápido" | Sesiones futuras no entenderán el WHY |
| Revertir manualmente con editor sin `git revert` | Pierde el link al commit original |
| Continuar la ronda tras rollback sin re-ejecutar Paso .1 | El estado del diff cambió, los findings anteriores son obsoletos |
