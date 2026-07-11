---
name: enforce-skills
version: "1.1.0"
verified: 2026-07-11
description: >-
  Pipeline unificado: carga skills (4 fases) + grill gate (alineacion + domain
  model) + TDD (tests primero) + SDD (Spec-Driven Development). Grill alinea QUE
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

# Enforce Skills — Pipeline agnóstico (host-independiente)

## Problema

Sin carga explicita, las skills se ignoran y se implementa desde pre-training.
Sin TDD, se implementa a ciegas y los bugs se descubren en produccion.
Sin SDD, se implementa sin plan. Este comando fuerza los tres en un pipeline unico y reporta cada paso al usuario.

## Pipeline completo (15 pasos, indices 0-13 con 6.5)

```
[0]    Verificar rama git (AGENTS.md prohíbe trabajar en main)
[1]    Parsear tarea
[2]    Inventario de skills            ← Fase 1
[3]    Clasificar y leer Core          ← Fase 1
[4]    Buscar contexto Engram
[5]    Compilar y presentar Brief (incluye filtro senior)
[6]    Confirmar con usuario
[6.5]  Grill gate: interrogatorio + domain model       ← SUSTANCIAL siempre, MODERADO condicional
[7]    TDD RED: escribir tests que describen el comportamiento deseado
[8]    SDD: explorar + proponer + spec + design + tasks   ← MODERADO+
[9]    Aplicar (GREEN para MODERADO+, fix directo para TRIVIAL)   ← Fases 2, 3, 4
[10]   REFACTOR: simplificar manteniendo tests verdes (incluye filtro senior)
[11]   SDD: verificar                                     ← MODERADO+
[12]   Narrativa final en lenguaje simple                  ← MODERADO+, opcional TRIVIAL
[13]   Guardar aprendizajes en Engram (mem_save) + reportar próximos pasos
```

**El pipeline termina en el Paso 13.** No ejecuta enterprise-review ni ship automáticamente. Tras `mem_save`, el agente **reporta al director** que `enterprise-review` y `ship` están disponibles como comandos separados para ejecutar sobre el commit resultante (ver "Cierre del pipeline" al final de este documento). El director decide si los invoca.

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
| `[WEB]` | Busqueda web (issue trackers, grep.app, blog posts, errores concretos) |
| `[LSP]` | Operacion de Language Server Protocol (diagnostics, goto, references, rename) |
| `[GRILL]` | Operacion del grill gate (Paso 6.5) — pregunta, decision, CONTEXT.md update, ADR |
| `[OUTPUT]` | Narrativa final en lenguaje simple para el director |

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

Ver `references/output-example.md` para el ejemplo completo del pipeline ejecutado en una tarea concreta (deposit flow USDC).

Por defecto se imprimen solo los `[MATCH]`. Para listar TODOS los skills evaluados (`[MATCH]` y `[SKIP]`), invocar con `--verbose-skills`.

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
Skills detectadas: N | Descartadas: M (no matchean — usar --verbose-skills para detalle)
```

Con `--verbose-skills`, imprimir tambien CADA `[SKIP]` con razon para depurar el matcher.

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

Formato exacto y filtro senior gate documentados en `references/brief-format.md`. Resumen: tablas Core/Soporte + Reglas obligatorias + Anti-patrones + Contexto Engram + SDD Status. Antes de presentar al director, aplicar `[SENIOR]` gate. Si no pasa el filtro, replantear primero.

## Paso 6: Confirmar

Presentar el brief con la complejidad clasificada. Preguntar segun nivel:

- **TRIVIAL**: `"Brief compilado con N skills. Aplicar fix directo?"`
- **MODERADO**: `"Brief compilado con N skills. Proceder con TDD + SDD pipeline?"`
- **SUSTANCIAL**: `"Brief compilado con N skills. Proceder con TDD + SDD pipeline?"`

**No escribir codigo hasta que el usuario confirme.**

### Flag `--auto` (modo autónomo)

Si el director invoca con `--auto` (o si el director tiene preferencia global de autonomía declarada en el contexto de sesion), **saltar la confirmacion del Paso 6** e ir directamente al flujo segun nivel. El brief se imprime pero no se espera respuesta — el pipeline continua automaticamente.

```
[GIT] --auto activado: saltando confirmacion del Paso 6
```

Flujo segun nivel:
- **TRIVIAL**: saltar al Paso 9 (fix directo) → Paso 12 (desglose, opcional si el diff se entiende solo) → Paso 13 (`mem_save` si hay aprendizaje). Sin TDD ni SDD ni REFACTOR.
- **MODERADO**: Paso 7 (TDD RED) → Paso 8 (SDD) → Paso 9 (GREEN) → Paso 10 (REFACTOR) → Paso 11 (verify) → Paso 12 (desglose) → Paso 13 (`mem_save`).
- **SUSTANCIAL**: Paso 7 → Paso 8 (SDD) → Paso 9 → Paso 10 → Paso 11 (verify) → Paso 12 (desglose) → Paso 13 (`mem_save`).

> **Grill gate en --auto**: el Paso 6.5 (interrogatorio interactivo) se salta en `--auto`. La capa transversal de domain-modeling (Paso 2C) sigue activa durante toda la implementacion — consultar CONTEXT.md, actualizar terminos inline, ofrecer ADRs.

## Paso 6.5: Grill Gate — Interrogatorio de alineacion + Domain Model

**Saltar para TRIVIAL. Ejecutar para SUSTANCIAL siempre. Ejecutar para MODERADO si el Brief marca `grill: needed`.**

> **Source**: Matt Pocock's `grill-with-docs` skill (mattpocock/skills, 165k stars).
> Referencia completa: `.opencode/skills/grill-with-docs/SKILL.md`.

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

3. **grep.app (patrones de uso reales en GitHub) si el test toca una API de libreria que no dominas**. Buscar cómo otros proyectos usan la API en produccion via `WebFetch` a `https://grep.app/search/<query>`:
```
[WEB] grep.app: useSimulateContract( en repos TypeScript
[WEB] Hallazgo: 12 repos usan el patrón { args, value } — confirma firma Wagmi v2
```
Complementa Context7 (doc oficial) con codigo real (edge cases que la doc no cubre). Prioridad: Context7 PRIMERO, grep.app SEGUNDO para validar patron, web TERCERO para issues concretos.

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

Ejecutar SDD en orden, **delegando cada fase a un sub-agente** via `task()`. El diseño SDD de gentle-ai (https://github.com/Gentleman-Programming/gentle-ai) dicta: el ORCHESTRATOR delega, el EXECUTOR ejecuta. Respeta el ORCHESTRATOR GATE de los skills SDD — no lo overridees.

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

Modos segun complejidad:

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

Despues de GREEN, revisar el codigo implementado:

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

## Cierre del pipeline: Próximos pasos sugeridos

**El pipeline de `enforce-skills` termina en el Paso 13.** No ejecuta enterprise-review ni ship automáticamente. Tras guardar aprendizajes en Engram y presentar el desglose al director, el agente **reporta** los próximos pasos disponibles:

```
━━━ Cierre del pipeline (15/15 pasos completados) ━━━

[OUTPUT] Pipeline enforce-skills completado.

Próximos pasos sugeridos (comandos separados, el director decide):
  - enterprise-review  → revisar el diff bajo filtro senior (R0+R1+R3, R2 si MEDIUM)
  - ship               → push + PR + post-merge verification (V1-V5)

Para tareas MODERADO y SUSTANCIAL se recomienda ejecutar enterprise-review
sobre el commit resultante antes de hacer ship. Para TRIVIAL, normalmente
no es necesario.
```

El agente NO ejecuta estos comandos por sí mismo. Solo los reporta. El director los invoca cuando lo considere oportuno.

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
| **Paso 8**: SDD artifact existe pero stale | Avisar al usuario: `[SDD] Artifact stale — ¿regenerar o usar existente?`. Si `--auto`, usar existente y continuar. |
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
6. **Verbosidad obligatoria, SKIPs opt-in** — cada paso imprime output visible. SKIPs solo con `--verbose-skills` para no saturar la consola con 80+ lineas por defecto.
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
18. **El pipeline termina en el Paso 13** — `enforce-skills` no ejecuta enterprise-review ni ship automáticamente. Tras `mem_save` (Paso 13), el agente reporta al director que `enterprise-review` y `ship` están disponibles como comandos separados. El director decide si los invoca. Para omitir `mem_save` y quedarse solo con el desglose, interrumpir manualmente tras el Paso 12.
19. **Grill gate antes de TDD** — SUSTANCIAL siempre, MODERADO si Brief marca `grill: needed`, TRIVIAL nunca. Una pregunta a la vez, recommended answer por pregunta, facts del codebase / decisiones del usuario. No implementar hasta shared understanding. Output alimenta Paso 8 (SDD). En `--auto`, el gate interactivo se salta; la capa transversal de domain-modeling sigue activa.
20. **Domain-modeling transversal** — cargar `grill-with-docs` en Paso 2C como transversal. Si existe CONTEXT.md, consultarlo para vocabulario. Al resolver un termino de dominio durante la implementacion, actualizarlo inline (no batchear). ADRs solo cuando hard-to-reverse + surprising + real trade-off (los 3). Aplica en TODO nivel, incluso TRIVIAL si tocas terminos de dominio.

---

## Referencias

Detalle largo movido a `references/` para mantener `SKILL.md` como indice + reglas:

- `references/output-example.md` — ejemplo completo de output del pipeline
- `references/brief-format.md` — formato exacto del Brief (Paso 5) + filtro senior gate
- `references/desglose-format.md` — estructura del desglose final (Paso 12) + principio sobre vocabulario + flujo de ajustes
