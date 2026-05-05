# AUTO-FIX Policy — Dry-Run + ASK Checkpoint

Política para fixes automáticos durante el review. Sustituye al modelo "AUTO-FIX silencioso" original, que aplicaba cambios sin que el usuario los viera hasta el resumen final.

## Principios

1. **Ningún cambio se commitea sin diff visible.**
2. **AUTO-FIX no es un permiso para ejecutar — es un permiso para PROPONER.**
3. **ASK items se presentan SÍNCRONAMENTE entre rondas, no acumulados al final.**
4. **El usuario puede vetar cualquier AUTO-FIX en lote o granularmente.**

## Clasificación

| Categoría | Default | Comportamiento |
|-----------|---------|----------------|
| **AUTO-FIX-SAFE** | Sin pregunta, diff mostrado en resumen de ronda | Cambios mecánicos verificables (rename import, eliminar variable no usada, reemplazar `h-screen` → `min-h-[100dvh]`) |
| **AUTO-FIX-REVIEW** | Diff mostrado al usuario antes de commit | Cambios mecánicos pero con riesgo semántico (extraer magic number, simplificación de condicional) |
| **ASK** | Bloquea hasta respuesta del usuario | Decisiones de arquitectura, cambios > 20 líneas, cambios a API pública, lógica de negocio |

### AUTO-FIX-SAFE (lista cerrada)

Sólo estos casos se aplican sin checkpoint:

- Imports no usados (verificable por compilador)
- Variables no usadas (verificable por linter)
- `console.log` residual (greppable exacto)
- Imports relativos malformados (path resolution objetivo)
- Reemplazos 1:1 con regla del proyecto:
  - `h-screen` → `min-h-[100dvh]`
  - Lucide → Phosphor (icon-by-icon)
  - Sonner refs → Sileo
  - Barrel imports → import directo
- Trailing whitespace, EOL inconsistente
- Comentarios duplicados o vacíos

**Cualquier otra cosa NO es AUTO-FIX-SAFE**, incluso si parece trivial.

### AUTO-FIX-REVIEW (requiere checkpoint con diff)

- Magic numbers → constantes nombradas (la constante puede romper semántica intencional)
- Simplificación de condicionales (puede cambiar evaluación lazy)
- Extraer función para DRY (puede afectar perfil de inlining)
- Reordenar imports por convención (puede romper side-effects de import order)
- Nombres de variables (puede tener significado en logs externos)

### ASK (siempre bloquea)

- Cambios de arquitectura
- Diff > 20 líneas en un solo archivo
- Cambios a API pública (export, función exportada, tipo exportado)
- Eliminación de funcionalidad
- Cambios a lógica de negocio
- Cambios a state machines (completeness de enums)
- Findings de seguridad: auth, XSS, reentrancy, fund loss
- Race conditions, concurrencia
- Cualquier finding con confidence < 0.7 del agente

## Checkpoint protocol

Al final de cada ronda (antes del commit):

```
+====================================================================+
|                       FIX-FIRST CHECKPOINT R{N}                     |
+====================================================================+
| Hallazgos clasificados:                                             |
|   AUTO-FIX-SAFE:    {N} aplicados (ver resumen abajo)               |
|   AUTO-FIX-REVIEW:  {N} pendientes — requieren tu OK                |
|   ASK:              {N} pendientes — requieren tu decisión          |
+--------------------------------------------------------------------+
| Diff resumen AUTO-FIX-SAFE:                                         |
|   archivo1.ts:    -3 +5 (unused imports + console.log)             |
|   archivo2.tsx:   -1 +1 (h-screen → min-h-[100dvh])                |
+--------------------------------------------------------------------+
| AUTO-FIX-REVIEW pendientes:                                         |
|   1. {finding} en {archivo}:{linea}                                 |
|      Diff propuesto: ... (mostrar diff completo)                    |
|      ¿Aplicar? (y/n/skip)                                          |
+--------------------------------------------------------------------+
| ASK pendientes:                                                     |
|   1. {finding} en {archivo}:{linea} — confidence {N}%               |
|      Contexto: {1-2 líneas}                                        |
|      Opciones: a) {opción 1}  b) {opción 2}  c) skip                |
+====================================================================+
```

El usuario responde antes de que la ronda commitee. Esto resuelve la contradicción entre "Fix-First silencioso" y "production-ready visible".

## Excepciones

### `--auto-approve-safe`

Flag que permite saltar el checkpoint para AUTO-FIX-SAFE únicamente. AUTO-FIX-REVIEW y ASK siguen bloqueando. Útil para CI/CD donde no hay humano para confirmar pero se quiere progreso en cambios mecánicos.

### `--no-auto-fix`

Flag que desactiva todos los fixes automáticos. Todos los findings se reportan como ASK. Útil cuando el usuario quiere control total sobre cada cambio.

## Reglas duras

1. **El diff propuesto debe ser exacto** — no un resumen. El usuario ve los caracteres que se van a aplicar.
2. **Nunca acumular ASK items** entre rondas. R1 termina con ASK respondidas; R2 empieza limpia.
3. **Si el usuario veta un AUTO-FIX, se documenta** en Engram con `topic_key: review/{branch}/{SHA}/vetos`.
4. **Si confidence < 0.7**, el finding sube de categoría automáticamente (REVIEW → ASK, SAFE → REVIEW).
5. **Findings de seguridad NUNCA son AUTO-FIX**, incluso si la corrección es trivial. Toda decisión de seguridad pasa por humano.

## Anti-patrones

| Anti-patrón | Por qué está mal |
|-------------|------------------|
| Aplicar magic-number-extraction sin diff preview | El número puede tener significado contextual no obvio |
| Acumular ASK hasta el resumen final | El usuario no tiene oportunidad de redirigir el review |
| Asumir confidence alta sin verificar el agente la reportó | confidence implícito del 100% es mentira estadística |
| `--auto-approve-safe` en código de seguridad (`contracts/`, `auth/`, `wallet/`) | El blast radius de un fix incorrecto es enorme |
| Aplicar AUTO-FIX-REVIEW silencioso porque "se ve obvio" | La política existe precisamente para los casos obvios — son donde más errores se cometen |
