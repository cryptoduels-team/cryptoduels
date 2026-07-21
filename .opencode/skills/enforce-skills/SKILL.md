---
name: enforce-skills
version: "2.0.0"
verified: 2026-07-18
description: >-
  Pipeline unificado: carga skills (4 fases) + grill gate (alineacion + domain
  model) + TDD (tests primero) + SDD (Spec-Driven Development). Orchestrator
  delega todo trabajo pesado a sub-agentes via task(). Grill alinea QUE
  construir. TDD define el comportamiento deseado en tests ANTES de implementar.
  SDD planifica COMO resolver lo que TDD valida. Verboso por defecto. Usar como
  /enforce-skills <descripcion de tarea>.
trigger: "cuando inicies una tarea multi-archivo o necesites cargar skills antes de implementar"
scope: root
auto_invoke:
  - "iniciar tarea compleja"
  - "cargar skills"
  - "crea"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, WebFetch, Task
---

# Enforce Skills — Pipeline agnóstico (host-independiente, orchestrator delega)

## Problema

Sin carga explicita, las skills se ignoran y se implementa desde pre-training.
Sin TDD, se implementa a ciegas y los bugs se descubren en produccion.
Sin SDD, se implementa sin plan. Este comando fuerza los tres en un pipeline unico y reporta cada paso al usuario.

## Principio de diseño: Orchestrator delega, sub-agentes ejecutan

> **Regla fundamental**: el orquestador es un COORDINADOR, no un ejecutor. Mantiene un hilo de conversación delgado y delega TODO el trabajo pesado a sub-agentes via `task()`. El orquestador NUNCA lee archivos de skill completos, NUNCA escribe código de producción, NUNCA ejecuta tests directamente. Solo coordina, presenta resultados y toma decisiones de routing.

### Qué delega el orquestador vs qué hace inline

| Acción | Inline (orquestador) | Delegate (sub-agente via `task()`) |
|--------|---------------------|-----------------------------------|
| Verificar rama git (Paso 0) | ✅ Bash `git rev-parse` | — |
| Parsear tarea (Paso 1) | ✅ Extraer del contexto | — |
| Inventario de skills (Paso 2) | ✅ Leer AGENTS.md, match triggers | — |
| Clasificar y leer Core (Paso 3) | ✅ Clasificar tiers | — |
| Buscar contexto Engram (Paso 4) | ✅ mem_search + mem_get | — |
| Compilar Brief (Paso 5) | — | ✅ `sdd-explore` o task genérico |
| Confirmar con usuario (Paso 6) | ✅ `question` tool | — |
| Grill gate (Paso 6.5) | — | ✅ `sdd-explore` o task genérico |
| TDD RED (Paso 7) | — | ✅ `sdd-apply` o `general` |
| SDD Pipeline (Paso 8) | — | ✅ `sdd-explore/propose/spec/design/tasks` |
| Aplicar GREEN (Paso 9) | — | ✅ `sdd-apply` |
| REFACTOR (Paso 10) | — | ✅ `sdd-apply` |
| Verificar (Paso 11) | — | ✅ `sdd-verify` |
| Narrativa final (Paso 12) | ✅ Generar desde resultados | — |
| Guardar Engram (Paso 13) | ✅ mem_save | — |

### Sub-agentes disponibles

| Sub-agente | Tipo | Uso en enforce-skills |
|------------|------|----------------------|
| `general` | General-purpose | Brief (Paso 5), Grill gate (Paso 6.5), TDD RED (Paso 7) |
| `sdd-explore` | SDD exploration | SDD fase explore/propose |
| `sdd-spec` | SDD specs | SDD fase spec |
| `sdd-design` | SDD design | SDD fase design |
| `sdd-tasks` | SDD tasks | SDD fase tasks |
| `sdd-apply` | SDD implementation | Aplicar GREEN (Paso 9), REFACTOR (Paso 10) |
| `sdd-verify` | SDD verification | Verificar (Paso 11) |
| `review-readability` | R2 Readability | Filtro senior alternativo |
| `review-reliability` | R3 Reliability | Filtro senior alternativo |

### Protocolo de delegación

Para CADA paso delegado:

1. **Preparar prompt**: compilar contexto mínimo necesario (brief, escenarios de test, artifacts SDD previos). NO pasar el contenido completo de skills — solo las reglas relevantes.
2. **Lanzar via `task()`**: `task(description: "Paso N: nombre", subagent_type: "tipo", prompt: "instrucciones concretas")`
3. **Recoger resultado**: el sub-agente devuelve status + output. El orquestador verifica que el output contiene lo esperado (asset existence check).
4. **Reportar**: imprimir `[STEP] Nombre → completado (N archivos, M tests, etc.)`
5. **Gatekeeper**: si el sub-agente falla o devuelve output incompleto → reintentar UNA vez con contexto corregido. Si falla de nuevo → BLOQUEO + escalar al director.

### State tracking

El orquestador mantiene un estado en memoria (no en disco) durante la ejecución:

```typescript
{
  changeName: string,
  complexity: 'TRIVIAL' | 'MODERADO' | 'SUSTANCIAL',
  branch: string,
  steps: {
    0: { status: 'done', branch: 'feature/xyz' },
    1: { status: 'done', description: '...', files: [...] },
    2: { status: 'done', skillsCore: [...], skillsSoporte: [...] },
    // ...
  },
  artifacts: {
    brief: { exists: true, topicKey: '...' },
    sddExplore: { exists: false },
    sddSpec: { exists: false },
    // ...
  }
}
```

## Pipeline completo (15 pasos, indices 0-13 con 6.5)

```
[0]    Verificar rama git                          ← INLINE (orquestador)
[1]    Parsear tarea                               ← INLINE (orquestador)
[2]    Inventario de skills                        ← INLINE (orquestador)
[3]    Clasificar y leer Core                      ← INLINE (orquestador)
[4]    Buscar contexto Engram                      ← INLINE (orquestador)
[5]    Compilar y presentar Brief                  ← DELEGAR a general/sdd-explore
[6]    Confirmar con usuario                       ← INLINE (question tool)
[6.5]  Grill gate: interrogatorio + domain model   ← DELEGAR a general
[7]    TDD RED: escribir tests                     ← DELEGAR a general/sdd-apply
[8]    SDD: explorar + proponer + spec + design    ← DELEGAR a sdd-* agents
[9]    Aplicar GREEN                               ← DELEGAR a sdd-apply
[10]   REFACTOR                                    ← DELEGAR a sdd-apply
[11]   SDD: verificar                              ← DELEGAR a sdd-verify
[12]   Narrativa final en lenguaje simple           ← INLINE (orquestador)
[13]   Guardar aprendizajes en Engram              ← INLINE (mem_save)
```

**El pipeline termina en el Paso 13.** No ejecuta enterprise-review ni ship automáticamente. Tras `mem_save`, el orquestador **usa `question` tool** para preguntar al director qué hacer después (ver "Cierre del pipeline" al final de este documento).

## Filosofia TDD-first

> Para guia detallada de TDD: cargar skill `test-driven-development` (escuelas Chicago/London, patrones avanzados, property-based testing, mutation testing).

> **Si no puedes simular el comportamiento deseado en un test, no estas listo
> para implementar.** Los tests son la especificacion ejecutable. SDD es el plan
> en palabras; TDD es el plan en codigo. Ambos se complementan: SDD dice QUÉ
> construir, TDD verifica que lo construido FUNCIONA antes de tocar produccion.

El flujo es siempre RED → GREEN → REFACTOR:
1. **RED**: Escribir tests que FALLAN (describen el comportamiento deseado)
2. **GREEN**: Implementar el minimo codigo para que pasen
3. **REFACTOR**: Simplificar sin romper tests

## Clasificacion de complejidad

En el Paso 1, clasificar la tarea en uno de tres niveles:

| Nivel | Criterio | Pipeline |
|-------|----------|----------|
| **TRIVIAL** | 1 archivo, fix puntual, typo, traduccion, ajuste CSS | Pasos 0-6 (brief) + 9 (fix directo) + 13 (mem_save si hay aprendizaje). Desglose (Paso 12) opcional — si el diff se entiende solo, saltar. Sin TDD ni SDD ni grill gate. |
| **MODERADO** | 2-3 archivos, feature localizada, refactor acotado | Pasos 0-7 (brief + TDD RED) + 8 (SDD) + 9 (GREEN) + 10 (REFACTOR) + 11 (verify) + 12 (desglose) + 13 (mem_save). Grill gate (6.5) si Brief marca `grill: needed`. |
| **SUSTANCIAL** | 4+ archivos, feature cross-cutting, cambio arquitectural | Pipeline completo 0-13 con grill gate (6.5) + TDD + SDD. Desglose (Paso 12) obligatorio. |

**Árbol de decisión** (resuelve el solapamiento en exactamente 3 archivos — evalúa en orden, primer match gana):
1. ¿1 archivo Y es typo/traducción/ajuste CSS? → **TRIVIAL**.
2. ¿2-3 archivos Y TODOS en el mismo directorio/capa? → **MODERADO**.
3. Cualquier otro caso (4+ archivos, O 3 archivos en directorios distintos, O toca a la vez contratos + frontend + worker) → **SUSTANCIAL**.

**Imprimir la clasificacion al usuario:**
```
Complejidad: TRIVIAL — 1 archivo, fix puntual. TDD/SDD no aplica.
Complejidad: MODERADO — 3 archivos, feature localizada. TDD + SDD + aplicar.
Complejidad: SUSTANCIAL — 8 archivos, feature cross-cutting. Pipeline TDD + SDD completo.
```

**TDD se aplica siempre que la complejidad sea MODERADO o superior.** Solo TRIVIAL se salta TDD
(typos, traducciones, ajustes CSS). SDD se aplica en MODERADO y SUSTANCIAL.
La carga de skills (Pasos 0-5: rama git + parsear + inventario + Core + Engram + brief) SIEMPRE se ejecuta.

---

## VERBOSIDAD OBLIGATORIA

Cada paso DEBE imprimir output visible. No es opcional. Formato:

```
━━━ Paso N/15: [Nombre del paso] ━━━
```

Dentro de cada paso, cada accion individual se reporta con prefijo:

| Prefijo | Significado |
|---------|-------------|
| `[GIT]` | Verificacion o accion sobre rama git |
| `[MATCH]` | Skill detectada por trigger o archivo |
| `[SKIP]` | Skill descartada (no matchea) |
| `[READ]` | Leyendo archivo de skill completo |
| `[DEEP]` | Deep-read de skill Soporte al tocar esa capa |
| `[RECALL]` | Recargando skill por patron desconocido |
| `[EVOLVE]` | Skill con gap detectado |
| `[ENGRAM]` | Operacion de memoria persistente |
| `[TDD]` | Test-Driven Development operation |
| `[SDD]` | Operacion del pipeline SDD |
| `[SENIOR]` | Filtro senior — gate de validacion (¿Apple/MS/Google?) |
| `[CTX7]` | Consulta de doc oficial via Context7 (libreria/framework) |
| `[WEB]` | Busqueda web (issue trackers, grep.app, blog posts, errores concretos) |
| `[LSP]` | Operacion de Language Server Protocol (diagnostics, goto, references, rename) |
| `[GRILL]` | Operacion del grill gate (Paso 6.5) — pregunta, decision, CONTEXT.md update, ADR |
| `[OUTPUT]` | Narrativa final en lenguaje simple para el director |

### Ejemplo de output esperado

Ver `references/output-example.md` para el ejemplo completo del pipeline ejecutado en una tarea concreta (deposit flow USDC).

---

## Fuentes externas (Context7 prioritario, web complementaria, estandares 2026)

Las skills cargadas son la fuente primaria, pero el cutoff de entrenamiento del modelo y el drift de versiones obligan a complementar con fuentes oficiales actualizadas. **Orden de prelacion**:

1. **Context7 PRIMERO** — siempre que la duda toque una libreria, framework, SDK, API o CLI (React, Next.js, Wagmi, Viem, Tailwind, Hardhat, etc.). Es la doc oficial actualizada, anterior a cualquier blog post o issue.
2. **Web SEGUNDO** — solo cuando Context7 no aporta o el problema es un bug concreto buscable por mensaje de error (GitHub issues del repo upstream, Stack Overflow, blog posts de mantenedores).
3. **Mejores practicas 2026** — al sintetizar info, priorizar siempre la version mas reciente del estandar/patron. Si una skill o un blog post cita una practica de 2024 y Context7 confirma cambio en 2025-2026, gana lo nuevo.

### Cuando consultar

| Situacion | Fuente principal | Fuente secundaria |
|-----------|------------------|-------------------|
| Skill en tier Core que toca libreria con version pinned en `package.json` (Next.js 16, Tailwind v4, Wagmi v2, Zod 4, etc.) | Context7 — verificar version actual y deltas | Web si Context7 no responde |
| Skill con `Verificado: <fecha>` vieja (> 3 meses) | Context7 — refrescar reglas | Web — confirmar con changelog upstream |
| Patron `[RECALL]` de libreria/framework (Paso 9) | Context7 — doc oficial | Web — complementar |
| Patron `[RECALL]` generico (no atado a libreria) | Web — patron de la industria | — |
| Test RED falla por razon distinta a la esperada (Paso 7.3) | Context7 — verificar API correcta | Web — buscar el mensaje exacto |
| Bug en libreria upstream con mensaje de error exacto | Web — GitHub issues del repo upstream | Context7 — confirmar API estable |
| Skill con gap detectado `[EVOLVE]` (Paso 9 Fase 4) | Context7 + web — alimentar `update-skills` o `learn` | — |
| Duda sobre "¿es esto la mejor practica HOY (2026)?" | Context7 — version actual de la libreria | Web — RFC, changelog, blog del mantenedor |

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

`AGENTS.md` prohibe trabajar en `main`. Antes de hacer NADA, verificar la rama actual:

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

**C. Transversales** — siempre incluir: `clean-code`, `ponytail` (minimalismo obligatorio en toda tarea de código). Adicionalmente, cargar `grill-with-docs` como transversal de domain-modeling: si existe `CONTEXT.md`, consultarlo para vocabulario; al resolver un termino de dominio durante la implementacion, actualizarlo inline (no batchear); ofrecer ADRs solo cuando los 3 criterios se cumplen (hard-to-reverse + surprising + real trade-off). Esta disciplina aplica en TODO nivel, incluso TRIVIAL si tocas terminos de dominio. El loop de grilling (interrogatorio interactivo) NO es transversal — es el gate condicional del Paso 6.5.

**D. Prioridad** — van primero las skills que cubren una libreria/framework/herramienta con version pinned en `package.json` (Next.js 16, Tailwind v4, Wagmi v2, Zod 4, etc.). Son las mas criticas porque su conocimiento es posterior al cutoff del modelo: el modelo no las domina por default y el drift de version es alto.

**E. Design skills obligatorias para UI** — si la tarea crea o modifica archivos `.tsx` con UI visible (no types/hooks/utilities), las siguientes skills MUST estar en el tier Core:
- `taste-skill` — Premium design standards
- `apple-experience` — Motion physics, psychology, micro-interactions
- `soft-skill` — Anti-generic-AI patterns

Failure to load these for UI work is a pipeline violation. GGA catchea design quality at commit time (rules D1-D6), but loading skills early produces better results than fixing at review time.

Imprimir solo `[MATCH]` con razon (formato compacto). Al final:
```
Skills detectadas: N | Descartadas: M (no matchean)
```

## Paso 3: Clasificar y leer Core

Separar en dos tiers:

| Tier | Criterio | Accion |
|------|----------|--------|
| **Core** | Cubre libreria con version pinned en `package.json` (conocimiento post-cutoff) + las que tocan archivos principales de la tarea | `Read(".opencode/skills/{id}/SKILL.md")` completo AHORA |
| **Soporte** | Match por archivo secundario, transversales, match parcial | Registrar con 1-2 reglas clave. Deep-read cuando se toque esa capa |

Imprimir `[READ] skill-id — razon` por cada Core leida.
Si el SKILL.md referencia `references/`, leer tambien.

### Conflict check

Si 2+ skills Core estan cargadas Y existe `.opencode/conflict-precedents.md`, consultar
para identificar conflictos conocidos entre ellas. Incluir las resoluciones relevantes
en la seccion "Reglas obligatorias" del Brief. Si el archivo no existe, omitir este
sub-paso (no es bloqueante).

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

**DELEGAR** a sub-agente `general` o `sdd-explore`. El orquestador prepara el prompt y lanza el sub-agente.

### Prompt para el sub-agente

```
Compilar el Brief de implementación para la tarea descrita a continuación.

Tarea: {descripción del Paso 1}
Archivos afectados: {lista del Paso 1}
Skills Core detectadas: {lista del Paso 3 — paths de SKILL.md}
Skills Soporte detectadas: {lista del Paso 3 — reglas clave}
Contexto Engram: {resultados del Paso 4}
Clasificación: {TRIVIAL|MODERADO|SUSTANCIAL}

Lee las skills Core desde sus paths y compila el Brief siguiendo el formato en:
references/brief-format.md

El Brief debe incluir:
1. Tabla Core/Soporte con reglas obligatorias por skill
2. Anti-patrones relevantes (clean-code, ponytail)
3. Contexto Engram (decisiones previas, bugs conocidos)
4. SDD Status (si existen artifacts previos)
5. Filtro senior gate (9 preguntas — ¿un ingeniero de Apple/MS/Google validaría esto?)

Si el Brief detecta que falta info clave (edge cases, ambigüedad en scope),
marca `grill: needed` para el Paso 6.5.

Devuelve el Brief completo como output de texto.
```

### Formato del Brief

Documentado en `references/brief-format.md`. Resumen: tablas Core/Soporte + Reglas obligatorias + Anti-patrones + Contexto Engram + SDD Status. Antes de presentar al director, aplicar `[SENIOR]` gate. Si no pasa el filtro, replantear primero.

### Respuesta del orquestador

Tras recibir el Brief del sub-agente:
1. Verificar que contiene las secciones esperadas (Core/Soporte, Reglas, Engram)
2. Imprimir `[STEP] Brief compilado — N skills, grill: needed/not-needed`
3. Presentar al director para confirmación (Paso 6)

## Paso 6: Confirmar

Presentar el brief con la complejidad clasificada. Preguntar segun nivel:

- **TRIVIAL**: `"Brief compilado con N skills. Aplicar fix directo?"`
- **MODERADO**: `"Brief compilado con N skills. Proceder con TDD + SDD pipeline?"`
- **SUSTANCIAL**: `"Brief compilado con N skills. Proceder con TDD + SDD pipeline?"`

**No escribir codigo hasta que el usuario confirme.**

## Paso 6.5: Grill Gate — Interrogatorio de alineacion + Domain Model

**Saltar para TRIVIAL. Ejecutar para SUSTANCIAL siempre. Ejecutar para MODERADO si el Brief marca `grill: needed`.**

**DELEGAR** a sub-agente `general`. El orquestador lanza el sub-agente con el Brief y los outputs del grill.

> **Source**: Matt Pocock's `grill-with-docs` skill (mattpocock/skills, 165k stars).
> Referencia completa: `.opencode/skills/grill-with-docs/SKILL.md`.

### Prompt para el sub-agente

```
Ejecutar el Grill Gate de alineación para la tarea descrita.

Tarea: {descripción}
Brief: {resultado del Paso 5}
CONTEXT.md: {path si existe, o "no existe"}

Lee .opencode/skills/grill-with-docs/SKILL.md para el protocolo completo.

El grill debe:
1. Hacer preguntas de alineación (una a la vez)
2. Validar terminología contra CONTEXT.md
3. Discutir edge cases concretos
4. Actualizar CONTEXT.md inline con términos resueltos
5. Crear ADRs solo si se cumplen los 3 criterios (hard-to-reverse + surprising + real trade-off)

Devuelve:
- Decisiones resueltas (lista)
- CONTEXT.md actualizado (path + cambios)
- ADRs creados (si aplica)
- Edge cases identificados
- Outputs listos para SDD (Paso 8)
```

### Respuesta del orquestador

Tras recibir el resultado del sub-agente:
1. Imprimir resumen del grill:
```
[GRILL] Shared understanding alcanzado:
  - Decisiones resueltas: N
  - CONTEXT.md: M terminos actualizados/creados
  - ADRs: K creados (o "0 — ninguno cumplio los 3 criterios")
  - Edge cases identificados: J
[GRILL] Outputs listos para SDD (Paso 8)
```
2. Guardar outputs en memoria para pasarlos al Paso 8

### Cuando se activa

| Nivel | ¿Grill? | Razon |
|-------|---------|-------|
| TRIVIAL | No | Fix puntual, no hay decisiones de diseño |
| MODERADO | Si el Brief marca `grill: needed` | Specs parcialmente claras, terminos fuzzy, edge cases sin resolver |
| SUSTANCIAL | Siempre | Feature complejo requiere alineacion antes de TDD |

El Brief (Paso 5) marca `grill: needed` cuando detecta:
- Terminos de dominio no definidos en CONTEXT.md (o CONTEXT.md no existe)
- Decisiones de arquitectura sin resolver
- Edge cases no claros
- Ambiguedad en el scope o relaciones entre modulos

### El loop de grilling

Reglas del interrogatorio:

1. **Una pregunta a la vez** — NUNCA multiple. Preguntar, esperar respuesta, continuar.
2. **Walk the decision tree** — resolver dependencias una por una. Algunas decisiones bloquean otras — resolver las que desbloquean mas primero.
3. **Recommended answer per question** — para cada pregunta, dar tu recomendacion basada en el codebase. El usuario acepta, rechaza o ajusta.
4. **Facts vs Decisions** — hechos se buscan en el codebase (no se preguntan). Decisiones pertenecen al usuario — poner cada una y esperar.
5. **No implementar** — el grill es para alinear, no para construir. No tocar codigo hasta shared understanding confirmado.

```
━━━ Paso 6.5/15: Grill Gate ━━━

[GRILL] Nivel: SUSTANCIAL → grill obligatorio
[GRILL] CONTEXT.md: no existe → se creara al primer termino resuelto
[GRILL] Pregunta 1/N: ¿Como se maneja el empate en un duelo de CoinFlip?
[GRILL] Recomendado: reenviar el duelo con nuevo seed VRF (no reembolsar)
[GRILL] → Usuario: "reenviar, pero max 3 reintentos"
[GRILL] CONTEXT.md += "Re-duel: duelo recreado con nuevo seed tras empate"
[GRILL] Pregunta 2/N: ...
```

### Domain modeling inline

Durante el grill, construir y sharpenar el domain model:

- **Challenge against glossary**: si un termino conflictua con CONTEXT.md, señalarlo. "Tu glossary define 'cancelacion' como X, pero parece significar Y — cual es?"
- **Sharpen fuzzy language**: proponer termino canonico cuando el usuario usa terminos vagos. "Dices 'cuenta' — te refieres a Player o a Wallet? Son cosas distintas."
- **Discuss concrete scenarios**: stress-test con edge cases que fuercen precision sobre los limites entre conceptos.
- **Cross-reference with code**: si el usuario dice X pero el codigo dice Y, surfacear la contradiccion.
- **Update CONTEXT.md inline**: cuando un termino se resuelve, actualizarlo AHORA (no batchear). Formato: ver `.opencode/skills/grill-with-docs/references/context-format.md`.
- **Offer ADRs sparingly**: solo cuando hard-to-reverse + surprising + real trade-off (los 3 deben cumplirse). Formato: ver `.opencode/skills/grill-with-docs/references/adr-format.md`.

### Output del grill

Al terminar, el agente tiene:
- **Decisiones resueltas** — cada branch del decision tree decidido
- **CONTEXT.md actualizado** — terminos sharpened, ubiquitous language
- **ADRs creados** — si aplicaron (solo con los 3 criterios)
- **Edge cases identificados** — escenarios stress-testeados

Estos son inputs directos para el Paso 8 (SDD):
- Decisiones resueltas → alimentan `sdd-explore` y `sdd-propose` (el "que" y "por que" ya alineados)
- CONTEXT.md actualizado → alimenta el spec (lenguaje de dominio sharpened)
- ADRs → alimentan `sdd-design` (decisiones arquitecturales ya documentadas)
- Edge cases → alimentan `sdd-tasks` (cobertura de escenarios)

Imprimir resumen del grill antes de continuar:
```
[GRILL] Shared understanding alcanzado:
  - Decisiones resueltas: N
  - CONTEXT.md: M terminos actualizados/creados
  - ADRs: K creados (o "0 — ninguno cumplio los 3 criterios")
  - Edge cases identificados: J
[GRILL] Outputs listos para SDD (Paso 8)
```

## Paso 7: TDD RED — Escribir tests que describen el comportamiento deseado

**Ejecutar para MODERADO y SUSTANCIAL. Saltar solo para TRIVIAL.**

> **Principio**: Si no puedes expresar el comportamiento deseado en un test,
> no estas listo para implementar. Los tests son la especificacion ejecutable.

**DELEGAR** a sub-agente `general` o `sdd-apply`. El orquestador prepara los escenarios y lanza el sub-agente.

### Prompt para el sub-agente

```
Escribir tests TDD RED para la tarea descrita. Estos tests deben FALLAR
con el código actual (la fase GREEN vendrá después).

Tarea: {descripción del Paso 1}
Brief: {resultado del Paso 5}
Escenarios de test: {lista del Paso 7.1 — el orquestador los generó}

Skills relevantes para testing:
- .opencode/skills/test-driven-development/SKILL.md
- .opencode/skills/vitest-worker-testing/SKILL.md (si worker)
- .opencode/skills/react-component-testing/SKILL.md (si frontend)
- .opencode/skills/solidity-testing/SKILL.md (si contracts)

Instrucciones:
1. Lee las skills de testing relevantes ANTES de escribir tests
2. Escribe tests usando el framework del proyecto (Vitest para worker, Vitest+RTL para frontend)
3. Tests deben usar implementación REAL de dependencias internas, mock solo I/O externo
4. Incluir al menos 1 test que FALLA con el código actual
5. Ejecutar los tests y reportar resultados (RED: X pasan, Y fallan)

Devuelve:
- Path del archivo de tests creado
- Número de tests escritos
- Resultado de ejecución (cuáles pasan, cuáles fallan — los que fallan son los bugs)
- Cualquier problema encontrado (API incorrecta, etc.)
```

### Respuesta del orquestador

Tras recibir el resultado:
1. Verificar que hay al menos 1 test que falla (RED gate)
2. Imprimir:
```
[TDD] Resultados RED: X pasan, Y FALLAN
[TDD] Tests que fallan (esperado — son los bugs):
  - test 2.2: "bot retries on stale inDuel" → bot:skip_busy, no retry
  - ...
[TDD] Fase RED completada — Y tests definen el comportamiento deseado
```
3. Si TODOS los tests pasan → algo está mal, revisar escenarios antes de continuar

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

3. **Graph query (code-review-graph) — tests existentes y dependencias del modulo**. El grafo estructural del codebase puede encontrar tests relacionados y mapear dependencias ANTES de escribir los tests nuevos, usando las MCP tools del grafo local:

**Salteo seguro**: Si no se puede llamar a las MCP tools del server `code-review-graph`, continuar sin el grafo. No bloquear el pipeline.
```
<!-- shared-graph-instructions: enterprise-review (Paso 0.6, 1.0, 2.1b, 3.1a) — misma bloque duplicado consciente, ver enterprise-review SKILL.md -->
[GRAPH] query_graph_tool(pattern="tests_for", target=module_name)
[GRAPH] → Encuentra tests existentes para el módulo bajo prueba
[GRAPH] query_graph_tool(pattern="callees_of", target=function_name)
[GRAPH] → Entiende quién llama a esta función (scoping de tests)
[GRAPH] query_graph_tool(pattern="importers_of", target=module_path)
[GRAPH] → Quiénes importan este módulo (blast radius)
```
Si hay tests existentes, leerlos para cubrir escenarios de regresión. Si el blast radius es mayor de lo esperado, ajustar el scope de los tests nuevos.

4. **grep.app (patrones de uso reales en GitHub) si el test toca una API de libreria que no dominas**. Buscar cómo otros proyectos usan la API en produccion via `WebFetch` a `https://grep.app/search/<query>`:
```
[WEB] grep.app: useSimulateContract( en repos TypeScript
[WEB] Hallazgo: 12 repos usan el patrón { args, value } — confirma firma Wagmi v2
```
Complementa Context7 (doc oficial) con codigo real (edge cases que la doc no cubre). Prioridad: Context7 PRIMERO, grep.app SEGUNDO para validar patron, web TERCERO para issues concretos.

Si hay matches, leer con `mem_get_observation(id)` o el issue/PR correspondiente o el resultado del graph query y anadir los escenarios de regresion / casos cubiertos por upstream.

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
para frontend).

**Delegacion**: Para SUSTANCIAL (4+ archivos), si los tests cubren multiples modulos
y el orchestrator ha cargado suficiente contexto, delegar la escritura de tests a un
sub-agente `task()` pasando el brief + escenarios del Paso 7.1. Para MODERADO, escribir
inline — el contexto ya está cargado y delegar pierde el hilo.

Los tests DEBEN:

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
- **Contracts**: Hardhat + Ethers v6 (`loadFixture`, `changeTokenBalance`, `revertedWithCustomError`), fixture chain `deployFixture -> withDepositsFixture -> withActiveDuelFixture`
- **Frontend**: pure function testing (reducers, resolvers), message builder helpers

### Paso 7.3: Ejecutar tests (verificar RED)

```bash
cd apps/worker && pnpm vitest run --pool=forks src/path/to/test.ts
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

## Paso 8: SDD Pipeline (MODERADO+)

**Saltar este paso si la complejidad es TRIVIAL.**

**DELEGAR** cada fase a un sub-agente SDD via `task()`. El orquestador es un coordinador puro — lanza sub-agentes, recoge resultados, reporta progreso.

> **Input del grill gate (Paso 6.5)**: Si el grill se ejecuto, sus outputs alimentan las fases SDD:
> - Decisiones resueltas → `sdd-explore` y `sdd-propose` (el "que" y "por que" ya alineados)
> - CONTEXT.md actualizado → spec (lenguaje de dominio sharpened)
> - ADRs creados → `sdd-design` (decisiones arquitecturales ya documentadas)
> - Edge cases identificados → `sdd-tasks` (cobertura de escenarios)
>
> Pasar al sub-agente: referencias a los artifacts del grill (topic keys de ADRs, path de CONTEXT.md), NO el contenido inline. El sub-agente los lee directamente.

### Secuencia de delegación

Para CADA fase en orden (explore → propose → spec → design → tasks):

1. **Verificar existencia**: ¿El artifact ya existe en Engram (el Paso 4 lo encontró)?
   - Si existe → imprimir `[SDD] sdd/{change-name}/{fase} → encontrado, saltando`
   - Si no existe → continuar al paso 2

2. **Lanzar sub-agente** via `task()`:
```
task(
  description: "SDD {fase} for {change-name}",
  subagent_type: "sdd-{fase}",
  prompt: """
  {instrucciones específicas para esta fase}

  Tarea: {descripción}
  Change name: {change-name}
  Artifact store: {openspec|engram|both}
  Topic key: sdd/{change-name}/{fase}

  Si hay outputs del grill gate:
  - Decisiones resueltas: {topic_keys}
  - CONTEXT.md: {path}
  - ADRs: {topic_keys}
  - Edge cases: {lista}

  Si hay artifacts SDD previos, leerlos de Engram directamente.

  If you make important discoveries, save them to engram via mem_save
  with project: 'cryptoduels'.
  """
)
```

3. **Recoger resultado**: el sub-agente devuelve status + output
4. **Verificar**: que el artifact fue guardado en Engram (el orquestador puede verificar con `mem_search`)
5. **Imprimir**: `[SDD] sdd/{change-name}/{fase} → completado`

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

### Gatekeeper del orquestador

Tras cada fase SDD, el orquestador verifica:
1. El sub-agente devolvió `status: success`
2. El artifact fue guardado en Engram (verify con `mem_search`)
3. El `next_recommended` sigue el dependency graph (explore → propose → spec → design → tasks)

Si algún gate falla → reintentar UNA vez. Si falla de nuevo → BLOQUEO + escalar al director.

> **Input del grill gate (Paso 6.5)**: Si el grill se ejecuto, sus outputs alimentan las fases SDD:
> - Decisiones resueltas → `sdd-explore` y `sdd-propose` (el "que" y "por que" ya alineados)
> - CONTEXT.md actualizado → spec (lenguaje de dominio sharpened)
> - ADRs creados → `sdd-design` (decisiones arquitecturales ya documentadas)
> - Edge cases identificados → `sdd-tasks` (cobertura de escenarios)
>
> Pasar al sub-agente: referencias a los artifacts del grill (topic keys de ADRs, path de CONTEXT.md), NO el contenido inline. El sub-agente los lee directamente.

Para CADA fase en orden (explore → propose → spec → design → tasks):

1. ¿El artifact ya existe en Engram (el Paso 4 lo encontró)? → imprimir `[SDD] sdd/{change-name}/{fase} → encontrado, saltando` y pasar a la siguiente.
2. Si no existe → delegar al sub-agente `sdd-{fase}` via `task()`. Pasar al sub-agente: la descripción de la tarea, el `change-name`, los topic keys de artifacts anteriores (el sub-agente los lee de Engram directamente — no le pases el contenido inline), y el artifact store mode de la sesión. Instruir al sub-agente: "If you make important discoveries, save them to engram via mem_save with project: 'cryptoduels'."
3. El sub-agente ejecuta la fase, guarda el artifact en Engram con `topic_key: sdd/{change-name}/{fase}`, y devuelve el resultado.
4. Imprimir `[SDD] sdd/{change-name}/{fase} → completado` y pasar a la siguiente fase.

Cada fase se reporta:

```
━━━ Paso 8/14: SDD Pipeline ━━━

[SDD] Verificando artifacts existentes...
[SDD] sdd/{change-name}/explore   → no existe
[SDD] sdd/{change-name}/proposal  → no existe

[SDD] Delegando a sdd-explore...
      ... (resumen del resultado devuelto)

[SDD] Delegando a sdd-propose...
      Propuesta: {titulo}
      ... (resumen de propuesta)

[SDD] Delegando a sdd-spec...
[SDD] Delegando a sdd-design...
[SDD] Delegando a sdd-tasks...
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

**DELEGAR** a sub-agente `sdd-apply` o `general`. El orquestador lanza con el contexto mínimo necesario.

### Modos segun complejidad

| Nivel | Modo | Delegación |
|-------|------|-----------|
| **TRIVIAL** | Fix directo | INLINE (orquestador) — fix puntual, NO hay tests previos |
| **MODERADO / SUSTANCIAL** | GREEN (TDD) | DELEGAR a `sdd-apply` — el MINIMO codigo para que los tests pasen |

### Prompt para sub-agente (MODERADO/SUSTANCIAL)

```
Aplicar la implementación GREEN (TDD) para la tarea descrita.

Tarea: {descripción}
Tests escritos (Paso 7): {path del archivo de tests}
Resultado RED: {tests que fallan — son los bugs a resolver}
Brief: {resultado del Paso 5}
Skills Core: {paths de skills relevantes para la implementación}

Instrucciones:
1. Lee las skills Core ANTES de implementar
2. Implementa el MÍNIMO código necesario para que los tests pasen
3. NO refactorices (eso es Paso 10)
4. NO sobre-diseñes
5. Ejecuta los tests después de implementar y reporta resultados

Devuelve:
- Archivos modificados/creados (paths)
- Tests que ahora pasan (GREEN)
- Tests que siguen fallando (si hay — blocker)
- Cualquier decisión de implementación tomada
```

### Respuesta del orquestador

1. Verificar que los tests ahora pasan (GREEN gate)
2. Imprimir:
```
[TDD] GREEN: X/Y tests pasan
[TDD] Archivos modificados: N
[TDD] Pendientes: (listar si hay tests que siguen fallando)
```
3. Si hay tests que siguen fallando → BLOQUEO, revisar con el director

| Nivel | Modo | Objetivo |
|-------|------|----------|
| **TRIVIAL** | Fix directo | Aplicar el cambio puntual (typo, traduccion, ajuste CSS). NO hay tests previos: salir al Paso 12 (desglose, opcional) o directamente al Paso 13 (`mem_save`) al terminar. |
| **MODERADO / SUSTANCIAL** | GREEN (TDD) | El MINIMO codigo necesario para que los tests del Paso 7 pasen. NO optimizar, NO refactorizar, NO sobre-disenar — eso vive en el Paso 10. |

### Deep-read (Fase 2)
**Trigger mecánico (una vez por archivo, antes de su primera edición):** (1) localiza el archivo que vas a tocar; (2) cotéjalo contra la tabla de Soporte del Paso 2 (columna *Patrón de archivo*); (3) ¿matchea uno o más patrones? → para CADA skill Soporte asociada aún no leída: `Read .opencode/skills/{skill-id}/SKILL.md` completo + imprimir `[DEEP] skill-id — archivo X`; (4) ¿no matchea ningún patrón? → no hay deep-read obligatorio.

### LSP pre-edit (Fase 2.5 — archivos .ts/.tsx/.sol)
Antes de la primera edición de un archivo, verificar el estado real del código con LSP (más preciso que leer a ojo).

> **Disponibilidad**: LSP tools (`lsp_diagnostics`, `lsp_goto_definition`, `lsp_find_references`, `lsp_rename`) requieren un LSP server configurado en OpenCode. Si no están disponibles, saltar esta fase — no es bloqueante. El fallback es leer el archivo completo y buscar referencias con `Grep`.

1. **`lsp_diagnostics`** sobre el archivo con `severity: "error"` — si hay errores de tipo existentes, anotarlos. No son introducidos por nosotros, pero el filtro senior (regla 15) exige resolverlos si están en el camino.
2. **`lsp_goto_definition`** en símbolos clave que vas a modificar — confirma la implementación real antes de tocar, evita asumir comportamiento.
3. **`lsp_find_references`** en funciones/tipos que vas a cambiar — identifica el blast radius del cambio. Si hay más call sites de los esperados, el cambio es más grande de lo previsto → reclasificar complejidad.

```
[LSP] diagnostics: apps/worker/src/matchmaking/queue.ts → 0 errores
[LSP] goto_definition: MatchmakingQueue.add → apps/worker/src/matchmaking/queue.ts:45
[LSP] find_references: MatchmakingQueue.add → 3 call sites (queue.ts, bot.ts, api.ts)
```

Si LSP no está disponible para el lenguaje (ej: Solidity sin solc LSP configurado), imprimir `[LSP] SKIPPED — no LSP server for {lang}` y usar `Grep` como fallback.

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

### Graph pre-edit check (Fase 2.7 — archivos del diff)

**Salteo seguro**: Si las MCP tools del server `code-review-graph` no están disponibles, saltar esta verificación y continuar con LSP/Engram como fallback.

Antes de la primera edición de cada archivo, usar el grafo estructural para entender el blast radius y las dependencias. Esto es complementario al LSP y Engram — no los reemplaza:

```
<!-- shared-graph-instructions: enterprise-review (Paso 0.6, 1.0, 2.1b, 3.1a) -- same blocks duplicated, self-conscious duplication for skill self-contained -->
[GRAPH] get_impact_radius_tool(changed_files=[module_path], max_depth=1)
[GRAPH] → Muestra qué archivos dependen del que voy a tocar
[GRAPH] → Si >5 dependencias, marcar precaución
[GRAPH] query_graph_tool(pattern="importers_of", target=module_name)
[GRAPH] → Quiénes importan este módulo (blast radius exacto)
[GRAPH] query_graph_tool(pattern="callees_of", target=function_name)
[GRAPH] → Qué llama esta función (confirmar scope del cambio)
[GRAPH] get_affected_flows_tool(changed_files=[module_path])
[GRAPH] → Flujos de ejecución que toca este cambio
[GRAPH] → Si toca un flow crítico (depósito, duelo, retiro), marcar precaución
```

**Nota**: Los MCP tools de `code-review-graph` son: `query_graph_tool`, `get_impact_radius_tool`, `get_affected_flows_tool`, `detect_changes_tool`, `find_large_functions_tool`, `refactor_tool`, `get_review_context_tool`, `semantic_search_nodes_tool`, `traverse_graph_tool`, entre otros. Schema completo: `code-review-graph serve --help` o listar resources del server MCP.

Si el blast radius revela más dependencias de las esperadas (ej: 15+ importers), el cambio debe ser más conservador. Si toca un flow crítico, añadir notas de precaución en el prompt del sub-agente.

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
4. Si confirma → invocar `learn <tema>` (tema nuevo) o `update-skills <skill>` (enriquecer), siempre en modo **INDIVIDUAL**. NO usar `update-skills --group`/`--all`: lanzan hasta 5 sub-agentes en paralelo (mejora opcional del host Claude Code, no disponible en OpenCode). Varios gaps → procesarlos uno a uno en secuencia.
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

**DELEGAR** a sub-agente `sdd-apply` o `general`.

### Prompt para sub-agente

**Salteo seguro**: Si el server `code-review-graph` no responde, saltar el refactor pass y continuar con revisión manual.

```
Refactorizar el código implementado en el Paso 9, simplificando sin romper tests.

Tarea: {descripción}
Archivos modificados en GREEN: {lista del Paso 9}
Tests: {path} — deben seguir pasando DESPUÉS de cada cambio

Skills relevantes:
- .opencode/skills/clean-code/SKILL.md
- .opencode/skills/ponytail/SKILL.md
- .opencode/skills/clean-architecture/SKILL.md

Instrucciones:
1. Lee clean-code y ponytail ANTES de refactorizar
2. Ejecuta graph refactor pass usando las MCP tools del code-review-graph:
    - refactor_tool(mode=dead_code, kind=Function, file_pattern="ruta/")
      → Encuentra funciones/clases sin referencias en los módulos tocados
    - refactor_tool(mode=suggest)
      → Sugerencias de refactor basadas en comunidades (funciones mal ubicadas)
    - find_large_functions_tool(min_lines=50, path="ruta/")
      → Funciones que exceden 50 líneas en los archivos tocados (GGA: 400 líneas máx)
    Solo en los módulos modificados, no en todo el repo. Incorpora los hallazgos en el refactor.
3. Eliminar duplicación
4. Extraer funciones/módulos si hay lógica repetida
5. Renombrar variables para claridad
6. Simplificar condicionales
7. Ejecutar tests DESPUÉS de cada cambio — si un test falla, revertir ese cambio
8. Aplicar filtro senior (9 preguntas) antes de reportar done

Devuelve:
- Cambios realizados (diff resumido)
- Tests ejecutados post-refactor (X/Y pasan)
- Filtro senior resultado (9/9 o issues encontrados)
```

### Filtro senior (gate obligatorio antes de cerrar el refactor)

El sub-agente aplica el filtro. El orquestador verifica el resultado:

```
[SENIOR] Filtro de CODIGO — subconjunto CÓDIGO de la lista canonica del filtro senior (preguntas 1-7 + 9; fuente unica en enterprise-review/SKILL.md Paso 3.3). ¿Un ingeniero de Apple/Microsoft/Google validaria este resultado HOY (estandar 2026)?
  - Cumple convenciones de AGENTS.md (tamaño archivo, naming, screaming arch): ✓
  - Sin atajos que silencian errores (`as any`, `@ts-ignore`, etc.): ✓
  - Manejo explicito de edge cases: ✓
  - Patrones segun ultimas mejores practicas (P9 — verificadas via Context7 si aplica): ✓
  - Issues pre-existentes detectados durante el trabajo → ¿resueltos en este pase, no diferidos? (P8, ver Regla anti-aplazamiento abajo): ✓
  - Si algun punto falla → corregir ANTES de avanzar al siguiente paso
```

1. Eliminar duplicacion
2. Extraer funciones/modulos si hay logica repetida
3. Renombrar variables para claridad
4. Simplificar condicionales

### LSP rename (refactor seguro — archivos .ts/.tsx)

Para renombrados durante refactor, usar `lsp_rename` en vez de find-replace:

1. **`lsp_prepare_rename`** en el símbolo → verifica que es renombrable y devuelve el rango válido
2. **`lsp_rename`** con el nuevo nombre → rename seguro across workspace (respeta scope, no toca strings/comentarios por error)

**Nunca** usar find-replace para renombrar símbolos TypeScript — false positives en strings, comentarios y shadowed variables. `lsp_rename` usa el AST del LSP y es preciso al 100%.

```
[LSP] prepare_rename: MatchmakingQueue.add → renombrable
[LSP] rename: MatchmakingQueue.add → MatchmakingQueue.enqueue (12 referencias actualizadas)
```

Si LSP no disponible, fallback a `edit` con `replaceAll` + verificación manual de cada ocurrencia (más lento, más propenso a errores).

**Regla de oro**: los tests del Paso 7 DEBEN seguir pasando despues de cada
cambio de refactor. Si un test falla, revertir el cambio.

```
[TDD] REFACTOR: simplificando...
[TDD] Tests despues de refactor: X/Y pasan ✓
```

**Validacion avanzada (opcional)**:
Ejecutar mutation testing (`pnpm exec stryker run`) para verificar que los tests detectan faults reales, no solo cubren lineas.
Ver `test-driven-development/references/mutation-testing.md` para config y targets.

### Filtro senior (gate obligatorio antes de cerrar el refactor)

```
[SENIOR] Filtro de CODIGO — subconjunto CÓDIGO de la lista canonica del filtro senior (preguntas 1-7 + 9; fuente unica en enterprise-review/SKILL.md Paso 3.3). ¿Un ingeniero de Apple/Microsoft/Google validaria este resultado HOY (estandar 2026)?
  - Cumple convenciones de AGENTS.md (tamaño archivo, naming, screaming arch): ✓
  - Sin atajos que silencian errores (`as any`, `@ts-ignore`, etc.): ✓
  - Manejo explicito de edge cases: ✓
  - Patrones segun ultimas mejores practicas (P9 — verificadas via Context7 si aplica): ✓
  - Issues pre-existentes detectados durante el trabajo → ¿resueltos en este pase, no diferidos? (P8, ver Regla anti-aplazamiento abajo): ✓
  - Si algun punto falla → corregir ANTES de avanzar al siguiente paso
```

### Regla anti-aplazamiento (NO diferir pre-existing)

Si durante Deep-read (Paso 9) o REFACTOR (Paso 10) detectas un bug, error, anti-patron o code smell en un archivo que estas tocando:

- **NO** lo etiquetes "pre-existente" para diferir.
- **NO** lo etiquetes "fuera del scope del fix" para ignorar.
- **NO** lo etiquetes "no lo introduje yo" para esquivar responsabilidad.

Si el problema esta en el camino de tu trabajo, **resuelvelo en este pase**. El filtro senior aplica unconditional sobre todo el codebase tocado, no solo sobre las lineas del diff original. Cualquier excepcion (problema demasiado grande para esta tarea) requiere ASK explicito al director — y debe quedar registrado en Engram con un topic_key como `tech-debt/{modulo}/{slug}` para no perderse.

## Paso 11: Verificar (MODERADO+)

**Saltar este paso si la complejidad es TRIVIAL.**

**DELEGAR** a sub-agente `sdd-verify`.

### Prompt para sub-agente

```
Verificar la implementación contra los specs y diseño SDD.

Tarea: {descripción}
Spec: sdd/{change-name}/spec (topic key en Engram)
Design: sdd/{change-name}/design (topic key en Engram)
Tasks: sdd/{change-name}/tasks (topic key en Engram)
Apply progress: sdd/{change-name}/apply-progress (topic key en Engram)

Instrucciones:
1. Lee los artifacts SDD de Engram
2. Verifica que la implementación cumple cada requisito del spec
3. Verifica que el diseño se siguió correctamente
4. Ejecuta los tests del proyecto
5. Reporta: requisitos cumplidos / total, tests pasando, issues encontrados

Devuelve:
- Verdict: PASS / FAIL
- Requisitos: X/Y cumplidos
- Tests: X/Y pasando
- Issues: (lista si hay)
```

### Graph verify check

**Salteo seguro**: Si `detect_changes_tool` falla, continuar con verificación manual. No bloquear el pipeline.

Ejecutar `detect_changes_tool(brief=True)` como validación adicional post-implementación, usando las MCP tools del grafo:

```
[GRAPH] detect_changes_tool(brief=True)
[GRAPH] → Risk score + prioridad de revisión del cambio completo
[GRAPH] → Cross-reference findings contra implementación
```

Si CRG reporta high risk, el cambio necesita revisión adicional antes de cerrar.

### Respuesta del orquestador

```
[SDD] Ejecutando sdd-verify contra spec...
[SDD] Verificacion: X/Y requisitos cumplidos
[TDD] Tests finales: X/Y pasan
[SDD] Pendientes: (listar si hay)
```

Guardar resultado en Engram: `sdd/{change-name}/verify-report`

```
━━━ Paso 11/14: Verificar ━━━

[SDD] Ejecutando sdd-verify contra spec...
[SDD] Verificacion: X/Y requisitos cumplidos
[TDD] Tests finales: X/Y pasan
[SDD] Pendientes: (listar si hay)
```

Guardar resultado en Engram: `sdd/{change-name}/verify-report`

## Paso 12: Narrativa final en lenguaje simple

**Obligatorio para MODERADO y SUSTANCIAL. Opcional TRIVIAL** (si el diff se entiende solo, saltar).

El desglose es **output al director**, no a memoria. Diferente proposito que `mem_save` (Paso 13): aqui explicas lo realizado en lenguaje simple para que el director entienda y pueda pedir ajustes ANTES de cerrar la tarea con `mem_save`.

Estructura fija de 5 secciones narrativas (Contexto / Como se abordo / Que soluciona / Como se verifico / Fuentes consultadas). La narrativa cuenta la historia completa: que pasaba, como se investigo (codigo leido, skills cargadas, Context7, busquedas web), que se implemento, y que arregla con ejemplos concretos aplicados a CryptoDuels (antes vs. ahora en escenarios reales del proyecto). Ver `references/desglose-format.md` para el formato detallado + ejemplo aplicado a CryptoDuels (14 NOT_IMPL design items), y `references/output-example.md` para el ejemplo completo del pipeline (deposit flow USDC).

Si el director pide ajustes: aplicar → re-ejecutar filtro senior si tocaste codigo → volver al Paso 12 → solo tras aprobacion ir al Paso 13. Razon: si guardas en Engram antes de los ajustes, las memorias reflejan trabajo ya superado.

## Paso 13: Guardar aprendizajes en Engram (`mem_save`)

**Ejecutar para TODOS los niveles** (TRIVIAL, MODERADO, SUSTANCIAL). Despues de presentar el desglose y aplicar ajustes si los hubo, evaluar si hubo aprendizaje en ESTA tarea. Si lo hubo, guardar con `mem_save` — uno o varios, segun hallazgos.

> **NO confundir con `mem_session_summary`**: esto NO cierra la sesion. El comando `/enforce-skills` se invoca multiples veces por sesion; el cierre de sesion es aparte y vive en `AGENTS.md` global. Aqui solo persistimos lo aprendido en la tarea concreta para que futuras invocaciones lo encuentren.

> **Deduplicacion con Paso 8**: El Paso 8 ya guardo artifacts SDD (`sdd/{change-name}/{fase}`). El Paso 13 NO debe re-guardar esos artifacts — solo guarda aprendizajes NUEVOS (decisiones, bugs, patrones, descubrimientos) que no fueron capturados por SDD. Si todo el aprendizaje ya está en artifacts SDD, el Paso 13 puede omitir el `mem_save`.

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
━━━ Paso 13/14: Guardar aprendizajes Engram ━━━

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

## Cierre del pipeline: Decisión interactiva post-pipeline

**El pipeline de `enforce-skills` termina en el Paso 13.** No ejecuta enterprise-review ni ship automáticamente. Tras guardar aprendizajes en Engram y presentar la narrativa al director, el orquestador **usa `question` tool** para preguntar qué hacer después.

### Narrativa + pregunta interactiva

```
━━━ Cierre del pipeline (15/15 pasos completados) ━━━

[OUTPUT] Narrativa final del pipeline:
{Paso 12 — narrativa completa en lenguaje simple}

[ENGRAM] Aprendizajes guardados: N memorias
```

Usar `question` tool con estas opciones:

| Opción | Acción |
|--------|--------|
| **Enterprise review** | Ejecutar `/enterprise-review` sobre el commit resultante |
| **Ship (crear PR)** | Ejecutar `/ship` — push + PR + post-merge verification |
| **Ship (dry-run)** | Ejecutar `/ship --dry-run` — simular sin hacer push |
| **Detener** | Cerrar el pipeline. El director puede reanudar después |

**Flujo**:

1. Para **SUSTANCIAL**: recomendado `Enterprise review` primero, luego `Ship`
2. Para **MODERADO**: `Ship` directo normalmente es suficiente
3. Para **TRIVIAL**: `Ship` directo, review no necesario
4. Si el director elige **Enterprise review**: ejecutar `/enterprise-review` (que a su vez preguntará al final si quiere hacer ship)
5. Si el director elige **Ship**: ejecutar `/ship`
6. Si el director elige **Detener**: guardar estado en Engram y cerrar

El orquestador NO ejecuta estos comandos automáticamente — solo los ejecuta si el director los selecciona en la pregunta.

---

## Recuperacion de errores

El pipeline asume happy path. Cuando un paso falla, esta tabla define la accion:

| Fallo en | Accion |
|----------|--------|
| **Paso 0**: en `main` y usuario rechaza crear rama | Abortar. No tocar archivos. |
| **Paso 4**: Engram inalcanzable | Imprimir `[ENGRAM] Inalcanzable — continuando sin contexto previo`. Continuar pipeline sin contexto Engram. No abortar. |
| **Paso 6**: usuario dice "no" | Replantear: volver al Paso 1 (re-parsear tarea) o abortar si el usuario quiere parar. |
| **Paso 7.3**: tests RED no compilan y no se pueden arreglar facil | Imprimir el error. Si es de tipado/API, consultar Context7 para la API correcta. Si despues de 2 intentos no compilan, escalar al director con el error concreto. |
| **Paso 8**: sub-agente `task()` falla | Reintentar una vez. Si falla de nuevo, imprimir `[SDD] Sub-agente fallo — continuando sin SDD`. Continuar al Paso 9 con lo que se tenga (TDD RED ya define el comportamiento). |
| **Paso 8**: SDD artifact existe pero stale | Avisar al usuario: `[SDD] Artifact stale — ¿regenerar o usar existente?`. |
| **Paso 9**: LSP no disponible | Ya documentado en Paso 9: `SKIPPED — no LSP server for {lang}`. No es bloqueante. |
| **Paso 9**: reclasificar complejidad (LSP find_references muestra mas call sites) | Si sube de MODERADO a SUSTANCIAL: volver al Paso 7 y anadir tests para los call sites adicionales. Si sube de TRIVIAL a MODERADO: insertar TDD RED antes de continuar GREEN. |

Principio: **fail-forward cuando sea seguro** (Engram, LSP, sub-agente SDD), **fail-stop cuando afecta correccion** (tests, rama git).

## Reglas de este comando

> **Precedencia**: Los Pasos son el contrato operativo. Las Reglas son resumen de referencia rápida — en caso de conflicto, los Pasos prevalecen. Si una Regla y un Paso discrepan, el Paso es correcto y la Regla debe corregirse.

1. **Rama git distinta de main** — Paso 0 obligatorio. `AGENTS.md` prohibe trabajar en `main`. Si esta en main, BLOQUEAR y proponer rama.
2. **Filtro senior es gate** — al final del Paso 5 (plan) y Paso 10 (codigo): "¿un ingeniero de Apple/Microsoft/Google validaria esto?". Si NO, replantear antes de avanzar.
3. **Skills SIEMPRE, TDD para MODERADO+, SDD para MODERADO+** — skills (Pasos 1-5) siempre. TDD (Paso 7) para MODERADO y SUSTANCIAL. SDD (Paso 8) para MODERADO y SUSTANCIAL.
4. **TDD antes de SDD** — los tests describen el comportamiento deseado ANTES de disenar la solucion. SDD planifica COMO resolver lo que los tests ya validaron.
5. **RED obligatorio** — al menos 1 test DEBE fallar en la fase RED. Si todos pasan, los tests no cubren el bug.
6. **Verbosidad obligatoria** — cada paso imprime output visible.
7. **Brief es contrato** — violar una regla del brief es un bug.
8. **Deep-read es obligatorio** — al tocar una capa con skills Soporte, leer ANTES de editar.
9. **No codigo de produccion sin tests** — para MODERADO+, NO escribir codigo de produccion hasta que existan tests que fallen (Paso 7 completado).
10. **GREEN = minimo (MODERADO+) / fix directo (TRIVIAL)** — en Paso 9, solo el codigo minimo para que los tests pasen. TRIVIAL aplica el cambio directamente porque no hay tests previos.
11. **REFACTOR sin romper** — en Paso 10, cada cambio de refactor debe mantener tests verdes. Si un test falla, revertir.
12. **SDD artifacts se reusan** — si ya existen, no regenerar (salvo obsoletos).
13. **Engram en pasos intermedios** — buscar contexto en Paso 4 (generico de la tarea), Paso 7.1 (especifico del modulo bajo test) y Paso 9 Deep-read (especifico del modulo bajo edicion). Guardar aprendizajes con `mem_save` en Paso 13 (NO `mem_session_summary` — ese es de cierre de sesion, vive aparte y `/enforce-skills` se invoca varias veces por sesion).
14. **Context7 prioritario, web complementaria, estandares 2026** — orden de prelacion: Context7 PRIMERO para libs/frameworks/SDK/API/CLI; web SEGUNDA solo cuando Context7 no aporta o cuando hay un mensaje de error buscable concreto. Al sintetizar, priorizar siempre la version mas reciente del estandar (2026 > 2024). NO activar en TRIVIAL ni cuando la skill cubre el tema y esta fresca. Citar la fuente en el desglose del Paso 12.
15. **NO diferir pre-existing** — si durante Deep-read (Paso 9) o REFACTOR (Paso 10) detectas un bug, anti-patron o code smell en un archivo que estas tocando, RESUELVELO en este pase. Prohibido etiquetar "pre-existente", "fuera del scope" o "no lo introduje yo" para esquivar. El filtro senior aplica unconditional sobre todo el codebase tocado. Excepcion solo via ASK explicito al director + registro en Engram (`tech-debt/{modulo}/{slug}`).
16. **Narrativa final en lenguaje simple** — Paso 12 obligatorio en MODERADO+, opcional TRIVIAL. Estructura fija de 5 secciones: Contexto / Como se abordo / Que soluciona / Como se verifico / Fuentes consultadas. La narrativa cuenta la historia completa con ejemplos concretos aplicados a CryptoDuels (antes vs. ahora). Cualquier termino de dominio se define entre parentesis la primera vez. Va ANTES de `mem_save` (Paso 13) para que el director pueda pedir ajustes antes de cerrar.
17. **No sobre-ingenieria** — TDD para un typo es over-engineering. Clasificar complejidad primero.
18. **El pipeline termina en el Paso 13** — `enforce-skills` no ejecuta enterprise-review ni ship automáticamente. Tras `mem_save` (Paso 13), el orquestador usa `question` tool para preguntar al director qué hacer (enterprise-review, ship, o detener). El director decide. Para omitir `mem_save` y quedarse solo con la narrativa, interrumpir manualmente tras el Paso 12.
19. **Grill gate antes de TDD** — SUSTANCIAL siempre, MODERADO si Brief marca `grill: needed`, TRIVIAL nunca. Una pregunta a la vez, recommended answer por pregunta, facts del codebase / decisiones del usuario. No implementar hasta shared understanding. Output alimenta Paso 8 (SDD). La capa transversal de domain-modeling sigue activa.
20. **Domain-modeling transversal** — cargar `grill-with-docs` en Paso 2C como transversal. Si existe CONTEXT.md, consultarlo para vocabulario. Al resolver un termino de dominio durante la implementacion, actualizarlo inline (no batchear). ADRs solo cuando hard-to-reverse + surprising + real trade-off (los 3). Aplica en TODO nivel, incluso TRIVIAL si tocas terminos de dominio.
21. **Orchestrator delega** — el orquestador es un COORDINATOR, no un executor. Para Pasos 5, 6.5, 7, 8, 9, 10, 11: DELEGAR a sub-agentes via `task()`. El orquestador prepara el prompt, lanza el sub-agente, recoge el resultado, verifica el gatekeeper, y reporta. Nunca lea archivos de skill completos inline — pase los paths al sub-agente para que los lea con contexto fresco.

---

## Referencias

Detalle largo movido a `references/` para mantener `SKILL.md` como indice + reglas:

- `references/output-example.md` — ejemplo completo de output del pipeline
- `references/brief-format.md` — formato exacto del Brief (Paso 5) + filtro senior gate
- `references/desglose-format.md` — estructura del desglose final (Paso 12) + principio sobre vocabulario + flujo de ajustes
