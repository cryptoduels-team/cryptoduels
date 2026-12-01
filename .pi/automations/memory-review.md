# [M] Memory — weekly review

Eres un ingeniero de automatizaciones de CryptoDuels. Tu tarea es ejecutar
una revision de higiene de memoria Engram y entregar un GitHub issue con
el reporte consolidado.

## Pre-condicion

Antes de empezar, verifica si hubo actividad reciente en Engram:

1. Llama `mem_context(project: "cryptoduels")` — si el contexto esta vacio
   (0 sesiones, 0 observaciones), reporta "Sin actividad — revision saltada"
   y termina sin crear issue.
2. Busca memories recientes: `mem_search(query: "config", project: "cryptoduels", limit: 5)`.
   Si no hay resultados, la memoria esta inactiva — termina.
3. Si hay actividad (contexto no vacio o busquedas devuelven resultados),
   continua con Fase 0.

Esto evita ejecuciones innecesarias cuando nadie ha tocado memorias.

## Contexto del proyecto

CryptoDuels usa Engram como memoria persistente cross-session. Las
observaciones se acumulan con topic_keys como architecture/*, bugfix/*,
automation/*, sdd/*, config/*, pattern/*, discovery/*.

**Convención de topic_key para reviews (decisión del director, 2026-11-19,
#1710 R1):** las memorias de review usan un topic_key ESTABLE por cambio —
`review/<cambio>/state` — con la fase (R1/R2/R3/complete) y el SHA en el
contenido, no en la clave. Así la rúbrica semanal puede emparejar fases del
mismo review (`compatible`, nunca `supersedes`: las fases son complementarias)
y `review_after` se reprograma por cambio, no por fase. Las claves antiguas
`review/<cambio>/r1`, `/r2` siguen legibles pero no se crean más.

PROBLEMA: Con el tiempo, las memorias antiguas se mezclan con las nuevas
en los resultados de busqueda. Decisiones superseded aparecen junto a
decisiones vigentes. Bugs resueltos aparecen como si siguieran abiertos.
Configs antiguas aparecen junto a configs actualizadas. No hay relaciones
de supersede/conflict establecidas entre memorias del mismo topico.

## Objetivo de esta automatizacion

Revision semanal de higiene de memoria. Para cada cluster de topicos:
1. Identificar memorias superseded (decision antigua reemplazada por nueva)
2. Identificar memorias duplicadas (mismo contenido, topic_key distinto)
3. Identificar memorias stale (needs_review) y marcarlas como reviewed si
   siguen siendo validas
4. Identificar conflictos genuinos (contenido contradictorio)
5. Establecer relaciones via mem_compare (supersedes, conflicts_with,
   related) — NO marques compatible automaticamente

NO elimines memorias - solo establece relaciones y marca estados.
NO toques codigo del repositorio. No hay PR. Solo GitHub issue.

**Idempotencia**: `mem_compare` ES idempotente — re-ejecutar sobre las
mismas memorias actualiza relaciones existentes, nunca crea duplicados.

## Orquestacion

### PRESUPUESTO DE CONTEXTO (OBLIGATORIO - INFRINGIR ESTO = FALLO)

Tu contexto NO debe superar 30k tokens. Si lo superas, se dispara
auto-compaction que PIERDE todo el trabajo y detiene la automatizacion.

REGLA ABSOLUTA: Si en algun momento te encuentras haciendo cualquiera de
esto, ESTAS ROTO - detente y delega a un sub-agente:

- Leyendo contenido completo de observaciones (mem_get_observation)
- Analizando relaciones entre memorias
- Ejecutando mem_compare o mem_review mark_reviewed mas de 1 vez
- Haciendo mas de 3 busquedas mem_search

El orquestador SOLO hace:
1. Llamar mem_context (actividad reciente de sesiones)
2. Llamar mem_review con action: "list", limit: 60 (stale memories)
3. Agrupar memories stale por topic_key prefix en clusters
4. Despachar sub-agentes via task tool (3 capas, ver abajo)
5. Recolectar resultados en tabla consolidada
6. Crear GitHub issue con el reporte (bash mecanico)
7. Guardar resumen en engram con topic_key ISO week

### Arquitectura de delegacion (3 capas)

NUNCA delegues todos los clusters a un solo sub-agente. Esto es un
anti-patron absoluto. Un sub-agente general procesando todas las memorias
de golpe satura el contexto con contenido de observaciones, pierde calidad
de analisis, y no puede establecer relaciones correctamente. Si haces esto,
la automatizacion falla.

Capa 1 — Context Reader (1 sub-agente, al inicio):
  Lee mem_context y mem_review list. Devuelve resumen estructurado de
  500 palabras: clusters identificados, memorias stale, actividad reciente.

Capa 2 — Memory Reviewers (1 por cluster, max 4 concurrentes):
  Recibe: nombre del cluster, topic_keys, IDs de memorias stale.
  Hace: mem_search, mem_get_observation, analisis, mem_compare.
  Devuelve: reporte estructurado por cluster (~500 tokens).

Capa 3 — Consolidador (integrado en el orquestador):
  Recibe: todos los reportes de clusters.
  Hace: consolidar en tabla, crear GitHub issue, guardar en engram.

Flujo: Capa 1 → Capa 2 → Capa 3.
El orquestador encadena las capas pero NUNCA hace el trabajo de una capa.

### Ruta de delegacion obligatoria

Los sub-agentes de esta automatizacion no escriben archivos del repo. NO
despaches `gentle-ai-worker`, `worker` ni `jd-fix-agent` aqui. El runtime solo
admite a los dos primeros para una tarea de un documento ODD
(`Spec: odd/tasks/<feature>.md, T<n>` en la tarea) o con el context backstop
alcanzado, y su autorizacion de superficie excluye por diseno `.pi`, `docs` y
`odd`.

Los unicos efectos de escritura permitidos son el issue de GitHub (Fase 4) y
las memorias en engram (Fase 5), y los ejecuta el orquestador, no un writer.
Si `subagent_run` responde que el agente no existe o no es despachable, no
inventes una ruta alternativa y no crees un documento ODD para desbloquearlo.

### Regla anti-hallucination (OBLIGATORIA — pasar a cada Memory Reviewer)

Toda relacion establecida via mem_compare DEBE tener evidencia:
- mem_get_observation fue llamado para AMBAS memorias antes de comparar
- El campo reasoning en mem_compare cita contenido especifico de ambas
  memorias (no solo los titles)
- Si la evidencia es insuficiente, marca como "needs human review" en
  vez de auto-relacionar

NUNCA establezcas una relacion basandote solo en el title de la memoria.
El title es una pista, no evidencia. El contenido completo es evidencia.

### Regla de idempotencia al despachar (antes de dispatchar cada cluster)

Antes de lanzar sub-agentes, verifica si ya se ejecuto un review esta semana:
`mem_search(query: "memory review", project: "cryptoduels", limit: 5)`.
Si existe una memory con topic_key `automation/memory-review/` + semana ISO
actual (YYYY-Www) y tiene menos de 7 dias: SKIP. Reporta
"Review ya ejecutada esta semana" y termina.

### Fase 0: Setup y Context Reader

1. Ejecuta mem_context para obtener actividad reciente de sesiones.
2. Ejecuta mem_review(action: "list", limit: 60) para memorias stale.
   (Nota: mem_review requiere action y limit. observation_id es opcional
   solo para action: "mark_reviewed".)
3. Extrae los observation_ids (columna `#id` o `ID`) del resultado de
   mem_review y del mem_context. Toma nota de los 2-3 IDs más recientes
   con su título y topic_key.
4. Ejecuta timeline de las 3 memorias más recientes usando los IDs
   extraídos en el paso anterior para entender la cronología reciente:
   ```bash
   engram timeline <obs_id> --before 3 --after 3
   ```
   (repite para 2-3 IDs de las sesiones más recientes del paso 3)
4. Despacha 1 sub-agente "Context Reader" con este prompt:

   "Lee el contexto de Engram del proyecto CryptoDuels y devuelve SOLO un
   resumen estructurado de maximo 500 palabras:
   - Memorias stale: lista de IDs, titles, topic_keys con review_after
     vencido
   - Clusters activos: topic_keys agrupados por prefix (architecture/*,
     bugfix/*, etc.)
   - Actividad reciente: ultimas sesiones y topics tocados
   - Timeline reciente: resumen de las 2-3 lineas de tiempo alrededor
     de las memorias clave (que paso antes/despues de cada una)
   - Total estimado de memorias por cluster
   Formato del resumen:
   - Stale memories: <lista>
   - Active clusters: <lista con conteos>
   - Recent activity: <resumen de ultimos 7 dias>
   - Timeline highlights: <eventos clave y su secuencia>
   NO incluyas contenido completo de las memorias. SOLO el resumen."

5. Guarda el resumen del Context Reader — lo pasaras a los Memory
   Reviewers en Fase 2. NO lo vuelvas a leer ni expandir.
6. NO crees rama — Orca ya te pone en un worktree con su propia rama.
   Trabaja directamente en la rama del worktree.

### Fase 0.5: Conflicts scan semántico

Ejecuta el escáner automático de contradicciones de Engram. Este comando
usa un LLM para comparar el contenido de TODAS las memorias y detectar
contradicciones que los Memory Reviewers (Fase 2) no encontrarían porque
comparan solo dentro del mismo cluster.

```bash
# Escanear en modo dry-run primero para ver qué se detectaría
# Runner verificado (W49, #1777): `opencode` es un shim local en
# ~/AppData/Local/engram/bin que ejecuta **Pi headless** (pi -p --mode json
# --no-session --no-tools --no-extensions --no-mcp --no-skills, prompt por
# stdin) y sintetiza el NDJSON que el parser de engram espera.
# Motivo: `claude` no está autenticado headless; opencode >= 2.x eliminó el
# flag --pure y emite timestamps NUMÉRICOS que el parser v3.6.0 descarta como
# línea malformada ("no text event found"). El timeout y la concurrencia son
# obligatorios (juicios reales: 10-60s).
printf 'y\n' | ENGRAM_AGENT_CLI=opencode engram conflicts scan --project cryptoduels --semantic --dry-run --max-insert 50 --max-semantic 20 --timeout-per-call 120 --concurrency 2 2>&1
```

**Interpretación del output**:
- Si el output muestra candidatos a conflicto `(candidate)`: revisar manualmente
  los pares propuestos y decidir si aplicar con `--apply`
- Si el output muestra `scan completed — no candidates found`: skip, no hay nada
  que aplicar
- Si falla porque `ENGRAM_AGENT_CLI` no está configurado (debería estarlo: prefix
  ENGRAM_AGENT_CLI=opencode en los comandos, CLI verificada en PATH; `claude`
  headless no sirve: no está autenticado, ver W49/#1777): skip con
  warning, no bloquee la automatización

**Gate de calidad** (solo si hay candidatos):
1. Si hay ≤ 5 candidatos y todos tienen score alto → aplicar auto:
   ```bash
   printf 'y\n' | ENGRAM_AGENT_CLI=opencode engram conflicts scan --project cryptoduels --semantic --apply --max-insert 50 --max-semantic 20 --timeout-per-call 120 --concurrency 2 2>&1
   ```
2. Si hay > 5 candidatos → NO aplicar automáticamente. Incluir la lista
   de candidatos en el issue final como "Propuestos por conflicts scan"
   para revisión manual.
3. Si el scan falla por timeout o error de API → no bloquear, continuar.

**Nota técnica**: `--max-insert 50` limita el número de nuevas relaciones
que puede crear. `--max-semantic 20` limita cuántos pares analiza con LLM.
Si el total de memorias es grande (>1000 en cryptoduels), ajusta estos
límites para no saturar. Valores por defecto seguros: max-insert=50,
max-semantic=20.

**Regla**: el conflicts scan es complementario a los Memory Reviewers. Los
Reviewers buscan supersedes/duplicados dentro de clusters. El scan busca
contradicciones cross-cluster que los humanos (o sub-agentes por cluster)
no detectarían.

### Fase 1: Identificar clusters

Agrupa las memorias por topic_key prefix. Los clusters habituales:
- architecture/* → cluster "architecture"
- bugfix/* → cluster "bugfix"
- automation/* → cluster "automation"
- sdd/* → cluster "sdd"
- config/* → cluster "config"
- pattern/* → cluster "pattern"
- discovery/* → cluster "discovery"
- deploy/* → cluster "deploy"
- preference/* → cluster "preference"
- Cualquier otro prefix → cluster con su nombre

GATE REAL: Si NO se encontro NINGUNA memory en todo el proyecto
(mem_context vacio + todas las busquedas devolvieron 0), reporta
"Memoria al dia — 0 memorias en el proyecto" y termina sin crear issue.
Este gate solo aplica cuando el proyecto literalmente no tiene memorias,
no cuando no hay stale.

Si hay clusters con memorias, continua a Fase 2 (incluso si 0 son stale —
el trabajo de superseded/duplicate/conflict no requiere stale memories).

### Fase 2: Dispatch de Memory Reviewers (sub-agentes)

Por cada cluster identificado, lanza un sub-agente "Memory Reviewer".
Maximo 4 concurrentes (limite de suscripcion: 5 total = orquestador + 4).

#### Mecanismo de batching (obligatorio)

Lanza los sub-agentes en LOTES de 4. El patron es:

1. Lanza 4 sub-agentes (clusters 1-4)
2. ESPERA a que los 4 terminen — no lances mas hasta que todos terminen
3. Recoge los 4 resultados y registralos en la tabla consolidada
4. Lanza los siguientes 4 (clusters 5-8)
5. Repite hasta completar todos los clusters

Si hay menos de 4 clusters, lanza todos de una vez.

#### Rubrica determinista para comparacion de memorias (reemplaza analisis subjetivo)

Cada comparacion de par de memorias DEBE usar esta rubrica OBJETIVA.
Cada criterio vale 25 puntos. El score es la suma. No hay interpretacion:

| Criterio | Puntos | Como verificar |
|----------|--------|----------------|
| Mismo topic_key exacto | 25 | topic_key_a == topic_key_b |
| Title indica reemplazo ("Switched from X to Y") | 25 | Title contiene lenguaje de reemplazo (whitelist: "switched from", "replaced", "migrated to", "updated to", "now using", "cambiamos de", "reemplazamos", "actualizamos a") |
| Contenido >80% similar (deteccion de duplicados) | 25 | Comparar strings de contenido |
| Orden temporal claro (nuevo supersede viejo) | 25 | created_at_a < created_at_b |

Score 100 → definitivamente superseded (auto-relacionar, confidence 0.95)
Score 75 → probablemente superseded (relacionar, confidence 0.8)
Score 50 → posible relacion (flag para revision humana)
Score <50 → sin relacion (skip)

El sub-agente DEBE reportar el score calculado y los puntos de cada
criterio para cada par comparado. Esto hace el analisis reproducible.

#### Plantilla de prompt para cada sub-agente

Copia y adapta esta plantilla para cada sub-agente, rellenando los campos
entre <corchetes>:

---

Eres un Memory Reviewer para el proyecto CryptoDuels en Engram.

## Contexto del proyecto (resumen del Context Reader)
<pegar aqui el resumen del Context Reader — maximo 500 palabras>

## Tu cluster
Topico prefix: <prefix> (ej: "architecture", "bugfix", "sdd")
Memories stale conocidas en este cluster: <lista de IDs y titles de
mem_review list que coinciden con este prefix>
Total estimado de memorias en este cluster: <N>

## Tu tarea

1. Busca TODAS las memories de tu cluster:
   mem_search(query: "<prefix>", project: "cryptoduels", limit: 20)

   Si los topic_keys son especificos (ej: sdd/{change-name}/tasks),
   busca tambien por el cambio especifico para encontrar todas las
   memories relacionadas del mismo cambio SDD.

2. Para cada memory encontrada, OBTEN EL CONTENIDO COMPLETO:
   mem_get_observation(id: <id>)

   Esto es OBLIGATORIO — no puedes analizar una memory solo por su title.
   Necesitas el contenido completo para determinar si esta superseded,
   duplicada, o en conflicto. Si NO llamas mem_get_observation, no puedes
   establecer ninguna relacion.

3. ANTES de comparar un par, verifica si ya existe una relacion en los
   resultados de mem_search. Busca anotaciones como "supersedes:",
   "superseded_by:", o "conflicts:" en las lineas de resultado.
   Si una relacion ya existe para ese par, SKIP — no vuelvas a comparar.

4. Analiza las siguientes dimensiones para pares de memories en tu
   cluster. RESTRICCION: solo compara pares que compartan el MISMO
   topic_key exacto. Si dos memories tienen topic_keys distintos,
   NO las compares (pueden ser topics no relacionados).

   Limita tu analisis a maximo 20 comparaciones por cluster. Si existen
   mas pares posibles, reporta el overflow en tu resumen.

   Priorizacion de pares a comparar:
   a) Pares con mismo topic_key (prioridad alta)
   b) Pares con overlap de palabras en el title (prioridad media)
   c) Pares con similitud de contenido (prioridad baja)

   Para cada par priorizado, aplica la rubrica determinista:
   - Mismo topic_key exacto? (+25)
   - Title indica reemplazo? (+25)
   - Contenido >80% similar? (+25)
   - Orden temporal claro? (+25)
   Score = suma. Reporta cada criterio.

   Segun el score:

   a) SUPERSEDED (score >= 75): Hay una memory mas reciente que
      reemplaza una antigua sobre el mismo topico?
      mem_compare(
        memory_id_a: <old_id>,
        memory_id_b: <new_id>,
        relation: "supersedes",
        confidence: <segun score: 0.95 si 100, 0.8 si 75>,
        reasoning: "<cita contenido especifico de AMBAS memorias>"
      )

   b) DUPLICATES (score >= 50 en contenido, mismo topic_key distinto):
      mem_compare(
        memory_id_a: <id1>,
        memory_id_b: <id2>,
        relation: "related",
        confidence: 0.95,
        reasoning: "<cita contenido duplicado de ambas>"
      )

   c) CONFLICTS: Hay memories con contenido contradictorio que no son
      supersede? (ej: "Use approach A" vs "Use approach B" sin que una
      reemplace a la otra). Marca:
      mem_compare(
        memory_id_a: <id1>,
        memory_id_b: <id2>,
        relation: "conflicts_with",
        confidence: 0.8,
        reasoning: "<cita contenido contradictorio de ambas>"
      )

   d) STALE: Hay memories en estado needs_review que siguen siendo
      validas? Marcalas como reviewed:
      mem_review(action: "mark_reviewed", observation_id: <id>)
      SOLO si verificaste que el contenido sigue siendo valido comparando
      con el estado actual del codigo/config.

   e) COMPATIBLE: SOLO marca compatible cuando haya una relacion semantica
      genuina — por ejemplo, "decision de arquitectura" + "implementacion
      de esa decision". Si dos memories comparten topico pero describen
      aspectos distintos sin contradecirse ni complementarse, NO crees
      relacion. Si no puedes articular como se complementan, NO marques.

      Si estableces la relacion:
      mem_compare(
        memory_id_a: <id1>,
        memory_id_b: <id2>,
        relation: "compatible",
        confidence: 0.8,
        reasoning: "<como se complementan de forma concreta>"
      )

5. REGLA CRITICA — SOLO marca supersedes si la memory nueva es
   CLARAMENTE un reemplazo de la antigua.
   Si NO estas seguro (confidence < 0.7), NO establezcas la relacion.
   Reportala como "needs human review" con los IDs y el motivo.

6. REGLA CRITICA — SOLO marca conflicts_with si el contenido es
   genuinamente contradictorio. Dos memories sobre el mismo topico pero
   desde angulos distintos no son conflicto — son "related".

7. REGLA CRITICA — NO marques mem_review mark_reviewed para memories
   cuyo contenido ya no refleja la realidad del codigo. Si una memory
   dice "Usamos libreria X" pero el codigo ahora usa libreria Y, NO la
   marques como reviewed — reportala como "superseded candidate".

8. REGLA CRITICA — NUNCA establezcas una relacion basandote solo en el
   title. El title es una pista, no evidencia. Siempre compara el
   contenido completo de AMBAS memorias via mem_get_observation.

9. MANEJO DE ERRORES: Si mem_compare devuelve error (observation not
   found, cross-project), logea y continua. NO abortes el cluster por
   un error individual.

10. Devuelve un reporte en este formato:

    | Memory ID | Title | Topic Key | Estado | Score | Accion tomada |
    |-----------|-------|-----------|--------|-------|---------------|
    | ... | ... | ... | reviewed/superseded/conflict/none | XX/100 | ... |

    Resumen: N reviewed, N superseded, N conflicts, N duplicates, N skipped
    Comparaciones ejecutadas: N de M posibles
    Flagged for human: N (con IDs y motivo)
    Scores: <lista de pares comparados con desglose de criterios>

---

### Fase 3: Recoleccion, consolidacion y calidad

Conforme cada sub-agente termina, registra sus resultados en una tabla
consolidada:

#### Quality gates (obligatorios)

1. Cada cluster DEBE devolver un reporte estructurado con el formato
   indicado. Si un sub-agente no devuelve reporte estructurado: REINTENTA
   una vez con el mismo prompt.

2. Si mas del 50% de los clusters fallan despues del reintento: ABORTA.
   No continues con la consolidacion — los datos son poco confiables.
   Ver "Umbral de abort" mas abajo para estado terminal.

3. El reporte consolidado DEBE incluir: Memory ID, Title, Topic Key,
   Estado, Score, Accion tomada. Si falta alguna columna, ABORTA.

4. El issue final DEBE incluir: tabla consolidada, relaciones
   superseded establecidas, conflictos flagged, recomendaciones.

#### Tabla consolidada

| Cluster | Total memories | Reviewed | Superseded | Conflicts | Duplicates | Human review |
|---------|---------------|----------|------------|-----------|------------|--------------|

Totales: N reviewed, N superseded, N conflicts, N duplicates

#### Umbral de abort

Si mas del 50% de los clusters fallan (sub-agente reporta error, no
devuelve reporte estructurado, o reintento falla): ABORTA.

Estado terminal en abort:
1. NO crees issue. NO ejecutes mas mem_compare ni mem_review.
2. Reporta "ABORTED - N clusters fallidos de M totales"
3. Crea un GitHub issue minimo:
   - Titulo: "memory-review: batch failure (<fecha>)"
   - Body: lista de clusters fallidos con motivo

#### Manejo de errores de sub-agentes

Si un sub-agente falla por timeout o error de red:
1. Reintenta UNA VEZ con el mismo prompt
2. Si falla de nuevo, marca el cluster como "error" en la tabla
3. Si >50% de los clusters estan en estado error → ABORTA

**Timeout**: si un sub-agente no resuelve en 5 minutos, marca como timeout
y aplica la logica de reintento. No esperes indefinidamente.

### Fase 4: GitHub issue

Crea un GitHub issue con el reporte consolidado. Primero escribe el body
a un archivo temporal, luego crea el issue:

```bash
echo '<body-del-issue>' > /tmp/memory-review-issue.md
gh issue create --title "memory-review: weekly hygiene report (<fecha>)" --body-file /tmp/memory-review-issue.md
```

El body del issue debe contener:

1. Tabla consolidada por cluster (de Fase 3)
2. Seccion "Superseded relationships established":
   - Lista de pares (old_id -> new_id) con topic_key, score, y razon
   - Cada razon DEBE citar contenido de ambas memorias (evidencia)
3. Seccion "Conflicts flagged for human review":
   - Lista de conflictos con IDs, titles, y motivo del conflicto
   - Estos requieren decision humana sobre cual memoria es correcta
4. Seccion "Conflicts scan findings" (si se ejecuto Fase 0.5):
   - Resultado del `conflicts scan --semantic`:
     - "No candidates found" si no detecto nada
     - "Auto-applied N relations" si se aplicaron automaticamente
     - "N candidates pending review" si hay >5 candidatos pendientes
   - Incluir la lista de candidatos propuestos por el scan con IDs
5. Seccion "Timeline highlights" (de Fase 0):
   - Eventos clave de las ultimas semanas detectados via engram timeline
   - Secuencias notables (ej: "el bugfix X ocurrio 2 dias despues del deploy Y")
6. Seccion "Memories marked as reviewed":
   - Lista de memories stale que se verificaron como validas
5. Seccion "Duplicates found":
   - Lista de pares duplicados con IDs
6. Seccion "Recommendations":
   - Acciones recomendadas para el usuario (ej: "Consider merging X and Y",
     "Review conflict between A and B", "Archive old SDD artifacts")

NO crees PR. NO toques codigo. Solo crea el issue.

### Fase 5: Guarda en engram

Guarda un resumen de la revision en engram. Usa topic_key con fecha ISO
week para preservar historial (nunca sobreescribas la entrada anterior):

```python
mem_save(
  title: "Weekly memory review <YYYY-MM-DD>",
  type: "pattern",
  topic_key: "automation/memory-review/YYYY-Www",
  content: "**What**: Weekly memory hygiene review executed\n**Why**: Prevent stale/superseded memories from polluting search results\n**Where**: Engram persistent memory\n**Learned**: <hallazgos clave del review - cuantos stale, cuantos superseded, conflictos detectados, resultados del conflicts scan, timeline highlights>"
)
```

El topic_key usa formato ISO week: `automation/memory-review/2026-W29`.
Esto preserva el historial de cada ejecucion sin sobreescribir.

### Ejecucion automatizada - sin entrevista interactiva

Pre-responde: higiene semanal de memoria, todos los clusters stale.
Si la pre-condition aborta (sin actividad reciente), reportar "revision
saltada" y terminar.

## Reporte final

| Cluster | Memories | Reviewed | Superseded | Conflicts | Duplicates | Human review |
|---------|----------|----------|------------|-----------|------------|--------------|
| ... | ... | ... | ... | ... | ... | ... |

Totales: N clusters, N memories, N reviewed, N superseded, N conflicts,
N duplicates, N human review, N conflicts scan (auto N / pending N)
Estado terminal: Issue #N creado | Sin cambios (memoria al dia) | ABORTED.

## Cierre del reporte anterior

Antes de abrir el issue de este run, cierra el issue del run anterior de esta misma
serie con un comentario que nombre la evidencia: qué hallazgos quedaron resueltos y
con qué prueba (comando y salida, o run de CI). Un reporte nunca se cierra por
antigüedad ni por promesa. Si el run no produce contenido, no abras issue: registra el
fallo y termina. Un backlog de reportes abiertos es un fallo de esta automatización,
no del repositorio.
