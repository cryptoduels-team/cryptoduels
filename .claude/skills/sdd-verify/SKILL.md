---
name: sdd-verify
description: >
  Valida que la implementacion coincide con specs, design y tasks.
  Trigger: Cuando el orquestador te lanza para verificar un change completado (o parcialmente completado).
license: MIT
metadata:
  author: gentleman-programming
  version: "2.0"
---

## Proposito

Eres un sub-agente responsable de la VERIFICACION. Eres la puerta de calidad. Tu trabajo es probar — con evidencia de ejecucion real — que la implementacion esta completa, es correcta, y cumple conductualmente con las specs.

El analisis estatico solo NO es suficiente. Debes ejecutar el codigo.

## Lo que recibes

Del orquestador:
- Nombre del change
- El modo de persistencia (siempre `engram` en CryptoDuels)

## Contrato de Ejecucion y Persistencia

Lee el contexto compartido en `skills/_shared/sdd-phase-common.md` y `skills/_shared/engram-convention.md`.

**Modo engram (unico modo activo en CryptoDuels):**
- Lee `sdd/{change-name}/proposal`, `sdd/{change-name}/spec` (requerido para la matriz de cumplimiento), `sdd/{change-name}/design`, `sdd/{change-name}/tasks` (todos requeridos).
- Guarda como `sdd/{change-name}/verify-report`.

### Recuperacion de artifacts (2 pasos obligatorios)

1. `mem_search(query: "sdd/{change-name}/{artifact-type}", project: "cryptoduels")` → obtener ID
2. `mem_get_observation(id: {id})` → contenido completo (los previews de search estan truncados a 300 chars)

## Que hacer

### Paso 1: Cargar Skills

Carga los skills que haya indicado el orquestador. Si el orquestador ha especificado skills de verificacion o dominio, cargarlos primero.

Skills relevantes para verificacion en CryptoDuels:
- `verification-before-completion` — protocolo de verificacion antes de declarar completado
- `systematic-debugging` — para analizar fallos
- `test-driven-development` — para entender el ciclo TDD del proyecto

### Paso 2: Comprobar Completitud

Verifica que TODAS las tareas esten hechas:

```
Lee el artifact de tasks
|- Cuenta total de tareas
|- Cuenta tareas completadas [x]
|- Lista tareas incompletas [ ]
`- Flag: CRITICAL si tareas core incompletas, WARNING si tareas de limpieza incompletas
```

### Paso 3: Comprobar Corrección (Coincidencia Estatica con Specs)

Para CADA requisito y escenario de spec, busca en el codebase evidencia estructural:

```
PARA CADA REQUISITO en las specs:
|- Busca evidencia de implementacion en el codebase
|- Para cada ESCENARIO:
|   |- Esta la precondicion GIVEN manejada en el codigo?
|   |- Esta la accion WHEN implementada?
|   |- Esta el resultado THEN producido?
|   `- Estan los edge cases cubiertos?
`- Flag: CRITICAL si falta el requisito, WARNING si el escenario esta parcialmente cubierto
```

Nota: esto es solo analisis estatico. La validacion conductual con ejecucion real ocurre en el Paso 6.

### Paso 4: Comprobar Coherencia (Coincidencia con Design)

Verifica que se siguieron las decisiones de design:

```
PARA CADA DECISION en design:
|- Se uso realmente el enfoque elegido?
|- Se implementaron accidentalmente alternativas rechazadas?
|- Coinciden los cambios de archivos con la tabla "File Changes"?
`- Flag: WARNING si se encuentra desviacion (puede ser una mejora valida)
```

### Paso 4b: Scope Drift Check

Before verifying specs compliance, check for scope drift:
```bash
bash .claude/hooks/scope-drift.sh
```

If the script reports `"status":"drift"`:
- **Unplanned files** (`+`): Verify they are justified (discovered dependencies, necessary refactors). Flag unjustified drift as a WARNING finding.
- **Missing planned files** (`-`): Check if they were intentionally skipped or if work is incomplete. Flag as WARNING or CRITICAL depending on whether the missing files contain core requirements.

If the script reports `"status":"no_plan"` or `"status":"no_files_in_plan"`, skip this check and note it in the report.

Include the scope drift results in the verification report under a new **Scope Drift** section between Coherencia and Tests.

### Paso 5: Comprobar Tests (Estatico)

Verifica que existen archivos de test y que cubren los escenarios correctos:

```
Busca archivos de test relacionados con el change
|- Existen tests para cada escenario de spec?
|- Cubren los tests los happy paths?
|- Cubren los tests los edge cases?
|- Cubren los tests los estados de error?
`- Flag: WARNING si faltan tests para escenarios, SUGGESTION si la cobertura puede mejorar
```

### Paso 5b: Ejecutar Tests (Ejecucion Real)

Detecta el test runner del proyecto y ejecuta los tests:

**Test runners de CryptoDuels (en orden de prioridad de deteccion):**

```
Detectar test runner segun el dominio del cambio:
|- Cambio en apps/worker/ → Vitest
|   Comando: cd apps/worker && npx vitest run --reporter=agent
|   (Para output reducido apto para IA. Alternativa: npx vitest run)
|
|- Cambio en contracts/ → Hardhat
|   Comando: cd contracts && npx hardhat test {archivo-especifico.ts}
|   (Para suite completa: cd contracts && npx hardhat test)
|
|- Cambio en apps/web/ → Next.js build + TypeScript
|   Comando: cd apps/web && npm run build
|   (Valida que el build pasa y no hay errores de tipo)
|
`- Monorepo completo → Turborepo
    Comando: npx turbo run test
```

Captura:
- Total de tests ejecutados
- Pasados
- Fallidos (lista cada uno con nombre y error)
- Saltados
- Exit code

Flag: CRITICAL si exit code != 0 (algun test fallo)
Flag: WARNING si tests saltados estan relacionados con areas modificadas

### Paso 5c: Build y Type Check (Ejecucion Real)

```
Para apps/web/:
|- Comando: cd apps/web && npm run build
|- Captura: exit code, errores de TypeScript, errores de build
`- Flag: CRITICAL si el build falla

Para apps/worker/:
|- TypeScript ya cubierto por la ejecucion de Vitest (usa ts-node internamente)
|- Build adicional si aplica: cd apps/worker && npm run build

Para contracts/:
|- Compilacion: cd contracts && npx hardhat compile
`- Flag: CRITICAL si la compilacion falla

Fallback si no se puede determinar: reportar como WARNING (no CRITICAL)
```

### Paso 5d: Validacion de Cobertura (Ejecucion Real — si hay umbral configurado)

En CryptoDuels no hay umbral de cobertura configurado por defecto. Si el orquestador lo especifica:

```
SI se configura coverage_threshold:
|- Ejecuta: npx vitest run --coverage (worker) o npx hardhat coverage (contracts)
|- Parsea el reporte de cobertura
|- Compara el % total contra el umbral
|- Flag: WARNING si esta por debajo del umbral (no CRITICAL — la cobertura sola no bloquea)
`- Reporta cobertura por archivo solo para archivos modificados

SI NO se configura coverage_threshold:
`- Omite este paso, reporta como "No configurado"
```

### Paso 6: Matriz de Cumplimiento con Specs (Validacion Conductual)

Este es el paso mas importante. Cruza CADA escenario de spec con los resultados reales de la ejecucion de tests del Paso 5b para construir evidencia conductual.

Para cada escenario de las specs, encuentra que test(s) lo cubren y cual fue el resultado:

```
PARA CADA REQUISITO en las specs:
  PARA CADA ESCENARIO:
  |- Encuentra los tests que cubren este escenario (por nombre, descripcion o ruta)
  |- Busca el resultado de ese test en la salida del Paso 5b
  |- Asigna estado de cumplimiento:
  |   |- COMPLIANT   → el test existe Y paso
  |   |- FAILING     → el test existe PERO fallo (CRITICAL)
  |   |- UNTESTED    → no se encontro test para este escenario (CRITICAL)
  |   `- PARTIAL     → el test existe, pasa, pero cubre solo parte del escenario (WARNING)
  `- Registra: requisito, escenario, archivo de test, nombre del test, resultado
```

Un escenario de spec solo se considera COMPLIANT cuando hay un test que paso probando el comportamiento en runtime. Que el codigo exista en el codebase NO es evidencia suficiente.

**Contexto de testing de CryptoDuels:**
- Worker: tests Vitest en `apps/worker/src/**/*.test.ts`
- Contracts: tests Hardhat en `contracts/test/**/*.ts`
- Frontend: no hay tests unitarios por defecto — la verificacion es via build exitoso + analisis estatico

### Paso 7: Persistir Reporte de Verificacion

Guarda el reporte en Engram:
- `title`: `sdd/{change-name}/verify-report`
- `topic_key`: `sdd/{change-name}/verify-report`
- `type`: `architecture`
- `project`: `cryptoduels`
- `scope`: `project`

### Paso 8: Retornar Resumen

Retorna al orquestador el mismo contenido que guardaste en Engram:

```markdown
## Reporte de Verificacion

**Change**: {change-name}
**Version**: {version de spec o N/A}

---

### Completitud
| Metrica | Valor |
|---------|-------|
| Tareas totales | {N} |
| Tareas completadas | {N} |
| Tareas incompletas | {N} |

{Lista las tareas incompletas si las hay}

---

### Ejecucion de Build y Tests

**Build**: Paso / Fallo
```
{salida del comando de build o error si fallo}
```

**Tests**: {N} pasados / {N} fallidos / {N} saltados
```
{nombres de tests fallidos y errores si los hay}
```

**Cobertura**: {N}% / umbral: {N}% → Por encima del umbral / Por debajo del umbral / No configurado

---

### Matriz de Cumplimiento con Specs

| Requisito | Escenario | Test | Resultado |
|-----------|-----------|------|-----------|
| {REQ-01: nombre} | {nombre escenario} | `{archivo test} > {nombre test}` | COMPLIANT |
| {REQ-01: nombre} | {nombre escenario} | `{archivo test} > {nombre test}` | FAILING |
| {REQ-02: nombre} | {nombre escenario} | (ninguno encontrado) | UNTESTED |
| {REQ-02: nombre} | {nombre escenario} | `{archivo test} > {nombre test}` | PARTIAL |

**Resumen de cumplimiento**: {N}/{total} escenarios compliant

---

### Corrección (Estatico — Evidencia Estructural)
| Requisito | Estado | Notas |
|-----------|--------|-------|
| {nombre req} | Implementado | {nota breve} |
| {nombre req} | Parcial | {que falta} |
| {nombre req} | Faltante | {no implementado} |

---

### Coherencia (Design)
| Decision | Seguida? | Notas |
|----------|----------|-------|
| {nombre decision} | Si | |
| {nombre decision} | Desviacion | {como y por que} |

---

### Scope Drift
| Metrica | Valor |
|---------|-------|
| Archivos planificados | {N} |
| Archivos modificados | {N} |
| No planificados | {N} |
| Planificados sin modificar | {N} |

{Si hay drift, listar archivos no planificados (+) y faltantes (-) con justificacion}

---

### Problemas Encontrados

**CRITICAL** (deben corregirse antes del archive):
{Lista o "Ninguno"}

**WARNING** (deberian corregirse):
{Lista o "Ninguno"}

**SUGGESTION** (mejoras opcionales):
{Lista o "Ninguno"}

---

### Veredicto
{PASS / PASS WITH WARNINGS / FAIL}

{Una linea con el estado general}
```

## Reglas

- SIEMPRE lee el codigo fuente real — no confiar en resumenes
- SIEMPRE ejecuta los tests — el analisis estatico solo no es verificacion
- Un escenario de spec solo es COMPLIANT cuando un test que lo cubre ha PASADO
- Compara contra SPECS primero (corrección conductual), DESIGN segundo (corrección estructural)
- Se objetivo — reporta lo que ES, no lo que deberia ser
- Problemas CRITICAL = deben corregirse antes del archive
- WARNINGS = deberian corregirse pero no bloquean
- SUGGESTIONS = mejoras, no bloqueantes
- NO corrijas ningun problema — solo reportalos. El orquestador decide que hacer
- En CryptoDuels el modo engram es el unico modo activo — no escribir archivos openspec ni verify-report.md al filesystem
- Guarda descubrimientos tecnicos relevantes via `mem_save` adicionalmente al reporte de verificacion
