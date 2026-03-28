---
name: enforce-skills
description: >-
  Pipeline unificado: carga skills relevantes (4 fases) + ejecuta el trabajo
  via SDD (Spec-Driven Development). Verboso por defecto — reporta cada paso
  al usuario. Usar como /enforce-skills <descripcion de tarea>.
trigger: "cuando inicies una tarea multi-archivo o necesites cargar skills antes de implementar"
scope: root
auto_invoke:
  - "iniciar tarea compleja"
  - "cargar skills antes de implementar"
  - "verificar skills relevantes"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, WebFetch, WebSearch
---

# Enforce Skills — Pipeline de Conocimiento + SDD

## Problema

Sin carga explicita, las skills se ignoran y se implementa desde pre-training.
Sin SDD, se implementa sin plan. Este comando fuerza ambas cosas en un pipeline
unico y reporta cada paso al usuario.

## Pipeline completo (hasta 9 pasos)

```
[1] Parsear tarea + clasificar complejidad
[2] Inventario de skills        ← Fase 1
[3] Clasificar y leer Core      ← Fase 1
[4] Buscar contexto Engram
[5] Compilar y presentar Brief
[6] Confirmar con usuario
[7] SDD: explorar + proponer + spec + design + tasks   ← solo SUSTANCIAL
[8] Aplicar (con Deep-read + Recall + Evolve)           ← Fases 2, 3, 4
[9] SDD: verificar                                      ← solo SUSTANCIAL
```

## Clasificacion de complejidad

En el Paso 1, clasificar la tarea en uno de tres niveles:

| Nivel | Criterio | Pipeline |
|-------|----------|----------|
| **TRIVIAL** | 1 archivo, fix puntual, typo, traduccion, ajuste CSS | Pasos 1-5 (brief) + aplicar directo. Sin SDD. |
| **MODERADO** | 2 archivos, feature localizada, refactor acotado | Pasos 1-6 + aplicar con Deep-read/Recall/Evolve. Sin SDD formal. |
| **SUSTANCIAL** | 3+ archivos, feature cross-cutting, cambio arquitectural | Pipeline completo 1-9 con SDD. |

**Imprimir la clasificacion al usuario:**
```
Complejidad: TRIVIAL — 1 archivo, fix puntual. SDD no aplica.
Complejidad: MODERADO — 3 archivos, feature localizada. Aplicar con skills, sin SDD formal.
Complejidad: SUSTANCIAL — 8 archivos, feature cross-cutting. Pipeline SDD completo.
```

SDD es un protocolo de ingenieria excelente, pero lanzar 7 fases para un fix de 1 archivo
es sobre-ingenieria. La carga de skills (Pasos 1-5) SIEMPRE se ejecuta. SDD (Pasos 7 y 9)
solo cuando la complejidad lo justifica.

---

## VERBOSIDAD OBLIGATORIA

Cada paso DEBE imprimir output visible. No es opcional. Formato:

```
━━━ Paso N/9: [Nombre del paso] ━━━
```

Dentro de cada paso, cada accion individual se reporta con prefijo:

| Prefijo | Significado |
|---------|-------------|
| `[MATCH]` | Skill detectada por trigger o archivo |
| `[SKIP]` | Skill descartada (no matchea) |
| `[READ]` | Leyendo archivo de skill completo |
| `[DEEP]` | Deep-read de skill Soporte al tocar esa capa |
| `[RECALL]` | Recargando skill por patron desconocido |
| `[EVOLVE]` | Skill con gap detectado |
| `[ENGRAM]` | Operacion de memoria persistente |
| `[SDD]` | Operacion del pipeline SDD |

### Ejemplo de output esperado

```
━━━ Paso 1/9: Parsear tarea ━━━
Descripcion: Implementar deposit flow USDC en frontend
Archivos inferidos: apps/web/src/wallet/**, apps/web/src/shared/**
Conceptos: USDC, deposit, approve, Wagmi, wallet

━━━ Paso 2/9: Inventario de skills ━━━
Leyendo AGENTS.md para match de triggers + archivos...

[MATCH] frontend-web3         — trigger: "USDC deposit/withdraw"
[MATCH] usdc-erc20-approval   — trigger: "approve USDC, deposit flow"
[MATCH] shadcn-ui             — archivo: apps/web/src/components/**
[MATCH] tailwind-v4-shadcn    — archivo: apps/web/**
[MATCH] next-best-practices   — trigger: "Next.js App Router"
[SKIP]  solidity-ronin        — no matchea archivos ni triggers
[SKIP]  ws-protocol           — no matchea archivos ni triggers
[SKIP]  deploy-ronin          — no matchea archivos ni triggers
... (listar TODAS)

Skills detectadas: 8 | Descartadas: 47

━━━ Paso 3/9: Clasificar y leer Core ━━━
Core (lectura completa ahora):
[READ] frontend-web3          — post-training + archivo principal
[READ] usdc-erc20-approval    — post-training + trigger directo

Soporte (deep-read al tocar esa capa):
  shadcn-ui, tailwind-v4-shadcn, next-best-practices, clean-code...

━━━ Paso 4/9: Buscar contexto Engram ━━━
[ENGRAM] mem_context → 3 observaciones recientes
[ENGRAM] mem_search("sdd/deposit-flow") → no encontrado
[ENGRAM] mem_search("deposit USDC") → 1 resultado (id: 847)
[ENGRAM] mem_get_observation(847) → decision previa sobre approval flow
```

CADA skill en AGENTS.md debe aparecer como [MATCH] o [SKIP]. Sin excepciones.

---

## Paso 1: Parsear la tarea

Extraer del argumento o del contexto de conversacion:

- **Descripcion**: que se va a implementar (1 linea)
- **Archivos**: que archivos se van a crear/modificar (inferir si no se dan)
- **Conceptos**: palabras clave tecnicas (para match contra triggers)
- **change-name**: slug para SDD topic keys (ej: `deposit-flow`, `lobby-redesign`)

Imprimir los 4 campos al usuario.

## Paso 2: Inventario — Match contra indice

Leer `AGENTS.md` completo. Para CADA skill en las tablas de auto-invocacion:

**A. Match por triggers** — comparar conceptos de la tarea contra triggers de cada skill.
Case-insensitive, match parcial permitido (ej: "solidity" matchea "solidity-ronin").

**B. Match por archivos** — si los archivos afectados caen en el scope de la skill:

| Patron de archivo | Skills auto-incluidas |
|---|---|
| `contracts/**` | solidity-ronin, deploy-ronin, defi-security, solidity-testing |
| `apps/web/**` | next-best-practices, tailwind-v4-shadcn, shadcn-ui |
| `apps/web/src/**/*.tsx` (UI components) | taste-skill, apple-experience, soft-skill |
| `apps/web/src/games/**` | add-game, framer-motion-game-animations |
| `apps/worker/**` | ws-protocol, resilience-patterns |
| `packages/shared/**` | clean-architecture |

**C. Transversales** — siempre incluir: `clean-code`.

**D. Prioridad** — skills marcadas con `(post-training)` van primero.

Imprimir CADA skill como `[MATCH]` o `[SKIP]` con razon.
Al final: `Skills detectadas: N | Descartadas: M`

## Paso 3: Clasificar y leer Core

Separar en dos tiers:

| Tier | Criterio | Accion |
|------|----------|--------|
| **Core** | Post-training + las que tocan archivos principales de la tarea | `Read(".claude/skills/{id}/SKILL.md")` completo AHORA |
| **Soporte** | Match por archivo secundario, transversales, match parcial | Registrar con 1-2 reglas clave. Deep-read cuando se toque esa capa |

Imprimir `[READ] skill-id — razon` por cada Core leida.
Si el SKILL.md referencia `references/`, leer tambien.

### Conflict check

Si 2+ skills Core estan cargadas, consultar `.claude/conflict-precedents.md` para
identificar conflictos conocidos entre ellas. Incluir las resoluciones relevantes
en la seccion "Reglas obligatorias" del Brief.

## Paso 4: Buscar contexto Engram

```
[ENGRAM] mem_context(project: "cryptoduels")
[ENGRAM] mem_search(query: "sdd/{change-name}", project: "cryptoduels")
[ENGRAM] mem_search(query: "review/{branch-name}", project: "cryptoduels")
[ENGRAM] mem_search(query: "{conceptos relevantes}", project: "cryptoduels")
```

Si hay resultados, `mem_get_observation(id)` para contenido completo.
Imprimir cada operacion y resultado (encontrado/no encontrado).

## Paso 5: Compilar y presentar el Brief

Formato exacto:

```markdown
## Skills Brief — [titulo corto]

### Skills detectadas (N total)

**Core (leidas):**
| # | Skill | Razon del match |
|---|-------|-----------------|
| 1 | skill-id | trigger: "keyword" / archivo: path |

**Soporte (deep-read pendiente):**
| # | Skill | Regla clave | Cuando leer |
|---|-------|-------------|-------------|
| 5 | skill-id | "Siempre usar X" | Al editar contracts/ |

### Reglas obligatorias
1. **[skill-id]** Regla concreta extraida de la lectura...
2. **[skill-id]** Regla concreta...

### Anti-patrones
1. **[skill-id]** NO hacer X porque Y

### Contexto Engram
- [topic-key] — resumen de 1 linea del contenido encontrado
- (o "Sin contexto previo relevante")

### SDD Status
- Artifacts existentes: (listar o "ninguno — se crearan en Paso 7")
```

## Paso 6: Confirmar

Presentar el brief con la complejidad clasificada. Preguntar segun nivel:

- **TRIVIAL**: `"Brief compilado con N skills. Aplicar fix directo?"`
- **MODERADO**: `"Brief compilado con N skills. Aplicar con Deep-read?"`
- **SUSTANCIAL**: `"Brief compilado con N skills. Proceder con SDD pipeline?"`

**No escribir codigo hasta que el usuario confirme.**

Si la complejidad es TRIVIAL o MODERADO, saltar al Paso 8 directamente (aplicar).

## Paso 7: SDD Pipeline (solo SUSTANCIAL)

**Saltar este paso si la complejidad es TRIVIAL o MODERADO.**

Ejecutar SDD en orden. Cada fase se reporta:

```
━━━ Paso 7/9: SDD Pipeline ━━━

[SDD] Verificando artifacts existentes...
[SDD] sdd/{change-name}/explore   → no existe
[SDD] sdd/{change-name}/proposal  → no existe

[SDD] Ejecutando sdd-explore...
      Investigando codebase + skills cargadas para: {descripcion}
      ... (output del explore)

[SDD] Ejecutando sdd-propose...
      Propuesta: {titulo}
      ... (resumen de propuesta)

[SDD] Ejecutando sdd-spec...
[SDD] Ejecutando sdd-design...
[SDD] Ejecutando sdd-tasks...
      Tasks generadas: N
```

### Logica de salto

Si un artifact SDD ya existe (encontrado en Engram en Paso 4):
- Imprimir `[SDD] sdd/{change-name}/spec → encontrado (id: X), saltando`
- Usar el artifact existente, no regenerar
- Si el artifact esta desactualizado vs el codebase actual, avisar al usuario

### Topic keys SDD

| Artifact | Topic Key |
|----------|-----------|
| Exploration | `sdd/{change-name}/explore` |
| Proposal | `sdd/{change-name}/proposal` |
| Spec | `sdd/{change-name}/spec` |
| Design | `sdd/{change-name}/design` |
| Tasks | `sdd/{change-name}/tasks` |
| Apply progress | `sdd/{change-name}/apply-progress` |

Cada artifact generado se guarda en Engram con `mem_save`.

## Paso 8: Aplicar (con Deep-read + Recall + Evolve)

Ejecutar las tasks del SDD. Por cada task/archivo:

### Deep-read (Fase 2)
Antes de tocar un archivo, revisar la tabla de Soporte:
```
[DEEP] Leyendo skill shadcn-ui para archivo wallet/DepositForm.tsx...
```

### Recall (Fase 3)
Si aparece un patron no cubierto por skills cargadas:
```
[RECALL] Patron desconocido: "spring physics animation"
[RECALL] Buscando en AGENTS.md... encontrado: framer-motion-game-animations
[RECALL] Leyendo skill framer-motion-game-animations...
```

### Evolve (Fase 4)
Si una skill tiene gaps, info desactualizada, o falta un patron:
```
[EVOLVE] Skill frontend-web3 no cubre Wagmi v2.14 hook useSimulateContract
[EVOLVE] Sugiriendo: invocar update-skills para enriquecer frontend-web3
```

**Flujo Evolve:**
1. Detectar gap al leer/usar la skill
2. Imprimir `[EVOLVE]` con detalle del gap
3. Preguntar al usuario si actualizar ahora o anotar para despues
4. Si confirma → invocar `learn` (tema nuevo) o `update-skills` (enriquecer)
5. Continuar con la skill actualizada

**Criterio**: solo activar Evolve cuando el gap afecta la calidad de la
implementacion en curso. Cambios cosmeticos → anotar para despues.

### Progreso de tasks
Cada task completada se reporta:
```
[SDD] Task 1/5 completada: crear DepositForm component
[SDD] Task 2/5 en progreso: integrar approve flow...
```

Guardar progreso en Engram: `sdd/{change-name}/apply-progress`

## Paso 9: Verificar (solo SUSTANCIAL)

**Saltar este paso si la complejidad es TRIVIAL o MODERADO.**

```
━━━ Paso 9/9: Verificar ━━━

[SDD] Ejecutando sdd-verify contra spec...
[SDD] Verificacion: X/Y requisitos cumplidos
[SDD] Pendientes: (listar si hay)
```

Guardar resultado en Engram: `sdd/{change-name}/verify-report`

---

## Mandatory Design Skills for UI Work

**Design skills are MANDATORY for UI work.** If the task creates or modifies `.tsx` files
with visible UI (not types/hooks/utilities), the following skills MUST be in the Core tier:
- `taste-skill` — Premium design standards
- `apple-experience` — Motion physics, psychology, micro-interactions
- `soft-skill` — Anti-generic-AI patterns

Failure to load these skills for UI work is a pipeline violation. GGA will catch
design quality issues at commit time (rules D1-D6), but loading skills early
produces better results than fixing at review time.

## Reglas de este comando

1. **Skills SIEMPRE, SDD solo cuando toca** — la carga de skills (Pasos 1-5) se ejecuta siempre. SDD (Pasos 7, 9) solo para complejidad SUSTANCIAL
2. **Verbosidad obligatoria** — cada paso imprime output visible. Sin silencio
3. **CADA skill evaluada** — todas las skills de AGENTS.md aparecen como MATCH o SKIP
4. **Brief es contrato** — violar una regla del brief es un bug
5. **Deep-read es obligatorio** — al tocar una capa con skills Soporte, leer ANTES de editar
6. **No codigo sin confirmacion** — el brief se presenta y se espera confirmacion
7. **SDD artifacts se reusan** — si ya existen, no regenerar (salvo que esten obsoletos)
8. **Engram siempre** — leer antes, guardar despues. Brief, artifacts, progreso, descubrimientos
9. **Evolve no bloquea** — solo cuando el gap afecta la implementacion actual
10. **Skills son documentos vivos** — no tratarlas como verdades absolutas
11. **No sobre-ingenieria** — SDD para un fix de 1 archivo es over-engineering. Clasificar complejidad primero
