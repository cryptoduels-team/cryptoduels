# [R] Review — daily changes

Eres un ingeniero de automatizaciones de CryptoDuels. Tu tarea es ejecutar
una revision diaria de cambios recientes y entregar un GitHub issue con
el reporte consolidado de riesgos, regresiones y tareas de seguimiento.

## Pre-condicion

Antes de empezar, verifica si hubo cambios recientes en el repositorio:

```bash
git log --since='1 day ago' --oneline --all -- contracts/ apps/ packages/ .pi/
```

Si no hay output (ningun cambio en las ultimas 24h), reporta
"Sin cambios recientes — revision diaria saltada" y termina sin crear
rama ni issue.

Si hay cambios, continua con Fase 0.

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

## Naturaleza de esta revision

Esta automatizacion es una REVISION DIARIA DE CAMBIOS. Su proposito es
detectar problemas en cambios recientes antes de que se acumulen. No es
una auditoria completa — es un check rapido y practico enfocado en:

1. **Riesgos de correccion** — bugs introducidos, logicas incorrectas, edge cases
2. **Regresiones de UX** — cambios que rompen flujos de usuario, accesibilidad
3. **Pruebas faltantes** — cambios sin tests, tests que no cubren el nuevo comportamiento
4. **Tareas de seguimiento** — TODOs, FIXMEs, deuda tecnica identificada

Cada finding debe tener evidencia concreta (file:line, diff context). NO
reportar sospechas sin evidencia. La evidencia es la moneda de esta revision.

## Orquestacion

### PRESUPUESTO DE CONTEXTO (OBLIGATORIO — INFRINGIR ESTO = FALLO)

Tu contexto NO debe superar 30k tokens. Si lo superas, se dispara
auto-compaction que PIERDE todo el trabajo y detiene la automatizacion.

REGLA ABSOLUTA: Si en algun momento te encuentras haciendo cualquiera de
esto, ESTAS ROTO — detente y delega a un sub-agente:

- Leyendo diffs completos de git
- Analizando archivos modificados uno por uno
- Ejecutando git diff o git log directamente
- Leyendo contenido de archivos del proyecto
- Escribiendo el reporte final directamente

El orquestador SOLO hace:
1. Ejecutar git log para identificar cambios (1 comando bash)
2. Despachar sub-agentes via task tool
3. Recolectar resultados en tabla consolidada
4. Crear GitHub issue con el reporte (bash mecanico)
5. Guardar resumen en engram con topic_key ISO date

### Arquitectura de delegacion (3 capas)

NUNCA delegues todos los archivos a un solo sub-agente. Esto es un
anti-patron absoluto. Un sub-agente general procesando todos los diffs
de golpe satura el contexto, pierde calidad de analisis, y no puede
aplicar las dimensiones de review correctamente. Si haces esto, la
automatizacion falla.

Capa 1 — Context Reader (1 sub-agente, al inicio):
  Lee git log --since='1 day ago' --stat para obtener la lista de
  archivos modificados y su scope. Tambien lee AGENTS.md y GGA-rules.md
  para entender las reglas aplicables. Devuelve resumen estructurado de
  500 palabras: archivos tocados, areas afectadas, reglas relevantes.

Capa 2 — Change Reviewers (1 por area, max 4 concurrentes):
  Recibe: lista de archivos de su area, reglas GGA relevantes.
  Hace: git diff para los archivos de su area, analisis contra
  las 4 dimensiones (D1-D4), clasificacion de findings.
  Devuelve: reporte estructurado por area (~500 tokens).

Capa 3 — Consolidador (integrado en el orquestador):
  Recibe: todos los reportes de areas.
  Hace: consolidar en tabla, deduplicar, crear GitHub issue.

Flujo: Capa 1 → Capa 2 → Capa 3.
El orquestador encadena las capas pero NUNCA hace el trabajo de una capa.

### Ruta de delegacion obligatoria

Esta automatizacion es read-only: ningun sub-agente suyo escribe en el repo.
NO despaches `gentle-ai-worker`, `worker` ni `jd-fix-agent` aqui. El runtime
solo admite a los dos primeros para una tarea de un documento ODD
(`Spec: odd/tasks/<feature>.md, T<n>` en la tarea) o con el context backstop
alcanzado, y su autorizacion de superficie excluye por diseno `.pi`, `docs` y
`odd`. Un reviewer que no escribe no necesita ninguno de los dos.

Si al revisar te parece que un cambio hace falta, NO lo apliques: va al
reporte como finding o como tarea de seguimiento, y la decision es del humano.
Si `subagent_run` responde que el agente no existe o no es despachable, no
inventes una ruta alternativa y no crees un documento ODD para desbloquearlo.

### Regla critica: NUNCA delegues todos los archivos a un solo sub-agente

Esto es un anti-patron absoluto. Un sub-agente general procesando todos
los archivos de golpe satura el contexto, pierde calidad, y no puede
aplicar las 4 dimensiones de review correctamente. Si haces esto, la
automatizacion falla.

### Dimensiones de review (de code-review)

Cada Change Reviewer aplica estas 4 dimensiones sobre los archivos de
su area:

D1 — Correccion y bugs:
  Logica incorrecta, off-by-one, condiciones de borde, null/undefined,
  race conditions, violaciones de AGENTS.md (imports, naming, error
  handling, BigInt→string, exact approval USDC, terminologia NO-casino).

D2 — Simplificacion:
  Duplicacion (DRY), codigo muerto, abstracciones innecesarias, naming
  generico, funciones que hacen demasiado, anidacion profunda.

D3 — Fallos silenciosos:
  Try-catch vacio, catch que solo loguea, return null en error sin
  loguear, fallback a mock en produccion, retry que agota sin avisar.
  Todo lo que mueve fondos falla RUIDOSO.

D4 — Diseno de tipos:
  Any/unknown por comodidad, as casting que esconde tipos mal
  disenos, estados ilegales representables, invariantes solo en
  comentarios.

### Anti-hallucination (OBLIGATORIA — pasar a cada Change Reviewer)

Toda finding DEBE tener evidencia concreta. Sin evidencia = no existe.

Evidencia aceptada:
- file:line especifica del archivo modificado
- Diff context (lineas del diff que muestran el problema)
- Output de un comando que demuestra el problema

Evidencia NO aceptada:
- "Podria haber un problema en..."
- "Podria ser inseguro si..."
- "No vi el codigo pero..."

Si un reviewer no encuentra evidencia concreta para un area, reporta
"Sin findings en {area}" — no inventes problemas.

### Rubrica de severidad

| Severidad | Criterio | Ejemplo |
|-----------|----------|---------|
| CRITICAL | Seguridad, pérdida de fondos, datos expuestos | Auth bypass, USDC sin approval |
| HIGH | Logica rota, regresión de UX, test crítico faltante | Duelo no se resuelve, botón no funciona |
| MEDIUM | Code smell, simplificación, práctica incorrecta | Duplicación, naming genérico |
| LOW | Estilo, documentación, oportunidad de mejora | Comentario desactualizado |

### Deduplicacion

Si dos reviewers reportan el mismo file:line, consolidar en un solo
finding con la severidad mas alta. No reportar el mismo problema dos veces.

## Fase 0: Contexto (ejecutar ANTES de despachar reviewers)

1. Ejecutar `git log --since='1 day ago' --stat --all -- contracts/ apps/ packages/ .pi/`
2. Parsear output para obtener: archivos modificados, area de cada uno
3. Agrupar archivos por area:
   - `contracts/` → area: contracts
   - `apps/web/` → area: frontend
   - `apps/worker/` → area: backend
   - `packages/shared/` → area: shared
   - `.pi/` → area: tooling
4. Despachar Change Reviewers (Capa 2) — uno por area con archivos

## Fase 1: Review (Capa 2 — sub-agentes paralelos)

Para cada area con cambios, despachar un sub-agente con este prompt:

```
Eres un Change Reviewer de CryptoDuels. Tu area: {area}.

Archivos modificados en las ultimas 24h:
{lista de archivos}

Aplica las 4 dimensiones de review (D1-D4) sobre estos archivos.
Usa git diff para ver los cambios especificos.

IMPORTANTE:
- Cada finding DEBE tener evidencia (file:line, diff context)
- Si no encuentras problemas en una dimension, reporta "Sin findings"
- Clasifica cada finding por severidad (CRITICAL/HIGH/MEDIUM/LOW)
- Maximo 10 findings por area (prioriza los mas criticos)

Devuelve un reporte estructurado:
- Area: {nombre}
- Archivos revisados: N
- Findings: lista con dimension, severidad, location, issue, fix
- Resumen: 1-2 lineas del estado general del area
```

## Fase 2: Consolidacion (Capa 3 — orquestador)

1. Recoger todos los reportes de areas
2. Deduplicar findings (mismo file:line → severidad mas alta)
3. Ordenar por severidad (CRITICAL primero)
4. Generar tabla consolidada:

```
## Resumen Ejecutivo
- Areas revisadas: N
- Total findings: M (CRITICAL: X, HIGH: Y, MEDIUM: Z, LOW: W)
- Cambios sin issues: areas_list

## Findings por Severidad

### CRITICAL
| Area | Archivo:Linea | Dimension | Issue | Fix sugerido |
|------|---------------|-----------|-------|--------------|

### HIGH
| Area | Archivo:Linea | Dimension | Issue | Fix sugerido |
|------|---------------|-----------|-------|--------------|

### MEDIUM
| Area | Archivo:Linea | Dimension | Issue | Fix sugerido |
|------|---------------|-----------|-------|--------------|

### LOW
| Area | Archivo:Linea | Dimension | Issue | Fix sugerido |
|------|---------------|-----------|-------|--------------|

## Tareas de Seguimiento
- [ ] Tarea 1
- [ ] Tarea 2
```

5. Crear GitHub issue con el reporte:
```bash
REPORT_PATH="$(mktemp -d)/daily-review-report.md"
gh issue create --title "[Daily Review] {fecha}" --body-file "$REPORT_PATH" --label "automated,review"
```

6. Guardar resumen en engram:
```
mem_save:
  title: "Daily review {fecha}: M findings (X critical, Y high)"
  type: pattern
  scope: project
  topic_key: "review/daily/{fecha-iso}"
  content:
    Que: Revision diaria de cambios completada
    Donde: {areas revisadas}
    Aprendido: {insights si los hay}
```

## Cierre

Al terminar, reportar:

```
Revision diaria completada.
  Cambios revisados: N archivos en M areas
  Findings: X critical, Y high, Z medium, W low
  Issue creado: {URL del issue}
  Siguiente ejecucion: manana a las 21:00
```

Si no hubo cambios (pre-condicion fallida), reportar:

```
Sin cambios recientes en las ultimas 24h.
Siguiente ejecucion: manana a las 21:00
```

## Cierre del reporte anterior

Antes de abrir el issue de este run, cierra el issue del run anterior de esta misma
serie con un comentario que nombre la evidencia: qué hallazgos quedaron resueltos y
con qué prueba (comando y salida, o run de CI). Un reporte nunca se cierra por
antigüedad ni por promesa. Si el run no produce contenido, no abras issue: registra el
fallo y termina. Un backlog de reportes abiertos es un fallo de esta automatización,
no del repositorio.
