# Ciclo de vida del runner atado a la sesión de CI (sin sondeo)

## Por qué se cambia el diseño anterior

La primera versión usaba una tarea programada cada 5 minutos que lanzaba
`powershell.exe`. Dos problemas reales:

1. **Parpadeo en pantalla**: el Programador de tareas lanza una aplicación de
   consola, así que aparece una ventana cada cinco minutos. Inaceptable como
   experiencia y síntoma de un diseño equivocado.
2. **Sondeo donde hay un evento**: cuando el CI se lanza, hay un hecho
   observable; no hace falta preguntar cada cinco minutos. GitHub no puede
   encender esta máquina, pero **nosotros sí sabemos cuándo lanzamos CI**.

## Diseño nuevo

El runner vive lo que dura el CI, y lo decide quien lanza el CI:

1. **`scripts/ci-run.ps1`** (único punto de entrada, sustituye a
   `runner-autoscale.ps1`):
   - `start` / `stop`: arranca o para ambos runners, en segundo plano y sin
     ventana, con atribución estricta de procesos (nunca mata un proceso que no
     pueda asignar a un directorio de runner).
   - `run -- <comando>`: arranca los runners, ejecuta el comando que lanza el CI
     (`gh workflow run`, `gh pr create`, `git push`), espera a los runs que
     aparezcan y los para al terminar. Este es el flujo normal.
   - `watch`: espera a que la cola y los runs en curso del repo se vacíen y
     entonces para. Sirve cuando el CI se lanzó desde otro sitio.
   - `-FreshnessHours` (24) para no quedarse esperando por un run zombi en cola.
   - `-PollIntervalSeconds` (20) controla la frecuencia de consulta en `watch`.
   - `-DryRun` reporta sin cambiar nada (ni estado ni logs).
2. **`scripts/runner-autoscale.ps1`**: eliminado (ya no se versiona).
3. **Hooks y tarea programada**: no se tocan en este PR (propiedad del usuario).

## Límite conocido y honesto

Si el CI se lanza **sin** pasar por esta máquina (merge en la web, cron,
Dependabot), no hay evento local: los runs esperan en cola hasta el siguiente
`ci-run.ps1 start` o hasta que yo abra sesión de CI. Es el precio de no tener
un proceso residente, y es el precio que se elige conscientemente.

La raíz real del problema es que la cuenta no tiene runners de GitHub; con ellos
(o con una máquina siempre encendida) esto desaparece.

## Alcance adicional de esta tanda

- **Gate de tipos**: sacar `contracts` de `type-check.yml` (no puede pasar en
  checkout limpio: `generated/artifacts` está gitignored y `hardhat compile`
  falla con HHE905) y mover su `tsc` a `contracts-tests.yml`, después del paso
  que ya compila.
- **Advisory**: quitar el `continue-on-error` de `slither.yml` que hacía inerte
  el `if-no-files-found: error`.
- **Advisory**: la carrera de parada se reduce por diseño (el `watch` consulta
  cola y runs en curso antes de parar), y la ventana de frescura pasa a 24 h.

## Criterio de cierre

`ci-run.ps1 start` levanta los runners sin ventana; `ci-run.ps1 watch` los para
cuando el CI termina; la tarea programada ya no existe; y el `tsc` de contratos
vive en el job que compila.

## Mejoras de higiene CI (chore/ci-hygiene)

Mejoras posteriores añadidas fuera de esta tarea original:

1. **Eliminación de `cache: pnpm` en `actions/setup-node`**: En todos los
   workflows de CI se eliminó `cache: 'pnpm'` porque el runner local ya tiene
   la tienda de pnpm en disco; archivarla añadía coste al post-setup-node que
   superaba el límite de 10 minutos del trabajo Hooks Guard.
2. **Verificación honesta de pnpm**: El paso `Verify pnpm` ahora falla cuando
   la versión instalada difiere de la pin en `packageManager` de `package.json`,
   con mensaje de cómo arreglarlo. Anteriormente solo advertía.
3. **`ci-run.ps1`**: rotación real de logs (llamada a `RotateLog`), limpieza
   de procesos `Runner.Worker` tras la parada, `try/finally` en `Cmd-Run` para
   que `Cmd-Stop` siempre ejecute, y parámetro `-MaxWatchMinutes` (60 min por
   defecto) para evitar bucles infinitos.
4. **`dependabot.yml`**: entry `eslint` en `ignore` para major — ESLint 10
   rompió `context.getFilename()` que `eslint-plugin-react` (via
   `eslint-config-next`) aún llama.
5. **Actualización del runbook** (`docs/runbooks/ci-runners.md`) y este
   documento para reflejar los cambios.

## Un solo runner por conflictos de WSL

**Decisión:** reducir a un único runner (`C:\actions-runner`).

**Evidencia observada en una sesión:**

- Ambos runners (C:\actions-runner y Y:\actions-runner-2) comparten el mismo
  recurso que no es compartible: una distribución WSL (Ubuntu). Slither la usa
  sola y funciona sin problemas; en cuanto el job de Echidna (también WSL) se
  activó, ambos empezaron a fallar — ninguna tarea puede poseer la distro
  mientras la otra está dentro.
- TruffleHog contendía por el mismo binario en ambos runners:
  `cannot move binary back ... "El proceso no tiene acceso al archivo porque
  está siendo utilizado por otro proceso"`. El auto-updater ya está deshabilitado
  para evitar la carrera, pero la causa raíz es la compartición del runner.
- Ambos runners comparten etiquetas (`self-hosted,Windows,X64,windows-local`),
  por lo que el programador no puede forzar un trabajo específico a un runner.

**Reversibilidad:** `Y:\actions-runner-2` sigue instalado pero no se inicia.
  Restaurar dos runners requiere editar una línea (`RunnerDirs`) en
  `scripts/ci-run.ps1` y volver a iniciar el segundo runner.

**Fichero afectado:** `scripts/ci-run.ps1` — `RunnerDirs` pasa a
  `@('C:\actions-runner')` (antes `@('C:\actions-runner', 'Y:\actions-runner-2')`).
  El parámetro `-RunnerDirs` sigue funcionando para quienes necesiten ambos de
  forma explícita.

## El `stop` dejaba runners vivos fuera de su lista

**Defecto, y es consecuencia directa del cambio anterior.** `Cmd-Stop` recorría
`RunnerDirs`. Al reducir el valor predeterminado a un solo directorio, el segundo
runner quedó fuera de esa lista y, por tanto, fuera del alcance del `stop`:
seguía en marcha (un `Runner.Listener` lanzado en una sesión anterior) mientras
el `stop` informaba de que había terminado. **Un `stop` que dice que paró y deja
algo corriendo es peor que no tenerlo**, porque el operador deja de mirar. Los
recursos que la decisión de un solo runner quería liberar seguían ocupados.

**Arreglo.** `stop` pasa a cubrir todos los runners de la máquina, no solo los
que `start` conoce. La función `Get-RunnerDirsToStop` une los directorios
configurados con los que descubre en procesos `Runner.Listener` vivos
(`Get-CimInstance`), validando cada uno por la presencia de `.runner` para no
aceptar un binario homónimo. La deducción se registra en el log
(`INFO: a runner is running outside RunnerDirs: ...`) para que un runner
retirado pero vivo sea **visible** en lugar de silencioso. `Cmd-Stop` y el
`finally` de `Cmd-Run` usan la misma función, así que ninguna ruta de parada
puede volver a dejarlo atrás.

**Estado de la máquina, verificado:** `CHRISTIAN-W11` `online`,
`CHRISTIAN-W11-2` `offline`, un único `Runner.Listener` vivo. No hay servicio de
Windows, ni tarea programada, ni entrada de arranque que pueda devolverlo a
línea por su cuenta: ambos los lanzaba `run.cmd` desde `start`, así que la
retirada es durable y no un estado que se pierda al reiniciar.
