---
name: enforce-skills
description: >-
  Fuerza la lectura de skills relevantes ANTES de implementar. Lee el indice
  de AGENTS.md (indice principal de skills con triggers), detecta skills pertinentes por triggers + archivos afectados,
  y usa carga por fases: brief resumido upfront + lectura profunda on-demand
  segun avanza la implementacion. Sin limite de skills.
  Usar como /enforce-skills <descripcion de tarea>.
trigger: "cuando inicies una tarea multi-archivo o necesites cargar skills antes de implementar"
scope: root
auto_invoke:
  - "iniciar tarea compleja"
  - "cargar skills antes de implementar"
  - "verificar skills relevantes"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, WebFetch, WebSearch
---

# Enforce Skills — Carga Obligatoria de Conocimiento

## Problema que resuelve

El contexto pasivo (triggers en el indice) no basta — las skills se ignoran y se
implementa desde pre-training. Este comando **fuerza** la lectura real de cada
SKILL.md relevante y compila reglas concretas antes de tocar codigo.

## Metodologia: Carga por Fases

No hay limite de skills. Una tarea puede necesitar 4 o 18 — cargar todas las
relevantes. Pero leerlas todas de golpe satura el contexto. La solucion es
**cuatro fases**:

| Fase | Cuando | Que se hace |
|------|--------|-------------|
| **1. Inventario** | Antes de implementar | Detectar TODAS las skills relevantes. Leer solo † (post-training) completas. Del resto, extraer 1-2 reglas clave del titulo/descripcion |
| **2. Deep-read** | Al empezar cada subtarea | Leer completa la skill que aplica a lo que se esta tocando AHORA |
| **3. Recall** | Si aparece duda o patron desconocido | Releer la skill especifica que cubre ese patron |
| **4. Evolve** | Si la skill tiene gaps, info desactualizada, o falta un patron | Invocar `learn` o `update-skills` para enriquecer/corregir la skill en el acto |

**Regla de oro**: en cualquier momento, tener en mente las reglas de las skills
que aplican al archivo/capa que se esta editando. No es necesario retener 18
skills simultaneamente — solo las activas para el paso actual.

## SDD Integration (OBLIGATORIO)

Cuando enforce-skills se invoca para una tarea de implementación (no para review o análisis):

1. **Antes del brief**: verificar si existe un artifact SDD para el cambio actual
   - `mem_search(query: "sdd/{change-name}", project: "cryptoduels")`
   - Si NO existe → lanzar `sdd-explore` + `sdd-propose` antes de compilar el brief
   - Si existe → incorporar las specs/design/tasks del SDD al brief

2. **El brief incluye**: además de las reglas de skills, los artefactos SDD relevantes
   - Spec requirements que aplican al archivo que se va a tocar
   - Design decisions que afectan la implementación
   - Task checklist para tracking

3. **Durante implementación**: cada archivo completado marca su task correspondiente

Esto garantiza que enforce-skills no solo carga conocimiento, sino que también verifica
que hay un plan antes de ejecutar.

### Protocolo Engram en enforce-skills

**Antes del brief (lectura)**:
1. `mem_context(project: "cryptoduels")` — contexto reciente de sesiones anteriores
2. `mem_search(query: "sdd/{change-name}")` → buscar artifacts SDD existentes
3. `mem_search(query: "review/{branch-name}")` → buscar reviews previos
4. Si hay resultados → `mem_get_observation(id)` para contenido completo

**Después del brief (escritura)**:
5. `mem_save` el brief compilado con topic_key `enforce-skills/{change-name}/brief`
   - type: `decision`
   - Incluir: skills cargadas, reglas obligatorias, anti-patrones

**Durante implementación (escritura)**:
6. Cada descubrimiento no obvio durante la implementación → `mem_save` inmediato
7. Si una skill tiene gaps → `mem_save` el gap con topic_key `skill-gaps/{skill-name}`

## Algoritmo (8 pasos)

### Paso 1: Parsear la tarea

Extraer del argumento (o del contexto de la conversacion si no hay argumento):

- **Descripcion**: que se va a implementar
- **Archivos**: que archivos se van a crear/modificar (inferir de la descripcion si no se dan)
- **Conceptos**: palabras clave tecnicas mencionadas

### Paso 2: Match contra el indice

Leer `AGENTS.md` como índice principal de skills (contiene tablas de auto-invocación con triggers, archivos, y descripciones). También revisar `CLAUDE.md` para reglas específicas del proyecto que no son skills (convenciones, gotchas, entorno), pero las skills NO se especifican ahí.

Para cada skill en `AGENTS.md`, evaluar:

**A. Match por triggers** — comparar los conceptos de la tarea contra los triggers de cada skill.
Coincidencia = al menos 1 trigger presente. Case-insensitive, match parcial permitido
(e.g., "solidity" matchea "solidity-ronin").

**B. Match por archivos** — si se conocen los archivos afectados:

| Patron de archivo | Skills auto-incluidas |
|---|---|
| `contracts/**` | solidity-ronin, deploy-ronin |
| `apps/web/src/games/**` | add-game |
| `apps/worker/**` | ws-protocol |
| `apps/web/src/components/**` | frontend conventions |
| `packages/shared/**` | cryptoduels-conventions |
| `docs/**` | cryptoduels-conventions |

**C. Skills transversales** — siempre incluir para tareas de implementacion:
- `cryptoduels-conventions` (reglas base del proyecto)

**D. Prioridad †** — skills post-training van PRIMERO en la lista (pre-training incorrecto).

**Sin limite**: incluir TODAS las skills relevantes. No recortar.

### Paso 3: Clasificar en tiers

Separar las skills detectadas en dos tiers:

| Tier | Criterio | Accion en Fase 1 |
|------|----------|-------------------|
| **Core** | Post-training (†) + las que tocan el archivo principal de la tarea | Leer SKILL.md **completo** ahora |
| **Soporte** | Match por archivo secundario, transversales, o match parcial | Registrar en el brief con 1-2 reglas clave. Deep-read cuando se toque esa capa |

Esto evita leer 18 archivos de golpe pero garantiza que ninguna se pierda.

### Paso 4: Leer skills Core

Para cada skill **Core**, leer el archivo completo:

```
Read(".claude/skills/{id}/SKILL.md")
```

Si el SKILL.md referencia archivos en `references/` que sean relevantes a la tarea,
leerlos tambien.

**CRITICO**: No saltar este paso. Leer el archivo real, no confiar en la descripcion del indice.

### Paso 5: Compilar y presentar el Brief

Formato de output:

```markdown
## Skills Brief — [titulo corto de la tarea]

### Skills detectadas (N total)

**Core (leer ahora):**
| # | Skill | † | Razon del match |
|---|-------|---|-----------------|
| 1 | skill-id | †? | trigger: "keyword" / archivo: path |

**Soporte (deep-read al tocar esa capa):**
| # | Skill | † | Regla clave resumida | Cuando leer |
|---|-------|---|---------------------|-------------|
| 5 | skill-id | | "Siempre usar X" | Al editar contracts/ |

### Reglas obligatorias (de skills Core)
1. **[skill-id]** Regla concreta...
2. **[skill-id]** Regla concreta...

### Anti-patrones
1. **[skill-id]** NO hacer X porque Y

### Checklist pre-implementacion
- [ ] **[skill-id]** Verificar que...
```

### Paso 6: Confirmar

Presentar el brief al usuario. **No escribir codigo hasta que el usuario confirme** o
diga que proceda.

### Paso 7: Deep-read durante implementacion

Al empezar a trabajar en cada parte de la tarea:

1. Revisar la tabla de **Soporte** — si alguna skill aplica al archivo que se va a tocar
2. Leer esa skill completa (`Read(".claude/skills/{id}/SKILL.md")`)
3. Incorporar sus reglas al trabajo en curso
4. Si aparece un patron no cubierto por ninguna skill cargada → buscar en el indice,
   leer la skill relevante (**Fase 3: Recall**)

### Paso 8: Evolve — skills como documentos vivos

Las skills NO son guias inamovibles. Pueden tener gaps, estar desactualizadas, o no
cubrir un patron que acaba de aparecer. Durante la implementacion, si se detecta
cualquiera de estos casos, **actuar de inmediato**:

| Señal | Accion | Skill a invocar |
|-------|--------|-----------------|
| La skill referencia una API/version que ya no existe o cambio | Actualizar la skill con info correcta | `update-skills` |
| Un patron necesario para la tarea no esta cubierto por ninguna skill | Investigar y crear/enriquecer la skill | `learn` (si tema nuevo) o `update-skills` (si es extension) |
| La skill contradice la realidad del proyecto (ej: recomienda algo que se descarto) | Corregir la skill para alinear con el proyecto | `update-skills` |
| Se descubre una best practice no documentada durante la tarea | Incorporarla a la skill relevante | `update-skills` |

**Flujo Evolve:**

1. **Detectar**: al leer una skill (Fase 1, 2 o 3), notar si algo esta incompleto, incorrecto o ausente
2. **Señalar**: informar al usuario: "La skill `{id}` no cubre X / tiene info desactualizada sobre Y"
3. **Proponer**: sugerir si usar `learn` (tema completamente nuevo) o `update-skills` (enriquecer existente)
4. **Actualizar**: si el usuario confirma, invocar la skill correspondiente para actualizar el contenido
5. **Continuar**: con la skill ya corregida, retomar la implementacion con las reglas actualizadas

**Criterio clave**: no parar la tarea para actualizar skills por detalles menores. Solo
activar Evolve cuando el gap afecta directamente a la calidad de la implementacion
en curso. Cambios cosmeticos o mejoras que no impactan la tarea actual → anotar para
despues.

## Reglas de este comando

- **NO implementa nada** — solo carga conocimiento y compila reglas
- **Si durante la implementacion se descubre una skill relevante no cargada**, pausar y leerla (Recall)
- **Si una skill tiene info incorrecta o incompleta que afecta la tarea**, activar Evolve (Paso 8)
- **Skills son documentos vivos** — no tratarlas como verdades absolutas. Pueden estar desactualizadas
- **Siempre usar para tareas de mas de 1 archivo** — tareas triviales (typo, 1 linea) no lo necesitan
- **El brief es contrato** — si una regla del brief se viola, es un bug
- **Deep-read es obligatorio** — al tocar una capa con skills Soporte, leer ANTES de editar
