# Runbook — Autoscale de Runners de CI (GitHub Actions)

## ¿Qué es un runner de GitHub Actions?

Un runner es un agente que ejecuta los jobs de un workflow de GitHub Actions.
GitHub ofrece runners alojados (`ubuntu-latest`, `windows-latest`, `macos-latest`)
pero **este repositorio no tiene acceso a ellos**: el plan de la cuenta no incluye
hosted runners de GitHub, y cada ejecución contra un runner alojado se queda sin
pasos (runner vacío, cero jobs).

Por eso se usan **runners auto-alojados** (self-hosted): procesos que corren en
máquinas físicas propiedad del equipo y que se registran contra el repositorio.

## Runners configurados

| Nombre del host | Directorio | Labels |
|---|---|---|
| `CHRISTIAN-W11` | `C:\actions-runner` | `self-hosted, Windows, X64, windows-local` |
| `CHRISTIAN-W11-2` | `Y:\actions-runner-2` | `self-hosted, Windows, X64, windows-local` |

Cada directorio contiene:

- `run.cmd` — launcher del runner.
- `_diag/` — logs detallados del runner (incluye `Runner.Listener` y `Runner.Worker`).
- `_work/` — directorio de trabajo temporal donde se clona el repo y ejecuta cada job.

Los logs de `Runner.Listener` están en `<dir>/_diag/Runner.<fecha>.log`.

## Modelo de ejecución bajo demanda

### Controlador

El script `scripts/runner-autoscale.ps1` ejecuta cada 5 minutos (vía Task Scheduler):

1. Consulta la API de GitHub (`gh api …actions/runs?status=queued`) para ver si hay trabajos pendientes.
2. Si hay trabajo: inicia cualquier runner configurado que no esté corriendo.
3. Si no hay trabajo: lee el estado `busy` de cada runner en la API de GitHub Actions y decide detenerlos solo si ningún runner está ocupado y han pasado los minutos de umbral (`-IdleMinutes`, 10 min por defecto).
4. Registra decisiones en `$env:LOCALAPPDATA\ci-runner-autoscale\autoscale.log` (rotación a 1 MB).

### Intervalo y latencia

- **Sondeo cada 5 minutos**: un workflow encola → puede tardar hasta ~5 min en arrancar el runner.
- **Parámetro `-IdleMinutes`**: por defecto 10 min de inactividad antes de apagar.

### Ejecución manual

Para forzar CI ahora (ej. tras un push urgente):

```powershell
# Ver runners registrados
gh api "repos/cryptoduels-team/cryptoduels/actions/runners" | ConvertFrom-Json | Format-Table name, status

# Ejecutar el controlador en modo dry-run (simulación: no muta state.json ni ejecuta start/stop)
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/runner-autoscale.ps1 -DryRun

# Ejecutar el controlador en modo producción (start/stop real)
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/runner-autoscale.ps1
```

Si se necesita el workflow en sí (ej. `bdd-mutation`), puede dispararse manualmente desde la pestaña **Actions → bdd-mutation → Run workflow**.

### Comportamiento de seguridad del autoscale

- **Decisión `busy` basada en la API**: el controlador lee el array `.runners[]` de la API de GitHub Actions y establece `busy` si **cualquier** runner registrado tiene `busy: true`. Si la API falla o devuelve cero runners, se trata como ocupado (fail-safe: nunca se apaga en estado desconocido).
- **Apagado real**: cuando la API indica que ningún runner está ocupado y se cumple el umbral de inactividad, el script detiene efectivamente los listeners (`Stop-Process`), conservando la atribución por PID de cada directorio (`Get-RunnerPids`).
- **`-DryRun` es puramente simulado**: no escribe `state.json`, no inicia ni detiene procesos. Solo registra la decisión con el prefijo `[DRY-RUN]`.
- **Procesos no atribuibles nunca se matan**: si `Get-RunnerPids` no puede atribuir un PID al directorio de un runner mediante `CommandLine` o `ExecutablePath`, registra un `WARN` y omite ese runner. Nunca se detiene un proceso que no pueda asociarse inequívocamente a un directorio configurado.
- **Correspondencia del nombre del proceso (`Runner.Listener.exe`)**: `Get-RunnerPids` usa la consulta WQL `Name LIKE 'Runner.Listener%'` para hacer match tanto con `Runner.Listener` como con `Runner.Listener.exe`. En Windows el `ImageName` siempre incluye la extensión `.exe`; una búsqueda exacta (`Name = 'Runner.Listener'`) no encuentra ningún proceso. Se combinan `CommandLine` y `ExecutablePath` contra el directorio configurado para atribuir PIDs sin riesgo de matar otro proceso.
- **Ventana de frescura de la cola (`-QueueFreshnessHours`)**: por defecto 6 horas. Solo se cuentan las runs encoladas cuyo `created_at` cae dentro de esa ventana. Las runs más antiguas se registran como `STALE` y se ignoran para la decisión de inicio. **Esto evita que una run zombie (ej. un `pull_request` encolado hace 11 días) mantenga los runners encendidos para siempre** — el controlador ve la cola limpia y decide apagar. El parámetro `-QueueFreshnessHours` permite ajustar la ventana.

## Postura de seguridad

| Aspecto | Detalle |
|---|---|
| **Repo privado** | El runner solo puede ver `cryptoduels-team/cryptoduels`. |
| **Sin secretos almacenados** | El controlador usa `gh` (ya autenticado en la máquina). No guarda tokens ni claves. |
| **Ejecución de código** | El runner clona y ejecuta código del repo en esta máquina. Un workflow malicioso tendría acceso al filesystem local. |
| **Fase 2 (JIT/ephemeral)** | Se puede migrar a runners efímeros de GitHub que se crean y destruyen por job (más seguro, pero requiere hosted runners). |

## Costos medidos

| Estado | Memoria residente | CPU |
|---|---|---|
| `Runner.Listener` idle | ~73 MB cada uno | ~0.17% de un core |
| Job `node` en ejecución | ~281 MB | variable |
| Job `chrome` (Playwright) | ~124–177 MB | variable |

Un runner ocioso cuesta menos del 0.2% de un core y ~73 MB de RAM — insignificante para un PC, pero acumulable si hay muchos runners.

## Deshabilitar todo

### Detener la tarea programada

```powershell
# Listar tareas de autoscale
Get-ScheduledTask | Where-Object { $_.TaskName -like '*autoscale*' }

# Detener y deshabilitar
Unregister-ScheduledTask -TaskName 'ci-runner-autoscale' -Confirm:$false
```

### Quitar los runners

En cada directorio:

```cmd
cd C:\actions-runner  :: o Y:\actions-runner-2
run.cmd shutdown
```

Y eliminar las carpetas `C:\actions-runner` y `Y:\actions-runner-2`.

### Restaurar comportamiento anterior

Si se necesita volver a tener los runners siempre encendidos:

- Asegurarse de que los archivos `.cmd` en la carpeta **Inicio** del Menú Inicio de Windows sigan ejecutando `run.cmd` (el mecanismo original).
- Desinstalar o pausar el Task Scheduler de autoscale.

## Archivo de Inicio del Menú

Los runners también se lanzaban desde `.cmd` en el Startup del Menú Inicio:

```
%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\
```

Esto hacía que los runners se iniciaran al login. Con el nuevo modelo de autoscale,
**esos archivos deben eliminarse** para evitar que los runners arranquen de forma
permanente y contradigan la política de apagado.

## bdd-mutation.yml

El workflow `bdd-mutation.yml` ahora ejecuta contra `[self-hosted, windows-local]`
en lugar de `ubuntu-latest`. Esto es necesario porque los runners alojados de
GitHub no están disponibles en esta cuenta. El workflow sigue siendo on-demand
(`workflow_dispatch`) y semanal (`cron`), no un gate por cada PR.