# Runbook: detección de motores — modo calibración (shadow)

> **Clase: R (recetario)**

Severidad: SEV3 (operacional) — la calibración de thresholds es un paso
**obligatorio** antes de que la detección pueda afectar a jugadores reales.

Audiencia: ingeniería del backend, QA y el director de producto que decide
cuándo salir del modo calibración.

## ¿Qué es el modo calibración (shadow)?

Es un modo de seguridad donde la detección de motores funciona de forma
completa (Stockfish se ejecuta, los resultados se procesan, los verdictos
se generan) pero **nunca se actualiza el score anti-cheat de ningún jugador**.
Los resultados se recogen como un **señal medible** (métrica + log estructurado)
sin ninguna consecuencia para el jugador.

### ¿Por qué existe?

La director decidió: recopilar señales durante 2-3 semanas con datos reales
de producción, calibrar los thresholds con esos datos, y **solo después**
habilitar el scoring. Antes de eso:

- Los thresholds (`ENGINE_STD_CPL_THRESHOLD`, `ENGINE_CV_THRESHOLD`) están
  marcados como **calibration-pending** — ningún valor ha sido validado con
  datos reales de jugadores.
- Un scoring sobre thresholds no calibrados podría penalizar jugadores con
  datos que nadie ha medido.
- El modo calibración es el **default seguro** (`true`): activar la detección
  por sí sola nunca afecta un jugador.

### Garantía de código

La guarantee "calibration mode never writes a player score" se aplica en
`apps/worker/src/chess/engine-detection-wiring.ts`:

- Cuando `config.engineCalibrationMode === true`, la función `onResult`
  llama a `recordCalibrationSignal()` (métrica + log) y **retorna sin
  tocar ningún store**. `updateAntiCheatScore` y `store.update` **nunca
  se llaman**.
- Solo cuando `engineCalibrationMode === false` se llama a
  `applyAntiCheatSignal()` que escribe el delta +3.

## Variables de entorno

| Variable | Default | Significado |
|----------|---------|-------------|
| `ENGINE_DETECTION_ENABLED` | `false` | Enciende la detección. **Solo enciende detección, no scoring.** |
| `ENGINE_CALIBRATION_MODE` | `true` | Shadow mode: las señales se recogen pero no se scorean. |
| `ENGINE_STD_CPL_THRESHOLD` | `80` | Threshold stdCPL — calibration-pending. |
| `ENGINE_CV_THRESHOLD` | `60` | Threshold cv — calibration-pending. |

### Semántica del flag

- `ENGINE_DETECTION_ENABLED=false` → Stockfish no se ejecuta en absoluto.
- `ENGINE_DETECTION_ENABLED=true` + `ENGINE_CALIBRATION_MODE=true` → Stockfish
  se ejecuta, se analizan los juegos, las señales se recogen en la métrica
  `cryptoduels_engine_calibration_signals_total` y en los logs. **Nada se
  escribe al store de score.**
- `ENGINE_DETECTION_ENABLED=true` + `ENGINE_CALIBRATION_MODE=false` → Stockfish
  se ejecuta y el delta +3 se aplica por cada lado sospechoso (comportamiento
  normal de scoring).

## Estado actual: thresholds calibration-pending

Los thresholds `stdCpl=80` y `cv=60` son **tentativos**. Ningún humano ha
elegido valores finales basados en datos reales de jugadores humanos.

- **Nunca** cambiar `ENGINE_CALIBRATION_MODE=false` sin antes haber definido
  los thresholds con datos reales.
- **Nunca** activar scoring sobre un threshold no calibrado.

## Qué datos se recogen durante la ventana de observación (2-3 semanas)

### Métrica: `cryptoduels_engine_calibration_signals_total`

Labels bounded (nunca revelan identidad):

| Label | Valores | Ejemplo |
|-------|---------|---------|
| `side` | `white` / `black` | `side="white"` |
| `reasons` | Códigos de razón separados por coma (bounded) | `reasons="stdCpl_low,cv_low"` |

Esto no incluye: `duelId`, `wallet`, `move data`, ni ningún campo que
identifique al jugador.

### Log estructurado: `engine:calibration_signal_collected`

```json
{
  "action": "engine_calibration_signal_collected",
  "duelId": "42",
  "side": "white",
  "reasonCodes": ["stdCpl_low"],
  "note": "Shadow mode — no score written. Thresholds are calibration-pending."
}
```

### Log de arranque: `engine:detection_startup_audit`

Cada vez que el worker inicia, una línea dice exactamente qué estado tiene:

```json
{
  "action": "engine_detection_startup_audit",
  "detectionEnabled": true,
  "calibrationMode": "ON (shadow)",
  "stdCplThreshold": 80,
  "cvThreshold": 60,
  "thresholdsCalibrationPending": true
}
```

Esto permite al operador verificar en logs que el deployment puede (o no)
afectar a jugadores, sin leer código.

## Cómo leer la señal

### Dashboard

Consultar la métrica `cryptoduels_engine_calibration_signals_total` por
`side` y `reasons`. La distribución de `reasons` revelará qué patrones
dominan:

- `stdCpl_low` → jugadas consistentes con motor (bajo error por move).
- `cv_low` → variabilidad muy baja en el evaluación de posición.

### Thresholds actuales

Los thresholds en uso son `stdCpl=80`, `cv=60`. Durante la calibración:

1. Recopilar la distribución de stdCPL y cv de los juegos reales.
2. Identificar percentiles (p95, p99) para jugadores humanos.
3. Separar la distribución de los sospechosos actuales de la de humanos.
4. Elegir thresholds que no falsamente acusen a >1% de humanos.

### Pregunta clave

> ¿Qué fracción de humanos tiene stdCPL < 80 y cv < 60?
>
> Si la fracción es significativa (>1-2%), los thresholds son demasiado
> agresivos y deben relajarse antes de salir del shadow mode.

## Procedimiento para salir del modo calibración

### Paso 1 — Analizar la señal recopilada

1. Ejecutar queries sobre `cryptoduels_engine_calibration_signals_total`
   para las 2-3 semanas de datos.
2. Calcular la distribución de stdCPL y cv de los juegos sospechosos.
3. Comparar con el percentile de jugadores humanos.
4. **Elegir thresholds finales basados en datos reales.**

### Paso 2 — Elegir thresholds (decisión humana)

**Esto es una decisión de producto, no automática.** El director (o
equipo de seguridad) define los thresholds finales basándose en:

- El percentile de stdCPL/cv de los humanos (p99 o lo que decidan).
- La tasa de falsos positivos tolerable.
- El balance entre detectar cheats y no penalizar humanos.

Los thresholds elegidos se registran como ADR y se actualizan en:

- `apps/worker/src/config/env-schema.ts`
- `docs/runbooks/stockfish-provisioning.md` (sección calibration)

### Paso 3 — Desplegar con calibration OFF

```bash
# En Railway / Heroku / donde corresponda:
ENGINE_DETECTION_ENABLED=true
ENGINE_CALIBRATION_MODE=false
ENGINE_STD_CPL_THRESHOLD=<valor-elegido>
ENGINE_CV_THRESHOLD=<valor-elegido>
```

**Verificación post-deploy:**

1. Revisar logs de arranque → debe decir `calibrationMode: "OFF"`.
2. Ejecutar un juego de prueba en chess y verificar que `engine:suspect_signal_applied`
   aparece en logs (significa que el scoring se está ejecutando).
3. Confirmar que la métrica `cryptoduels_engine_calibration_signals_total`
   **no** tiene nuevas entradas (ya no estamos en shadow mode).

### Paso 4 — Monitoreo post-callback

Las primeras 48 horas post-deploy son críticas:

1. Monitorear `engine:suspect_signal_applied` — ver cuántos jugadores
   acumulan scores.
2. Verificar que ninguno excede `FLAG_THRESHOLD=10` inmediatamente
   (un flag apresurado sugiere thresholds demasiado agresivos).
3. Si se detectan falsos positivos: volver al shadow mode (Paso rollback).

## Rollback: volver al modo calibración

Si se detectan falsos positivos, scores incorrectos, o cualquier problema:

```bash
ENGINE_CALIBRATION_MODE=true
```

O simplemente eliminar `ENGINE_CALIBRATION_MODE` del env — el default
es `true`, así que volverá al shadow mode automáticamente.

**Verificación post-rollback:**

1. Logs de arranque: `calibrationMode: "ON (shadow)"`.
2. La métrica `cryptoduels_engine_calibration_signals_total` vuelve a
   incrementarse.
3. **Cero writes** al anti-cheat store desde `onResult`.

## Checklist pre-mainnet

- [ ] Detección de motores OFF (`ENGINE_DETECTION_ENABLED=false`)
- [ ] Shadow mode default `true` en `ENGINE_CALIBRATION_MODE`
- [ ] Thresholds marcados como "calibration-pending" en env-schema
- [ ] Log de arranque anuncia el estado de calibración
- [ ] `checkAntiCheatThreshold` no se invoca desde `onResult` cuando calibration mode está ON

## Referencias

- Código de calibración: `apps/worker/src/chess/engine-detection-wiring.ts`
- Score anti-cheat: `apps/worker/src/chess/anti-cheat-multigame.ts`
- Umbral de flag: `FLAG_THRESHOLD=10`, `RESTRICT_THRESHOLD=20` en `anti-cheat-multigame.ts`
- Stockfish provisioning: `runbooks/stockfish-provisioning.md`
- Startup audit: `engine:detection_startup_audit` log line in engine-detection-wiring.ts

- Última prueba: — (sin prueba registrada; tabletop de la salida de shadow mode
  pendiente — la ejecución real cuenta como prueba).