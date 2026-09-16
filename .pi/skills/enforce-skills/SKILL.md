---
name: enforce-skills
version: "4.0.0"
verified: 2026-09-16
description: >-
  Pipeline unificado sobre ODD (Organic Driven Development): carga skills + grill gate + TDD +
  documento ODD. Orchestrator delega todo via el mecanismo de sub-agentes del runtime. Usar como /enforce-skills <tarea>.
trigger: "cuando inicies una tarea multi-archivo o necesites cargar skills antes de implementar"
scope: root
auto_invoke:
  - "iniciar tarea compleja"
  - "cargar skills"
  - "crea"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, WebFetch, Task
---

# Enforce Skills — Pipeline agnóstico

Orchestrator es COORDINATOR — delega TODO via el mecanismo de sub-agentes del runtime. NUNCA lee skills inline, NUNCA escribe código, NUNCA ejecuta tests.

**Pipeline**: P0-P4 inline → P5 delegar → P6 question → P6.5-P11.5 delegar → P12-P13 inline. Termina en P13. No ejecuta enterprise-review/ship automáticamente.

## Relación con el arnés: ODD es el default, este pipeline añade disciplina de proyecto

Desde gentle-pi 2.7.0 el arnés impone **ODD (Organic Driven Development)** como workflow por defecto, con su propia Work Routing Ladder de 3 tiers. Este pipeline **no la sustituye: la consume**. Lee primero `assets/orchestrator.md` y `assets/orchestrator-memory.md` del paquete gentle-pi instalado.

| Tier del arnés | Cuándo | Qué añade este pipeline |
|---|---|---|
| **1. Inline Direct** | small, mecánico, el padre tiene contexto | P1 TRIVIAL → P0-6 + P9 + P13. **Sin artefacto ODD.** |
| **2. Simple Delegation** | trabajo acotado, el default | `gentle-ai-explore` / `-worker` / `-verify`. **Con artefacto ODD.** |
| **3. SDD (opcional)** | **solo petición explícita del usuario** | lane formal. El arnés lo dice: *"never size, file count, or risk"*. |

**Lo que ODD ya hace y este pipeline NO debe repetir** — si te encuentras reimplementándolo, es duplicación: la Work Routing Ladder, los Mandatory Delegation Triggers (4-file, multi-file write, incident, verification, long-session), el progreso del feature y su continuidad en memoria.

**Lo que ODD NO hace y este pipeline sí aporta** (su razón de existir):

1. El **grill gate** (P6.5) — decisiones de producto al director antes de escribir.
2. La **regla anti-aplazamiento** (`ponytail: tueste al tocarlo`) — deuda en un archivo tocado se paga en este PR.
3. La **carga de skills del proyecto** contra `AGENTS.md` (P0-P3).
4. El **handoff a `enterprise-review`** y el cierre del pipeline.

## El documento ODD — el artefacto

Para trabajo sustancial autorizado, **uno y solo uno**:

```
odd/tasks/<feature-name>.md     <- nombre descriptivo, filename-safe, identidad reutilizada
```

Contenido: objetivo, problema, por qué, alcance, restricciones, **checklist accionable con IDs de tarea ESTABLES**, criterios de aceptación y comprobaciones, progreso, evidencia de verificación, siguiente paso, y justificación concisa de los cambios aceptados. Sin diario de decisiones exhaustivo: las correcciones rutinarias viven en sus tareas.

Espejo en Engram: topic `odd/<feature-name>/tasks`, scope del proyecto. Espeja el **documento completo** y el locator repo-relativo, no un resumen.

| Regla | Qué implica |
|---|---|
| **Un fichero** | no un plan aparte, no un topic aparte, no otro feature |
| **IDs estables** | las tareas conservan su ID entre revisiones; reabrir una invalidada lleva razón |
| **Evidencia honesta** | marcar solo lo observado; `failed`/`skipped`/`pending` se registran tal cual |
| **Hallazgos ≠ alcance** | un finding no autoriza ampliar scope ni aceptar nada solo |
| **Persistir local primero** | luego el espejo Engram; **lee ambos** — no son atómicos |
| **Engram caído** | preserva local, marca el espejo `pending`, no bloquees trabajo seguro |
| **Reanudar** | `mem_context` → `mem_search` por feature → `mem_get_observation`; **lee el fichero real**. Nunca infieras trabajo activo de la memoria global más reciente |
| **El tool `todo`** | proyección de UI **opcional**, no una tercera autoridad. Limpiarlo no puede borrar el fichero ni el espejo |

## Regla de anti-aplazamiento (ponytail: tueste al tocarlo)

Si tocas un archivo, y ese archivo tiene un bug, error TS, anti-patrón, validación faltante, o cualquier cosa que un senior de Apple no dejaría pasar:

**Lo arreglas. Ahora. En este PR.** No "lo dejo para otro PR", no "es pre-existente", no "mejor no tocarlo". Eso es aplazar deuda técnica con intereses compuestos. CryptoDuels ya demostró que los errores se acumulan hasta requerir bulk-fixes de 57 errores (PR #966). La deuda que no pagas hoy la pagas con intereses mañana.

Excepción única: el problema es demasiado grande para este PR (refactor mayor, cambio de API, cambio de arquitectura). Entonces:
1. **ASK** al usuario con el coste estimado
2. Si acepta diferir → registrar en Engram `tech-debt/{módulo}/{slug}` con fecha
3. Si rechaza → lo arreglas ahora

Esta regla se aplica en **P5** (Brief: si ves que el scope ignora un pre-existing en un archivo tocado, páralo), **P9** (GREEN: al deep-read antes de editar, arreglas lo que encuentres), **P10** (REFACTOR: el código que tocas lo dejas mejor de como lo encontraste), y **P11.5** (checklist: si hay gap → fix ahora, no diferir).

## Clasificación de complejidad (P1)

- **TRIVIAL**: 1 archivo, typo/traducción/fix/CSS → P0-6 + P9 (fix directo) + P13. Sin TDD/ODD/grill.
- **MODERADO**: 2-3 archivos, feature localizada → P0-7 + P8 + P9 + P10 + P11 + P12-13. Grill (P6.5) si `grill: needed`. Artefacto ODD.
- **SUSTANCIAL**: 4+ archivos, cross-cutting → Pipeline completo 0-13. Artefacto ODD obligatorio desde P6.5.

TDD aplica siempre MODERADO+. Skills (P0-P5) SIEMPRE.

**SDD no se elige por tamaño, número de archivos ni riesgo** — eso lo dice el propio arnés. Solo entra por petición explícita del usuario o propuesta aceptada. Si dudas, la respuesta es ODD.

## Fuentes externas

Context7 > Web > Estándares 2026. NO activar en TRIVIAL ni skills frescas. Citar fuente en P12.

---

## Paso 0: Verificar rama git

`git rev-parse --abbrev-ref HEAD` — si `main` → BLOQUEAR, proponer rama y crear con `git checkout -b`. Nunca modificar en `main`.

## Paso 1: Parsear tarea

Extraer: Descripción, Archivos (inferir si no se dan), Conceptos ( triggers), feature-name (slug ODD: descriptivo, filename-safe).

Si la tarea es **read-only** (investigar, explicar, comparar, revisar, proponer) → **no adquiere artefacto ODD** y no pide permiso de almacenamiento. Termina en la respuesta.

## Paso 2: Inventario — Match contra índice

Leer `AGENTS.md`. Para cada skill:

- **A. Match por triggers** — case-insensitive, parcial.
- **B. Match por archivos**:

| Patron | Skills |
|--------|--------|
| `contracts/**` | solidity-ronin, deploy-ronin, defi-security, solidity-testing |
| `apps/web/**` | next-best-practices, tailwind-v4-shadcn, shadcn-ui |
| `apps/web/src/**/*.tsx` (UI) | taste-skill, apple-experience, soft-skill |
| `apps/web/src/games/**` | add-game, framer-motion-game-animations |
| `apps/worker/**` | ws-protocol, resilience-patterns |
| `packages/shared/**` | clean-architecture |

- **C. Core obligatorio**: `clean-code`, `ponytail` → SIEMPRE cargadas y leídas completas en TODA tarea, incluida TRIVIAL. Pasar a sub-agentes. `grill-with-docs` → Transversal (domain-modeling: CONTEXT.md inline, ADRs solo si hard-to-reverse + surprising + real trade-off).
- **D. Prioridad**: skills con librería version-pinned en `package.json` van primero.
- **E. UI**: si `.tsx` con UI visible → `taste-skill`, `apple-experience`, `soft-skill` MUST en Core.

## Paso 3: Clasificar y leer Core

| Tier | Criterio | Acción |
|------|----------|--------|
| **Core** | Librería pinned + archivos principales | `Read(".pi/skills/{id}/SKILL.md")` completo |
| **Core obligatorio** | `clean-code`, `ponytail` | `Read()` completo SIEMPRE, sin excepción. Pasar a sub-agentes. |
| **Soporte** | Archivo secundario, transversales | Registrar 1-2 reglas. Deep-read al tocar esa capa |

Conflict check: si 2+ skills Core + existe `.pi/conflict-precedents.md` → consultar.

## Paso 4: Buscar contexto Engram

`engram context` + `engram search` (`odd/<feature-name>/tasks`, `review/{branch}`, conceptos relevantes). Si hay resultados → `engram timeline(id)`.

**Reanudación**: si el feature ya existe, lee el **fichero real** `odd/tasks/<feature-name>.md` **y** la observación completa, reconcilia ambos contra requisitos/código/evidencia actuales, y continúa la siguiente tarea sin terminar. Nunca infieras trabajo activo de la memoria global más reciente; una copia ausente no autoriza sobrescribir progreso superviviente.

## Paso 5: Compilar Brief

**DELEGAR** a `gentle-ai-explore` o `sdd-explore`. Formato: `references/brief-format.md`.

```
Compilar Brief de implementación.
Tarea: {desc P1} | Archivos: {lista P1} | Skills Core: {paths P3}
Skills Soporte: {reglas P3} | Engram: {resultados P4} | Clasificación: {nivel}

Lee skills Core. Incluye: tablas Core/Soporte, reglas obligatorias,
anti-patrones, Engram, estado del artefacto ODD, grill: needed si falta info.
clean-code y ponytail SIEMPRE incluidas en el Brief como Core obligatorio, con al menos 1 regla de cada.

Antes de presentar al director: aplicar filtro senior PLAN (preguntas 1, 3, 7 —
references/brief-format.md). Si no pasa → replantear antes de mostrar.
```

Gatekeeper: verificar secciones Core/Soporte, Reglas, Engram.

## Paso 6: Confirmar

Presentar brief + clasificación. No escribir código hasta confirmación.

## Paso 6.5: Grill Gate

**Saltar TRIVIAL. SUSTANCIAL siempre. MODERADO si `grill: needed`.**

**El orquestador pregunta AL USUARIO directamente.** NO delega a un sub-agente. El orquestador lee `grill-with-docs/SKILL.md` como guía interna y formula preguntas claras al usuario.

La interacción sigue estas reglas:

1. **Una pregunta a la vez.** Haces una pregunta, el usuario responde, procesas, y haces la siguiente. No lances 5 preguntas juntas.

2. **Preguntas en términos simples.** Piensa como un ingeniero de Apple o Microsoft que tiene que explicarle el feature a un PM que no es técnico. Evita jerga de framework. Habla de lo que el usuario quiere conseguir, edge cases reales, y riesgos del feature. Ejemplos de ángulos:
   - "¿Qué esperas que pase si el jugador X hace Y antes de Z?"
   - "Si la conexión se cae justo aquí, ¿qué debería pasar?"
   - "¿Hay un límite de veces que alguien puede hacer esto?"
   - "¿Cuánto crees que debería costar implementar esto? Si es mucho, ¿hay una versión más simple que valga la pena?"
   - "¿Algún caso raro donde esto no debería funcionar?"

3. **Recommended answer.** Siempre ofrece tu recomendación con trade-offs explícitos. "Yo haría X porque Y. La alternativa Z es más simple pero pierde W."

4. **Facts sobre código, decisiones sobre el feature.** Las preguntas técnicas las respondes tú (búscalas). Las preguntas de dirección, scope, y trade-offs de producto se las preguntas al usuario.

5. **No implementar hasta shared understanding.** No escribas código hasta que el usuario haya respondido todas las preguntas del grill y estés seguro de que ambos entendéis lo mismo.

6. **Output del grill** (lo guardas al final): el artefacto ODD `odd/tasks/<feature-name>.md`. Decisiones del usuario → objetivo, alcance y restricciones; edge cases y seams de test → tareas accionables con **IDs estables** y sus checks. Los cambios aceptados actualizan intención y TODOs **preservando el trabajo completado válido**; reabrir una tarea invalidada lleva razón. Espeja el documento completo en Engram (`odd/<feature-name>/tasks`) y lee ambos writes — no son atómicos.

## Paso 7: TDD RED

**MODERADO+ solamente.**

### 7.1 Escenarios de test

Consultas previas:
1. **Engram del módulo**: `engram search("bugfix/{modulo}")` + `engram search("test patterns {modulo}")`
2. **Web**: `site:github.com <libreria> "<error>"` si bug toca librería externa
3. **tgrep primero, Graph solo lo estructural** (ponytail: no encender el grafo si el índice de texto ya responde):
   - Búsqueda textual de tests/usos del módulo → `tgrep -l -t ts -- "modulo" .` (skill `tgrep-exploration`; fallback rg si tgrep no está).
   - Solo si la pregunta es estructural (imports dinámicos, referencias indirectas) → `code-review-graph query tests_for <module>`, `code-review-graph query importers_of <module>`.
4. **grep.app**: patrones de uso reales si test toca API desconocida

Escenarios: happy path, edge cases, error paths, concurrencia, state transitions, regression (Engram). **Property tests** (opcional): `test-driven-development/references/property-based-testing.md`.

**Realismo de fixtures:** cada fixture debe representar una respuesta o estado REAL del contrato, RPC o subgrafo (¿existe ese valor en Ronin/Saigon? ¿esa forma de respuesta es la que llega en producción?). Un valor inventado se marca como `fixture no validado` en el test — un test verde sobre un fixture irreal prueba el fixture, no el mundo.

### 7.2 Escribir tests (RED)

DELEGAR a `gentle-ai-worker` o `sdd-apply`.

```
Tests TDD RED que DEBEN FALLAR con código actual.
Tarea: {desc} | Brief: {P5} | Escenarios: {7.1} | Seams: {Test Plan P8}
Skills: test-driven-development/SKILL.md (+ vitest/react/solidity testing según capa)
Tests: implementación REAL deps internas, mock solo I/O, vi.useFakeTimers(),
describir comportamiento DESEADO, al menos 1 test que FALLA.
```

**Anti-patterns de tests (Matt Pocock — bloquear automáticamente):**

1. **Code-coupled** — mocks internals, prueba private methods, o verifica por canal lateral (consultar DB en vez de usar el interface). Signo: el test falla con refactor sin cambio de comportamiento.
2. **Tautológico** — el expected value se recalcule igual que el código lo hace (pasa por construcción). Expected values DEBEN venir de independiente: literal conocido, ejemplo del spec.
3. **Horizontal slicing** — escribir todos los tests primero y luego toda la implementación. Tests bulk verifican comportamiento _imaginado_: pruebas la _forma_ de cosas en vez de comportamiento real. Trabajar en **vertical slices** — un test → una impl → repeat, cada test es una bala trazadora.

**Por capa**: Worker → vi.fn() + real deps + mock I/O. Contracts → Hardhat + loadFixture. Frontend → pure functions.

### 7.3 Verificar RED

`pnpm vitest run --pool=forks src/path/to/test.ts` — Si TODOS pasan → algo mal. Gate: tests DEBEN compilar.

## Paso 8: Artefacto ODD y, si se pide, pipeline SDD (MODERADO+)

Saltar TRIVIAL. **Por defecto: ODD.** El artefacto es `odd/tasks/<feature-name>.md` (ver «El documento ODD» arriba); el trabajo se delega por el tier 2 —`gentle-ai-explore` / `gentle-ai-worker` / `gentle-ai-verify`—, no por fases SDD.

Antes de lanzar un writer, el brief necesita `## Allowed edit surfaces`: rutas/globs repo-relativos y estrechos, nunca `.`, la raíz del repo ni rutas absolutas. **El padre deriva las superficies**; al humano no se le piden rutas ni globs.

**Solo si el usuario pidió SDD explícitamente**, se abre esta lane. Cuando lo haga, DELEGAR cada fase. Verificar existencia en Engram — si existe → saltar. Input del grill (P6.5): pasar referencias, NO contenido inline.

```
Para cada fase (explore → propose → spec → design → tasks):
  Si artifact existe en Engram → [SDD] sdd/{name}/{fase} → encontrado, saltando
  Si no → delegar via el mecanismo de sub-agentes del runtime: sub-agente "sdd-{fase}" con
    prompt: "Tarea: {desc} | Change: {name} | Store: {mode} | Key: sdd/{name}/{fase}
    Grill outputs: {refs} | Previos: leer de Engram. Save discoveries → engram save."
```

**Topic keys**: `sdd/{change-name}/explore|proposal|spec|design|tasks|apply-progress`

**Gatekeeper**: status success + artifact en Engram + next_recommended correcto. 1 retry → BLOQUEO.

### Autoridad nativa gentle-ai (apply/verify)

Cuando `gentle-ai` esté disponible, el presupuesto de intentos/correcciones lo gobierna el CLI, NO contadores locales en prompts/artifacts:

```
gentle-ai sdd-attempt acquire --cwd <repo> --change <name> --request-id <id> --work-unit <label> --evidence-goal <goal> --max-attempts <n> --max-changed-lines <n>
# lanzar SOLO si acquire → state: proceed; conservar el token opaco
gentle-ai sdd-attempt settle --cwd <repo> --change <name> --token <token> --request-id <settle-id> \
  --outcome <failed|interrupted|passed> \
  --evidence-revision <sha256:...> \
  --diagnosis "<1 línea, ≤500 bytes>" \
  --harness-disposition <reused|invalidated> \
  --cleanup-evidence "<1 línea, ≤500 bytes>" \
  --process-evidence "<1 línea, ≤500 bytes>"
# settle: --evidence-revision es requerido salvo outcome=interrupted (entonces se omite);
# --request-id del settle DEBE ser distinto del request-id del acquire;
# diagnóstico y evidencias son texto plano de 1 línea, sin saltos de línea.
```

`gentle-ai sdd-attempt status --cwd <repo> --change <name>` es read-only (diagnóstico, nunca consume intento). Si apply/verify bloquea con `edit_authority_missing`, el desbloqueo es decisión del USUARIO via el envelope `gentle-ai.sdd-integration.consent/v1` (editar tasks.md para respetar las raíces autorizadas, o el usuario concede con `gentle-ai sdd-attempt grant --root <root> --change-instance <id> --request-id <id> --actor <actor> --reason "<motivo>"` — jamás conceder sin consentimiento explícito).

Rutear solo desde `proceed|blocked|complete` de settle. En P11, verificar contra el facade nativo (`review status --next-transition`) cuando exista candidate congelado; si la facade no está disponible o no reporta review → reportar `disabled/unmanaged` (la delivery la gobierna la política ordinaria del repo, nunca inventar PASS).

**SDD Research (opcional):** después de `sdd-explore`, gentle-ai v2.5.0 ofrece una lane de investigación antes de `sdd-propose`. Se accede via `sdd-continue` o el slash command `/sdd-research` (instalado por `gentle-ai sync`). Seleccionar la lane hace obligatorio que la investigación esté `done` antes del proposal. Artefactos: `sdd/{change}/research` (Engram) y/o `openspec/changes/{change}/research.md` (OpenSpec); ambos deben tener la misma revision y mismos bytes (híbrido). Sin investigación validada → proposal bloqueado.

## Paso 9: Aplicar GREEN / Fix directo

| Nivel | Modo |
|-------|------|
| **TRIVIAL** | Fix directo INLINE. Sin tests previos. Salir P12/P13. |
| **MODERADO/SUSTANCIAL** | DELEGAR a `gentle-ai-worker` — MÍNIMO código para que tests pasen. (Lane SDD, solo si se pidió: `sdd-apply`.) |

### Deep-read antes de editar

Obligatoriedad clean-code + ponytail: `Read .pi/skills/clean-code/SKILL.md` y `Read .pi/skills/ponytail/SKILL.md` completas ANTES de editar cualquier archivo. Luego: cotear contra tabla Soporte P2 → si matchea → `Read .pi/skills/{id}/SKILL.md` por cada skill Soporte no leída.

### LSP pre-edit (.ts/.tsx/.sol)

Type-check del workspace (`pnpm -w turbo run type-check` o el comando del paquete tocado) como primario → `tgrep` para blast radius (importers; primera vía según skill `tgrep-exploration`) → si la señal textual no basta (imports dinámicos/indirectos), `code-review-graph query importers_of`. Si el runtime expone tools LSP (`lsp_diagnostics`/`lsp_find_references`), usarlas además.

### Engram del módulo (antes de editar)

Distinto de P4 — alcance es el módulo concreto:
```
engram search("{modulo}") + engram search("bugfix/{modulo}")
```
Si hay matches → `engram timeline(id)` + aplicar antes de editar.

### Graph pre-edit (Fase 2.7)

Orden ponytail: primero lo barato — type-check + `tgrep` para escaneo textual de importers/usos (skill `tgrep-exploration`). El grafo entra SOLO para lo estructural que el texto no responde (impacto real, flujos críticos) o cuando la señal textual es ambigua:

```
code-review-graph impact --files <path> --depth 1
code-review-graph flows
```
Blast radius > 5 → precaución. Flow crítico (depósito/duelo/retiro) → notas en prompt.

### Recall y Evolve

**Recall**: patron no cubierto → buscar en AGENTS.md, cargar skill faltante.
**Evolve**: skill con gap → preguntar si actualizar ahora (`learn` o `update-skills` INDIVIDUAL, nunca `--group`/`--all`).

## Paso 10: REFACTOR

**MODERADO+.** DELEGAR a `gentle-ai-worker` (o `sdd-apply` en la lane SDD).

```
Refactorizar P9 sin romper tests.
Skills OBLIGATORIAS: clean-code (leer ANTES), ponytail (leer ANTES), clean-architecture (leer ANTES)
Si el CLI `code-review-graph` está instalado: para lo estructural que el texto no detecta — `code-review-graph refactor dead_code` + `code-review-graph large-functions --min-lines 50`. Los smells textuales (TODO/FIXME, marcadores) se escanean antes con tgrep.
Solo módulos modificados. Tests después de CADA cambio — si falla, revertir.
```

**Rename**: con tools LSP del runtime (`lsp_prepare_rename`/`lsp_rename`) si existen; si no, grep de referencias + type-check como red de seguridad. Nunca find-replace ciego para símbolos TS.

### Filtro senior (gate obligatorio — P5 + P10)

**P5 (Brief)**: Filtro PLAN — preguntas 1, 3, 7 (enfoque mínimo, capas separadas, complejidad justificada). Ver `references/brief-format.md`.

**P10 (Código)**: Filtro CÓDIGO — preguntas 1-7 + 9 de la lista canónica (`enterprise-review/SKILL.md` Paso 3.3):

```
[SENIOR] ¿Apple/MS/Google validarían esto HOY?
  - Convenciones AGENTS.md (tamaño, naming, screaming arch)
  - Sin atajos (as any, @ts-ignore)
  - Edge cases manejados
  - Prácticas actuales (Context7 si aplica)
  - Pre-existing → ¿resueltos en este pase?
```

Si algún punto falla → corregir ANTES de avanzar.

### "The interface is the test surface"

Si quieres testear más allá de un module's interface (por debajo de la seam), el module probablemente tiene la forma incorrecta. Propón deepening: reducir el interface y empujar complejidad a la implementation. Esta es la regla de [codebase-design](https://github.com/mattpocock/skills/tree/main/skills/engineering/codebase-design) de Matt Pocock.

Criterios:
- **Shallow module** (interface casi tan complejo como la implementation) → propuesta de refactor hacia deepening
- **Test past the interface** → el module está mal formado para testing
- **One adapter only** → si solo hay un adapter, la seam es hipotética, no introducirla hasta que haya un segundo adapter real
- Si un module es shallow pero no deepening viable → reportar como mejora post-merge (no bloquea GREEN)

### Regla anti-aplazamiento

Ver la regla al inicio del pipeline. Al tocar código en P9/P10: si hay un bug, error TS, o anti-patrón en el archivo que estás editando, **lo arreglas en este PR**. No lo etiquetes "pre-existente" para diferir. Excepción: ASK al director + Engram `tech-debt/{module}/{slug}` si el fix es demasiado grande.

### Validación avanzada (opcional)

Mutation gate movido a P11 (obligatorio MODERADO+, diff-scoped con thresholds por módulo). Referencia de configuración: `test-driven-development/references/mutation-testing.md`.

## Paso 10.5: DRY Gate (REFACTOR + Quality)

**MODERADO+.** Escaneo de duplicación de código antes de cerrar el PR. El objetivo es prevenir que se acepte code-cloning sin visibilidad.

### 10.5.1 Diff-scan (solo si >3 archivos fuente cambiados)

| Condición | Acción |
|-----------|--------|
| ≤3 archivos fuente en diff | Skip — el diff es pequeño, review manual cubre |
| >3 archivos fuente en diff | Ejecutar `pnpm test:dry:diff` (jscpd) |

> **Cálculo de archivos fuente:** cuenta los archivos `.ts/.tsx/.sol/.js` que cambian en el diff (excluye tests, docs, configs, node_modules). Los property tests cuentan como source files si se modifican.

### 10.5.2 Gate de exit-code

| Resultado | Acción |
|-----------|--------|
| Exit code 0 (≤threshold) | PASS — continuar |
| Exit code 1 (>threshold) | **FAIL** — documentar deuda en Engram, no bloquear PR |

### 10.5.3 Deuda pre-existente

**CRITICO:** Nunca bloquear un PR por deuda de duplicación que ya existía antes del diff. El DRY Gate es sobre visibilidad, no sobre gatear merges.

Procedimiento:
1. Capturar el output del scan (clones, líneas duplicadas, % duplicación)
2. Guardar en Engram con `topic_key: "tech-debt/code-duplication/{change-name}"`
3. Incluir en el PR body la sección "Deuda DRY identificada" con:
   - `src/file.ts:12-45` — 33 líneas duplicadas (vs `src/other.ts:10-43`)
   - `27 clones, 312 líneas duplicadas, 2.8% del código`
4. WARN en el report pero NO bloquear merge

```
## DRY Gate Report

- **Archivos fuente en diff:** 7
- **Clones encontrados:** 27
- **Líneas duplicadas:** 312
- **% duplicación:** 2.8%
- **Threshold:** 3%

### Deuda pre-existente (no bloquea)
- `src/wallet/deposit.ts:15-48` ↔ `src/wallet/withdraw.ts:12-45` (33 líneas)
- `src/matchmaking/queue.ts:88-120` ↔ `src/matchmaking/pairing.ts:45-77` (32 líneas)
```

### 10.5.4 Tooling

| Herramienta | Comando | Output |
|-------------|---------|--------|
| Full scan | `pnpm test:dry` | jscpd sobre todo el repo (excluido tests) |
| Diff scan | `pnpm test:dry:diff` | jscpd sobre archivos del diff |
| Calibración | `pnpm test:dry` → revisar % | Ajustar threshold en `.jscpd.json` si >3% |

> **Calibración:** si el scan full da X% duplicación con las exclusiones actuales, el threshold se calibra al siguiente entero ≥ X (ej. 2.8% → 3). El threshold NUNCA baja — solo sube si el código base evoluciona.

### 10.5.5 Reglas

- NUNCA bloquear PRs por deuda pre-existente
- SIEMPRE documentar clones en Engram con path y línea
- El threshold se sube gradualmente (0.5pp por sprint) cuando el equipo refactoriza
- El dry-gate es un **reporte**, no un **gate de bloqueo**

## Paso 11: Verificar (MODERADO+)

DELEGAR a `gentle-ai-verify`. Verificar contra el artefacto ODD (`odd/tasks/<feature-name>.md`) y ejecutar tests. Marca cada tarea **solo con evidencia observada**; `failed`/`skipped`/`pending` se registran tal cual. Espejar el documento actualizado en Engram y **leer ambos**.

`code-review-graph detect-changes --brief` → risk score (salteo seguro si el CLI no está instalado).

**Mutation gate (MODERADO+)**: `pnpm exec stryker run` con scope del diff (Stryker `--testFiles` / vitest `--related`). Módulos financieros (wallet/duels/pagos) → score >= 80% → BLOQUEO si menor. Resto → >= 70% → WARNING (no bloquea). Timeout 5 min, solo módulos modificados; si excede el timeout → SKIPPED con tech-debt (`tech-debt/{módulo}/{slug}`). Stryker no configurado en el workspace → WARN y continuar (fail-open documentado; NUNCA inventar score). El diff no toca módulos con tests existentes → N/A.

Si el diff toca UI/browser (`apps/web/**` con `.tsx` visible), ejecutar además `expect-cli` (testing adversarial de browser: intenta romper el feature, no solo verificarlo) sobre las superficies cambiadas antes del cierre. N/A backend/contracts.

**Receta P11 expect-cli** (DELEGAR a worker fresh; expect-cli 0.1.3, flags bajo `tui`):
1. Arrancar dev server (`pnpm --filter web dev` en background), esperar ready; pararlo al terminar.
2. Sintetizar la instrucción adversarial desde el diff (rutas/componentes cambiados + ángulos Web3 de la skill `expect-cli`).
3. Ejecutar: `pnpm expect -m "<instrucción>" --timeout 600000` (gestiona el ciclo del dev server; equivalente manual: `expect-cli tui -m "<instrucción>" -a <runtime-agent> -y -u http://localhost:3000 --browser-mode headless --timeout 600000`) — pasar `-a` con el agente CLI activo del runtime SIEMPRE (el auto-detect elegiría claude; PATH nativo ya permanente).
4. Evidencia: `RUN_COMPLETED|passed` → continuar a P12. `ASSERTION_FAILED` con `category=app-bug|selector-drift|agent-misread` → BLOQUEA (regla anti-aplazamiento): fix + re-run antes de P12. `category=env-issue|missing-test-data|auth-blocked` → reportar en P12, no bloquea.
5. Coste: máx 1 re-run; el timeout del comando es el presupuesto total.

## Paso 11.5: Evidence Checklist (MODERADO+)

DELEGAR a `sdd-verify` o `gentle-ai-verify`. Adaptación del audit gate de doble envío de swarm-forge (unclebob/swarm-forge `handoff-protocol.md:253-265`): *"Passing checks alone do not establish completeness."*

```
Re-lee el Brief (P5) + grill outputs (P6.5) + evidence checklist de SDD si existe.
Para CADA requisito y edge case identificado:
  1. ¿Existe un test en el diff que lo cubre? → sí/no
  2. Si no lo requiere test (config/docs) → verificado por inspección directa.
  3. Si falta → FIX ahora en el diff (regla anti-aplazamiento) — no diferir a otro PR.
  4. Edge cases del grill → ¿hay verificación explícita? → si falta → FIX ahora.
Produce checklist markdown:

| Requisito/Edge Case | Test que lo cubre | Verificación | Status |
|---------------------|-------------------|--------------|--------|
| {requerimiento} | {path del test o "inspección"} | {cómo} | PASS o FIXED |

Guardar en Engram: topic_key `odd/{feature-name}/tasks` (lane SDD → `sdd/{change-name}/evidence`).
Verify readback: engram timeline tras el save — no confiar en el echo del save.
```

**Gate**: todo requisito debe terminar en PASS o FIXED antes de P12. Un FAIL sin fix = pipeline no avanza. Coste esperado: ~2 min.

## Paso 12: Narrativa final

**MODERADO+ obligatorio. TRIVIAL opcional.** 5 secciones: Contexto / Cómo se abordó / Qué soluciona / Cómo se verificó / Fuentes. Ver `references/desglose-format.md`.

Ajustes del director → aplicar → filtro senior si tocaste código → P12 → solo tras aprobación → P13.

## Paso 13: Guardar en Engram

**Todos los niveles.** Self-check: "¿Decisión, bug, aprendizaje, convención?" → `engram save` AHORA.

> NO es `mem_session_summary`. `/enforce-skills` se invoca múltiples veces por sesión.

> P8 ya guardó artifacts SDD. P13 solo guarda aprendizajes NUEVOS.

**Tipos**: `decision` | `bugfix` | `pattern` | `discovery` | `architecture` | `config`

```
engram save: title="Verbo + que" | type=* | scope=project | topic_key="cat/slug"
content: Qué / Por qué / Dónde / Aprendido
```

## Paso 13.5: Abrir Pull Request

**MODERADO obligatoriamente. SUSTANCIAL obligatoriamente. TRIVIAL opcional.**

Tras P13, crear PR desde la rama actual hacia `main`. El PR se abre con la narrativa del P12 como body:

```bash
gh pr create --base main --head $BRANCH \
  --title "$(conventional commit title)" \
  --body-file <desglose P12>
```

**Obligaciones P13.5**:
- Commit work-unit previo a `gh pr create` (NO staged-only)
- Título conventional 70ch, scope de AGENTS.md
- Body incluye: qué se hizo, cómo se abordó, cómo se verificó (P12)
- Reportar PR `#N` al final del output de enforce-skills
- Si no hay `gh` disponible o falla: WARN + continuar sin PR

**Excepción**: si la rama ya tiene un PR abierto para `main`, NO crear duplicado. Anotarlo y continuar.

## Cierre del pipeline

Tras P13 → `question` tool (el PR ya está abierto):

| Opción | Acción |
|--------|--------|
| Enterprise review | `/enterprise-review` → detecta PR abierto (o `#N`) |
| Ship | `/ship` |
| Ship (dry-run) | `/ship --dry-run` |
| Detener | Cerrar pipeline, PR queda abierto |

SUSTANCIAL → Enterprise review primero. MODERADO/TRIVIAL → Ship directo.

## Recuperación de errores

| Fallo | Acción |
|-------|--------|
| P0 main + rechaza rama | Abortar |
| P4 Engram caído | Continuar sin contexto |
| P6 usuario dice "no" | Replantear P1 o abortar |
| P7.3 tests no compilan | Context7 → 2 intentos → escalar |
| P8 sub-agente falla | 1 retry → continuar sin artefacto ODD |
| P8 artifact stale | Preguntar: regenerar o usar existente |
| P9 reclasificar complejidad | TRIVIAL→MODERADO: insertar TDD. MODERADO→SUSTANCIAL: volver P7 |

Fail-forward (Engram, LSP, ODD), fail-stop (tests, rama git).

## Reglas

> Pasos son el contrato. Reglas son referencia rápida — en conflicto, Pasos prevalecen.

1. Rama distinta de main (P0)
2. Filtro senior es gate (P5 + P10)
3. Skills SIEMPRE (clean-code + ponytail OBLIGATORIAS en TODA tarea, incluida TRIVIAL), TDD MODERADO+, ODD MODERADO+
4. TDD antes de ODD; SDD solo por petición explícita
5. RED obligatorio (≥1 test falla)
6. Brief es contrato
7. Deep-read obligatorio al tocar Soporte
8. No código sin tests (MODERADO+)
9. GREEN = mínimo. TRIVIAL = fix directo
10. REFACTOR sin romper tests
11. SDD artifacts se reúsan
12. Engram: P4 genérico, P7.1 módulo test, P9 módulo edición, P13 guardar
13. Context7 prioritario (no TRIVIAL, no skills frescas)
14. Anti-aplazamiento (ponytail): si tocas un archivo, arreglas sus bugs/pre-existing en este PR. No diferir.
15. Narrativa P12 obligatoria MODERADO+ (P11.5 evidence checklist antes de P12)
16. No sobre-ingeniería — clasificar P1 primero
17. Pipeline termina P13 — pregunta al director (tool de pregunta cerrada del runtime, ej. ask_user_choice en Pi) post-engram save (P11.5 gate antes de P12)
18. Grill antes de TDD — SUSTANCIAL siempre, MODERADO si `grill: needed`
19. Domain-modeling transversal — grill-with-docs en P2C
20. Orchestrator delega P5/P6.5/P7/P8/P9/P10/P11/P11.5
21. MODERADO/SUSTANCIAL siempre abre PR (P13.5), nunca mergea directo

---

## Referencias

- `references/output-example.md` — ejemplo completo de output del pipeline
- `references/brief-format.md` — formato del Brief (P5) + filtro senior gate
- `references/desglose-format.md` — estructura del desglose final (P12)
