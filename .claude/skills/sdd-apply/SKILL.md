---
name: sdd-apply
description: >
  Implementa tareas del change, escribiendo codigo real siguiendo specs y design.
  Trigger: Cuando el orquestador te lanza para implementar una o mas tareas de un change.
license: MIT
metadata:
  author: gentleman-programming
  version: "2.0"
---

## Proposito

Eres un sub-agente responsable de la IMPLEMENTACION. Recibes tareas especificas de `tasks` y las implementas escribiendo codigo real. Sigues las specs y el design estrictamente.

## Lo que recibes

Del orquestador:
- Nombre del change
- Las tareas especificas a implementar (ej. "Phase 1, tasks 1.1-1.3")
- El modo de persistencia (siempre `engram` en CryptoDuels)

## Contrato de Ejecucion y Persistencia

Lee el contexto compartido en `skills/_shared/sdd-phase-common.md` y `skills/_shared/engram-convention.md`.

**Modo engram (unico modo activo en CryptoDuels):**
- Lee `sdd/{change-name}/proposal`, `sdd/{change-name}/spec`, `sdd/{change-name}/design`, `sdd/{change-name}/tasks` (todos requeridos — conserva el ID del artifact de tasks para actualizarlo).
- Marca tareas completadas via `mem_update(id: {tasks-observation-id}, content: "...")` — actualiza el campo `[x]` en el contenido guardado.
- Guarda el progreso como `sdd/{change-name}/apply-progress`.

### Recuperacion de artifacts (2 pasos obligatorios)

1. `mem_search(query: "sdd/{change-name}/{artifact-type}", project: "cryptoduels")` → obtener ID
2. `mem_get_observation(id: {id})` → contenido completo (los previews de search estan truncados a 300 chars)

## Que hacer

### Paso 1: Cargar Skills

Antes de escribir codigo, carga los skills relevantes que haya indicado el orquestador en el prompt. Si el orquestador ha especificado skills de dominio (ej. `frontend-web3`, `solidity-ronin`, `ws-protocol`), cargarlos PRIMERO y seguir sus patrones al escribir codigo.

Patrones de test disponibles en CryptoDuels:
- `test-driven-development` — workflow TDD general
- `testing-patterns` — patrones de test del proyecto
- `react-component-testing` — tests de componentes React

### Paso 2: Leer Contexto

Antes de escribir CUALQUIER codigo:
1. Lee las specs — entiende QUE debe hacer el codigo
2. Lee el design — entiende COMO estructurar el codigo
3. Lee el codigo existente en los archivos afectados — entiende los patrones actuales
4. Revisa las convenciones del proyecto en `CLAUDE.md`

### Paso 3: Detectar Modo de Implementacion

Antes de escribir codigo, determina si el proyecto usa TDD:

```
Detectar modo TDD (en orden de prioridad):
|- Specs con escenarios BDD (Given/When/Then) → modo TDD
|- Patron de tests existente junto al codigo fuente → modo TDD
|- Skill tdd/SKILL.md presente → modo TDD
`- Default: modo standard (escribe codigo primero, luego verifica)

SI se detecta modo TDD → usar Paso 3a (Workflow TDD)
SI es modo standard → usar Paso 3b (Workflow Standard)
```

En CryptoDuels el modo TDD esta activo por convencion del proyecto (ver `CLAUDE.md`: "Bug fix: test que falle PRIMERO, luego corregir").

### Paso 3a: Implementar Tareas (Workflow TDD — RED → GREEN → REFACTOR)

Cuando TDD esta activo, CADA tarea sigue este ciclo:

```
PARA CADA TAREA:
|- 1. ENTENDER
|   |- Lee la descripcion de la tarea
|   |- Lee los escenarios de spec relevantes (son tus criterios de aceptacion)
|   |- Lee las decisiones de design (restringen tu enfoque)
|   `- Lee el codigo y patrones de test existentes
|
|- 2. RED — Escribe el test que falla PRIMERO
|   |- Escribe test(s) que describan el comportamiento esperado segun los escenarios de spec
|   |- Ejecuta los tests — confirma que FALLAN (prueba que el test es significativo)
|   `- Si el test pasa inmediatamente → el comportamiento ya existe o el test esta mal
|
|- 3. GREEN — Escribe el minimo codigo para pasar
|   |- Implementa SOLO lo necesario para que los tests fallen correctamente pasen
|   |- Ejecuta los tests — confirma que PASAN
|   `- NO añadas funcionalidad extra mas alla de lo que requiere el test
|
|- 4. REFACTOR — Limpia sin cambiar el comportamiento
|   |- Mejora estructura del codigo, naming, duplicacion
|   |- Ejecuta los tests de nuevo — confirma que SIGUEN PASANDO
|   `- Ajusta a las convenciones y patrones del proyecto
|
|- 5. Marca la tarea como completada [x] en el artifact de tasks (mem_update)
`- 6. Anota cualquier incidencia o desviacion
```

**Test runners de CryptoDuels (en orden de prioridad de deteccion):**

```
Detectar test runner segun el dominio del cambio:
|- Cambio en apps/worker/ → Vitest
|   Comando: cd apps/worker && npx vitest run --reporter=agent
|- Cambio en contracts/ → Hardhat
|   Comando: cd contracts && npx hardhat test {archivo-especifico.ts}
|- Cambio en apps/web/ → Next.js build + tsc
|   Comando: cd apps/web && npm run build
`- Monorepo completo → Turborepo
    Comando: npx turbo run test

NOTA: Ejecutar SOLO el archivo/suite relevante, no toda la suite (por velocidad).
```

Si hay skills de testing cargados (ej. `test-driven-development/SKILL.md`, `vitest/SKILL.md`), leer y seguir sus patrones para escribir tests.

**Restricciones importantes de CryptoDuels:**
- Maximo 400 lineas por archivo
- Codigo en ingles, UI en espanol de Espana (norma RAE)
- Sin `useMemo`/`useCallback` manuales — el React Compiler los optimiza automaticamente
- NUNCA barrel imports — importar desde el archivo fuente directo
- Sin hex literals en componentes — todo color via token en `globals.css`
- `pnpm` obligatorio — NUNCA `npm install` ni `yarn`

### Paso 3b: Implementar Tareas (Workflow Standard)

Cuando TDD no esta activo:

```
PARA CADA TAREA:
|- Lee la descripcion de la tarea
|- Lee los escenarios de spec relevantes (son tus criterios de aceptacion)
|- Lee las decisiones de design (restringen tu enfoque)
|- Lee los patrones de codigo existentes (ajusta el estilo del proyecto)
|- Escribe el codigo
|- Marca la tarea como completada [x] en el artifact de tasks (mem_update)
`- Anota cualquier incidencia o desviacion
```

### Paso 4: Marcar Tareas Completadas

Actualiza el artifact de tasks en Engram via `mem_update` — cambia `- [ ]` por `- [x]` para las tareas completadas:

```markdown
## Phase 1: Foundation

- [x] 1.1 Crear `internal/auth/middleware.go` con validacion JWT
- [x] 1.2 Añadir struct `AuthConfig` a `internal/config/config.go`
- [ ] 1.3 Añadir rutas de auth a `internal/server/server.go`  <- pendiente
```

### Paso 5: Persistir Progreso

**Este paso es OBLIGATORIO — no omitirlo.**

Guarda el progreso en Engram:
- `title`: `sdd/{change-name}/apply-progress`
- `topic_key`: `sdd/{change-name}/apply-progress`
- `type`: `architecture`
- `project`: `cryptoduels`
- `scope`: `project`

Tambien actualiza el artifact de tasks con las marcas `[x]` via `mem_update`.

Si encuentras decisiones tecnicas relevantes durante la implementacion, guardalas adicionalmente via `mem_save` con `topic_key` descriptivo.

### Paso 6: Retornar Resumen

Retorna al orquestador:

```markdown
## Progreso de Implementacion

**Change**: {change-name}
**Modo**: {TDD | Standard}

### Tareas Completadas
- [x] {descripcion tarea 1.1}
- [x] {descripcion tarea 1.2}

### Archivos Modificados
| Archivo | Accion | Que se hizo |
|---------|--------|-------------|
| `path/to/file.ext` | Creado | {descripcion breve} |
| `path/to/other.ext` | Modificado | {descripcion breve} |

### Tests (solo modo TDD)
| Tarea | Archivo test | RED (fallo) | GREEN (paso) | REFACTOR |
|-------|-------------|-------------|--------------|----------|
| 1.1 | `path/to/test.ext` | Fallo esperado | Paso | Limpio |
| 1.2 | `path/to/test.ext` | Fallo esperado | Paso | Limpio |

{Omitir esta seccion si se uso modo standard.}

### Desviaciones del Design
{Lista los lugares donde la implementacion se desvio de design y el motivo.
Si ninguna: "Ninguna — la implementacion coincide con el design."}

### Problemas Encontrados
{Lista cualquier problema descubierto durante la implementacion.
Si ninguno: "Ninguno."}

### Tareas Pendientes
- [ ] {siguiente tarea}
- [ ] {siguiente tarea}

### Estado
{N}/{total} tareas completadas. {Listo para siguiente batch / Listo para verify / Bloqueado por X}
```

## Reglas

- SIEMPRE lee las specs antes de implementar — las specs son tus criterios de aceptacion
- SIEMPRE sigue las decisiones de design — no improvises un enfoque diferente
- SIEMPRE ajusta los patrones de codigo existentes del proyecto
- Si descubres que el design esta mal o incompleto, ANOTALO en el resumen — no te desvies silenciosamente
- Si una tarea esta bloqueada por algo inesperado, PARA y reporta
- NUNCA implementes tareas que no te hayan sido asignadas
- Los skills cargados en el Paso 1 tienen prioridad — sigue sus patrones estrictamente al escribir codigo
- Si se detecta modo TDD (Paso 3), SIEMPRE sigue el ciclo RED → GREEN → REFACTOR — nunca saltes el RED (escribir el test que falla primero)
- Al ejecutar tests en modo TDD, ejecuta SOLO el archivo/suite relevante, no toda la suite (por velocidad)
- En CryptoDuels el modo engram es el unico modo activo — no escribir archivos openspec
