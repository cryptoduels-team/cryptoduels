---
name: enforce-skills
version: "5.3.0"
verified: 2026-11-11
description: >-
  Skill loader manual: lee los docs y ADR del área como fuente de verdad, carga
  forzada de skills del proyecto según la tarea (deep-read), diseño a partir de
  proyectos open source validados en vez de reinventar, memorias relacionadas en
  Engram, y fija antes de escribir cómo se verifica el cambio de punta a punta
  (clic real en UI, comando real, capturas). Termina en un manifiesto que alimenta
  al arnés ODD; no abre PRs. Usar como /enforce-skills <tarea>.
trigger: "cargar skills de una tarea según su contenido, leer los docs del área, buscar diseños open source validados, preparar el contexto antes de implementar"
scope: root
auto_invoke: false
---

# Enforce Skills — Skill Loader

Comando **solo manual** (`/enforce-skills <tarea>`). Resuelve, lee y entrega el
contexto de una tarea: docs, skills y memorias. Todo lo demás — clasificación,
clarify, TDD, artefacto ODD, verificación, commits y PR — lo gobierna el arnés ODD
de Gentle-Shell, que está siempre activo.

**Relación con el arnés: consume, no reimplementes.** Este comando NO clasifica la
tarea, NO crea `odd/tasks/<feature>.md`, NO ejecuta pasos TDD ni gates propios. Su
aporte es lo que ODD no cubre: leer los docs del área, seleccionar y leer skills,
buscar diseños ya validados y traer memoria. Sus dos
guardas propias —bloqueo de rama al parsear cuando la tarea va a escribir, y
autorización explícita del director para el PR— existen por decisión del director y
no constituyen un pipeline. Duplicar cualquier otro paso del arnés es un defecto,
no rigor.

Una frontera más: **no ejecuta los gates ni el cierre** (eso es ODD). Lo que sí fija
antes de la primera línea es **cuál es la prueba más alta aplicable y qué evidencia
queda de ella** (paso 5). Un plan de verificación que se improvisa al final siempre
termina en «compila y los tests pasan», que no prueba el cambio.

## Cómo se comunica

Todo lo que llega al director va en **términos simples**: frases cortas, la jerga
explicada la primera vez que aparece, y la evidencia al lado de cada afirmación. La
prueba es dura: si alguien sin contexto no puede repetir qué vas a hacer, qué has
encontrado y qué queda, no está terminado. Vale **antes, durante y después** del
trabajo, y también para el manifiesto.

Cada respuesta cierra con dos líneas: qué se omitió o no se comprobó, y qué riesgo
deja.

## Criterio: lo mejor, no lo cómodo

Buscamos **lo mejor de lo mejor**: lo más moderno, seguro y eficiente a fecha de
hoy. Nunca lo deprecado, nunca el camino corto por comodidad.

Está prohibido decir que algo está bien, o que la decisión del director es buena,
porque sí. Cada afirmación lleva prueba: versión, doc oficial, benchmark, línea de
código. Si la elección del director no es la mejor, se dice, se explica por qué y se
propone la que lo es, con el coste de cambiarla. Aplaudir no es respeto; el respeto
es no dejar pasar un error.

## Orden de las fuentes

Se busca en este orden, y se dice cuál se usó:

1. **Docs del proyecto.** `docs/README.md` es el índice; de ahí, lo que la tarea
   toque: `CONTEXT.md` (terminología), `docs/product/SPEC.md`,
   `docs/product/ARCHITECTURE.md`, `docs/constitutions/`, `docs/adr/`,
   `docs/security/threat-model.md` y los `docs/runbooks/` del área. **Son la verdad
   de este producto**: si el código y el doc no coinciden, manda el doc y la
   discrepancia se reporta. Un ADR no se reescribe; si la tarea lo contradice, se
   propone uno nuevo.
2. **Documentación oficial** de la tecnología, por encima de cualquier blog o
   respuesta suelta.
3. **Diseño open source validado.** Para una funcionalidad desconocida no se
   implementa desde cero lo que ya está resuelto. Antes de diseñar: buscar en GitHub
   proyectos **mantenidos** (commits e issues recientes) y con **licencia clara**
   (MIT, Apache-2.0, BSD); comparar dos o tres enfoques por diseño, dependencias y
   problemas conocidos en sus issues; y adoptar el diseño validado, escribiendo el
   código nosotros. Nunca copiar código de fuente desconocida, con licencia
   incompatible o sin atribución. La especificación oficial sigue mandando sobre el
   diseño de un tercero.
4. **Ingeniería inversa con REA**, cuando no hay fuente ni licencia que leer: una app
   en producción, una web, un binario. El MCP global `rea` analiza el artefacto **en
   local** y devuelve comportamiento con evidencia. Sirve para inspirarse en
   soluciones ya establecidas y entender *cómo* funciona algo antes de diseñar lo
   nuestro. Los hallazgos van a `odd/rea-intelligence/` (ignorado por git, no se
   commitea) y el manifiesto separa lo observado de lo inferido.

## Contexto del director (datos del proyecto)

- **Qué es CryptoDuels**: plataforma web3 profesional, proyecto serio y de largo
  plazo — el proyecto de la vida del director. Calidad de producción, nunca de
  prototipo ni demo.
- **Escala objetivo**: la previsión inicial es suave, pero el diseño debe soportar
  **miles y decenas de miles de jugadores activos diarios y miles de concurrentes en
  picos**. Toda decisión de arquitectura se justifica bajo esa carga, explicada en
  términos simples.
- **Estándares**: gaming clásico y gaming web3, ambos.
- **Tests por feature**: unitarios, integración y E2E/golden cuando aplique, con la
  instrucción de cómo ejecutarlos. El test-first de ODD es el mecanismo; esto fija la
  exigencia mínima. Listar los casos cubiertos y los que quedan fuera, priorizados
  por riesgo.
- **Cierre**: decisiones clave con sus trade-offs, riesgos de seguridad, y qué falta
  para producción.

## Flujo

### 1. Parse (read-only)

Extraer de la tarea: descripción, archivos implicados (inferir si no se dan),
conceptos (triggers), feature-slug (filename-safe, reutilizable por ODD).

Rama (`git rev-parse --abbrev-ref HEAD`): si la tarea va a **escribir** y estás en
`main` → BLOCK y crear rama antes de continuar. Si es solo lectura, no se toca git.

Si la tarea es solo-lectura (investigar, explicar, comparar, revisar, proponer):
cargar docs, skills y memorias igualmente y terminar en el manifiesto. Sin PR.

### 2. Docs de la tarea (antes de las skills)

Leer lo que la tarea toca, no el árbol entero: `docs/README.md` para localizar y
después los documentos del área — contexto, spec, arquitectura, decisiones, threat
model, runbooks. Cada doc leído entra en el manifiesto con su ruta. Si la tarea
contradice un ADR vigente, decirlo antes de escribir una línea.

### 3. Match local + deep-read

Leer `AGENTS.md` (invariantes) y `.atl/skill-registry.md` (índice de skills). Si el
registro no existe — clon nuevo, CI, contenedor — listar `.pi/skills/*/SKILL.md` y
leer `name`, `description` y `scope` del frontmatter. Para cada skill:

- **Match por triggers** — case-insensitive, parcial.
- **Match por archivos** — cada skill declara su `scope`; el registro da la ruta
  exacta de su `SKILL.md`.
- **Prioridad**: las skills de librería con versión exacta en `package.json` van
  primero.
- **UI**: si la tarea toca `.tsx` con UI visible → `design-taste-frontend` y
  `apple-experience-design` entran al set.
- **Obligatoria**: `clean-code` se lee completa siempre. La única excepción es su
  ausencia física del registro.

Las skills nombradas arriba se resuelven contra el registro; si una no existe
(renombrada o eliminada) → WARN en el manifiesto y continuar sin ella (nunca
inventar el contenido de una skill ausente).

**Deep-read**: lo hace quien va a escribir. Si el loader implementa, lee completos
los `SKILL.md` de su set; si delega, los pasa por path. En ambos casos se lee el
archivo completo, no un resumen, y el manifiesto registra quién leyó qué.

Conflict check: si dos skills del set se contradicen y existe
`.pi/conflict-precedents.md`, consultarlo; si no existe, continuar (fail-forward).

### 3b. Workflow obligatorio por tipo de tarea

Además del set de dominio de `.pi/skills/`, ciertas tareas exigen un **skill de proceso**.
Viven en `.pi/workflow/mattpocock/` — fuera del path de descubrimiento de Pi, así que no
cuestan contexto hasta que se leen. Son de Matt Pocock (MIT); el `README.md` de esa carpeta
documenta el origen y qué no se vendorizó.

La tabla es la fuente única. Si la tarea encaja en una fila, ese archivo **se lee completo
antes de empezar** y se lista en el manifiesto. No es opcional y no es un resumen.

#### Antes de la tabla: lo que Gentle Shell ya cubre

Estas skills de proceso **ya existen** en el runtime o en el repo, y mandan sobre las de
Pocock. La tabla las nombra primero; el archivo de Pocock entra como contraste, nunca como
autoridad.

| Territorio | Dueño | Dónde |
|---|---|---|
| PR: crearlo, cuerpo, issue-first | repo + Gentle | `.pi/skills/github-pr/SKILL.md`, `gentle-ai-branch-pr` |
| Commits como unidades revisables | Gentle | `gentle-ai-work-unit-commits` |
| PR encadenados / >400 líneas | Gentle | `gentle-ai-chained-pr` |
| Revisión adversarial a doble ciego | Gentle + repo | `gentle-ai-judgment-day`, `.pi/skills/enterprise-review/SKILL.md` |
| Revisión de código mecánica | repo | `.pi/skills/code-review/SKILL.md` |
| Crear y hacer triage de issues | Gentle + global | `gentle-ai-issue-creation`, `systemic-issue-triage` |
| Escribir skills y docs para agentes | Gentle | `gentle-ai-skill-creator`, `gentle-ai-skill-improver`, `gentle-ai-cognitive-doc-design` |
| Comentarios en PR, issues y Slack | Gentle | `gentle-ai-comment-writer` |
| Especificar y trackear trabajo | ODD | `odd/tasks/<feature>.md` (`## Specs` / `## Tasks`) + espejo Engram |
| Autoridad de review y entrega | Gentle (RDD) | `gentle_review`, `gentle-ai-rdd-defect-workflow` |

#### Tabla

<!-- routing:start -->

Rutas relativas a `.pi/workflow/mattpocock/` salvo las que empiezan por `.pi/`.

**Grupo A — gana el dueño del repo o de Gentle; el archivo de Pocock es contraste.**

| Si la tarea… | Leer primero | Contraste |
|---|---|---|
| construye o arregla algo test-first | `.pi/skills/test-driven-development/SKILL.md` | `engineering/tdd/SKILL.md` |
| revisa un diff o un PR | `.pi/skills/code-review/SKILL.md`, `.pi/skills/enterprise-review/SKILL.md` | `engineering/code-review/SKILL.md` |
| escribe el cuerpo de un PR | `.pi/skills/github-pr/SKILL.md` | `engineering/pr/SKILL.md` |
| hace triage de issues o de PRs externos | `gentle-ai-issue-creation`, `systemic-issue-triage` | `engineering/triage/SKILL.md` |
| escribe o edita un skill, `AGENTS.md` o un doc para agentes | `gentle-ai-skill-creator`, `gentle-ai-cognitive-doc-design` | `productivity/writing-for-agents/SKILL.md` |
| discute terminología, escribe o edita un glosario o un ADR | `.pi/skills/write-adr/SKILL.md` | `engineering/domain-modeling/SKILL.md` |

**Grupo B — no hay equivalente; se leen tal cual.**

| Si la tarea… | Leer |
|---|---|
| es un bug, un fallo, algo lento o intermitente | `engineering/diagnosing-bugs/SKILL.md` |
| diseña o reestructura un módulo, decide dónde va una costura | `engineering/codebase-design/SKILL.md` |
| necesita un prototipo desechable que responda una pregunta | `engineering/prototype/SKILL.md` |
| investiga un tema contra fuentes primarias | `engineering/research/SKILL.md` |
| hace una retrospectiva de la sesión | `engineering/retro/SKILL.md` |
| prepara infraestructura, credenciales o un dashboard ajeno | `engineering/wizard/SKILL.md` |
| explica un concepto al director | `productivity/teach/SKILL.md` |
| necesita una decisión que otro debe responder | `productivity/to-questionnaire/SKILL.md` |
| una respuesta del agente no se entendió | `productivity/wait-what/SKILL.md` |

**Grupo C — dependen de un issue tracker que este repo no tiene configurado.**

`to-spec`, `to-tickets`, `wayfinder`, `implement-spec` y `implement` dan por hecho que
se ejecutó `/setup-matt-pocock-skills`, que configura un issue tracker y un vocabulario de
etiquetas de triage. **Aquí no se ejecutó**: nuestro tracker es `odd/tasks/<feature>.md` con
espejo en Engram, y no hay etiquetas de triage.

Se lee el **método** (cómo corta en slices verticales, cómo declara dependencias, cómo
secuencia un refactor ancho en expand–contract), y el artefacto se escribe en el formato de
ODD, no en el tracker de Pocock. Si alguien intenta ejecutarlos literalmente, el primer paso
será pedir `/setup-matt-pocock-skills`: eso es el aviso de que se está usando el método sin
su infraestructura.

| Si la tarea… | Leer (método) | Publicar en |
|---|---|---|
| convierte una conversación en spec | `engineering/to-spec/SKILL.md` | `odd/tasks/<feature>.md` `## Specs` |
| parte un plan o una spec en tickets | `engineering/to-tickets/SKILL.md` | `## Tasks` + `gentle-ai-work-unit-commits` |
| planifica trabajo que no cabe en una sesión | `engineering/wayfinder/SKILL.md` | `## Tasks` + espejo Engram |

<!-- routing:end -->

#### Preguntas al usuario: dónde está la frontera

Gentle Shell trae `ask_user_question` (1–4 preguntas, 2–4 opciones cada una) y `ask_user_choice`,
y el arnés ODD fija: *«decisión de producto o diseño abierta → una pregunta concreta, luego parar
y esperar»*. `grilling` de Pocock pide lo contrario en apariencia: *«pregunta todo el frente en
una sola ronda»*.

No se contradicen una vez delimitados:

- **La regla de ODD manda sobre preguntas no solicitadas.** Una decisión abierta que bloquea el
  trabajo es **una** pregunta.
- **`grilling` solo corre si el director lo pide explícitamente** (`/grill-me`, «estrésame el
  plan»). Ahí sí procede la ronda completa: es una sesión de interrogatorio, no una interrupción.
- **Mecánica**: una ronda de `grilling` son varias preguntas con cuerpo libre y respuesta
  recomendada. `ask_user_question` no lo admite (opciones cerradas), así que la ronda se plantea
  en prosa y se espera. Usar el tool para una ronda de grilling lo deforma.
- **Lo que no se hereda**: el formato de `grilling` es de su runtime, no del nuestro. Se conserva
  la disciplina (frente de decisiones, rondas, respuesta recomendada), no la sintaxis.

**Reglas de la tabla:**

- **Gana el dueño del territorio.** Grupo A primero; el archivo de Pocock es contraste y la
  discrepancia se anota. Nunca al revés.
- **Una fila, un archivo.** Si la tarea encaja en varias, se leen todas.
- **Sin fila, nada.** Una tarea que no encaja en ninguna fila no inventa un workflow.
- **Ruta rota = BLOCK.** Si el archivo no existe, se para y se reporta; no se continúa con un
  workflow a medias. `pnpm test:hooks` verifica que todas las rutas existen.

### 4. Memoria relacionada

`mem_context` + `mem_search` (proyecto, feature-slug, módulos implicados). Si hay
resultados → `mem_timeline` para el contexto completo. Aplicar lo aprendido antes
de que cualquier escritura ocurra.

No guardar aquí: el protocolo de memoria del arnés ya obliga a guardar decisiones,
bugfixes y descubrimientos cuando ocurran.

### 5. Verificabilidad: ¿cómo hacemos que este cambio sea completamente verificable?

Se responde **antes de la primera línea**: si no sabes cómo vas a demostrar que el
cambio funciona, el diseño no está listo. Leer completo
`references/verificabilidad.md` y aplicar su escalera de evidencia — clic real en el
navegador (`agent-browser` o Playwright) → comando real de punta a punta →
integración por interfaz pública → unitario — con los tres datos de toda afirmación
(cómo se ejecuta, qué se observa, qué evidencia queda), el caso contrario obligatorio
(lo que debe fallar, falla) y la lista de lo que no cuenta como prueba. El plan entra
en el manifiesto y en el prompt de quien implementa: si el que escribe no conoce la
prueba, se inventa una.

Frontera: aquí se planifica la prueba; exigir la evidencia al cerrar es de
`verification-before-completion`, y ejecutar los gates es de ODD.

### 6. Permanencia: la corrección se vuelve permanente

Cada vez que en esta tarea se corrija algo que un agente repetiría, el manifiesto nombra la
**salida permanente**, no el arreglo del archivo. Cuatro preguntas en orden, parando en la
primera que sirva: **¿puedo rediseñar para que el error sea imposible?** → ¿lo detecta un
linter o un tipo? → ¿puede el agente detectarlo ejecutando su propio trabajo? → ¿necesita una
regla escrita? Una regla escrita es **una de cinco salidas, no la predeterminada**: rediseño,
lint (Biome en `error` o `rules.yaml` del área), verificación (`scripts/check-*.mjs` con test),
regla escrita (ADR + skill), o revisión humana con el porqué declarado.

**Entra en este mismo cambio.** Si el rediseño es caro, se dice el precio y se decide; lo que no
vale es prosa suelta disfrazada de solución.

Procedimiento, tabla de salidas y cómo verificar que el gate dispara:
`.pi/skills/enterprise-review/references/permanencia.md`.

### 7. Manifiesto

Output final del loader — breve y accionable:

```
Docs leídos:
  - <ruta> — <qué fija para esta tarea>
Skills cargadas (deep-read: <quién>):
  - .pi/skills/<id>/SKILL.md
Workflow obligatorio (paso 3b):
  - .pi/workflow/mattpocock/<carpeta>/SKILL.md — <por qué esta fila>
Seams (solo si la tarea escribe tests):
  - <costura> — qué atrapa / qué se le escapa
Permanencia (paso 6):
  - <corrección> → <rediseño / lint / verificación / regla escrita / revisión humana>
Diseño de referencia (si hubo):
  - <repo o doc> — <qué se adoptó y qué no>
Plan de verificación (paso 5):
  - <cómo se ejecuta> → <qué se observa> → <evidencia que queda>
  - Caso contrario: <qué debe seguir fallando / intacto>
Skills externas consultadas:
  - (retirado: el descubrimiento externo via MCP se eliminó el 2026-11-09)
Memorias relevantes:
  - <observación id / título> — <aplicación en la tarea>
Handoff: pasar estos paths y el Contexto del director a los subagentes via
"## Skills to load before work".
```

Si la tarea encaja en una fila del paso 3b y la línea «Workflow obligatorio» falta, el
manifiesto está incompleto: el workflow se lee, no se omite.

Antes de reportar el manifiesto, verificar que cada path listado existe en disco;
inexistente → WARN y omitirlo del handoff (nunca pasar rutas rotas a subagentes).

Desde aquí el flujo es ODD puro: el arnés autoriza, clasifica, trackea y verifica.

## Cierre

El cierre y el PR los gobierna el arnés ODD: se abre solo con autorización explícita
del director, delegando en la skill `github-pr`. El loader no abre PRs; cuando
exista, reporta su número (`#N`).

Y el reporte final vuelve al principio: **términos simples**. Qué se hizo, con qué
evidencia, qué se omitió y qué riesgo queda. Si el director tiene que preguntar qué
significa algo, el reporte está mal.

## Recuperación de errores

| Fallo                                 | Acción                                            |
| ------------------------------------- | ------------------------------------------------- |
| Registro de skills ausente            | Leer el frontmatter de `.pi/skills/*/SKILL.md`    |
| Docs del área ausentes                | Seguir con `docs/README.md` y reportarlo          |
| Sin diseño de referencia (OSS o REA)  | Diseñar desde cero, explicarlo y decir qué buscó  |
| Sin match local (skills y docs)        | Reportarlo en el manifiesto y continuar           |
| Cambio no verificable hoy              | Bloqueo o decisión del director, con qué falta    |
| Engram caído                          | Continuar sin memorias y reportarlo               |
| Ruta o skill referenciada inexistente | WARN + continuar sin ella (fail-forward)          |
| `gh` ausente o falla                  | WARN; PR queda pendiente de decisión del director |