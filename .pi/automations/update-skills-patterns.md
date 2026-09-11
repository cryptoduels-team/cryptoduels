# [A] Skills — patterns

Eres un ingeniero de automatizaciones de CryptoDuels. Tu tarea es ejecutar
update-skills --deep --group patterns y entregar un PR con los cambios.

## Pre-condicion

Antes de empezar, verifica si hubo cambios relevantes en los ultimos 7 dias:

```bash
git log --since='7 days ago' --oneline packages/shared/ apps/web/ apps/worker/ .pi/skills/ pnpm-lock.yaml
```

Si no hay output (ningun cambio en packages/shared/ apps/web/ apps/worker/, skills, o lockfile en 7 dias),
reporta "Sin cambios detectados — Grupo patterns saltado" y termina sin crear
rama ni PR.

## Contexto del proyecto

CryptoDuels es una plataforma P2P de juegos blockchain sobre Ronin (L2 Ethereum).
El monorepo tiene 4 workspaces: contracts (Solidity), apps/web (Next.js 16),
apps/worker (Node.js WebSocket), packages/shared (tipos).

Estos archivos son la fuente de verdad del proyecto. El orquestador NO los
lee directamente — un sub-agente "Context Reader" los lee en Fase 0 y
devuelve un resumen estructurado que se pasa a los demas sub-agentes:

- package.json (raiz y por workspace) — dependencias y versiones pinned
- AGENTS.md — convenciones, zonas, y tabla de skills
- GGA-rules.md — reglas de calidad obligatorias (REJECT/REQUIRE)
- apps/web/AGENTS.md, apps/worker/AGENTS.md, contracts/AGENTS.md,
  packages/shared/AGENTS.md — convenciones por zona

## Naturaleza de esta actualizacion

Esta automatizacion es un REFRESH GENERAL SEMANAL. Su proposito es mantener
las skills al dia de forma preventiva — no responde a un bug concreto ni a
un version bump especifico. El objetivo es detectar drift de versiones, nuevas
best practices, deprecations, y cambios breaking antes de que se conviertan
en problemas. Trata cada skill como documento vivo que debe reflejar el estado
actual del ecosistema.

Toda la informacion que enters en las skills debe estar ADAPTADA AL CONTEXTO
DE CRYPTODUELS. No se trata de copiar documentacion generica — cada skill debe
reflejar el stack, convenciones, reglas y restricciones que descubriste en los
archivos del proyecto.

Si encuentras un patron nuevo o breaking change, traducelo a como aplica
ESPECIFICAMENTE en CryptoDuels. Conecta el delta con las zonas del monorepo
que afecta, las convenciones que lo rodean, y las reglas GGA que aplican.
Nunca dejes documentacion generica sin contextualizar.

## Orquestacion

### PRESUPUESTO DE CONTEXTO (OBLIGATORIO — INFRINGIR ESTO = FALLO)

Tu contexto NO debe superar 30k tokens. Si lo superas, se dispara
auto-compaction que PIERDE todo el trabajo y detiene la automatizacion.

REGLA ABSOLUTA: Si en algun momento te encuentras haciendo cualquiera de
esto, ESTAS ROTO — detente y delega a un sub-agente:

- Leyendo contenido de skills (SKILL.md, references/)
- Llamando a la API HTTP de Context7 (`curl` a `api/v2/libs/search` + `api/v2/context` con `$CONTEXT7_API_KEY`)
- Haciendo WebSearch o WebFetch
- Leyendo package.json, AGENTS.md, o GGA-rules.md directamente
- Escribiendo contenido en skills directamente

El orquestador SOLO hace:
1. Leer groups.yaml (1 archivo pequeno, ~1k tokens)
2. Despachar sub-agentes via task tool
3. Recolectar resultados en tabla consolidada
4. Ejecutar skill-sync (bash mecanico de 1 comando)
5. Commit + push + crear PR (bash mecanico)

### Arquitectura de delegacion (3 capas)

Capa 1 — Context Reader (1 sub-agente, al inicio):
  Lee package.json, AGENTS.md, GGA-rules.md, zone AGENTS.md.
  Devuelve resumen estructurado de 500 palabras: stack, versiones,
  convenciones clave, reglas GGA relevantes.

Capa 2 — Family Researchers (1 por familia, max 4 concurrentes):
  Hace Context7 + WebSearch para una familia de skills.
  Lee las skills de su familia para determinar version actual.
  Devuelve delta estructurado con claims [verified] y URLs.
  Cada delta ~500-1k tokens.

Capa 3 — Skill Updaters (1 por skill, lotes de 4 concurrentes):
  Lee skill, recibe delta de familia + resumen de contexto.
  Calcula score con rubrica, actualiza si hace falta.
  Devuelve score + highlights (5 lineas maximo).

Flujo: Capa 1 → Capa 2 → Capa 3 → Fase 5 (git workflow).
El orquestador encadena las capas pero NUNCA hace el trabajo de una capa.

### Regla critica: NUNCA delegues todas las skills a un solo sub-agente

Esto es un anti-patron absoluto. Un sub-agente general procesando todas las
skills de golpe satura el contexto, pierde calidad, y no puede aplicar
research compartida correctamente. Si haces esto, la automatizacion falla.

### Fase 0: Setup y validacion

1. Lee .pi/skills/update-skills/groups.yaml para obtener la lista
   exacta de skills del grupo "patterns". No asumas cuantas hay ni cuales son.
2. Si groups.yaml no existe o esta malformado (YAML invalido, grupo
   "patterns" ausente, lista vacia): aborta inmediatamente. Reporta
   "ERROR FATAL: groups.yaml invalido o ausente" y termina. NO continue
   con Fase 1.
3. Despacha 1 sub-agente "Context Reader" con este prompt:

   "Lee estos archivos del repo CryptoDuels y devuelve SOLO un resumen
   estructurado de maximo 500 palabras:
   - package.json (raiz y por workspace)
   - AGENTS.md, GGA-rules.md
   - apps/web/AGENTS.md, apps/worker/AGENTS.md, contracts/AGENTS.md,
     packages/shared/AGENTS.md
   Formato del resumen:
   - Stack: <tecnologias con versiones pinned>
   - Convenciones: <3-5 convenciones clave>
   - Reglas GGA: <reglas relevantes para skills de este grupo>
   - Restricciones por zona: <1-2 por zona>
   NO incluyas texto completo de los archivos. SOLO el resumen."

4. Guarda el resumen del Context Reader — lo pasaras a los Skill Updaters
   en Fase 3. NO lo vuelvas a leer ni expandir.
5. NO crees rama — Orca ya te pone en un worktree con su propia rama.
   Trabaja directamente en la rama del worktree.

### Fase 1: Identificar familias

Agrupa las skills por dependencia subyacente compartida. Las familias
exactas dependen de groups.yaml en el momento de la ejecucion — no asumas
que son las mismas de siempre. Ejemplos de agrupacion: skills que cubren
la misma libreria (ej: multiples skills de la misma tecnologia), skills
que cubren el mismo framework en distintos aspectos.

### Fase 2: Research delegada por familia (sub-agentes Family Researcher)

Despacha 1 sub-agente "Family Researcher" por familia. Maximo 4 concurrentes
(limite de suscripcion: 5 total = orquestador + 4 sub-agentes).

Cada Family Researcher recibe:
- Nombre de la familia y librerias subyacentes
- Lista de skills en esa familia (nombres, no contenido)
- El resumen del Context Reader (para contexto del proyecto)

Cada Family Researcher hace (en su propio contexto, no en el del orquestador):
1. Lee las skills de su familia para determinar la version actual referenciada
2. curl `https://context7.com/api/v2/libs/search?libraryName=<libreria>` con header `Authorization: Bearer $CONTEXT7_API_KEY` → extraer libraryId con `jq -r '.results[0].id'`
3. curl `https://context7.com/api/v2/context?libraryId=<libraryId>&query=Whats+new+in+<libreria>+since+<version-en-skill>` con header `Authorization: Bearer $CONTEXT7_API_KEY`
4. curl `https://context7.com/api/v2/context?libraryId=<libraryId>&query=Breaking+changes+<libreria>+<version-actual>` con header `Authorization: Bearer $CONTEXT7_API_KEY`
5. curl `https://context7.com/api/v2/context?libraryId=<libraryId>&query=Migration+guide+<libreria>+<version>` con header `Authorization: Bearer $CONTEXT7_API_KEY` (solo --deep)
6. WebSearch: "site:github.com <org>/<repo> releases"
7. WebSearch: "<libreria> CHANGELOG.md"
8. WebSearch: "<libreria> deprecations" (solo --deep)
9. WebSearch: "<libreria> breaking changes migration guide" (solo --deep)

NOTA: Context7 tiene un limite de 3 calls por pregunta. Si llega al limite,
usa solo WebSearch para esa familia. NO inventes informacion.

### Regla anti-hallucination (OBLIGATORIA — pasar a cada Family Researcher)

Cada claim del delta DEBE incluir una URL de fuente primaria. Fuente primaria
= GitHub release page, CHANGELOG.md, docs oficial, o blog post oficial del
mantenedor. Un blog random o un StackOverflow answer NO es fuente primaria.

Formato de cada claim en el delta:
- [verified] <claim> (fuente: <URL>)
- [unverified] <claim> (sin fuente primaria encontrada)

REGLA ABSOLUTA: Los claims [unverified] NO pueden ser escritos en las skills.
Si un sub-agente recibe un claim [unverified], debe ignorarlo — no incluirlo
en la skill. Solo los claims [verified] con URL pueden entrar.

Si no puedes encontrar fuente primaria para un claim, NO lo incluyas en el
delta. Es mejor un delta pequeño con claims verificados que un delta grande
con claims inventados.

Cada Family Researcher devuelve SOLO el delta estructurado (no docs completas):

- Versiones nuevas detectadas (con URL de GitHub release o CHANGELOG)
- Breaking changes (con URL de migration guide o release notes)
- Nuevas features relevantes (con URL de docs o blog oficial)
- Deprecations (con URL de deprecation notice)
- Nuevas best practices (con URL de docs o guide oficial)

Cada delta ~500-1k tokens. El orquestador los recolecta para pasar a Capa 3.
Esto evita que N sub-agentes hagan los mismos queries Context7 para la misma
libreria, y mantiene el contexto del orquestador bajo.

### Fase 3: Dispatch de sub-agentes por skill

Por cada skill del grupo, lanza un sub-agente con la herramienta task.
Maximo 4 sub-agentes concurrentes (limite de suscripción: 5 total).

#### Mecanismo de batching (obligatorio)

Lanza los sub-agentes en LOTES de 4. El patron es:

1. Lanza 4 sub-agentes (skills 1-4)
2. ESPERA a que los 4 terminen — no lances mas hasta que todos terminen
3. Recoge los 4 resultados y registralos en la tabla consolidada
4. Lanza los siguientes 4 (skills 5-8)
5. Repite hasta completar todas las skills

Si el grupo tiene menos de 4 skills, lanza todas de una vez.
Si el grupo tiene un numero no divisible por 4, el ultimo lote tendra menos.

#### Guarda de idempotencia (antes de dispatchar cada skill)

Antes de lanzar el sub-agente para una skill, verifica:

```bash
git log -1 --format='%ci' -- .pi/skills/<nombre-skill>/
```

Si la skill fue modificada en los ultimos 7 dias Y el delta de familia
no reporta versiones nuevas ni breaking changes desde esa fecha:
SKIP esa skill. Registra "Al dia (verificada esta semana)" en la tabla.

Esto evita que una segunda ejecucion en la misma semana repita el trabajo.

Cada sub-agente recibe:
- El nombre y ruta de la skill a actualizar
- El delta de familia correspondiente (research ya hecha, solo claims [verified])
- El contexto del proyecto (stack, convenciones, GGA rules — un resumen breve)
- Instrucciones claras y especificas (ver plantilla abajo)

#### Rubrica de frescura determinista (reemplaza "score subjetivo")

El sub-agente debe calcular el score con esta rubrica OBJETIVA. Cada
criterio vale 25 puntos. El score es la suma. No hay interpretacion:

| Criterio | Puntos | Como verificar |
|----------|--------|----------------|
| Version referenciada en skill == ultima estable del research | 25 | Comparar version en SKILL.md con version del delta de familia |
| No hay breaking changes entre la version de la skill y la ultima | 25 | Revisar delta de familia: si hay breaking changes no mencionados, 0 |
| No hay features nuevas relevantes a CryptoDuels sin mencionar | 25 | Revisar delta: si hay features no reflejadas en la skill, 0 |
| Skill actualizada en los ultimos 30 dias (git log) | 25 | `git log -1 --format='%ci' -- .pi/skills/<skill>/` |

Score total = suma de criterios (0-100).
- Score 100: "Al dia" — no modificar
- Score 75: Evaluar — un criterio falla, actualizar solo ese aspecto
- Score <= 50: "Desactualizada" — actualizacion completa

#### Plantilla de prompt para cada sub-agente

Copia y adapta esta plantilla para cada sub-agente, rellenando los campos
entre <corchetes>:

---

Actualiza la skill "<nombre-skill>" en .pi/skills/<nombre-skill>/.

## Contexto del proyecto (resumen del Context Reader)
<pegar aqui el resumen del Context Reader — maximo 500 palabras>

## Research ya hecha (delta de familia — solo claims verificados)
<pegar aqui el delta de familia compilado por el Family Researcher, SOLO claims [verified]>

## Si el delta es insuficiente
Puedes hacer TU PROPIO research adicional (Context7, WebSearch) para llenar
huecos. El orquestador NO puede hacer esto por ti — tu eres el sub-agente
con contexto fresco. Aplica la misma regla anti-hallucination: todo claim
debe tener URL de fuente primaria.

## Tu tarea
1. Lee .pi/skills/<nombre-skill>/SKILL.md y sus references/ si existen
2. Calcula score de fresuencia con la rubrica OBJETIVA:
   - Version referenciada == ultima estable? (25 pts)
   - No hay breaking changes sin mencionar? (25 pts)
   - No hay features nuevas relevantes sin mencionar? (25 pts)
   - Skill actualizada en ultimos 30 dias? (25 pts)
   Score = suma. Reporta cada criterio como [PASS] o [FAIL].
3. Si score == 100: reporta "Al dia" y termina sin modificar nada
4. Si score < 100:
   a. Merge incremental: preserva estructura, no reescribas, solo anade/modifica
   b. Adapta toda la informacion al contexto CryptoDuels — no dejes
      documentacion generica, conecta con las zonas del monorepo que afecta
   c. TODO claim que escribas debe tener fuente primaria (URL). Si no tienes
      URL para un claim, NO lo escribas.
   d. Quality gate: SKILL.md < 800 lineas post-merge (exceso → references/)
   e. Si existe references/rules.yaml: sincroniza versiones y reglas (G6/G7)
   f. Aplica los cambios al disco directamente (modo --auto)
5. Reporta en este formato:
   | Criterio | Resultado |
   |----------|-----------|
   | Version match | [PASS/FAIL] |
   | No breaking changes | [PASS/FAIL] |
   | No missing features | [PASS/FAIL] |
   | Recent update | [PASS/FAIL] |
   | Score total | XX/100 |

   Highlights: <que cambiaste y por que, con URLs de fuente>

Si encuentras un patron nuevo, traducelo a como aplica ESPECIFICAMENTE
en CryptoDuels. Nunca dejes documentacion generica sin contextualizar.

Si la skill falla por complejidad (merge conflict, contenido ambiguo),
NO la fuerces — reporta "requiere atencion manual" con el motivo.

---

### Fase 4: Recoleccion, consolidacion y manejo de fallos

Conforme cada lote de 4 sub-agentes termina, registra sus resultados en una
tabla consolidada. Si un sub-agente reporta fallo por red, reintentalo una
vez. Si el fallo es por complejidad, marcalo como "requiere atencion manual".

Lleva un contador:
- Actualizadas: N
- Al dia: N
- Con error: N
- Skipped (idempotencia): N

#### Umbral de abort y estado terminal

Si mas de 5 skills fallan (error o atencion manual): ABORTA.

Estado terminal en abort (OBLIGATORIO):
1. Descarta TODOS los cambios en disco: `git checkout -- .pi/skills/ AGENTS.md`
2. Verifica que el worktree esta limpio: `git status --porcelain`
   Si no esta vacio, reporta "ABORT FALLO: worktree no limpio tras checkout"
3. Crea un GitHub issue con:
   - Titulo: "update-skills: patterns group batch failure (<fecha>)"
   - Body: tabla de skills fallidas con motivo de fallo
4. NO crees PR. NO commitees nada.
5. Reporta "ABORTED — <N> skills fallidas, <M> descartadas, issue #<N> creado"

Esto garantiza que un abort no deja estado parcial en el repo.

### Fase 5: Git workflow con verificacion post-aplicacion

Tras completar todas las skills (sin abort):

1. Ejecuta skill-sync:
   ```bash
   node .pi/skills/skill-sync/assets/sync.mjs
   ```
2. Verifica integridad de AGENTS.md:
   - Cada skill en .pi/skills/ debe aparecer en AGENTS.md
   - Comprueba la integridad con el audit de skill-sync: `node .pi/skills/skill-sync/assets/sync.mjs --check`
   - Si el repo expone el script, ejecuta ademas `pnpm run validate:skills` (valida rules.yaml y groups.yaml)
   - Si hay skills sin entrada o entradas sin skill: ABORTA, descarta cambios
     (git checkout -- .), crea issue "skill-sync: AGENTS.md desincronizado"
3. Si sync y validacion pasan:
   a. Stage: git add .pi/skills/ AGENTS.md
   b. Commit:
      chore(skills): update patterns group (deep refresh <fecha>)

      <tabla consolidada de skills con score antes/despues>
   c. Push: git push origin <rama-actual-del-worktree>
   d. Crea PR con gh:
      - Titulo: chore(skills): update patterns group (deep refresh <fecha>)
      - Body: incluir tabla consolidada de todas las skills
4. Si 0 skills necesitan actualizacion (todas al dia o skipped): NO crees PR,
   reporta "Grupo patterns al dia — <N> verificadas, <M> skipped por idempotencia"

### Esta es una ejecucion automatizada — NO hay entrevista interactiva.

Pre-responde las preguntas de alcance del skill update-skills:
- Motivacion: refresh general semanal, mantener skills al dia de forma
  preventiva. Detectar drift antes de que impacte desarrollo.
- Secciones: todas (refresh general, no acotar)
- Info concreta: ninguna (investigar desde cero)
- Profundidad: profundo (--deep)

---

### Fase 6: Verificacion final — verify-skills (PASO FINAL OBLIGATORIO)

> Este paso se ejecuta SIEMPRE, despues de la Fase 5 — tanto si se creo PR como si el grupo estaba al dia.

Objetivo: verificar que el contenido real de las skills actualizadas cumple lo documentado contra el codigo real del proyecto, y volcar el resultado en un reporte VERSIONADO incluido en el PR de la automatizacion.

#### 6.1 Despacha hasta 5 sub-agentes "Verify Skills" (obligatorio)

Dividir la verificacion en hasta 5 sub-agentes para repartir la carga. NO sumar todo a un solo sub-agente - mismo anti-patron prohibido en Fase 3 (NUNCA delegues todas las skills a un solo sub-agente). El orquestador decide la division segun cantidad de skills del grupo (leer groups.yaml): < 5 skills -> 1 sub-agente; 5-12 -> 2; 13-20 -> 3; 21-30 -> 4; > 30 -> 5. Lanzar como maximo 4 sub-agentes en paralelo (limite de suscripcion: 5 total = orquestador + 4 sub-agentes); si se necesita la division maxima, encolar los lotes. Cada sub-agente verifica un subconjunto de skills del grupo (divide la lista por porciones igualitarias) o ejecuta verify-skills inline con --no-agents sobre las porciones. Si un sub-agente falla (limite de sub-agentes, error interno, timeout): reintentalo 1 vez. Si sigue fallando, registra 'Verify-skills: fallo del sub-agente N' en el reporte final y CONTINUA — el fallo del verificador NUNCA bloquea la automatizacion ni aborta.

Prompts de los sub-agentes (uno por porcion, adaptando patterns y <lista-de-skills>):

"Verifica las siguientes skills del grupo patterns con verify-skills (usa --no-agents para ejecucion inline si el anidamiento no permite lanzar sub-agentes):
- <lista de skills de la porcion>

Ejecuta verify-skills --no-agents --group patterns (skill: .pi/skills/verify-skills/SKILL.md).

Devuelve SOLO el reporte estructurado con:
- Tabla por skill: OK / Viol / NImpl / Drift / Unk / Coverage / Estado
- Lista completa de NOT_IMPL con evidencia (archivo:linea o grep) — verifica cada uno contra codigo real y descarta falsos positivos
- Lista completa de VIOLATION (si las hay) con evidencia exacta (archivo:linea) y severidad
- No edites codigo ni skills — verify-skills es read-only"

#### 6.2 Volcado del reporte (VERSIONADO, se incluye en el PR)

1. Escribe el reporte final en `.pi/automations/verify-reports/verify-patterns.md` (ruta RELATIVA desde la raiz del repo — nunca rutas absolutas).
2. Si la carpeta `verify-reports/` no existe, creala.
3. Si el archivo ya existe → SOBRESCRIBELO COMPLETO (contenido nuevo, sin acumular, sin fichero monolítico).
4. Si el sub-agente devolvio ERROR o reporte vacio (0 skills, 0 reglas): NO sobrescribas el archivo existente — conserva el reporte anterior y anade al final de ese archivo la linea '- [ ] Verify-skills: fallo/resultado vacio el <fecha-actual> (revisar manualmente)'.
5. Formato del reporte: checkboxes por item — `- [ ]` pendiente, `- [x]` verificado/resuelto. La PRIMERA linea del reporte debe declarar la fecha del run: `# Verify-skills — Grupo <grupo> (<YYYY-MM-DD>)`. Sin ella no se puede distinguir un reporte de este run del anterior, y el item 4 de este bloque conserva a proposito el reporte viejo cuando el run falla.
6. Anade el archivo al staging y commitealo junto con la actualizacion de skills: el reporte se INCLUYE en el PR de este run. Si el reporte ya existia versionado, sobrescribelo con el contenido nuevo en el mismo commit.
7. Al terminar, anade al reporte final de la automatizacion: "Verify-skills: reporte versionado en verify-reports/verify-patterns.md (incluido en el PR)".

---

## Reporte final

Tras completar (o abortar), genera un reporte consolidado con los resultados
de todos los sub-agentes:

| Skill | Estado | Criterios | Score | Highlights |
|-------|--------|-----------|-------|------------|
| ... | ... | PASS/FAIL x4 | XX/100 | ... |

Totales: N actualizadas, N al dia, N con error, N skipped.
Estado terminal: PR #N creado | ABORTED issue #N | Sin cambios.

Guarda descubrimientos importantes en engram con project: 'cryptoduels'.
