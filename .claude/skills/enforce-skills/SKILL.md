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

## Pipeline completo (13 pasos)

```
[0]  Verificar rama git (CLAUDE.md prohíbe trabajar en main)
[1]  Parsear tarea
[2]  Inventario de skills            ← Fase 1
[3]  Clasificar y leer Core          ← Fase 1
[4]  Buscar contexto Engram
[5]  Compilar y presentar Brief (incluye filtro senior)
[6]  Confirmar con usuario
[7]  TDD RED: escribir tests que describen el comportamiento deseado
[8]  SDD: explorar + proponer + spec + design + tasks   ← solo SUSTANCIAL
[9]  Aplicar (GREEN para MODERADO+, fix directo para TRIVIAL)   ← Fases 2, 3, 4
[10] REFACTOR: simplificar manteniendo tests verdes (incluye filtro senior)
[11] SDD: verificar                                     ← solo SUSTANCIAL
[12] Desglose final en lenguaje simple                  ← MODERADO+, opcional TRIVIAL
[13] Guardar aprendizajes en Engram (mem_save)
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
| **TRIVIAL** | 1 archivo, fix puntual, typo, traduccion, ajuste CSS | Pasos 0-6 (brief) + 9 (fix directo) + 13 (mem_save si hay aprendizaje). Desglose (Paso 12) opcional — si el diff se entiende solo, saltar. Sin TDD ni SDD. |
| **MODERADO** | 2-3 archivos, feature localizada, refactor acotado | Pasos 0-7 (brief + TDD RED) + 9 (GREEN) + 10 (REFACTOR) + 12 (desglose) + 13 (mem_save). Sin SDD formal. |
| **SUSTANCIAL** | 3+ archivos, feature cross-cutting, cambio arquitectural | Pipeline completo 0-13 con TDD + SDD. Desglose (Paso 12) obligatorio. |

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
━━━ Paso N/12: [Nombre del paso] ━━━
```

Dentro de cada paso, cada accion individual se reporta con prefijo:

| Prefijo | Significado |
|---------|-------------|
| `[GIT]` | Verificacion o accion sobre rama git |
| `[MATCH]` | Skill detectada por trigger o archivo |
| `[SKIP]` | Skill descartada (no matchea) — solo se imprime con `--verbose-skills` |
| `[READ]` | Leyendo archivo de skill completo |
| `[DEEP]` | Deep-read de skill Soporte al tocar esa capa |
| `[RECALL]` | Recargando skill por patron desconocido |
| `[EVOLVE]` | Skill con gap detectado |
| `[ENGRAM]` | Operacion de memoria persistente |
| `[TDD]` | Test-Driven Development operation |
| `[SDD]` | Operacion del pipeline SDD |
| `[SENIOR]` | Filtro senior — gate de validacion (¿Apple/MS/Google?) |
| `[CTX7]` | Consulta de doc oficial via Context7 (libreria/framework) |
| `[WEB]` | Busqueda web (issue trackers, blog posts, errores concretos) |
| `[OUTPUT]` | Desglose final en lenguaje simple para el director |

### Verbosidad de SKIPs (opt-in)

Por defecto, el inventario de skills (Paso 2) imprime SOLO los `[MATCH]` y un agregado al final:

```
[MATCH] frontend-web3 — trigger: "USDC deposit/withdraw"
[MATCH] usdc-erc20-approval — trigger: "approve USDC, deposit flow"
... (8 matches en total)

Skills detectadas: 8 | Descartadas: 84 (no matchean)
```

Para depurar el matcher, invocar con flag `--verbose-skills`. Eso lista CADA skill descartada con su razon. Razon: con 90+ skills, listar todos los SKIPs es ruido por defecto.

### Ejemplo de output esperado

```
━━━ Paso 0/12: Verificar rama git ━━━
[GIT] Rama actual: feature/deposit-flow ✓ (no es main)

━━━ Paso 1/12: Parsear tarea ━━━
Descripcion: Implementar deposit flow USDC en frontend
Archivos inferidos: apps/web/src/wallet/**, apps/web/src/shared/**
Conceptos: USDC, deposit, approve, Wagmi, wallet

━━━ Paso 2/12: Inventario de skills ━━━
Leyendo AGENTS.md para match de triggers + archivos...

[MATCH] frontend-web3         — trigger: "USDC deposit/withdraw"
[MATCH] usdc-erc20-approval   — trigger: "approve USDC, deposit flow"
[MATCH] shadcn-ui             — archivo: apps/web/src/components/**
[MATCH] tailwind-v4-shadcn    — archivo: apps/web/**
[MATCH] next-best-practices   — trigger: "Next.js App Router"

Skills detectadas: 8 | Descartadas: 84 (no matchean — usar --verbose-skills para detalle)

━━━ Paso 3/12: Clasificar y leer Core ━━━
Core (lectura completa ahora):
[READ] frontend-web3          — post-training (AGENTS.md §Post-training Skills) + archivo principal
[READ] usdc-erc20-approval    — post-training + trigger directo

Soporte (deep-read al tocar esa capa):
  shadcn-ui, tailwind-v4-shadcn, next-best-practices, clean-code...

━━━ Paso 4/12: Buscar contexto Engram ━━━
[ENGRAM] mem_context → 3 observaciones recientes
[ENGRAM] mem_search("sdd/deposit-flow") → no encontrado
[ENGRAM] mem_search("deposit USDC") → 1 resultado (id: 847)
[ENGRAM] mem_get_observation(847) → decision previa sobre approval flow

━━━ Paso 5/12: Compilar y presentar Brief ━━━
... (brief)
[SENIOR] Filtro senior aplicado al plan: ✓ (¿Apple/MS/Google validaria?)
```

Por defecto se imprimen solo los `[MATCH]`. Para listar TODOS los skills evaluados (`[MATCH]` y `[SKIP]`), invocar con `--verbose-skills`.

---

## Fuentes externas (web + Context7) — capacidad transversal

Las skills cargadas son la fuente primaria, pero el cutoff de entrenamiento del modelo y el drift de versiones obligan a complementar con fuentes oficiales actualizadas en momentos concretos.

### Cuando consultar

| Situacion | Fuente preferida |
|-----------|------------------|
| Skill marcada como **post-training** en `AGENTS.md § Post-training Skills` | Context7 (verificar version actual de la libreria) |
| Skill con `Verificado: <fecha>` y la fecha es vieja (heuristica: > 3 meses) | Context7 + web |
| Bug con mensaje de error exacto buscable | Web (GitHub issues, Stack Overflow) |
| Test RED falla por razon distinta a la esperada (Paso 7.3) | Web + Context7 |
| Patron `[RECALL]` no cubierto por skills cargadas (Paso 9) | Context7 si es libreria/framework, web si es patron general |
| Bug en libreria upstream (ejemplo: `@rocketh/proxy`, issue #246) | Web (GitHub issues del repo upstream) — ANTES de implementar workaround |
| Skill con gap detectado `[EVOLVE]` (Paso 9 Fase 4) | Context7 + web → alimentan `update-skills` o `learn` |

### Cuando NO consultar

- Tarea TRIVIAL (typo, traduccion, ajuste CSS) → over-engineering.
- Conceptos genericos estables: clean-code, SOLID, error handling, testing patterns.
- Skill cargada cubre el tema y esta fresca (`Verificado:` reciente).

### Como reportar

```
[CTX7] Consultando doc oficial: <libreria> <feature>
[CTX7] Encontrado: <hallazgo en 1 linea>

[WEB] Buscando: "<query exacta>"
[WEB] Fuente: <URL del issue/post>
[WEB] Hallazgo: <que aporta al problema>
```

### Decision sobre `Verificado:` en frontmatter

Las skills usan `Verificado: <fecha>` informalmente en su contenido (no en frontmatter parseable). El pipeline trata esa marca como **heuristica humana**, no como gate automatico — si ves una skill core con fecha vieja, activa `[CTX7]` antes de aplicar sus reglas a ciegas. Cambiar esto a campo de frontmatter parseable es un proyecto aparte (afectaria 90+ skills) y queda fuera de scope de este pipeline.

### Citar la fuente en el desglose final

Si Context7 o web aportaron al resultado, incluir la fuente en el Paso 12 (desglose) bajo "Fuentes consultadas". Da trazabilidad al director.

## Paso 0: Verificar rama git

`CLAUDE.md` prohibe trabajar en `main`. Antes de hacer NADA, verificar la rama actual:

```bash
git rev-parse --abbrev-ref HEAD
```

| Resultado | Accion |
|-----------|--------|
| `main` | BLOQUEAR. Proponer nombre de rama (`feature/<change-name>`, `fix/<bug>`, `refactor/<scope>`, `chore/<scope>`) y crearla con `git checkout -b`. |
| Otra | Continuar al Paso 1. |

Imprimir:
```
[GIT] Rama actual: <rama> ✓
```

o, si esta en main:
```
[GIT] Rama actual: main → BLOQUEADO
[GIT] Crear rama feature/<change-name>? (y/n)
```

**Nunca** modificar archivos hasta tener una rama distinta de `main`.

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

**D. Prioridad** — skills listadas en la seccion `## Post-training Skills` de `AGENTS.md` van primero. Esa seccion enumera skills cuyo conocimiento es posterior al cutoff del modelo (Next.js 16, Tailwind v4, Wagmi v2, Zod 4, etc.) — son las mas criticas porque el modelo no las domina por default.

Imprimir solo `[MATCH]` con razon (formato compacto). Al final:
```
Skills detectadas: N | Descartadas: M (no matchean — usar --verbose-skills para detalle)
```

Con `--verbose-skills`, imprimir tambien CADA `[SKIP]` con razon para depurar el matcher.

## Paso 3: Clasificar y leer Core

Separar en dos tiers:

| Tier | Criterio | Accion |
|------|----------|--------|
| **Core** | Post-training (ver `## Post-training Skills` en AGENTS.md) + las que tocan archivos principales de la tarea | `Read(".claude/skills/{id}/SKILL.md")` completo AHORA |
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

### Filtro senior (gate obligatorio antes de presentar)

`CLAUDE.md` exige aplicar el filtro senior antes de cada accion. Antes de mostrar el brief al usuario:

```
[SENIOR] Revisando el plan: ¿un ingeniero de Apple/Microsoft/Google validaria este enfoque?
  - Conceptos correctos vs atajos: ✓
  - Trade-offs explicitos: ✓
  - Anti-patrones evitados: ✓
  - Si algun punto falla → replantear ANTES de mostrar el brief
```

Si el filtro pasa, mostrar el brief al usuario. Si no, replantear primero y volver a aplicarlo.

## Paso 6: Confirmar

Presentar el brief con la complejidad clasificada. Preguntar segun nivel:

- **TRIVIAL**: `"Brief compilado con N skills. Aplicar fix directo?"`
- **MODERADO**: `"Brief compilado con N skills. Aplicar con Deep-read?"`
- **SUSTANCIAL**: `"Brief compilado con N skills. Proceder con TDD + SDD pipeline?"`

**No escribir codigo hasta que el usuario confirme.**

Flujo segun nivel:
- **TRIVIAL**: saltar al Paso 9 (aplicar fix directo) → Paso 12 (guardar aprendizajes Engram si los hay). Sin TDD ni SDD ni REFACTOR.
- **MODERADO**: Paso 7 (TDD RED) → Paso 9 (GREEN) → Paso 10 (REFACTOR) → Paso 12. Sin SDD.
- **SUSTANCIAL**: Paso 7 → Paso 8 (SDD) → Paso 9 → Paso 10 → Paso 11 (verify) → Paso 12.

## Paso 7: TDD RED — Escribir tests que describen el comportamiento deseado

**Ejecutar para MODERADO y SUSTANCIAL. Saltar solo para TRIVIAL.**

> **Principio**: Si no puedes expresar el comportamiento deseado en un test,
> no estas listo para implementar. Los tests son la especificacion ejecutable.

### Paso 7.1: Identificar escenarios de test

**Antes de listar**, dos consultas combinadas:

1. **Engram especifico del modulo bajo test** (DISTINTA de la busqueda generica del Paso 4 — aqui se buscan bugs previos, regressions y patrones de test ya establecidos):
```
[ENGRAM] mem_search("bugfix/{modulo}", project: "cryptoduels")
[ENGRAM] mem_search("test patterns {modulo}", project: "cryptoduels")
```

2. **Web (issue tracker upstream) si el bug bajo test toca una libreria externa**. Antes de reinventar un workaround, comprobar si el repo upstream tiene issue abierto o fix mergeado. Ejemplo concreto: PR #246 (`@rocketh/proxy`) — el repo upstream puede tener el fix antes que tu reimplementacion:
```
[WEB] Buscando: site:github.com <libreria-upstream> "<error exacto>"
```

Si hay matches, leer con `mem_get_observation(id)` o el issue/PR correspondiente y anadir los escenarios de regresion / casos cubiertos por upstream.

A partir de la descripcion de la tarea, el Brief, y los hallazgos Engram, listar los escenarios que el codigo debe cubrir. Incluir:

- **Happy path**: el flujo normal funciona
- **Edge cases**: limites, valores vacios, timeouts
- **Error paths**: que pasa cuando falla X
- **Concurrencia**: operaciones simultaneas o en rapida sucesion
- **State transitions**: cada transicion del state machine
- **Regression**: los bugs conocidos que estamos arreglando (de Engram — Paso 4 + busqueda especifica de este Paso 7.1)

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
━━━ Paso 8/12: SDD Pipeline ━━━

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

## Paso 9: Aplicar

Modos segun complejidad:

| Nivel | Modo | Objetivo |
|-------|------|----------|
| **TRIVIAL** | Fix directo | Aplicar el cambio puntual (typo, traduccion, ajuste CSS). NO hay tests previos: salir al Paso 12 al terminar. |
| **MODERADO / SUSTANCIAL** | GREEN (TDD) | El MINIMO codigo necesario para que los tests del Paso 7 pasen. NO optimizar, NO refactorizar, NO sobre-disenar — eso vive en el Paso 10. |

### Deep-read (Fase 2)
Antes de tocar un archivo, dos acciones combinadas:

1. **Skill Soporte** — revisar la tabla de Soporte y deep-read de la skill que corresponda:
```
[DEEP] Leyendo skill shadcn-ui para archivo wallet/DepositForm.tsx...
```

2. **Engram especifico del modulo** — buscar memorias del modulo concreto que se va a tocar. Es DISTINTA de la busqueda generica del Paso 4: aqui el alcance es el modulo bajo edicion (no la tarea entera):
```
[ENGRAM] mem_search("{modulo o feature}", project: "cryptoduels")
[ENGRAM] mem_search("bugfix/{modulo}", project: "cryptoduels")
```

Si hay matches, leer con `mem_get_observation(id)` y aplicar lo aprendido (gotchas, decisiones previas, anti-patrones del modulo) ANTES de editar.

Este paso captura conocimiento que el Paso 4 no encontro porque no sabias aun que ibas a tocar este modulo concreto.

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

### Filtro senior (gate obligatorio antes de cerrar el refactor)

```
[SENIOR] Revisando el codigo final: ¿un ingeniero de Apple/Microsoft/Google validaria este resultado?
  - Cumple convenciones de CLAUDE.md (tamaño archivo, naming, screaming arch): ✓
  - Sin atajos que silencian errores (`as any`, `@ts-ignore`, etc.): ✓
  - Manejo explicito de edge cases: ✓
  - Si algun punto falla → corregir ANTES de avanzar al siguiente paso
```

## Paso 11: Verificar (solo SUSTANCIAL)

**Saltar este paso si la complejidad es TRIVIAL o MODERADO.**

```
━━━ Paso 11/12: Verificar ━━━

[SDD] Ejecutando sdd-verify contra spec...
[SDD] Verificacion: X/Y requisitos cumplidos
[TDD] Tests finales: X/Y pasan
[SDD] Pendientes: (listar si hay)
```

Guardar resultado en Engram: `sdd/{change-name}/verify-report`

## Paso 12: Desglose final en lenguaje simple

**Obligatorio para MODERADO y SUSTANCIAL. Opcional TRIVIAL** (si el diff se entiende solo, saltar — typo, traduccion).

El desglose es **output al director**, no a memoria. Diferente proposito que `mem_save` (Paso 13): aqui explicas lo realizado en lenguaje simple para que el director entienda y pueda pedir ajustes ANTES de cerrar la tarea con `mem_save`.

### Estructura fija (4 secciones)

```
[OUTPUT] Desglose final

### Que pasaba
<problema en lenguaje simple, sin jerga. 2-4 frases.>

### Como se abordo
<decisiones tomadas y alternativas descartadas. Cita skills/fuentes externas usadas.
Si hubo bifurcaciones, explicar por que se eligio una via y no otra.>

### Como se cerro
<resultado verificable: tests verdes, archivos cambiados, comando ejecutado, URL desplegada,
PR abierto. Datos concretos que el director pueda comprobar.>

### Resumen
<1-2 frases finales que un newcomer entienda sin contexto previo.>

### Fuentes consultadas (si aplica)
- Context7: <libreria> <feature>
- Web: <URL/issue concreto>
```

### Principio sobre vocabulario

Cualquier termino de dominio (blockchain, async, Redis, smart contract, etc.) se define una vez entre parentesis la primera vez que aparece. Ejemplo correcto:

> "El bug estaba en el VRF callback (la funcion que llama el oraculo de aleatoriedad cuando ya tiene el numero generado). Si llegaba tarde..."

NO usar listas cerradas de jerga prohibida — el principio es abierto: si el lector no es ingeniero del stack, todo termino tecnico cuenta como dominio y se explica.

### Si el director pide ajustes

Si tras leer el desglose el director pide modificar algo:
1. Aplicar el ajuste (volver al Paso 9 o Paso 10 segun corresponda).
2. Re-ejecutar el filtro senior del Paso 10 si tocaste codigo.
3. Volver al Paso 12 con el desglose actualizado.
4. Solo despues de aprobacion → Paso 13 (`mem_save`).

Razon: si guardas en Engram antes de los ajustes, las memorias reflejan trabajo ya superado.

## Paso 13: Guardar aprendizajes en Engram (`mem_save`)

**Obligatorio para TODOS los niveles** (TRIVIAL, MODERADO, SUSTANCIAL). Despues de presentar el desglose y aplicar ajustes si los hubo, guardar lo aprendido en ESTA tarea con `mem_save` — uno o varios, segun haya hallazgos.

> **NO confundir con `mem_session_summary`**: esto NO cierra la sesion. El comando `/enforce-skills` se invoca multiples veces por sesion; el cierre de sesion es aparte y vive en `CLAUDE.md` global. Aqui solo persistimos lo aprendido en la tarea concreta para que futuras invocaciones lo encuentren.

### Que guardar

Self-check: "¿En esta tarea tome una decision, arregle un bug, aprendi algo no obvio, o establecimos una convencion? Si si → `mem_save` AHORA."

Tipos validos (`type` de `mem_save`):
- `decision` — decision arquitectural, eleccion de libreria, tradeoff resuelto.
- `bugfix` — bug fix con root cause documentado.
- `pattern` — patron establecido (naming, estructura, convencion).
- `discovery` — hallazgo no obvio, gotcha, edge case.
- `architecture` — cambio estructural relevante.
- `config` — cambio de configuracion o entorno.

Si la tarea no produjo ninguno de estos, no guardar nada. La tarea TRIVIAL puede salir sin save.

### Formato

```
━━━ Paso 12/12: Guardar aprendizajes Engram ━━━

[ENGRAM] mem_save:
  title: "Verbo + que (corto, buscable)"
  type: decision | bugfix | pattern | discovery | architecture | config
  scope: project
  topic_key: "categoria/slug-estable" (ej: "matchmaking/bot-pairing", "deploy/ronin-saigon")
  content:
    Que: una frase, que se hizo
    Por que: motivacion (user request, bug, performance)
    Donde: archivos/paths afectados
    Aprendido: gotchas, edge cases, sorpresas (si aplica)
```

Si la siguiente invocacion del pipeline toca ESE topico, el Paso 4 (busqueda Engram) lo encontrara y enriquecera el Brief automaticamente.

### Que NO va aqui

- Resumen de sesion completo → eso es `mem_session_summary`, lo gestionas fuera del comando.
- Cosas obvias del codebase (las recuperas leyendo).
- Detalles efimeros de la tarea (estado en progreso, contexto temporal).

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

1. **Rama git distinta de main** — Paso 0 obligatorio. `CLAUDE.md` prohibe trabajar en `main`. Si esta en main, BLOQUEAR y proponer rama.
2. **Filtro senior es gate** — al final del Paso 5 (plan) y Paso 10 (codigo): "¿un ingeniero de Apple/Microsoft/Google validaria esto?". Si NO, replantear antes de avanzar.
3. **Skills SIEMPRE, TDD para MODERADO+, SDD solo SUSTANCIAL** — skills (Pasos 1-5) siempre. TDD (Paso 7) para MODERADO y SUSTANCIAL. SDD (Paso 8) solo SUSTANCIAL.
4. **TDD antes de SDD** — los tests describen el comportamiento deseado ANTES de disenar la solucion. SDD planifica COMO resolver lo que los tests ya validaron.
5. **RED obligatorio** — al menos 1 test DEBE fallar en la fase RED. Si todos pasan, los tests no cubren el bug.
6. **Verbosidad obligatoria, SKIPs opt-in** — cada paso imprime output visible. SKIPs solo con `--verbose-skills` para no saturar la consola con 80+ lineas por defecto.
7. **Brief es contrato** — violar una regla del brief es un bug.
8. **Deep-read es obligatorio** — al tocar una capa con skills Soporte, leer ANTES de editar.
9. **No codigo de produccion sin tests** — para MODERADO+, NO escribir codigo de produccion hasta que existan tests que fallen (Paso 7 completado).
10. **GREEN = minimo (MODERADO+) / fix directo (TRIVIAL)** — en Paso 9, solo el codigo minimo para que los tests pasen. TRIVIAL aplica el cambio directamente porque no hay tests previos.
11. **REFACTOR sin romper** — en Paso 10, cada cambio de refactor debe mantener tests verdes. Si un test falla, revertir.
12. **SDD artifacts se reusan** — si ya existen, no regenerar (salvo obsoletos).
13. **Engram en pasos intermedios** — buscar contexto en Paso 4 (generico de la tarea), Paso 7.1 (especifico del modulo bajo test) y Paso 9 Deep-read (especifico del modulo bajo edicion). Guardar aprendizajes con `mem_save` en Paso 13 (NO `mem_session_summary` — ese es de cierre de sesion, vive aparte y `/enforce-skills` se invoca varias veces por sesion).
14. **Fuentes externas cuando aporta valor** — Context7 para doc oficial de libs, web para bugs/issues upstream. Activar segun la tabla de criterios de la seccion `Fuentes externas`. NO activar en TRIVIAL ni cuando la skill cubre el tema y esta fresca. Citar la fuente en el desglose del Paso 12.
15. **Desglose final en lenguaje simple** — Paso 12 obligatorio en MODERADO+, opcional TRIVIAL. Estructura fija: Que pasaba / Como se abordo / Como se cerro / Resumen + fuentes consultadas. Cualquier termino de dominio se define entre parentesis la primera vez. Va ANTES de `mem_save` (Paso 13) para que el director pueda pedir ajustes antes de cerrar.
16. **No sobre-ingenieria** — TDD para un typo es over-engineering. Clasificar complejidad primero.

---

## Techo de tamano y refactor pendiente

Este archivo supera 700 lineas (techo blando). Antes de anadir la siguiente seccion sustancial, mover ejemplos largos (output del pipeline, formatos detallados de Brief/desglose) a `references/` subdirectorio y dejar `SKILL.md` como indice + reglas. Se acepta el bloat actual como deuda explicita.
