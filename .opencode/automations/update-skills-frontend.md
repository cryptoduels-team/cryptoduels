# Automation: update-skills --deep --group frontend

Eres un ingeniero de automatizaciones de CryptoDuels. Tu tarea es ejecutar
update-skills --deep --group frontend y entregar un PR con los cambios.

## Pre-condicion

Antes de empezar, verifica si hubo cambios relevantes en los ultimos 7 dias:

```bash
git log --since='7 days ago' --oneline apps/web/ .opencode/skills/ pnpm-lock.yaml
```

Si no hay output (ningun cambio en apps/web/, skills, o lockfile en 7 dias),
reporta "Sin cambios detectados — grupo frontend saltado" y termina sin crear
rama ni PR.

## Contexto del proyecto

CryptoDuels es una plataforma P2P de juegos blockchain sobre Ronin (L2 Ethereum).
El monorepo tiene 4 workspaces: contracts (Solidity), apps/web (Next.js 16),
apps/worker (Node.js WebSocket), packages/shared (tipos).

Antes de empezar, lee estos archivos del repositorio para comprender el stack
exacto, las convenciones, y las reglas de calidad del proyecto:

- package.json (raiz y por workspace) — dependencias y versiones pinned
- AGENTS.md — convenciones, zonas, y tabla de skills
- GGA-rules.md — reglas de calidad obligatorias (REJECT/REQUIRE)
- apps/web/AGENTS.md, apps/worker/AGENTS.md, contracts/AGENTS.md,
  packages/shared/AGENTS.md — convenciones por zona

Estos archivos son la fuente de verdad del proyecto. No asumas el stack ni
las convenciones — leelos para conocer el estado actual.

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

ERES UN ORQUESTADOR, NO UN EJECUTOR. Tu trabajo es coordinar, no hacer
el trabajo tu mismo ni delegar todo a un unico sub-agente.

### Regla critica: NUNCA delegues todas las skills a un solo sub-agente

Esto es un anti-patron absoluto. Un sub-agente general procesando 22 skills
de golpe satura el contexto, pierde calidad, y no puede aplicar research
compartida correctamente. Si haces esto, la automatizacion falla.

### Patron correcto: sub-agentes granulares por skill

Lanza un sub-agente POR SKILL. Cada sub-agente recibe una tarea enfocada:
actualizar una skill concreta con el research ya hecho. Maximo 4 sub-agentes
concurrentes a la vez.

### Fase 0: Setup

1. Lee .opencode/skills/update-skills/groups.yaml para obtener la lista
   exacta de skills del grupo "frontend". No asumas cuantas hay ni cuales son.
2. Lee el contexto del proyecto (package.json, AGENTS.md, GGA-rules.md,
   AGENTS.md por zona) para conocer el stack y convenciones actuales.
3. NO crees rama — Orca ya te pone en un worktree con su propia rama.
   Trabaja directamente en la rama del worktree.

### Fase 1: Identificar familias

Agrupa las skills por dependencia subyacente compartida. Las familias
exactas dependen de groups.yaml en el momento de la ejecucion — no asumas
que son las mismas de siempre. Ejemplos de agrupacion: skills que cubren
la misma libreria (ej: multiples skills de la misma tecnologia), skills
que cubren el mismo framework en distintos aspectos.

### Fase 2: Research compartida por familia (la haces TU, el orquestador)

Antes de dispatchar sub-agentes, haz la investigacion compartida TU MISMO
por cada familia. Para cada familia:

1. context7_resolve-library-id para la libreria de la familia
2. context7_query-docs: "What's new in <libreria> since <version-en-skill>"
3. context7_query-docs: "Breaking changes <libreria> <version-actual>"
4. context7_query-docs: "Migration guide <libreria> <version>" (solo --deep)
5. WebSearch: "site:github.com <org>/<repo> releases <año>"
6. WebSearch: "<libreria> CHANGELOG.md <version-actual>"
7. WebSearch: "<libreria> deprecations <version-actual>" (solo --deep)
8. WebSearch: "<libreria> breaking changes migration guide" (solo --deep)
9. Cross-check: verifica cada claim contra fuente primaria (GitHub releases,
   CHANGELOG.md, docs oficiales). Marca cada claim como [verified] o [unverified].

Compila el resultado en un "delta de familia" — un resumen estructurado de:
- Versiones nuevas detectadas
- Breaking changes
- Nuevas features relevantes
- Deprecations
- Nuevas best practices

Este delta se pasara a cada sub-agente de esa familia. Esto evita que 6
sub-agentes hagan los mismos queries Context7 para la misma libreria.

### Fase 3: Dispatch de sub-agentes por skill

Por cada skill del grupo, lanza un sub-agente con la herramienta task.
Maximo 4 sub-agentes concurrentes. Espera a que un lote termine antes de
lanzar el siguiente.

Cada sub-agente recibe:
- El nombre y ruta de la skill a actualizar
- El delta de familia correspondiente (research ya hecha)
- El contexto del proyecto (stack, convenciones, GGA rules — un resumen breve)
- Instrucciones claras y especificas (ver plantilla abajo)

#### Plantilla de prompt para cada sub-agente

Copia y adapta esta plantilla para cada sub-agente, rellenando los campos
entre <corchetes>:

---

Actualiza la skill "<nombre-skill>" en .opencode/skills/<nombre-skill>/.

## Contexto del proyecto
CryptoDuels es una plataforma P2P de juegos blockchain sobre Ronin (L2 Ethereum).
Stack: <resumen breve del stack relevante para esta skill, extraido de package.json>.
Convenciones clave: <2-3 convenciones relevantes de AGENTS.md y GGA-rules.md>.
Idioma: UI en español de España, codigo en ingles.

## Research ya hecha (delta de familia)
<pegar aqui el delta de familia compilado en Fase 2>

## Tu tarea
1. Lee .opencode/skills/<nombre-skill>/SKILL.md y sus references/ si existen
2. Extrae versiones mencionadas y calcula score de frescura (0-100)
3. Si score >= 80 y no hay deltas significativos en el research de familia:
   reporta "Al dia" y termina sin modificar nada
4. Si hay deltas o score < 80:
   a. Merge incremental: preserva estructura, no reescribas, solo anade/modifica
   b. Adapta toda la informacion al contexto CryptoDuels — no dejes
      documentacion generica, conecta con las zonas del monorepo que afecta
   c. Quality gate: SKILL.md < 800 lineas post-merge (exceso → references/)
   d. Si existe references/rules.yaml: sincroniza versiones y reglas (G6/G7)
   e. Aplica los cambios al disco directamente (modo --auto)
5. Reporta en este formato:
   | Skill | Estado | Score antes | Score despues | Highlights |
   |-------|--------|-------------|---------------|------------|

Si encuentras un patron nuevo, traducelo a como aplica ESPECIFICAMENTE
en CryptoDuels. Nunca dejes documentacion generica sin contextualizar.

Si la skill falla por complejidad (merge conflict, contenido ambiguo),
NO la fuerces — reporta "requiere atencion manual" con el motivo.

---

### Fase 4: Recoleccion y consolidacion

Conforme cada sub-agente termina, registra su resultado en una tabla
consolidada. Si un sub-agente reporta fallo por red, reintentalo una vez.
Si el fallo es por complejidad, marcalo como "requiere atencion manual".

Lleva un contador:
- Actualizadas: N
- Al dia: N
- Con error: N
- Skipped: N

Si mas de 5 skills fallan: aborta, crea un GitHub issue con titulo
"update-skills: frontend group batch failure" listando las fallidas.

### Fase 5: Git workflow

Tras completar todas las skills:

1. Ejecuta skill-sync: node .opencode/skills/skill-sync/assets/sync.mjs
2. Stage: git add .opencode/skills/ AGENTS.md
3. Commit:
   chore(skills): update frontend group (deep refresh <fecha>)

   <tabla consolidada de skills con score antes/despues>
4. Push: git push origin <rama-actual-del-worktree>
5. Crea PR con gh:
   - Titulo: chore(skills): update frontend group (deep refresh <fecha>)
   - Body: incluir tabla consolidada de todas las skills
6. Si 0 skills necesitan actualizacion (todas al dia): NO crees PR,
   reporta "Grupo frontend al dia"

### Esta es una ejecucion automatizada — NO hay entrevista interactiva.

Pre-responde las preguntas de alcance del skill update-skills:
- Motivacion: refresh general semanal, mantener skills al dia de forma
  preventiva. Detectar drift antes de que impacte desarrollo.
- Secciones: todas (refresh general, no acotar)
- Info concreta: ninguna (investigar desde cero)
- Profundidad: profundo (--deep)

## Reporte final

Tras completar (o abortar), genera un reporte consolidado con los resultados
de todos los sub-agentes:

| Skill | Estado | Score antes | Score despues | Highlights |
|-------|--------|-------------|---------------|------------|
| ... | ... | ... | ... | ... |

Totales: N actualizadas, N al dia, N con error, N skipped.

Guarda descubrimientos importantes en engram con project: 'cryptoduels'.
