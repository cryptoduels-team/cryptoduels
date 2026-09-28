# Runbook — Ciclo de vida de los runners de CI (sesión, no sondeo)

## ¿Qué es un runner de GitHub Actions?

Un runner es un agente que ejecuta los jobs de un workflow de GitHub Actions.
GitHub ofrece runners alojados (`ubuntu-latest`, `windows-latest`, `macos-latest`).
**El job `graph-test-linux` se ejecuta sobre `ubuntu-latest`** (decisión 2026-09-28);
nunca requiere un runner local.

Para los jobs de Windows se usan **runners auto-alojados** (self-hosted): procesos
que corren en máquinas físicas propiedad del equipo y que se registran contra el
repositorio.

## Runners configurados

| Nombre del host | Directorio | Labels |
|---|---|---|
| `CHRISTIAN-W11` | `C:\actions-runner` | `self-hosted, Windows, X64, windows-local` |
| `CHRISTIAN-W11-2` | `Y:\actions-runner-2` | `self-hosted, Windows, X64, windows-local` |

Nota: **no existe ningún runner Linux**. El job `graph-test-linux` corre ahora
sobre `ubuntu-latest` alojado de GitHub.

Cada directorio contiene:

- `run.cmd` — launcher del runner.
- `_diag/` — logs detallados del runner (incluye `Runner.Listener` y `Runner.Worker`).
- `_work/` — directorio de trabajo temporal donde se clona el repo y ejecuta cada job.

Los logs de `Runner.Listener` están en `<dir>/_diag/Runner.<fecha>.log`.

## Política de concurrency

**Regla:** cancelar una run superada es lo normal. Lo que varía es a quién se protege, y las
excepciones son tres, todas nombradas en la tabla: `deploy-worker` nunca cancela (despliega),
`bdd-mutation` nunca cancela (programado y largo), y `main` solo queda protegido en los tres
workflows cuya condición lo excluye. Los 11 gates de la primera fila **sí** cancelan en `main`,
con el coste aceptado que se explica más abajo.

| Grupo | Workflows | `cancel-in-progress` | Group key | ¿Cancela? |
|---|---|---|---|---|
| 11 gates de análisis | `aderyn`, `bdd`, `contracts-tests`, `e2e`, `env-sync`, `secret-scan`, `security-audit`, `slither`, `subgraph`, `type-check`, `workflows-lint` | `true` | `-${{ github.ref }}` | **Sí, siempre** (PR y push). |
| 3 workflows con condición | `hooks`, `property-tests`, `skills` | `${{ github.ref != 'refs/heads/main' }}` | `*-guard/-tests/-layer-${{ github.ref }}` | **Sí en PR y push de rama, no** en `main` ni schedule/dispatch. |
| Deploy | `deploy-worker` | `false` | `deploy-worker` | **No** (nunca). |
| Mutation | `bdd-mutation` | `false` | `bdd-mutation-${{ github.ref }}` | **No** (nunca). |

**Justificación de las excepciones:**

- `deploy-worker` — cancelar un deploy en curso abortaría el despliegue. Debe completar.
- `bdd-mutation` — trigger por `schedule` + `workflow_dispatch`, ejecuciones largas; no hay riesgo de suplantación por push de PR.

**Comportamiento en `main` (push a rama por defecto):**

Los 11 gates de la fila 1 usan un grupo con ref-scoped (`-${{ github.ref }}`) y `cancel-in-progress: true`. En `main`, una run de un commit superseded se cancela para liberar el runner auto-alojado (único) y dar prioridad al commit más reciente. El costo es aceptado y nombrado: `main` no retiene registro de la run del commit supersedingo.

Los 3 workflows condicionales de la fila 2 **no cancelan** en `main` (`github.ref == refs/heads/main`); `deploy-worker` y `bdd-mutation` nunca cancelan en ninguna rama.

Autoridad: [Control concurrency of workflows and jobs](https://docs.github.com/actions/writing-workflows/choosing-what-your-workflow-does/control-the-concurrency-of-workflows-and-jobs) (Source B) — la clave de concurrency puede leerse de una propiedad del evento o del ref (`github.ref`) para distinguir pull request, rama y `main`, y [best practices for self-hosted runners](https://docs.github.com/en/actions/reference/runners/self-hosted-runners) (Source C) — no cancelar runs sobre la rama por defecto cuando cada commit debe completarse.

## Aislamiento: lo que comparten los runners

**Medición del 2026-09-27** — se tienen dos runners auto-alojados registrados en la misma máquina:

| Host | Directorio | Estado |
|---|---|---|
| `CHRISTIAN-W11` | `C:\actions-runner` | **corriendo** (`Runner.Listener` activo) |
| `CHRISTIAN-W11-2` | `Y:\actions-runner-2` | **detenido** (instalado y parado a propósito) |

Ambos comparten el **mismo conjunto de labels**: `self-hosted, Windows, X64, windows-local`.

**Consecuencia operativa:** GitHub Routing Precedence busca *un runner online e idle* que coincida con los labels del job. No distingue entre los dos. Si ambos están online, cualquier job puede caer en cualquiera. Con un solo runner, las runs no compiten.

> "GitHub recommends implementing autoscaling with ephemeral self-hosted runners; autoscaling with persistent self-hosted runners is not recommended. In certain cases, GitHub cannot guarantee that jobs are not assigned to persistent runners while they are shut down. With ephemeral runners, this can be guaranteed because GitHub only assigns one job to a runner."
> — [Self-hosted runners docs](https://docs.github.com/en/actions/reference/runners/self-hosted-runners)

**Antes de arrancar el segundo runner, auditar el estado compartido y mutable:**

1. **WSL Ubuntu distro** — usada por `slither`, `aderyn` y `bdd-mutation`. Con dos runners compitiendo, un job de WSL puede chocar con otro.
2. **pnpm store** — bajo el perfil de usuario de Windows; caché compartido.
3. **Puertos fijos** — servidor dev de Playwright, hardhat node; un port conflict entre runs simultáneas.
4. **Docker** — si se usa, las imágenes y contenedores comparten el daemon del host.

**Medición previa (sesión anterior):** con dos runners online compartiendo una distro de WSL Ubuntu, tres checks que funcionaban reportaron failures; reducir a un runner los puso verdes sin tocar su código.

**Cancelar una run a mitad no es gratis en un runner persistente.** Matar un job en vuelo puede
dejar sucio el mismo estado que esta sección lista — bindings de puerto, contenedores, estado de
la distro WSL — para el siguiente job que caiga en la misma máquina. Ya era cierto para los gates
que cancelan hoy, y lo sigue siendo para los tres que se les suman. Es una consecuencia conocida,
no un defecto nuevo, y es una razón más para que el camino durable sea un runner efímero, no un
segundo runner Windows persistente; la alternativa, si algún día estorba, es hacer seguro el
estado compartido.

**Cancelación intermedia no es gratuita.** Cancelar un job a mitad de ejecución sobre un runner persistente — el mismo estado que esta sección lista — puede dejar bindings de puertos, contenedores o estado de WSL sucios para el siguiente job en el mismo runner. Esto ya es cierto para los gates que cancelan hoy (los 11 de la fila 1); con la corrección de `cancel-in-progress` pasa a ser cierto también para los tres workflows condicionales. Es una consecuencia conocida, no un defecto nuevo. La alternativa es hacer el estado compartido concurrency-safe. El camino durable sigue siendo la vía del runner Linux efímero, no un segundo runner Windows persistente.

## Runner Linux: retirado (2026-09-28)

El job `graph-test-linux` se migró a `ubuntu-latest` el 2026-09-28. La variable de
repositorio `LINUX_RUNNER` **ya no existe** y crearla no tiene efecto sobre el
workflow actual. Para restaurar el comportamiento anterior, volver a `runs-on:
[self-hosted, Linux]` en el job y registrar un runner Linux con los labels
`self-hosted, Linux`.

Las secciones siguientes conservan las lecciones que quedan vigentes.

## Creando capacidad: el runner Linux (retirado, 2026-09-28)

**Cada job declara ahora `Windows` en `runs-on`.** Antes de esta corrección, todos los
jobs usaban `runs-on: self-hosted` sin operatividad del sistema. La precedencia de
ejecución de GitHub solo coincide por etiquetas: si un job no declara `Windows`,
puede caer en cualquier runner auto-alojado `self-hosted`, incluyendo uno de otro
sistema operativo cuando el pool crezca. Declarar `Windows` explícitamente obliga
a GitHub a asignar ese job solo a un runner Windows.

**El runner Linux es el siguiente paso de capacidad, y vale más que un segundo
Windows.** Dos gates reportan green hoy **sin ejecutar**, y no se comportan igual
al activarlos:

1. **Aderyn** — no tiene binario para Windows (los
   [docs de instalación](https://cyfrin.gitbook.io/cyfrin-docs/aderyn/installation)
   lo dicen: *Windows users must have WSL installed*) y crash al ingestar los ASTs
   de este proyecto **incluso en Linux**. La release [`aderyn-v0.6.8`](https://github.com/Cyfrin/aderyn/releases/latest),
   publicada el 2026-01-22 y **la última disponible**, es precisamente la que
   falla: no hay versión a la que subir, así que con runner Linux este gate
   **empieza en rojo** hasta que el upstream lo arregle. Hoy se salta con aviso en
   lugar de aprobarse en silencio.
2. **Subgraph `graph test`** — matchstick no publica binario `Windows_NT`
   (release [v0.6.0](https://github.com/LimeChain/matchstick/releases/tag/0.6.0):
   assets `binary-linux-22` y `binary-macos-11/12`, ± `-m1`, ninguno para
   Windows). En Linux se ejecuta **por primera vez**; su resultado real se
   desconoce hasta que exista el runner y no se asume aquí.

Ambos están escritos para correr y bloquear en Linux: con runner Linux dejan de
reportar verde sin ejecutar. Solo el primero se sabe que empezaría rojo.

> **La trampa al añadirlo:** un job etiquetado `[self-hosted, Linux]` mientras
> no hay un runner Linux registrado **no falla rápido**: se queda en cola y
> falla después de 24 horas, lo que bloquearía cada pull request.
> Por eso los jobs Linux deben ser aditivos y gated, no un cambio directo de
> `runs-on`. La forma exacta, lista para aplicar, sería un job aditivo por
> workflow, por ejemplo:
>
> ```yaml
> aderyn-linux:
>   name: Aderyn (HIGH, Linux)
>   if: vars.LINUX_RUNNER == 'true'
>   runs-on: [self-hosted, Linux]
>   timeout-minutes: 15
>   steps:
>     - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
>     - name: Setup
>       run: |
>         npx @cyfrin/aderyn --highs-only -x test,mocks,node_modules,foundry
> ```
>
> El operador tendría que:
> 1. Registrar un runner Linux con los labels `self-hosted, Linux` (y opcionalmente
>    `linux-local`).
> 2. Crear la variable de repositorio `LINUX_RUNNER` con valor `true` para activar
>    los gates.
>
> Hasta entonces, estos jobs se saltan, lo cual es honesto y no bloquea merges;
> los jobs Windows existentes mantienen sus nombres actuales para que branch
> protection siga intacto.
>
> **Qué existe hoy:** Aderyn y el subgraph `graph test` se saltan en Windows con
> un aviso (`runner.os != 'Linux'`). No bloquean, pero reportan green sin
> ejecutar.
>
> **Qué añadiría el snippet:** un job Linux idéntico en estructura que ejecuta
> la misma verificación sobre Linux, gated por la variable de repositorio,
> con un nombre que no choca con el job Windows existente (ej. `Aderyn (HIGH,
> Linux)`), y que se salta automáticamente cuando `LINUX_RUNNER` no está
> definido.

## Cómo aprovisionar: el runner Linux (retirado, 2026-09-28)

### La regla, con su cita

**Un job activo por runner, salvo que la concurrencia se haya diseñado y validado.** Raff Technologies, en "GitHub-Hosted vs Self-Hosted Runners" (2026-04-18), lo explicita de forma inequívoca: "For predictable isolation, a simple model is one active job per VM-sized runner unless you have intentionally designed and validated multi-job concurrency." GitHub, por su parte, recomienda runners efímeros en lugar de persistentes y señala que "GitHub only assigns one job to a runner" precisamente para limitar "the exposure of any sensitive resources from previous jobs" y "the risk of a compromised runner receiving new jobs" (GitHub, [self-hosted runners docs](https://docs.github.com/en/actions/reference/runners/self-hosted-runners)).

**En este repositorio la regla no es hipotética:** se midió que compartir una sola distro de WSL `Ubuntu` entre dos runners simultáneos provocó failures en tres checks que antes pasaban. Esa es la razón por la que el runner Linux debe aislarse en su propia distro, no añadirse al mismo pool que los runners Windows a ciegas.

### La receta concreta para esta máquina

**1. Una distro WSL2 dedicada para el runner.** No instalar el runner dentro de la distro `Ubuntu` que ya usan `slither`, `aderyn` y `bdd-mutation`; hacerlo recrearía exactamente la colisión que esta sesión midió. En su lugar, importar una distro separada — por ejemplo `UbuntuRunner` — y registrar el runner dentro de ella:

La distro de este proyecto se creó con la forma que documenta `docs/runbooks/wsl-setup.md`:
`wsl --import Ubuntu Y:\wsl\Ubuntu <ruta-a-ubuntu-rootfs.tar.gz>`. Para el runner, la misma
forma con un **nombre distinto**, porque WSL no admite dos distros con el mismo nombre:

```
# Forma de la operación (el operador la ejecuta):
wsl --import UbuntuRunner Y:\wsl\UbuntuRunner <ruta-a-ubuntu-rootfs.tar.gz>
# Después, dentro de esa distro, la instalación estándar del runner de GitHub (config.sh).
```

Esto aísla el estado de WSL del runner del estado que usan los jobs Windows. No es un detalle estético: es la corrección de un collision medido.

**2. Registro con los labels correctos.** Al registrar el runner (tras ejecutar `./config.sh` dentro de la distro), incluir los labels por defecto de GitHub Actions `self-hosted, Linux, X64` **más** una etiqueta local `linux-local`. La etiqueta `Linux` es la que separa: ahora que cada job Linux declara explícitamente `Linux` (y cada job Windows declara `Windows`), GitHub solo enruta jobs Linux a este runner. Sin esa etiqueta, un job mal etiquetado cruzaría a la máquina.

**3. La variable `LINUX_RUNNER`.** Crear en el repositorio una variable de entorno (`Settings → Variables → Actions → New repository variable`) llamada `LINUX_RUNNER` con valor `true`. Sin esa variable, los jobs Linux quedan skippeados (`if: vars.LINUX_RUNNER == 'true'`), lo cual es honesto y no bloquea merges. Con `true`, los jobs se activan.

Hasta que el operador ejecute estos tres pasos, el runner Linux no existe como entidad operativa. Este documento no afirma que esté hecho.

**4. Docker dentro de la distro.** Se instala dentro de `UbuntuRunner`, no en el
host de Windows: los gates Linux que necesiten service containers requieren
Linux y Docker. La cita de la restricción está en *Por qué un runner Linux vale
más que un segundo Windows*.

### Obligación de mantenimiento

Si se deja la actualización automática del runner activada, no se hace nada más. Si se desactiva para controlar la imagen del runner, el runner **debe actualizarse dentro de 30 días de cada nueva versión**; de lo contrario, GitHub puede dejar de asignarle jobs. Las actualizaciones de seguridad críticas pueden requerir acciones más rápidas. No es un detalle operativo menor.

### Cómo dimensionarlo, honestamente

No hay un benchmark de CPU que diga qué tamaño elegir. Los números que importan son dos: **tiempo de espera en cola** y **duración del job**. Aderyn y el matchstick de subgraph no son lo mismo que la carga de Pong o Playwright — el primero es un binario de análisis estático (memoria alta, CPU intermitente) y el segundo es una suite de tests (`not the same profile as Pong or Playwright load`). Medir el tiempo en cola y la duración real de estos jobs antes de elegir la imagen (micro, small, large) es lo que da la señal, no un benchmark genérico.

La trampa operativa de esta receta está en la precedencia de enrutamiento, que ya se documenta
más arriba en este mismo archivo: un job cuyos labels no casan con ningún runner **no falla
rápido**, se queda en cola y muere a las 24 horas. Por eso las puertas Linux se activan con una
variable y no con un `runs-on` nuevo sin runner detrás.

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

## Runner Windows: daemon on-demand

**Por qué:** el PC es una estación de trabajo personal (gaming, multimedia). Un
runner encendido 24/7 consume recursos innecesariamente y aumenta la superficie
de seguridad. La solución es un daemon que encienda el runner solo cuando CI tiene
trabajo y lo apague al terminar.

**Qué hace:** `scripts/runner-on-demand.mjs` (Node 22+, cero dependencias) arranca
al logon vía un acceso directo en la carpeta **Inicio** (Startup). Ejecuta
PowerShell oculto (`WindowStyle Hidden`) que invoca `node runner-on-demand.mjs`.
El daemon:

- **Sondeo:** cada 20 s consulta la API de GitHub (a través de `gh`) para ver si
  hay runs en `queued` o `in_progress` con jobs que este runner pueda aceptar.
  La regla es la de GitHub: un job es nuestro si **todas** sus etiquetas están
  entre las del runner (`self-hosted,Windows,X64,windows-local`), sin importar
  mayúsculas. Medido el 2026-09-28: los jobs encolados piden `["self-hosted"]`
  o `["self-hosted","windows-local"]`, nunca coinciden con una igualdad exacta
  a `["self-hosted","Windows"]`.
- **Inicio:** si hay trabajo en cola y el listener no está activo, arranca
  `C:\actions-runner\run.cmd` oculto (`windowsHide: true`, `detached`, `stdio: ignore`).
- **Seguimiento:** mientras haya jobs en cola o en ejecución, el daemon permanece.
- **Parada con gracia:** tras 3 min de inactividad, realiza una segunda evaluación
  inmediata. Solo si esa re-verificación también muestra cero jobs se detiene el
  listener (`taskkill /F /IM Runner.Listener.exe`).
- **Recuperación:** la regla de re-encuelgue de GitHub (60 s) hace que la parada sea
  recuperable: si GitHub re-asigna trabajo durante la ventana de parada, el daemon
  detecta los jobs en cola y vuelve a arrancar.
- **Prioridad:** el listener (`Runner.Listener.exe`) y cada `Runner.Worker.exe`
  nuevo se establecen con prioridad `BelowNormal` para no competir con la
  sesión interactiva (gaming, vídeo).
- **Log:** `%LOCALAPPDATA%\runner-on-demand\daemon.log` (rotación a 512 KB en
  `daemon.log.1`).

**Comandos:**

| Comando | Descripción |
|---|---|
| `--status` | Reporte JSON sin mutaciones: listener vivo?, counts, última actividad, decisión. |
| `--once` | Evalúa el estado de máquina una vez (puede iniciar o detener); loguea y sale. |
| `--install` | Crea acceso directo en Startup; imprime la ruta creada. |
| `--uninstall` | Elimina acceso directo y lock file; imprime lo removido. |

Configuración por flag (sin variables de entorno): `--poll-ms`, `--idle-grace-ms`,
`--dir`, `--repo`, `--labels`; todos opcionales y con el valor por defecto del
script.

**Modo normal:** sin argumentos → bucle de sondeo (single instance via `daemon.lock`, PID). En SIGINT/SIGTERM libera la lock.

## Límite conocido y honesto

Si el CI se lanza **sin** pasar por esta máquina (merge en la web, cron,
Dependabot), no hay evento local: los runs esperan en cola hasta que alguien
ejecute `ci-run.ps1 start` (solo para runners Windows gestionados por sesión).

**Modo de fallo del daemon on-demand:** si el daemon
`scripts/runner-on-demand.mjs` no está corriendo, los jobs de Windows con labels
`[self-hosted, Windows]` **no fallan rápido**: se quedan en cola sin producir
error visible hasta que alguien inicie el listener. La trampa es idéntica a la
del runner Linux descrita más arriba: tras 24 horas el job falla. Por eso el
daemon debe estar activo (instalado vía `--install` y corriendo).

La raíz real del problema es que la cuenta no tiene runners de GitHub alojados.
Con hosted runners o con una máquina siempre encendida, este problema desaparece.

### Precedencia de enrutamiento

Según los [docs de runners self-hosted de GitHub](https://docs.github.com/en/actions/reference/runners/self-hosted-runners):

- Si GitHub encuentra un runner online e idle que coincide con los labels del job, se le asigna.
- Si el runner no toma el job en **60 segundos**, el job se re-encola.
- Si no hay runner que coincida, el job **permanece en cola** (no se falla rápido); tras **24 horas** falla.

Ese es el mecanismo detrás de "los runs esperan en cola hasta que alguien inicie un runner", documentado en esta sección.

> **Trampa general:** un job con labels `[self-hosted, <OS>]` mientras no hay un
> runner registrado con esos labels **no falla rápido**: se queda en cola y falla
> después de 24 horas. Esto aplica a cualquier etiqueta self-hosted (Linux,
> Windows, etc.), no solo a Linux. Verifica siempre que el runner existe antes de
> añadir jobs con labels self-hosted nuevos.

### Por qué un runner Linux vale más que un segundo Windows (lección conservada)

No es solo capacidad. Los dos gates enumerados en **Creando capacidad: el runner
Linux** reportan green **sin ejecutar** hoy, y un runner Linux los convierte en gates reales.

Segunda razón: "If you want to run workflows that use Docker container actions or service containers, you must use a Linux machine and Docker must be installed." (GitHub, [self-hosted runners docs](https://docs.github.com/en/actions/reference/runners/self-hosted-runners)).

### Practica pre-push

Verificar localmente con el espejo del repositorio (`node scripts/ci-local.mjs`) antes de hacer push. Push una vez por unidad de trabajo: con un solo runner, un push nuevo sobre el mismo ref cancela las runs ya en vuelo **para los workflows cuyo `cancel-in-progress` sea `true` o cuya condición sea `github.ref != 'refs/heads/main'`**, y reinicia la cola. Los runs sobre `main` nunca se cancelan.

**Qué cubre el espejo hoy:** type-check, lint, tests web, tests worker, coverage, contracts, forge, subgraph.

**Qué NO cubre:** storage-layout drift de contratos, tests del mutation-runner, BDD, `check:env-sync`, ni los gates de skills y hooks — estos dos últimos se registran como un job separado, no se arreglan aquí.

## Postura de seguridad

| Aspecto | Detalle |
|---|---|
| **Repo privado** | El runner solo puede ver `cryptoduels-team/cryptoduels`. |
| **Sin secretos almacenados** | El script usa `gh` (ya autenticado en la máquina). No guarda tokens ni claves. |
| **Ejecución de código** | El runner clona y ejecuta código del repo en esta máquina. Un workflow malicioso tendría acceso al filesystem local. |
| **Fase 2 (JIT/ephemeral)** | Se puede migrar a runners efímeros: los efímeros se registran con `--ephemeral` en `config.sh`, y los JIT se crean vía REST API. **No requieren hosted runners.** GitHub *recomienda* efímeros sobre persistentes: "GitHub cannot guarantee that jobs are not assigned to persistent runners while they are shut down. With ephemeral runners, this can be guaranteed because GitHub only assigns one job to a runner." (GitHub, [self-hosted runners docs](https://docs.github.com/en/actions/reference/runners/self-hosted-runners)).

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

