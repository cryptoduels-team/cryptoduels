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
