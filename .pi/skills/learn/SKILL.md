---
name: learn
description: "Trigger: investigar tema nuevo, crear skill de produccion. Genera skills via Context7 HTTP API (curl) + analisis del proyecto. Flags: --no-project-context, --shallow."
trigger: "cuando investigues un tema nuevo y necesites crear una skill"
scope: root
auto_invoke:
  - "investigar tema nuevo"
  - "crear skill de produccion"
  - "generar conocimiento con Context7/web"
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/quality-criteria.md` — load only when evaluating or scoring the quality of a generated skill
> - `references/research-methodology.md` — load only when choosing between research strategies (Context7 vs web vs codebase analysis)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Learn — Creador Automatico de Skills

Investigar un tema usando multiples fuentes y generar una skill lista para produccion
en `.pi/skills/`.

> **Delegacion de estructura**: La estructura, estilo y frontmatter de las skills
> generadas siguen el skill `skill-creator` (oficial). Este skill se enfoca en su
> valor unico: investigar y sintetizar contenido. Para estructura de directorios,
> formato de frontmatter y orden de secciones, consultar `skill-creator`.

## Metodologia (4 fases, 8 pasos)

### Fase 0: PLANIFICACION (obligatoria)

> Antes de investigar, entender exactamente que necesita el usuario.

#### Step 0: Entrevista de alcance

1. Usar la `question` tool para hacer las preguntas de alcance al usuario
2. Hacer las siguientes preguntas al usuario (adaptar segun contexto):

| # | Pregunta | Proposito |
|---|----------|-----------|
| 1 | **¿Que problema o necesidad motiva esta skill?** (ej: "necesito saber como hacer X", "encontre un patron que no esta documentado") | Entender el *why* — evita skills sin caso de uso real |
| 2 | **¿Que aspectos especificos debe cubrir?** (ej: "solo la integracion con Next.js", "todo el API surface", "solo patrones avanzados") | Acotar scope — evita skills demasiado amplias o estrechas |
| 3 | **¿Hay algo que ya sabes que quieres incluir?** (gotchas encontrados, links utiles, decision ya tomada) | Capturar conocimiento existente del usuario — no reinventar |
| 4 | **¿Quick reference o guia profunda?** (equivale a `--shallow` vs investigacion completa) | Calibrar profundidad de investigacion |
| 5 | **¿Alguna skill existente que deberia absorber esto?** (ej: "quiza esto va mejor como reference de solidity-ronin") | Detectar solapamiento antes de crear — evita duplicacion |

3. Con las respuestas, sintetizar un **brief de 3-5 lineas** que incluya:
   - Nombre propuesto (kebab-case)
   - Scope: que SI cubre y que NO cubre
   - Profundidad: shallow vs deep
   - Relacion con skills existentes (nueva, extension, o reference)
4. Presentar el brief al usuario y pedir confirmacion
5. Proceder a Fase A con el brief como guia

**Si el usuario ya proporciono contexto extenso**, reducir las preguntas a las 1-2 que no esten respondidas. No ser redundante.

**Si el usuario invoca con `--shallow`**, preguntar solo #1 y #2 (las minimas).

---

### Fase A: CONTEXTO

#### Step 1: Parseo y prerequisitos

1. Parsear el argumento del usuario:
   - Extraer el tema principal (ej: "ronin vrf" → `ronin-vrf`)
   - Convertir a kebab-case para el nombre del directorio
   - Detectar flags: `--shallow`, `--no-project-context`
2. Verificar si ya existe una skill con ese nombre:

```bash
Glob: .pi/skills/<tema-kebab>/**/*
```

**Si ya existe** → Preguntar al usuario:
- **Sobreescribir**: eliminar y recrear desde cero
- **Mejorar**: leer la skill existente y enriquecerla con investigacion nueva
- **Cancelar**: abortar

**Si el tema es demasiado amplio** (ej: "optimization", "testing", "security") → Ofrecer opciones concretas al usuario para que elija.

**Si el tema es demasiado estrecho** (ej: "solidity modifier syntax") → Sugerir anadirlo como reference en una skill existente mas amplia.

#### Step 2: Contexto del proyecto

> Skip si `--no-project-context` esta activo.

Leer estos archivos si existen para entender el stack y dominio:

```
Read: AGENTS.md
Read: docs/product/SPEC.md (si existe, secciones relevantes)
Read: docs/product/STACK.md (si existe)
```

Extraer: framework, librerias, blockchain, patrones de arquitectura. Esto enfoca la investigacion posterior para que sea relevante al proyecto.

---

### Fase B: INVESTIGACION

#### Step 3: Estructura de skills

Retener mentalmente:
- Frontmatter y estructura: seguir `skill-creator` (skill oficial)
- SKILL.md < 500 lineas (excepcion: meta-skills sin limite estricto)
- References para contenido extenso
- Progressive disclosure: metadata → body → references

#### Step 4: Documentacion oficial (Context7 HTTP API)

**Fail-closed**: Si `CONTEXT7_API_KEY` no esta definido, STOP y pedir al usuario crear una key gratuita en https://context7.com/dashboard. Nunca llamar la API sin key (limites bajos + bloqueo mensual).

Usar la API HTTP de Context7:

```bash
AUTH="Authorization: Bearer $CONTEXT7_API_KEY"

# 1. Resolver library ID
curl -s -H "$AUTH" \
  "https://context7.com/api/v2/libs/search?libraryName=<libreria>"

# 2. Obtener docs (2-3 queries)
curl -s -H "$AUTH" \
  "https://context7.com/api/v2/context?libraryId=/owner/repo&query=Getting+started+setup+configuration"

curl -s -H "$AUTH" \
  "https://context7.com/api/v2/context?libraryId=/owner/repo&query=Best+practices+patterns+advanced+usage"

# solo si aplica
curl -s -H "$AUTH" \
  "https://context7.com/api/v2/context?libraryId=/owner/repo&query=Common+errors+troubleshooting"
```

**Nota**: `npx ctx7 setup` solo instala el servidor MCP (eliminado de esta guia). No lo references como metodo de consulta.

**Si la resolucion no encuentra la libreria:**
- Intentar con nombres alternativos
- Si sigue sin resultados → marcar como "sin docs Context7" y compensar en Step 5

**Con `--shallow`**: solo 1 query a Context7.

**Quality Gate G2**: Evaluar si se obtuvieron al menos 5 insights sustanciales.
Si no → expandir fetches i Step 5 (4 fetches en stedet for 2).

#### Step 5: Busqueda complementaria

Pi no tiene un motor de busqueda web. Usar `curl` contra URLs conocidas para llenar vacios de Context7. Ejecutar 2-4 fetches:

```
curl -sL https://developer.mozilla.org/en-US/docs/<tema-path>
curl -sL https://github.com/<libreria>/blob/main/docs/<framework>-integration.md
curl -sL https://<framework>.com/blog/<tema>-common-mistakes
curl -sL https://<framework>.com/docs/<tema>-vs-alternatives (si aplica)
```

**Estrategia de URLs**: construir URLs a partir del tema y framework del proyecto:
- Docs oficiales del framework (ej: `nextjs.org/docs`, `docs.soliditylang.org`)
- README y /docs en repos GitHub oficiales
- Blog posts del core team (ej: `vercel.com/blog`, `blog.openzeppelin.com`)
- Stack Overflow questions con +50 votos (URL directa)

**Ranking de fuentes** (de mayor a menor confianza):
1. Documentacion oficial via Context7
2. Repositorios GitHub oficiales
3. Blogs tecnicos reconocidos (oficial del framework, core team)
4. Articulos tecnicos generales

**Con `--shallow`**: solo 2 fetches.

Para mas detalle sobre estrategias de investigacion, ver `references/research-methodology.md`.

---

### Fase C: SINTESIS

#### Step 6: Crear la skill

Crear el directorio y archivos:

```
.pi/skills/<tema-kebab>/
  SKILL.md
  references/
    rules.yaml    (contrato verificable — OBLIGATORIO para skills de conocimiento; NUNCA para pipeline/procedimiento)
```

**`references/rules.yaml` scaffolding** — crear con header de formato, listo para que `update-skills` añada reglas y `verify-skills` las consuma:

```yaml
# Reglas verificables — Skill: {skill-name}
# Formato: v1
# Mantenido por update-skills / learn. Consumido por verify-skills.

rules: []
```
Este archivo es el CONTRATO VERIFICABLE entre la documentacion (SKILL.md) y el codigo real. Sin el, `verify-skills` no tiene reglas que auditar y la skill queda fuera del sistema de verificacion. Crear siempre para skills de conocimiento, aunque el array `rules:` este vacio. **Excepcion**: las skills de pipeline/procedimiento (ver lista canonica en la cabecera de `groups.yaml`) nunca llevan rules.yaml — describen *como trabajar*, no conocimiento verificable del stack.

Si la investigacion ya identifico reglas verificables (versiones, anti-patrones, convenciones), anadirlas al array con el formato del schema en `verify-skills` SKILL.md seccion "Formato de reglas". Ejemplo:

```yaml
rules:
  - id: {skill-name}/version-check
    type: version
    target: "apps/worker/package.json"
    expect: "ws@^8.20.0"
    description: "ws debe estar en version 8.20+"
```

**Estructura del SKILL.md generado:**

```markdown
---
name: <tema-kebab-case>
description: <descripcion concisa con triggers de uso>
---

# <Titulo del Tema>

## Contexto del Proyecto (CryptoDuels)
[Como se relaciona con el stack/dominio — OMITIR con --no-project-context]

## Conceptos Clave
[Solo lo que Claude NO sabe ya — aplicar principio de concision]

## Patrones y Best Practices
[Ejemplos de codigo usando el stack del proyecto cuando aplique]

## Anti-Patrones
[Errores comunes con explicacion breve del porque]

## Arbol de Decision
[Guia rapida para elegir enfoque correcto — si aplica al tema]

## Mapa de Contenido
| Archivo | Descripcion | Cuando leer |
```

**Principios de escritura:**

- **Concision**: Claude ya sabe mucho. Solo incluir lo que NO sabe o facilmente olvida.
- **Ejemplos sobre explicaciones**: un ejemplo de codigo vale mas que 3 parrafos.
- **Stack-aware**: usar Solidity 0.8.28 / Next.js 16 / Ronin VRF en los ejemplos cuando sea relevante.
- **Imperativo**: escribir instrucciones, no descripciones.

**Quality Gate G3 — Limite 500 lineas**:
Tras escribir el SKILL.md, contar lineas. Si > 500:
1. Identificar secciones mas largas (ejemplos extensos, tablas de referencia)
2. Mover a `references/<seccion>.md`
3. Dejar en SKILL.md un resumen de 3-5 lineas + link: "Ver `references/<seccion>.md`"
4. Re-contar. Repetir hasta ≤ 500 lineas.

> **Excepcion**: Las meta-skills (`learn`, `enforce-skills`, `skill-creator`,
> `skill-sync`, `update-skills`) estan exentas — su pipeline requiere mas lineas.

#### Step 7: Validar y reportar

1. **Checklist manual:**
   - [ ] Frontmatter tiene `name` (kebab-case) y `description`
   - [ ] SKILL.md < 500 lineas
   - [ ] `references/rules.yaml` existe (aunque vacio) para skills de conocimiento — NUNCA para pipeline/procedimiento (ver cabecera de groups.yaml)
   - [ ] No hay TODOs ni placeholders sin completar
   - [ ] Ejemplos de codigo son correctos sintacticamente
   - [ ] Referencias cruzadas a archivos existen realmente

2. **Reporte al usuario:**

```
Skill creada: .pi/skills/<tema-kebab>/
  SKILL.md (XXX lineas)
  references/
    rules.yaml (contrato verificable)
    example.md (XXX lineas)

Fuentes:
- Context7: <libreria> (X queries)
- curl: X resultados relevantes

Uso: La skill se activa automaticamente cuando trabajes con <tema>.
Contrato: rules.yaml listo para verify-skills y update-skills.
```

#### Step 8: Sincronizar indice de skills

Ejecutar el skill `skill-sync` automaticamente para actualizar las tablas de auto-invocacion
en `AGENTS.md` con la nueva skill. Esto garantiza que la skill recien
creada aparezca en el indice y sea descubrible por `enforce-skills` y otros agentes.

Si el skill `skill-sync` no esta disponible, hacer el sync manual:
1. Leer `AGENTS.md`, encontrar la tabla del scope correspondiente
2. Añadir entrada con triggers de la nueva skill

---

## Flags

| Flag | Efecto |
|------|--------|
| `--shallow` | 1 query Context7, 2 fetches, sin references adicionales (solo rules.yaml), SKILL.md ~150 lineas |
| `--no-project-context` | Skip Step 2, sin seccion "Contexto del Proyecto" en output |

## Casos Edge

| Caso | Accion |
|------|--------|
| Skill ya existe | Preguntar: sobreescribir, mejorar, o cancelar |
| Tema no encontrado en Context7 | Mas peso a los fetches (4 fetches en vez de 2) |
| Tema demasiado amplio | Pedir al usuario que concrete con opciones |
| Tema demasiado estrecho | Sugerir anadir como reference a skill existente |

## Quality Gates

| Gate | Entre | Criterio | Accion si falla |
|------|-------|----------|-----------------|
| G0 | Step 0 | Brief aprobado por usuario | Refinar preguntas o cancelar |
| G1 | Steps 1→2 | Tema valido, no duplicado, no demasiado amplio | Pedir refinamiento |
| G2 | Steps 4→5 | Al menos 5 insights sustanciales de Context7 | Expandir los fetches |
| G3 | Step 6 | SKILL.md < 500 lineas | Mover exceso a references/ |
| G4 | Step 7 | Frontmatter correcto, kebab-case, sin TODOs | Corregir y re-validar |

## References

| Archivo | Descripcion | Cuando leer |
|---------|-------------|-------------|
| `references/research-methodology.md` | Tecnicas de investigacion por fuente | Cuando Context7 falla o resultados son delgados |
| `references/quality-criteria.md` | Rubrica de validacion y quality gates | Antes de Step 7 para auto-evaluar |
