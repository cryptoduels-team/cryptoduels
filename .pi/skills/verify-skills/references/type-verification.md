# Type Verification Algorithms

Referencia para `verify-skills/SKILL.md` Fase B. Algoritmo detallado de verificacion para cada tipo de regla.

## config

```
Regla: "perMessageDeflate: false en WebSocketServer"
→ Si expect contiene ": " (key-value format):
  - Extract key from expect: texto antes del primer ": " (e.g. "perMessageDeflate" de "perMessageDeflate: false")
  - Grep for key in target files
  - Si key no encontrado → NOT_IMPL
  - Si encontrado: comparar el valor en la linea encontrada contra el valor esperado
    - Si valor coincide con expect → OK
    - Si valor contradice expect (valor distinto) → VIOLATION
→ Si expect NO contiene ": " (bare-value format, e.g. "SpeedInsights", "OTEL"):
  - Grep expect (como regex) en target files
  - Si encuentra → OK
  - Si no encuentra → NOT_IMPL
  - (No puede producir VIOLATION — solo verifica presencia)
→ Evidence: mostrar file:line y la linea encontrada
```

## anti-pattern

```
Regla: "NEVER use Socket.IO"
→ Grep expect (como regex) en target
→ Si encuentra coincidencia → VIOLATION
→ Si no encuentra → OK
```

## version

```
Regla: "ws@^8.20.0"
→ Leer package.json del target, extraer version instalada de la libreria
→ Si expect tiene formato "pkg@range" → extraer range (e.g. "^8.20.0" de "ws@^8.20.0")
→ Usar semver.satisfies(installed, range) para comparar
  - Si installed satisface range → OK
  - Si installed NO satisface range (menor o incompatible) → DRIFT
→ Si la libreria no esta en package.json → NOT_IMPL
```

## pattern

```
Regla: "Usar Zod safeParse, nunca .parse()"
→ Grep expect (como regex) en target
→ Si existe → OK
→ Si no existe → NOT_IMPL
```

## convention

```
Regla: "Directorio apps/web/src/games/ debe existir"
→ Glob target
→ Si existe → OK
→ Si no existe → NOT_IMPL
→ Limitacion: solo verifica existencia de paths, no naming conventions ni estructura interna. Para naming, usar pattern o anti-pattern.
```

## llm-eval (evaluacion cualitativa)

Para reglas semanticas que no pueden verificarse con grep:

1. Leer los archivos del `target`
2. Evaluar cualitativamente si el codigo cumple la regla descrita en `expect`
3. Usar el contexto completo de los archivos, no solo lineas sueltas

**Calibracion de certeza** (obligatoria):

| Instancias del patron encontradas | Veredicto |
|-----------------------------------|----------|
| ≥3 instancias que violan la regla | VIOLATION |
| 1-2 instancias ambiguas | UNKNOWN |
| 0 instancias, codigo existe | OK |
| Codigo no existe (dir vacia o sin archivos) | NOT_IMPL |

**Que cuenta como "instancia"**: una funcion, metodo, o bloque de codigo que viola la regla. Si 3+ funciones independientes violan la regla → VIOLATION. Si 1-2 funciones la violan ambiguamente → UNKNOWN. Un solo archivo con 10 violaciones del mismo tipo cuenta como 1 instancia (no 10).

**Regla de UNKNOWN**: UNKNOWN no es error ni warning — es "no puedo determinarlo con confianza". Esto evita falsos positivos.

## opt_in

Reglas marcadas con `opt_in: true` solo aplican cuando el sustrato/feature que codifican ha sido adoptado por el proyecto. Si la feature no existe o no se activa para la superficie auditada, la regla se reporta como `OPT-IN` (no `NOT_IMPL` ni `VIOLATION`). Esto evita falsos positivos en reglas de estilos/estructuras opcionales (brutalist UI, error tracking, etc.) que no son obligatorios para el proyecto base.
