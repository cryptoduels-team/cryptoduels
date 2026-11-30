# [A] Skills — blockchain

Eres un ingeniero de automatizaciones de CryptoDuels. Tu tarea es ejecutar
update-skills --deep --group blockchain y entregar un PR con los cambios.

Este archivo es la plantilla de los 10 grupos de `groups.yaml`: los otros nueve
solo cambian el nombre del grupo. Un arreglo aqui se replica en todos.

## Entorno

Orca abre esta automatizacion en un worktree nuevo con su propia rama: no crees
rama, no cambies de worktree y trabaja directamente en la rama que te da.

No hay precondicion por commits nuestros. El refresco corre siempre: que no haya
novedades lo decide el research de la Fase 2, no el historial del repo. Una
libreria puede publicar una version nueva en una semana sin movimiento nuestro, y
ese es exactamente el drift que esta automatizacion existe para detectar.

## Contexto del proyecto

CryptoDuels es una plataforma P2P de juegos blockchain sobre Ronin (L2 Ethereum).
El monorepo tiene 4 workspaces: contracts (Solidity), apps/web (Next.js 16),
apps/worker (Node.js WebSocket), packages/shared (tipos).

Estos archivos son la fuente de verdad del proyecto. El orquestador NO los
lee directamente — un sub-agente "Context Reader" los lee en Fase 0 y
devuelve un resumen estructurado que se pasa a los demas sub-agentes:

- package.json (raiz y por workspace) — dependencias y versiones pinned
- AGENTS.md — convenciones e invariantes (único archivo del repo; sin zonas ni tabla de skills)
- GGA-rules.md — reglas de calidad obligatorias (REJECT/REQUIRE)
- las skills del grupo que corresponda (`.pi/skills/<nombre>/SKILL.md`) — convenciones y
  restricciones por zona

## Naturaleza de esta actualizacion

Esta automatizacion es un REFRESH GENERAL SEMANAL. Su proposito es mantener
las skills al dia de forma preventiva — no responde a un bug concreto ni a
un version bump especifico.

Una skill no es un deposito de documentacion: es un PROCEDIMIENTO DE DECISION
en Markdown — cuando aplica, que se hace, que no se hace nunca, como se
verifica. El conocimiento enciclopedico va a `references/`. Por eso este
refresh no busca solo "la ultima version": busca que el procedimiento siga
siendo el correcto. Una skill con la version al dia y el metodo obsoleto esta
peor que una desactualizada, porque se lee como autoridad y ya no lo es.

Toda la informacion que enters en las skills debe estar ADAPTADA AL CONTEXTO
DE CRYPTODUELS. No se trata de copiar documentacion generica — cada skill debe
reflejar el stack, convenciones, reglas y restricciones que descubriste en los
archivos del proyecto.

Si encuentras un patron nuevo o breaking change, traducelo a como aplica
ESPECIFICAMENTE en CryptoDuels. Conecta el delta con las zonas del monorepo
que afecta, las convenciones que lo rodean, y las reglas GGA que aplican.
Nunca dejes documentacion generica sin contextualizar.

## Los cinco ejes de drift (que se busca)

El research no persigue un solo eje. Cada uno tiene su senal de cambio y su
propio criterio de adopcion:

| Eje | Pregunta | Senal de drift | Fuente primaria |
|-----|----------|----------------|-----------------|
| 1. Concepto y metodo | El procedimiento que ensena la skill sigue siendo el que se usa hoy? | El vendor cambio el enfoque recomendado (un framework que pasa de memoizacion manual a compilador, de REST a RSC, de polling a streams). La skill ensena el camino viejo | Guia oficial de arquitectura o de patrones recomendados, RFC aceptado, migration guide |
| 2. API y version | La version vigente y sus breaking changes | Major/minor nueva, simbolo deprecado, firma cambiada | Release page, CHANGELOG, migration guide |
| 3. Amenazas y advisories | Hay una vulnerabilidad o una deprecacion de seguridad que cambia el metodo? | CVE/GHSA/OSV que alcanza a una dependencia QUE USAMOS; fin de soporte (EOL); primitiva de auth o de criptografia obsoleta | Advisory del vendor, NVD, OSV, calendario EOL oficial |
| 4. Ecosistema y estandares | Cambio el estandar de la industria, no solo la libreria? | Estandar nuevo de plataforma (W3C, WCAG, OWASP, EIP), practica aceptada que cambia en gaming o en web3 | Spec final, OWASP, EIP, W3C, documento del organismo |
| 5. Evidencia | La skill cita la mejor fuente disponible? | Existe doc oficial nueva o mejor que la que sostiene el claim; el claim no tiene URL | Doc oficial actual, release page |

Reglas de los cinco ejes:

- **Los cinco se buscan; no todos aplican a toda skill.** Una skill de estilo no
  tiene advisories; una de seguridad no tiene "features nuevas". Reportar "sin
  cambios" en un eje es un resultado valido y util, no un fallo.
- **El eje 1 manda sobre el eje 2.** Si el metodo cambio, la version es el
  detalle: actualizar la version sin cambiar el procedimiento es el error mas
  caro, porque deja la skill con apariencia de vigente.
- **Un advisory solo importa si alcanza al proyecto.** Un CVE en una dependencia
  que no usamos es ruido y no entra en la skill.

## Criterio de adopcion (2026)

La linea de desarrollo del proyecto es produccion real: pocos jugadores al
principio, pero disenado para miles de jugadores activos diarios y miles de
concurrentes en pico. Ese es el criterio para decidir si algo entra en una
skill, no la novedad.

1. **Vigente, no novedoso.** Se adopta lo que la documentacion oficial declara
   estable y recomendado. Nada marcado experimental, alpha, preview o legacy —
   salvo que el repo ya lo use, y entonces se anota como deuda con su coste.
2. **Oficial antes que terceros.** Doc del vendor > spec/RFC > repo oficial del
   mantenedor > blog del mantenedor. Un blog de terceros, un curso o un
   StackOverflow answer jamas son fuente primaria.
3. **Dos fuentes o una primaria.** Un claim de metodo necesita la guia oficial;
   un claim de comportamiento, la doc o el codigo del vendor.
4. **Sostiene la carga objetivo.** Si el claim cambia comportamiento en runtime
   (persistencia, concurrencia, red, memoria, coste on-chain), la skill dice en
   una linea por que aguanta miles de concurrentes. Si no lo aguanta, no entra.
5. **Gaming clasico y gaming web3.** Las dos lentes cuando la skill toca el
   juego: retencion, fairness, anti-cheat y tiempo real por un lado; firma,
   commit-reveal, VRF y custodia de fondos por el otro.
6. **Ante la duda, no escribir.** Sin URL no hay claim. Mejor una skill corta y
   correcta que una completa y plausible.


## Orquestacion

### PRESUPUESTO DE CONTEXTO (OBLIGATORIO — INFRINGIR ESTO = FALLO)

Tu contexto NO debe superar 30k tokens. Si lo superas, se dispara
auto-compaction que PIERDE todo el trabajo y detiene la automatizacion.

REGLA ABSOLUTA: Si en algun momento te encuentras haciendo cualquiera de
esto, ESTAS ROTO — detente y delega a un sub-agente:

- Leyendo contenido de skills (SKILL.md, references/)
- Haciendo fetch de documentación oficial (`fetch_content`)
- Haciendo WebSearch o WebFetch
- Leyendo package.json, AGENTS.md, o GGA-rules.md directamente
- Escribiendo contenido en skills directamente

El orquestador SOLO hace:
1. Leer groups.yaml (1 archivo pequeno, ~1k tokens)
2. Despachar sub-agentes via task tool
3. Recolectar resultados en tabla consolidada
4. Ejecutar `pnpm validate:skills` y `pnpm test:skills` (frontmatter, rules.yaml, indice de grupos)
5. Commit + push + crear PR (bash mecanico)

### Arquitectura de delegacion (3 capas)

Capa 1 — Context Reader (1 sub-agente, al inicio):
  Lee package.json, AGENTS.md, GGA-rules.md.
  Devuelve resumen estructurado de 500 palabras: stack, versiones,
  convenciones clave, reglas GGA relevantes.

Capa 2 — Family Researchers (1 por familia, max 4 concurrentes):
  Hace fetch de docs oficiales + WebSearch para una familia de skills.
  Lee las skills de su familia para determinar version actual.
  Devuelve delta estructurado con claims [verified] y URLs.
  Cada delta ~500-1k tokens.

Capa 3 — Skill Updaters (1 por skill, lotes de 4 concurrentes):
  Lee skill, recibe delta de familia + resumen de contexto.
  Calcula score con rubrica, actualiza si hace falta.
  Devuelve score + highlights (5 lineas maximo).

Flujo: Capa 1 → Capa 2 → Capa 3 → Fase 5 (git workflow).
El orquestador encadena las capas pero NUNCA hace el trabajo de una capa.

### Limite de concurrencia

Nuestro proveedor de IA permite 5 ejecuciones concurrentes en total:
orquestador + 4 sub-agentes. Ese es el techo real, no una eleccion de diseno.
Por eso todo lote es de 4 y se espera a que termine entero antes del siguiente.

### Regla critica: NUNCA delegues todas las skills a un solo sub-agente

Esto es un anti-patron absoluto. Un sub-agente general procesando todas las
skills de golpe satura el contexto, pierde calidad, y no puede aplicar
research compartida correctamente. Si haces esto, la automatizacion falla.

### Fase 0: Setup y validacion

1. Lee .pi/skills/update-skills/groups.yaml para obtener la lista
   exacta de skills del grupo "blockchain". No asumas cuantas hay ni cuales son.
2. Si groups.yaml no existe o esta malformado (YAML invalido, grupo
   "blockchain" ausente, lista vacia): aborta inmediatamente. Reporta
   "ERROR FATAL: groups.yaml invalido o ausente" y termina. NO continue
   con Fase 1.
3. Despacha 1 sub-agente "Context Reader" con este prompt:

   "Lee estos archivos del repo CryptoDuels y devuelve SOLO un resumen
   estructurado de maximo 500 palabras:
   - package.json (raiz y por workspace)
   - AGENTS.md, GGA-rules.md
   - las SKILL.md del grupo que se va a actualizar
   Formato del resumen:
   - Stack: <tecnologias con versiones pinned>
   - Convenciones: <3-5 convenciones clave>
   - Reglas GGA: <reglas relevantes para skills de este grupo>
   - Restricciones por zona: <1-2 por zona>
   NO incluyas texto completo de los archivos. SOLO el resumen."

4. Guarda el resumen del Context Reader — lo pasaras a los Skill Updaters
   en Fase 3. NO lo vuelvas a leer ni expandir.

### Fase 1: Identificar familias

Agrupa las skills por dependencia subyacente compartida. Las familias
exactas dependen de groups.yaml en el momento de la ejecucion — no asumas
que son las mismas de siempre. Ejemplos de agrupacion: skills que cubren
la misma libreria (ej: multiples skills de la misma tecnologia), skills
que cubren el mismo framework en distintos aspectos.

### Fase 2: Research delegada por familia (sub-agentes Family Researcher)

Despacha 1 sub-agente "Family Researcher" por familia. Maximo 4 concurrentes
(orquestador + 4 = el limite de 5 de nuestro proveedor de IA).

Cada Family Researcher recibe:
- Nombre de la familia y librerias subyacentes
- Lista de skills en esa familia (nombres, no contenido)
- El resumen del Context Reader (para contexto del proyecto)

Cada Family Researcher hace (en su propio contexto, no en el del orquestador):

**Consultas obligatorias (ejes 2, 1 y 3 — el orden importa):**
1. `web_search "<libreria> official documentation"` y `fetch_content` de la URL del vendor → versión publicada y changelog como fuente primaria.
2. `web_search "<libreria> what's new in <version-en-skill>"` y `fetch_content` de la release page o del CHANGELOG oficial.
3. `web_search "<libreria> breaking changes <version-actual>"` y `fetch_content` de la guía de migración oficial.

**Concepto y metodo (eje 1) — obligatoria:**
4. `web_search "<libreria> recommended patterns" o "<libreria> architecture best practices"` y `fetch_content` de la guia oficial → que camino recomienda hoy el vendor, y si difiere del que ensena la skill.

**Amenazas y advisories (eje 3) — obligatoria:**
5. `web_search "<libreria> security advisory"` + `fetch_content` del advisory, y `web_search "site:github.com/advisories <libreria>"` → solo entra lo que alcanza a una dependencia que el repo usa con esa version.

**Documentacion oficial — solo con --deep (opcional):**
6. `web_search "<libreria> migration guide <version>"` y `fetch_content` de la guia oficial.

**Busqueda web (SearXNG) — siempre:**
7. WebSearch: "site:github.com <org>/<repo> releases"
8. WebSearch: "<libreria> CHANGELOG.md"
9. WebSearch: "<libreria> deprecations" (solo --deep)
10. WebSearch: "<libreria> breaking changes migration guide" (solo --deep)

NOTA sobre las fuentes: la documentación oficial se obtiene con `fetch_content`, nunca de memoria.
Si una URL devuelve 403, 404 o un muro de pago,
no reintentes en bucle: continua SOLO con busqueda web, y
anota en el delta "docs oficiales sin fetch esta ejecucion". La busqueda web prioriza
siempre sitios oficiales, repositorios legitimos del mantenedor y documentos
oficiales; nunca un blog random ni un StackOverflow answer como fuente primaria.
Nunca inventes informacion para rellenar el hueco que dejan las fuentes.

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

- Concepto/metodo: el procedimiento recomendado cambio? (con URL de la guia oficial)
- Versiones nuevas detectadas (con URL de GitHub release o CHANGELOG)
- Breaking changes (con URL de migration guide o release notes)
- Nuevas features relevantes (con URL de docs o blog oficial)
- Deprecations y EOL (con URL de deprecation notice o calendario oficial)
- Advisories de seguridad que alcanzan al stack de la skill (con URL del advisory)
- Estandares de industria nuevos o revisados (con URL de la spec)
- Evidencia mejor que la que ya cita la skill (con URL)

Cada delta ~500-1k tokens. El orquestador los recolecta para pasar a Capa 3.
Esto evita que N sub-agentes hagan los mismos fetches de documentación para la misma
libreria, y mantiene el contexto del orquestador bajo.

### Fase 3: Dispatch de sub-agentes por skill

Por cada skill del grupo, despacha un sub-agente `skill-updater` con
`subagent_run` (agente del repo: `.pi/agents/skill-updater.md`).
Maximo 4 sub-agentes concurrentes (orquestador + 4 = el limite de 5 de
nuestro proveedor de IA).

#### Ruta de delegacion obligatoria

NO uses `gentle-ai-worker` ni `worker` en esta fase. El runtime los admite
solo para una tarea de un documento ODD (`Spec: odd/tasks/<feature>.md, T<n>`
en la tarea) o con el context backstop alcanzado, y su autorizacion de
superficie excluye por diseno `.pi`, `docs` y `odd`: una skill no es una
unidad de desarrollo. Forzar ese camino cuesta un round trip por skill y nunca
se admite.

`skill-updater` es propiedad de este repo, su superficie esta acotada a
`.pi/skills/**` y no lleva el gate de ODD. Si `subagent_run` responde que el
agente no existe o no es despachable, NO inventes una ruta alternativa y NO
crees un documento ODD para desbloquearlo: aplica el cambio inline con la
edicion minima por skill (una linea de verificacion con sus URLs) y registra
"SIN WRITER: aplicado inline" en la tabla consolidada.

#### Mecanismo de batching (obligatorio)

Lanza los sub-agentes en LOTES de 4. El patron es:

1. Lanza 4 sub-agentes (skills 1-4)
2. ESPERA a que los 4 terminen — no lances mas hasta que todos terminen
3. Recoge los 4 resultados y registralos en la tabla consolidada
3b. Verifica el alcance de lo escrito: `git status --porcelain` debe listar
   solo rutas bajo `.pi/skills/`. Si aparece algo fuera, revierte solo esa
   ruta (`git checkout -- <ruta>`) y reporta la skill como "requiere
   atencion manual". `skill-updater` tiene permiso de escritura en el repo:
   este chequeo es la barrera real, no su prompt.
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

#### Rubrica de drift determinista (reemplaza "score subjetivo")

El sub-agente calcula el drift con esta rubrica OBJETIVA: un criterio por
cada eje de la seccion "Los cinco ejes de drift". Cada uno vale 20 puntos y el
score es la suma. No hay interpretacion:

| Eje | Puntos | Como verificar |
|-----|--------|----------------|
| Concepto/metodo vigente | 20 | Comparar el procedimiento de la skill con la guia oficial actual del vendor. Si recomienda otro camino, 0 |
| Version y breaking changes | 20 | Version de la skill (campo `version:` o la primera version de la libreria en el cuerpo) vs ultima estable del delta de familia. Breaking changes sin mencionar, 0 |
| Amenazas y deprecaciones | 20 | Advisories, EOL o primitivas deprecadas que alcanzan al stack de la skill. Si la skill ensena una primitiva deprecada, 0 |
| Evidencia primaria | 20 | Cada claim del cuerpo con URL oficial. Claims sin URL o con fuente de terceros, 0 |
| Verificacion reciente | 20 | Campo `verified:` del frontmatter; si no existe, `git log -1 --format='%ci' -- .pi/skills/<skill>/`. Mas de 30 dias, 0 |

Score total = suma de los cinco ejes (0-100).
- Score 100 (5 PASS): "Al dia" — no modificar nada
- Score 80 (1 FAIL): "Evaluar" — actualizar solo el eje que falla
- Score <= 60 (2+ FAIL): "Desactualizada" — actualizacion completa, empezando por el eje 1

Un eje que no aplica a la skill se reporta como `[N/A]` y cuenta como PASS: la
ausencia de un advisory no es un fallo.

Si la skill no declara la version en ningun sitio (ni campo ni cuerpo), el
primer criterio es [FAIL] con motivo "sin version declarada" y vale 0. No se
inventa una version para completar la tabla.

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
Puedes hacer TU PROPIO research adicional (docs oficiales via `fetch_content`, WebSearch
via SearXNG siempre) para llenar huecos. El orquestador NO puede hacer esto por
ti — tu eres el sub-agente con contexto fresco. Aplica la misma regla
anti-hallucination: todo claim debe tener URL de fuente primaria.

## Tu tarea
1. Lee .pi/skills/<nombre-skill>/SKILL.md y sus references/ si existen
2. Calcula el drift con la rubrica de cinco ejes (20 pts cada uno). Reporta
   cada eje como [PASS], [FAIL] o [N/A], con la evidencia que lo sostiene.
3. Si los cinco ejes dan PASS: reporta "Al dia" y termina sin modificar nada.
   No tocar una skill correcta no es pereza — es el resultado esperado.
4. Si algun eje falla:
   a. Merge incremental: preserva estructura, no reescribas, solo anade o
      modifica. Excepcion: si falla el eje 1 (el metodo cambio), la reescritura
      de esa seccion ES el trabajo — el camino viejo se reemplaza, no se deja
      al lado del nuevo con un "anteriormente se hacia asi".
   b. Adapta toda la informacion al contexto CryptoDuels — no dejes
      documentacion generica, conecta con las zonas del monorepo que afecta
   c. TODO claim que escribas debe tener fuente primaria (URL oficial). Si no
      tienes URL, NO lo escribas.
   d. Si el claim cambia comportamiento en runtime, anade la linea de carga:
      por que aguanta miles de concurrentes (o no entra).
   e. Quality gate: SKILL.md < 800 lineas post-merge (exceso → references/).
      El archivo no crece por acumulacion: si entra contenido nuevo, sale el
      que reemplaza.
   f. Si existe references/rules.yaml: sincroniza versiones y reglas, y
      convierte en regla machine-checkable todo claim que lo admita (G6/G7).
      Un claim que se puede comprobar y no se comprueba es deuda.
   g. Aplica los cambios al disco directamente (modo --auto)
5. Autocritica antes de reportar (obligatoria, va en el reporte):
   - Contradicciones con otra skill de la misma familia
   - Claims sin URL, o con URL de terceros
   - Ejemplos o comandos que ya no funcionan con la version vigente
   - Casos limite del procedimiento que la skill no cubre
   - Implicaciones de seguridad del metodo nuevo
   - Crecimiento del archivo sin contenido que lo justifique
6. Reporta en este formato:
   | Eje | Resultado |
   |-----|-----------|
   | Concepto/metodo | [PASS/FAIL/N/A] |
   | Version y breaking changes | [PASS/FAIL/N/A] |
   | Amenazas y deprecaciones | [PASS/FAIL/N/A] |
   | Evidencia primaria | [PASS/FAIL/N/A] |
   | Verificacion reciente | [PASS/FAIL/N/A] |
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
1. Descarta SOLO lo que escribio esta automatizacion: `git checkout -- .pi/skills/`
   Nunca `git checkout -- .` y nunca toques `AGENTS.md`: es curado a mano y este
   flujo no lo edita, asi que descartarlo solo puede destruir trabajo del director.
2. Verifica que .pi/skills/ quedo limpio: `git status --porcelain -- .pi/skills/`
   Si no esta vacio, reporta "ABORT FALLO: .pi/skills/ no limpio tras checkout".
   Si `git status --porcelain` muestra cambios fuera de .pi/skills/, NO los toques:
   reportalos como "cambios ajenos presentes" y dejales.
3. Crea un GitHub issue con:
   - Titulo: "update-skills: blockchain group batch failure (<fecha>)"
   - Body: tabla de skills fallidas con motivo de fallo
4. NO crees PR. NO commitees nada.
5. Reporta "ABORTED — <N> skills fallidas, <M> descartadas, issue #<N> creado"

Esto garantiza que un abort no deja estado parcial en el repo.

### Fase 5: Git workflow con verificacion post-aplicacion

Tras completar todas las skills (sin abort):

1. Valida la capa de skills:
   ```bash
   pnpm run validate:skills
   ```
2. Verifica el indice de skills (no AGENTS.md):
   - `.atl/skill-registry.md` se regenera solo al arrancar Pi; para refrescarlo en caliente
     usa `/skill-registry:refresh` dentro de Pi.
   - AGENTS.md es curado a mano y NO lista skills: este flujo nunca lo edita.
   - Si `validate:skills` falla: ABORTA, descarta `.pi/skills/` y crea un issue
     "skills: validacion fallida".
3. Si 0 skills necesitan actualizacion (todas al dia o skipped): NO crees PR ni
   commitees. Reporta "Grupo blockchain al dia — <N> verificadas, <M> skipped por
   idempotencia" y termina aqui: la Fase 6 no aplica porque no hay PR donde
   publicar el reporte.
4. Comprueba que no haya un PR abierto de este mismo grupo sin mergear:
   ```bash
   gh pr list --state open --search "update blockchain group in:title"
   ```
   Si existe uno, NO crees otro: los dos tocan los mismos archivos y el segundo
   no se podra mergear. Reporta "PR #<N> de este grupo sigue abierto; mergearlo
   antes de la proxima ejecucion" y termina sin push ni PR nuevo.
5. Stage: git add .pi/skills/
6. Commit:
   chore(skills): update blockchain group (deep refresh <fecha>)

   <tabla consolidada de skills con score antes/despues>
7. Push: git push origin <rama-actual-del-worktree>
8. Crea PR con gh:
   - Titulo: chore(skills): update blockchain group (deep refresh <fecha>)
   - Body: incluir tabla consolidada de todas las skills

### Esta es una ejecucion automatizada — NO hay entrevista interactiva.

Pre-responde las preguntas de alcance del skill update-skills:
- Motivacion: refresh general semanal, mantener skills al dia de forma
  preventiva. Detectar drift antes de que impacte desarrollo.
- Secciones: todas (refresh general, no acotar)
- Info concreta: ninguna (investigar desde cero)
- Profundidad: profundo (--deep)

---

### Fase 6: Verificacion final — verify-skills (PASO FINAL OBLIGATORIO si hay PR)

Antes de abrir el PR, la capa de skills tiene que estar verde con los gates del
repo. Un PR que toca `.pi/skills/` sin estos tres comandos en verde no se abre:

```bash
pnpm validate:skills   # rutas, frontmatter, reglas y targets coherentes
pnpm test:skills       # la suite de la capa de skills
pnpm lint              # biome sobre los .md y .mjs tocados
```

Copiar la salida real en el PR. Si un gate falla por un defecto preexistente y
ajeno al cambio, se reporta como bloqueo aparte — no se silencia ni se comenta
la regla.

> Este paso se ejecuta SOLO si la Fase 5 abrio un PR. Si el grupo estaba al dia,
> o si ya habia un PR abierto de este grupo, la Fase 5 termino antes y aqui no
> hay nada que hacer: un reporte sin PR no llega a nadie y se pierde con la rama.

Objetivo: verificar que el contenido real de las skills actualizadas cumple lo documentado contra el codigo real del proyecto, y volcar el resultado en un reporte VERSIONADO incluido en el PR de la automatizacion.

#### 6.1 Despacha hasta 5 sub-agentes "Verify Skills" (obligatorio)

Dividir la verificacion en hasta 5 sub-agentes para repartir la carga. NO sumar todo a un solo sub-agente - mismo anti-patron prohibido en Fase 3 (NUNCA delegues todas las skills a un solo sub-agente). El orquestador decide la division segun cantidad de skills del grupo (leer groups.yaml): < 5 skills -> 1 sub-agente; 5-12 -> 2; 13-20 -> 3; 21-30 -> 4; > 30 -> 5. Lanzar como maximo 4 sub-agentes en paralelo (orquestador + 4 = el limite de 5 de nuestro proveedor de IA); si se necesita la division maxima, encolar los lotes. Cada sub-agente verifica un subconjunto de skills del grupo (divide la lista por porciones igualitarias) o ejecuta verify-skills inline con --no-agents sobre las porciones. Si un sub-agente falla (limite de sub-agentes, error interno, timeout): reintentalo 1 vez. Si sigue fallando, registra 'Verify-skills: fallo del sub-agente N' en el reporte final y CONTINUA — el fallo del verificador NUNCA bloquea la automatizacion ni aborta.

Prompts de los sub-agentes (uno por porcion, adaptando blockchain y <lista-de-skills>):

"Verifica las siguientes skills del grupo blockchain con verify-skills (usa --no-agents para ejecucion inline si el anidamiento no permite lanzar sub-agentes):
- <lista de skills de la porcion>

Ejecuta verify-skills --no-agents --group blockchain (skill: .pi/skills/verify-skills/SKILL.md).

Devuelve SOLO el reporte estructurado con:
- Tabla por skill: OK / Viol / NImpl / Drift / Unk / Coverage / Estado
- Lista completa de NOT_IMPL con evidencia (archivo:linea o grep) — verifica cada uno contra codigo real y descarta falsos positivos
- Lista completa de VIOLATION (si las hay) con evidencia exacta (archivo:linea) y severidad
- No edites codigo ni skills — verify-skills es read-only"

#### 6.2 Volcado del reporte (VERSIONADO, se incluye en el PR)

1. Escribe el reporte final en `.pi/automations/verify-reports/verify-blockchain.md` (ruta RELATIVA desde la raiz del repo — nunca rutas absolutas).
2. Si la carpeta `verify-reports/` no existe, creala.
3. Si el archivo ya existe → SOBRESCRIBELO COMPLETO (contenido nuevo, sin acumular, sin fichero monolítico).
4. Si el sub-agente devolvio ERROR o reporte vacio (0 skills, 0 reglas): NO sobrescribas el archivo existente — conserva el reporte anterior y anade al final de ese archivo la linea '- [ ] Verify-skills: fallo/resultado vacio el <fecha-actual> (revisar manualmente)'.
5. Formato del reporte: checkboxes por item — `- [ ]` pendiente, `- [x]` verificado/resuelto. La PRIMERA linea del reporte debe declarar la fecha del run: `# Verify-skills — Grupo <grupo> (<YYYY-MM-DD>)`. Sin ella no se puede distinguir un reporte de este run del anterior, y el item 4 de este bloque conserva a proposito el reporte viejo cuando el run falla.

5b. Estructura FIJA del reporte — mismas secciones, mismo orden, mismas columnas en todos los
    grupos. Un grupo con formato propio hace incomparables dos runs y entierra los items del
    anterior: el mismo hallazgo se arrastra corrida tras corrida en vez de cerrarse.

    # Verify-skills — Grupo <grupo> (<YYYY-MM-DD>)

    ## Resumen por skill
    | Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
    |-------|----|------|-------|-------|-----|----------|--------|

    ## Hallazgos abiertos
    - [ ] `<skill>/<rule-id>` (<severity>) — `archivo:linea` — que falta para cerrarlo

    ## Traspasado desde el run anterior (<YYYY-MM-DD>)
    - [x] `<skill>/<rule-id>` — RESUELTO: <commit o evidencia que lo cierra>
    - [ ] `<skill>/<rule-id>` — SIGUE ABIERTO desde <YYYY-MM-DD>: <por que no se cerro>

    ## Reglas STALE nuevas
    N — <ids, o "ninguna">. Fuente: `pnpm check:rules`. Solo cuenta lo que estaba verde
    en el run anterior.

    Reglas de la estructura:
    - «Traspasado desde el run anterior» es el UNICO estado que cruza ciclos: el reporte
      anterior se sobrescribe (item 3), pero sus items abiertos se copian aqui con su fecha
      de origen. Un item resuelto pasa a [x] con la evidencia que lo cierra y NO reaparece
      en «Hallazgos abiertos».
    - Una seccion sin items no se omite: se escribe «ninguna». Una seccion ausente es
      indistinguible de un run que no miro ese eje.
    - `check:rules` queda en 0 STALE al cerrar cada review, asi que cualquier STALE de este
      run es drift NUEVO, no ruido heredado: si aparece, se lista con su id.
6. Commitea el reporte en el PR ya abierto:
   ```bash
   git add .pi/automations/verify-reports/verify-blockchain.md
   git commit -m "chore(skills): verify report for blockchain group (<fecha>)"
   git push origin <rama-actual-del-worktree>
   ```
   Va como commit propio, no dentro del de la Fase 5: ese commit ya existe y
   reescribirlo exigiria un push forzado. El PR abierto se actualiza solo con el
   push, y el reporte queda versionado dentro del PR de este run.
7. Al terminar, anade al reporte final de la automatizacion: "Verify-skills: reporte versionado en verify-reports/verify-blockchain.md (incluido en el PR #<N>)".

---

## Reporte final

Tras completar (o abortar), genera un reporte consolidado con los resultados
de todos los sub-agentes:

| Skill | Estado | Ejes | Score | Highlights |
|-------|--------|------|-------|------------|
| ... | ... | PASS/FAIL x5 (con N/A) | XX/100 | ... |

Totales: N actualizadas, N al dia, N con error, N skipped.
Estado terminal: PR #N creado | PR #N previo abierto | ABORTED issue #N | Sin cambios.

Guarda descubrimientos importantes en engram con project: 'cryptoduels'.
