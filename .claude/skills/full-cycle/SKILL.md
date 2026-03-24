---
name: full-cycle
description: >-
  Pipeline end-to-end: planifica, implementa con test loop, revisa
  enterprise-grade, y entrega PR. Un solo comando para llevar un cambio
  desde idea hasta PR listo para merge.
  Usar como /full-cycle <nombre del cambio>.
version: 1.0.0
trigger: "cuando se quiera ejecutar el ciclo completo de un cambio: plan, implement, test, review, ship"
scope: root
disable-model-invocation: true
auto_invoke: false
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, WebFetch, WebSearch
cross-references:
  - skills/enforce-skills
  - skills/ship
  - skills/enterprise-review
metadata:
  filePattern: null
  bashPattern: "full-cycle|/full-cycle"
---

# Full-Cycle — De Idea a PR en un Solo Comando

## Proposito

Orquesta el ciclo completo de un cambio: planificacion SDD, implementacion con
skills, test loop hasta verde, review enterprise de 3 rondas, y ship con PR.
El usuario solo invoca `/full-cycle <cambio>` y aprueba cada checkpoint.

## Argumentos

- `$ARGUMENTS` = nombre del cambio (se usa como identificador SDD y para topic keys de Engram)
- Ejemplo: `/full-cycle add-dice-game`

## Principio de Diseno

**Pipeline con checkpoints.** Cada fase mayor se anuncia, ejecuta, y pausa para
aprobacion del usuario antes de continuar. El usuario puede decir "stop" en
cualquier checkpoint para detener el pipeline.

## Engram: Contexto Inicial

Antes de empezar cualquier fase, cargar contexto:

```
mem_context(project: "cryptoduels")
mem_search(query: "sdd/$ARGUMENTS", project: "cryptoduels")
```

Si ya existen artifacts SDD para este cambio, informar al usuario y preguntar si
quiere reusar (continuar desde donde quedo) o empezar de cero.

---

## Fase 1: Plan (sdd-ff)

### Anuncio

> **FASE 1/5 — PLANIFICACION**
> Ejecutando pipeline SDD completo para `$ARGUMENTS`: propose -> spec -> design -> tasks.

### Ejecucion

Invocar `/sdd-ff $ARGUMENTS`.

Esto internamente ejecuta la cadena:
1. `sdd-propose` — propuesta del cambio
2. `sdd-spec` — especificacion tecnica
3. `sdd-design` — diseno de componentes y arquitectura
4. `sdd-tasks` — desglose en tareas implementables

### CHECKPOINT 1

Presentar al usuario:

```markdown
## Checkpoint 1/5 — Plan Completo

### Resumen del cambio
[1-2 parrafos del proposal]

### Tasks generadas
| # | Task | Archivos | Estimacion |
|---|------|----------|------------|
| 1 | ... | ... | ... |
| N | ... | ... | ... |

### Continuar?
Escribe **ok** para implementar, **stop** para detener, o da feedback para ajustar.
```

**Si el usuario dice "stop"**: detener pipeline, guardar estado en Engram, reportar progreso.
**Si el usuario da feedback**: ajustar el plan y re-presentar checkpoint.

---

## Fase 2: Implement (enforce-skills + sdd-apply)

### Anuncio

> **FASE 2/5 — IMPLEMENTACION**
> Ejecutando cada task con skills cargadas. Tasks: N.

### Ejecucion

Para cada task del desglose generado en Fase 1:

1. Invocar `/enforce-skills` con la descripcion del task actual
   - Esto carga skills relevantes segun archivos y triggers del task
   - Compila brief con reglas obligatorias
2. Implementar el task siguiendo el brief y el SDD design
   - Esto es equivalente a ejecutar `sdd-apply` para ese batch de tasks
   - Cada archivo creado/modificado debe cumplir las specs del SDD

Avanzar task por task. Si un task depende de otro, respetar el orden.

### CHECKPOINT 2

Presentar al usuario:

```markdown
## Checkpoint 2/5 — Implementacion Completa

### Tasks completadas
| # | Task | Status | Archivos tocados |
|---|------|--------|------------------|
| 1 | ... | DONE | file1.ts, file2.ts |
| N | ... | DONE | fileN.ts |

### Archivos creados/modificados
[Lista de todos los archivos con descripcion breve de cambios]

### Continuar?
Escribe **ok** para ejecutar tests, **stop** para detener, o da feedback.
```

---

## Fase 3: Test Loop

### Anuncio

> **FASE 3/5 — TEST LOOP**
> Detectando workspaces modificados y ejecutando tests. Max 5 iteraciones.

### Deteccion de Workspaces

Analizar los archivos modificados para determinar que test suites ejecutar:

```bash
git diff --name-only origin/main...HEAD
```

| Workspace | Condicion | Comando |
|-----------|-----------|---------|
| `contracts/` | Archivos cambiados en contracts/ | `cd contracts && npx hardhat test` |
| `apps/web/` | Archivos cambiados en apps/web/ | `cd apps/web && pnpm run type-check` |
| `apps/worker/` | Archivos cambiados en apps/worker/ | `cd apps/worker && npx vitest run` |

### Loop (max 5 iteraciones)

```
iteracion = 0
MIENTRAS tests fallen Y iteracion < 5:
  1. Ejecutar todos los test suites aplicables
  2. Si todos pasan: BREAK — exito
  3. Si alguno falla:
     a. Analizar el output de error
     b. Identificar root cause del fallo
     c. Aplicar fix (corregir codigo, NO el test — salvo que el test este mal)
     d. iteracion++
  4. Si iteracion == 5: STOP — reportar fallo persistente al usuario
```

### Resultado

| Resultado | Accion |
|-----------|--------|
| Todos los tests pasan | Continuar a checkpoint |
| Tests fallan despues de 5 iteraciones | STOP pipeline, reportar los fallos |

### CHECKPOINT 3

```markdown
## Checkpoint 3/5 — Tests

### Resultados
| Suite | Status | Iteraciones | Duracion |
|-------|--------|-------------|----------|
| Contracts | PASS/SKIP | N | Xs |
| Frontend | PASS/SKIP | N | Xs |
| Worker | PASS/SKIP | N | Xs |

### Fixes aplicados durante test loop
[Lista de fixes si hubo iteraciones > 1]

### Continuar?
Escribe **ok** para enterprise review, **stop** para detener, o da feedback.
```

---

## Fase 4: Review (enterprise-review)

### Anuncio

> **FASE 4/5 — ENTERPRISE REVIEW**
> Ejecutando review de 3 rondas: Discovery, Hardening, Polish. Max 2 ciclos de review.

### Ejecucion

Invocar `/enterprise-review` en el branch actual.

Esto ejecuta internamente:
- R1 Discovery: encontrar todos los problemas, fix CRITICAL + HIGH
- R2 Hardening: verificar root-cause, fix MEDIUM
- R3 Polish: simplificar, fix LOW, anotar anti-patrones

### Re-review (max 2 ciclos)

Si el review encuentra issues CRITICAL que requieren cambios significativos:

```
ciclo_review = 1
MIENTRAS haya CRITICAL sin resolver Y ciclo_review <= 2:
  1. Aplicar fixes de los issues CRITICAL
  2. Re-ejecutar /enterprise-review
  3. ciclo_review++
```

Si despues de 2 ciclos quedan CRITICAL: STOP y reportar al usuario.

### CHECKPOINT 4

```markdown
## Checkpoint 4/5 — Enterprise Review

### Dashboard
| Ronda | Hallazgos | Fixes | Status |
|-------|-----------|-------|--------|
| R1 Discovery | N | N | CLEARED |
| R2 Hardening | N | N | CLEARED |
| R3 Polish | N | N | CLEARED |

### Ciclos de review: N/2

### Issues pendientes (si hay)
[Lista de issues que no se pudieron resolver automaticamente]

### Continuar?
Escribe **ok** para ship, **stop** para detener, o da feedback.
```

---

## Fase 5: Ship

### Anuncio

> **FASE 5/5 — SHIP**
> Committing, pushing, y creando PR.

### Ejecucion

Invocar `/ship`.

Esto internamente:
1. Pre-flight: verificar branch, status, review readiness
2. Merge base: fetch + merge origin/main
3. Tests: re-run (ya pasaron en Fase 3, verificacion final)
4. Review gate: verificar que enterprise-review paso (ya paso en Fase 4)
5. Push: push branch con -u
6. Create PR: con `gh pr create`, incluyendo test results y review status

### Resultado Final

Presentar al usuario:

```markdown
## Full-Cycle Completo

### PR
**URL**: [link al PR]

### Pipeline Summary
| Fase | Status | Detalles |
|------|--------|----------|
| 1. Plan | DONE | N tasks generadas |
| 2. Implement | DONE | N archivos, M tasks |
| 3. Test Loop | DONE | N iteraciones, todo verde |
| 4. Review | DONE | R1-R3 cleared, N fixes |
| 5. Ship | DONE | PR #N creado |

### Tiempo total
[Duracion aproximada del pipeline completo]
```

---

## Engram: Persistencia Final

Al completar el pipeline (o al detenerse en cualquier checkpoint), guardar en Engram:

```
mem_save(
  title: "Full-cycle complete — $ARGUMENTS",
  type: "decision",
  scope: "project",
  topic_key: "sdd/$ARGUMENTS/full-cycle",
  project: "cryptoduels",
  content: {
    change: $ARGUMENTS,
    status: "complete" | "stopped-at-phase-N",
    phases: {
      plan: { status, tasks_count },
      implement: { status, files_modified, tasks_completed },
      test: { status, iterations, suites_passed },
      review: { status, review_cycles, findings_total, fixes_total },
      ship: { status, pr_url, pr_number }
    },
    duration: "approximate total time"
  }
)
```

---

## Gestion de Errores

| Error | Fase | Accion |
|-------|------|--------|
| SDD propose/spec/design falla | 1 | STOP — reportar error, sugerir `/sdd-ff` manual |
| Task no implementable (dependencia externa) | 2 | Saltar task, anotar en checkpoint, continuar |
| Tests fallan 5 veces | 3 | STOP — reportar fallos persistentes con output |
| Merge conflict al merge base | 5 | STOP — listar archivos en conflicto, pedir resolucion |
| Push rejected | 5 | Rebase una vez, si falla de nuevo STOP |
| PR creation falla | 5 | Mostrar error, sugerir `gh pr create` manual |
| Engram no disponible | Cualquier | WARN — continuar sin persistencia |

## Regla de Parada Catastrofica

Si cualquier fase falla de manera irrecuperable (excepcion no manejada, tool no
disponible, error de red persistente):

1. STOP inmediato — no continuar con la siguiente fase
2. Guardar estado actual en Engram (si disponible)
3. Reportar al usuario: que fase fallo, que se completo, que queda pendiente
4. Sugerir como retomar: "Puedes continuar con `/sdd-continue $ARGUMENTS`" o fase especifica

---

## Reglas del Skill

- **Idioma**: toda comunicacion con el usuario en espanol
- **Checkpoints obligatorios**: NUNCA saltar un checkpoint. El usuario SIEMPRE aprueba
- **"stop" detiene**: si el usuario dice "stop", "para", "detener" en cualquier checkpoint, parar
- **Anuncio antes de ejecutar**: cada fase se anuncia ANTES de empezar (que va a hacer, no que hizo)
- **Fallo catastrofico = STOP**: no continuar a ciegas si algo falla gravemente
- **Engram siempre**: guardar resultado final con `mem_save`, topic_key `sdd/{change}/full-cycle`
- **Skills por referencia**: invocar `/sdd-ff`, `/enforce-skills`, `/enterprise-review`, `/ship` por nombre
- **Scope del cambio**: todo el pipeline aplica SOLO al cambio nombrado en `$ARGUMENTS`, no a otros
- **Sin confirmacion entre sub-fases**: dentro de cada fase (ej: R1->R2->R3 del review), no pedir OK
- **Conventional Commits**: respetar scopes del proyecto para todos los commits generados
