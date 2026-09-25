# Runbook — Ciclo de vida de los runners de CI (sesión, no sondeo)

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

## Modelo de ejecución por sesión (sin sondeo)

### Punto de entrada

El script `scripts/ci-run.ps1` es el único punto de entrada. Reemplaza al antiguo
`scripts/runner-autoscale.ps1`.

**Subcomandos disponibles:**

| Subcomando | Uso |
|---|---|
| `start` | Arranca todos los runners configurados que no estén corriendo (ventana oculta). |
| `stop` | Detiene los listeners y workers atribuidos a los directorios configurados. |
| `watch` | Espera a que la cola y los runs en curso se vacíen, luego para (límite de 60 min por defecto). |
| `run -- <cmd>` | `start` → ejecuta `<cmd>` → `watch` → `stop`. Flujo normal. |

**Flujo normal (CI lanzado desde esta máquina):**

```powershell
# Ejemplo: lanzar un workflow, esperar a que termine, y apagar los runners.
ci-run.ps1 run -- gh workflow run ci.yml -f ref=main
```

**Flujo manual (CI lanzado desde otro sitio):**

```powershell
# Cuando CI se lanza desde la web (merge, cron, Dependabot), no hay evento local.
# El usuario inicia la sesión manualmente cuando le conviene.
ci-run.ps1 start          # Arranca los runners sin ventana
# ... espera a que los jobs terminen ...
ci-run.ps1 stop           # O simplemente cierra la consola
```

### ¿Por qué no hay un timer?

El modelo anterior usaba una tarea programada cada cinco minutos (`runner-autoscale.ps1`).
Se eliminó por dos razones:

1. **Parpadeo en pantalla**: el Programador de tareas lanza una aplicación de
   consola, así que aparecía una ventana cada cinco minutos. Inaceptable.
2. **Sondeo donde hay un evento**: cuando el CI se lanza desde esta máquina,
   **sabemos cuándo empieza**. No hace falta preguntar cada cinco minutos si hay
   trabajo; el `watch` de `ci-run.ps1` consulta la API hasta que la cola y los
   runs en curso se vacíen.

El ciclo de vida del runner es la sesión de quien lanzó CI, no un proceso
residente permanente.

### Atribución estricta de procesos

`ci-run.ps1` usa `Get-CimInstance Win32_Process -Filter "Name LIKE 'Runner.Listener%'"`
para encontrar los listeners. El nombre de imagen en Windows incluye la extensión
`.exe`, por lo que un filtro sin `%` no encuentra nada. Se combinan
`CommandLine` y `ExecutablePath` contra el directorio configurado para atribuir
PIDs. **Si no puede atribuir procesos a un directorio, registra un `WARN` y no
mata nada.**

### Runs zombies

Una run encolada hace 11 días (id 34749130176) quedó en `status=queued` y no se
puede cancelar. El `watch` la ignera si es anterior a la ventana de `-FreshnessHours`
(default 24 horas). Se loguea como `STALE` y no bloquea la parada.

## Límite conocido y honesto

Si el CI se lanza **sin** pasar por esta máquina (merge en la web, cron,
Dependabot), no hay evento local: los runs esperan en cola hasta que alguien
ejecute `ci-run.ps1 start`. Es el precio de no tener un proceso residente, y es
una decisión consciente.

La raíz real del problema es que la cuenta no tiene runners de GitHub alojados.
Con hosted runners o con una máquina siempre encendida, este problema desaparece.

## Postura de seguridad

| Aspecto | Detalle |
|---|---|
| **Repo privado** | El runner solo puede ver `cryptoduels-team/cryptoduels`. |
| **Sin secretos almacenados** | El script usa `gh` (ya autenticado en la máquina). No guarda tokens ni claves. |
| **Ejecución de código** | El runner clona y ejecuta código del repo en esta máquina. Un workflow malicioso tendría acceso al filesystem local. |
| **Fase 2 (JIT/ephemeral)** | Se puede migrar a runners efímeros de GitHub que se crean y destruyen por job (más seguro, pero requiere hosted runners). |

## Costos medidos

| Estado | Memoria residente | CPU |
|---|---|---|
| `Runner.Listener` idle | ~73 MB cada uno | ~0.17% de un core |
| Job `node` en ejecución | ~281 MB | variable |
| Job `chrome` (Playwright) | ~124–177 MB | variable |

Un runner ocioso cuesta menos del 0.2% de un core y ~73 MB de RAM — insignificante
para un PC, pero acumulable si hay muchos runners.

## Comandos útiles

### Ver en seco (dry-run)

```powershell
# Simulación: no muta nada, no inicia ni detiene procesos.
ci-run.ps1 start -DryRun
ci-run.ps1 stop -DryRun
ci-run.ps1 watch -DryRun -FreshnessHours 24
# Watch con límite de tiempo:
ci-run.ps1 watch -DryRun -MaxWatchMinutes 30
```

### Ver procesos corriendo

```powershell
Get-CimInstance Win32_Process -Filter "Name LIKE 'Runner.Listener%"
Get-CimInstance Win32_Process -Filter "Name LIKE 'Runner.Worker%"
```

### Forzar parada de todos los runners

```
ci-run.ps1 stop
ci-run.ps1 stop -CleanWork  # también borra _work*
```

### Límite de watch

El modo watch tiene un límite de 60 minutos por defecto (`-MaxWatchMinutes`). Cuando se excede, el script loguea que ha abandonado y para los runners para no esperar indefinidamente. Se puede ajustar:

```
ci-run.ps1 watch -MaxWatchMinutes 120
```

