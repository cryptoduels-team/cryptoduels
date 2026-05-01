---
name: enforce-skills
description: >-
  Pipeline unificado: carga skills relevantes (4 fases) + TDD (tests primero)
  + SDD (Spec-Driven Development). TDD define el comportamiento deseado en
  tests ANTES de implementar. SDD planifica COMO resolver lo que TDD valida.
  Verboso por defecto. Usar como /enforce-skills <descripcion de tarea>.
trigger: "cuando inicies una tarea multi-archivo o necesites cargar skills antes de implementar"
scope: root
auto_invoke:
  - "iniciar tarea compleja"
  - "cargar skills antes de implementar"
  - "verificar skills relevantes"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, WebFetch, WebSearch
---

# Enforce Skills — Pipeline de Conocimiento + TDD + SDD

## Problema

Sin carga explicita, las skills se ignoran y se implementa desde pre-training.
Sin TDD, se implementa a ciegas y los bugs se descubren en produccion.
Sin SDD, se implementa sin plan. Este comando fuerza los tres en un pipeline
unico y reporta cada paso al usuario.

## Pipeline completo (hasta 11 pasos)

```
[1] Parsear tarea + clasificar complejidad
[2] Inventario de skills        ← Fase 1
[3] Clasificar y leer Core      ← Fase 1
[4] Buscar contexto Engram
[5] Compilar y presentar Brief
[6] Confirmar con usuario
[7] TDD RED: escribir tests que describen el comportamiento deseado  ← NUEVO
[8] SDD: explorar + proponer + spec + design + tasks   ← solo SUSTANCIAL
[9] Aplicar (GREEN: hacer que los tests pasen)          ← Fases 2, 3, 4
[10] REFACTOR: simplificar manteniendo tests verdes     ← NUEVO
[11] SDD: verificar                                     ← solo SUSTANCIAL
```

## Filosofia TDD-first

> Para guia detallada de TDD: cargar skill `test-driven-development` (escuelas Chicago/London, patrones avanzados, property-based testing, mutation testing).

> **Si no puedes simular el comportamiento deseado en un test, no estas listo
> para implementar.** Los tests son la especificacion ejecutable. SDD es el plan
> en palabras; TDD es el plan en codigo. Ambos se complementan: SDD dice QUE
> construir, TDD verifica que lo construido FUNCIONA antes de tocar produccion.

El flujo es siempre RED → GREEN → REFACTOR:
1. **RED**: Escribir tests que FALLAN (describen el comportamiento deseado)
2. **GREEN**: Implementar el minimo codigo para que pasen
3. **REFACTOR**: Simplificar sin romper tests

## Clasificacion de complejidad

En el Paso 1, clasificar la tarea en uno de tres niveles:

| Nivel | Criterio | Pipeline |
|-------|----------|----------|
| **TRIVIAL** | 1 archivo, fix puntual, typo, traduccion, ajuste CSS | Pasos 1-5 (brief) + aplicar directo. Sin TDD ni SDD. |
| **MODERADO** | 2-3 archivos, feature localizada, refactor acotado | Pasos 1-7 (brief + TDD RED) + aplicar (GREEN). Sin SDD formal. |
| **SUSTANCIAL** | 3+ archivos, feature cross-cutting, cambio arquitectural | Pipeline completo 1-11 con TDD + SDD. |

**Imprimir la clasificacion al usuario:**
```
Complejidad: TRIVIAL — 1 archivo, fix puntual. TDD/SDD no aplica.
Complejidad: MODERADO — 3 archivos, feature localizada. TDD + aplicar, sin SDD formal.
Complejidad: SUSTANCIAL — 8 archivos, feature cross-cutting. Pipeline TDD + SDD completo.
```

**TDD se aplica siempre que la complejidad sea MODERADO o superior.** Solo TRIVIAL se salta TDD
(typos, traducciones, ajustes CSS). SDD se aplica solo en SUSTANCIAL.
La carga de skills (Pasos 1-5) SIEMPRE se ejecuta.

---

## VERBOSIDAD OBLIGATORIA

Cada paso DEBE imprimir output visible. No es opcional. Formato:

```
━━━ Paso N/11: [Nombre del paso] ━━━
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
| `[TDD]` | Test-Driven Development operation |
| `[SDD]` | Operacion del pipeline SDD |

### Ejemplo de output esperado

```
━━━ Paso 1/11: Parsear tarea ━━━
Descripcion: Implementar deposit flow USDC en frontend
Archivos inferidos: apps/web/src/wallet/**, apps/web/src/shared/**
Conceptos: USDC, deposit, approve, Wagmi, wallet

━━━ Paso 2/11: Inventario de skills ━━━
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

━━━ Paso 3/11: Clasificar y leer Core ━━━
Core (lectura completa ahora):
[READ] frontend-web3          — post-training + archivo principal
[READ] usdc-erc20-approval    — post-training + trigger directo

Soporte (deep-read al tocar esa capa):
  shadcn-ui, tailwind-v4-shadcn, next-best-practices, clean-code...

━━━ Paso 4/11: Buscar contexto Engram ━━━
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
- **SUSTANCIAL**: `"Brief compilado con N skills. Proceder con TDD + SDD pipeline?"`

**No escribir codigo hasta que el usuario confirme.**

Si la complejidad es TRIVIAL, saltar al Paso 9 directamente (aplicar).
Si la complejidad es MODERADO, ejecutar Paso 7 (TDD) + Paso 9 (aplicar). Sin SDD.
Si la complejidad es SUSTANCIAL, ejecutar todos: TDD → SDD → Aplicar.

## Paso 7: TDD RED — Escribir tests que describen el comportamiento deseado

**Ejecutar para MODERADO y SUSTANCIAL. Saltar solo para TRIVIAL.**

> **Principio**: Si no puedes expresar el comportamiento deseado en un test,
> no estas listo para implementar. Los tests son la especificacion ejecutable.

### Paso 7.1: Identificar escenarios de test

A partir de la descripcion de la tarea y el Brief, listar los escenarios que
el codigo debe cubrir. Incluir:

- **Happy path**: el flujo normal funciona
- **Edge cases**: limites, valores vacios, timeouts
- **Error paths**: que pasa cuando falla X
- **Concurrencia**: operaciones simultaneas o en rapida sucesion
- **State transitions**: cada transicion del state machine
- **Regression**: los bugs conocidos que estamos arreglando (de Engram)

Imprimir la lista al usuario:
```
[TDD] Escenarios identificados (N):
  1. Happy path: jugador busca → bot empareja en 5s → duelo creado
  2. Play again: duelo resuelve → rejoin → bot empareja de nuevo
  3. Stale state: bot inDuel stale → retry → match exitoso
  4. Cancel + rejoin: mismo game type → match limpio
  5. Cancel + rejoin: diferente game type → no cross-contamination
  ...
```

**Property tests (opcional, recomendado para funciones puras)**:
Para funciones con input space grande (BigInt seeds, fee math), considerar property-based tests con `fast-check`.
Ver `test-driven-development/references/property-based-testing.md` para setup y ejemplos.

### Paso 7.2: Escribir tests (RED)

Escribir los tests usando el framework del proyecto (Vitest para worker, Vitest+RTL
para frontend). Los tests DEBEN:

1. Usar la implementacion REAL de dependencias internas (ej: `MatchmakingQueue`)
   en vez de mocks, cuando sea posible
2. Mockear SOLO dependencias externas (RPC, DB, WS connections)
3. Usar `vi.useFakeTimers()` para controlar timers
4. Describir el comportamiento DESEADO, no la implementacion actual
5. Incluir al menos 1 test que FALLA con el codigo actual (el bug que estamos arreglando)

```
[TDD] Escribiendo tests...
[TDD] Test file: apps/worker/src/matchmaking/bot.test.ts
[TDD] Tests escritos: N
```

**Por capa del stack** (ver `test-driven-development/references/tdd-per-layer.md`):
- **Worker**: `vi.fn()` factories, real `MatchmakingQueue`, mock solo I/O (`duelCreator`, `sessions`, `publicClient`)
- **Contracts**: `node:test` + `assert`, fixture chain `deployFixture -> withDepositsFixture -> withActiveDuelFixture`
- **Frontend**: pure function testing (reducers, resolvers), message builder helpers

### Paso 7.3: Ejecutar tests (verificar RED)

```bash
cd apps/worker && npx vitest run src/path/to/test.ts
```

Reportar resultados:
```
[TDD] Resultados RED: X pasan, Y FALLAN
[TDD] Tests que fallan (esperado — son los bugs):
  - test 2.2: "bot retries on stale inDuel" → bot:skip_busy, no retry
  - test 3.3: "cross-game contamination" → matched into wrong game type
[TDD] Fase RED completada — Y tests definen el comportamiento deseado
```

**Si TODOS los tests pasan en RED**: algo esta mal. O los tests no cubren el bug,
o el bug ya esta corregido. Revisar los escenarios antes de continuar.

**Gate**: Los tests RED DEBEN compilar y ejecutarse. Si no compilan, corregir
los tests (no el codigo de produccion) antes de continuar.

---

## Paso 8: SDD Pipeline (solo SUSTANCIAL)

**Saltar este paso si la complejidad es TRIVIAL o MODERADO.**

Ejecutar SDD en orden. Cada fase se reporta:

```
━━━ Paso 8/11: SDD Pipeline ━━━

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

## Paso 9: Aplicar — GREEN (hacer que los tests pasen)

Ejecutar las tasks del SDD (o aplicar directamente si MODERADO). Por cada task/archivo:

> **Objetivo**: el MINIMO codigo necesario para que los tests del Paso 7 pasen.
> No optimizar, no refactorizar, no sobre-disenar. Solo GREEN.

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

## Paso 10: REFACTOR — Simplificar manteniendo tests verdes

**Ejecutar para MODERADO y SUSTANCIAL. Saltar para TRIVIAL.**

Despues de GREEN, revisar el codigo implementado:

1. Eliminar duplicacion
2. Extraer funciones/modulos si hay logica repetida
3. Renombrar variables para claridad
4. Simplificar condicionales

**Regla de oro**: los tests del Paso 7 DEBEN seguir pasando despues de cada
cambio de refactor. Si un test falla, revertir el cambio.

```
[TDD] REFACTOR: simplificando...
[TDD] Tests despues de refactor: X/Y pasan ✓
```

**Validacion avanzada (opcional)**:
Ejecutar mutation testing (`npx stryker run`) para verificar que los tests detectan faults reales, no solo cubren lineas.
Ver `test-driven-development/references/mutation-testing.md` para config y targets.

## Paso 11: Verificar (solo SUSTANCIAL)

**Saltar este paso si la complejidad es TRIVIAL o MODERADO.**

```
━━━ Paso 11/11: Verificar ━━━

[SDD] Ejecutando sdd-verify contra spec...
[SDD] Verificacion: X/Y requisitos cumplidos
[TDD] Tests finales: X/Y pasan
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

1. **Skills SIEMPRE, TDD para MODERADO+, SDD solo SUSTANCIAL** — skills (Pasos 1-5) siempre. TDD (Paso 7) para MODERADO y SUSTANCIAL. SDD (Paso 8) solo SUSTANCIAL.
2. **TDD antes de SDD** — los tests describen el comportamiento deseado ANTES de disenar la solucion. SDD planifica COMO resolver lo que los tests ya validaron.
3. **RED obligatorio** — al menos 1 test DEBE fallar en la fase RED. Si todos pasan, los tests no cubren el bug.
4. **Verbosidad obligatoria** — cada paso imprime output visible. Sin silencio.
5. **CADA skill evaluada** — todas las skills de AGENTS.md aparecen como MATCH o SKIP.
6. **Brief es contrato** — violar una regla del brief es un bug.
7. **Deep-read es obligatorio** — al tocar una capa con skills Soporte, leer ANTES de editar.
8. **No codigo de produccion sin tests** — para MODERADO+, NO escribir codigo de produccion hasta que existan tests que fallen (Paso 7 completado).
9. **GREEN = minimo** — en Paso 9, solo el codigo minimo para que los tests pasen. No sobre-disenar.
10. **REFACTOR sin romper** — en Paso 10, cada cambio de refactor debe mantener tests verdes. Si un test falla, revertir.
11. **SDD artifacts se reusan** — si ya existen, no regenerar (salvo obsoletos).
12. **Engram siempre** — leer antes, guardar despues.
13. **No sobre-ingenieria** — TDD para un typo es over-engineering. Clasificar complejidad primero.
