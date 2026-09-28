# Runbook — Política de runners de CI (sesión, no sondeo)

## Política actual: sweep cada 4 días sobre GitHub-hosted `ubuntu-latest`

### Cadencia

Todos los checks de CI se ejecutan sobre un único sweep programado cada 4 días del mes, a las 03:xx UTC en minutos escalonados (uno por workflow):

| Workflow | Minuto UTC |
|---|---|
| type-check | 02 |
| aderyn | 11 |
| bdd | 13 |
| bdd-mutation | 17 |
| contracts-tests | 19 |
| e2e | 23 |
| env-sync | 29 |
| hooks | 31 |
| property-tests | 37 |
| secret-scan | 41 |
| security-audit | 43 |
| skills | 47 |
| slither | 53 |
| subgraph | 59 |
| workflows-lint | 05 |

### Push / PR runs: visible como skipped

Los triggers `push` y `pull_request` se mantienen para que los intentos fuera de política sean **VISIBLE como runs skipped**, nunca silent. Todos los jobs reales están gated con `if: github.event_name == 'schedule'`, por lo que un push/PR no consume runner time (los jobs skipped no asignan runner).

### Manual dispatch: bloqueado por diseño

Un `workflow_dispatch` activa el job `policy-guard` que termina con `exit 1` y un mensaje indicando cómo ejecutar fuera de cadencia. Costo: ~1 min de runner time, solo si alguien intenta manualmente.

### Riesgo aceptado: latencia de verificación (decisión del director, 2026-09-28)

Gatear todos los jobs reales a `schedule` significa que **push y pull_request no
verifican nada**: la señal de regresión pasa de minutos (en el PR) a como mucho
un sweep cada 4 días, y el cron es best-effort — medido el 2026-09-28 con 6,5 h
de retraso en `property-tests`. Además, mientras el bloqueo de Billing siga
activo, **ni siquiera el sweep ejecuta**: hoy no corre ninguna verificación
hosted. Ambos puntos son una decisión explícita del director para no quemar la
cuota free con 16 checks en cada push, aceptando a sabiendas esa latencia.

Escape hatch: si se cuela una regresión y hace falta verificar antes del sweep,
quitar `&& github.event_name == 'schedule'` de los jobs del workflow afectado en
un commit puntual (el `policy-guard` sigue bloqueando los dispatch manuales) y
revertirlo después. Ese commit ejecuta los jobs en hosted y consume cuota.

### Cron es best-effort

GitHub documenta delays de 5–30 minutos para cron; reportes de la comunidad 2026 muestran horas (este repo midió 6.5 h de delay el 2026-09-28). La cadencia, no la precisión, es el contrato.

## Quota math (free tier)

- **2,000 min/mes** incluidos (Linux x1 multiplier)
- Sweep completo medido: ≈ 22 min de job time ≈ 35–45 min de runner time (incluyendo checkout, setup, installs)
- 8 sweeps/mes ≈ 280–360 min (14–18% de quota)
- **Self-hosted deploys cuestan 0 min**

## Self-hosted: solo para deploys

El runner auto-alojado `CHRISTIAN-W11` existe **únicamente** para `deploy-worker.yml` sobre la rama `main`. Los deploys a Railway no necesitan runners alojados de GitHub y las horas self-hosted son gratuitas.

`LINUX-RUNNER-1` y las distros WSL están siendo removidos de la máquina. El on-demand daemon solo despierta `CHRISTIAN-W11` para jobs de deploy en cola.

## Runner Windows: daemon on-demand

CHRISTIAN-W11 solo debe estar encendido cuando GitHub tiene un trabajo suyo en cola (hoy: los deploys tras un merge a main). El PC es una estación personal; nada debe consumir 24/7.

### Mecanismo

`scripts/runner-on-demand.mjs` — Node 22+, cero dependencias, cero tokens. Todo pasa por `gh` (no guarda tokens ni claves). Arranque oculto al logon vía acceso directo en Inicio (`--install`).

- Sondeo cada 20 s.
- Gracia de 3 min con re-verificación inmediata antes de parar.
- Regla de re-encuelgue de 60 s de GitHub que hace la parada recuperable.
- Prioridad `BelowNormal` en listener y workers.

### Detección de trabajo

Subconjunto de etiquetas: un job es suyo si **todas** sus etiquetas están en `self-hosted,Windows,X64,windows-local`. Los jobs hosted (`ubuntu-latest`) nunca lo despiertan.

### Comandos

| Comando | Descripción |
|---|---|
| `--status` | Estado actual del daemon |
| `--once` | Ejecutar un ciclo de sondeo |
| `--install` | Instalar acceso directo en Inicio |
| `--uninstall` | Quitar acceso directo |
| `--poll-ms` | Intervalo de sondeo (default 20000) |
| `--idle-grace-ms` | Gracia antes de parar (default 180000) |
| `--dir` | Directorio del runner |
| `--repo` | Repo a consultar |
| `--labels` | Etiquetas para detectar trabajo |

### Log

`%LOCALAPPDATA%\runner-on-demand\daemon.log` — rotación 512 KB.

### Verificación real (2026-09-28)

El log documenta la secuencia completa: `START → ADOPT → gracia 3 min → RE-CHECK limpio → STOP`, y un `START` posterior con `queued=14`.

## Billing: el bloqueador actual

Los jobs alojados fallan antes del step 1 con la anotación de GitHub: "recent account payments have failed or your spending limit needs to be increased". La migración está lista pero el sweep queda red hasta que Billing & plans se arregle. Los deploys self-hosted no se ven afectados.

## Historial (lecciones ya no vigentes)

- **WSL distro collision (medida):** compartir una sola distro de WSL `Ubuntu` entre dos runners simultáneos provocó failures en tres checks que antes pasaban. Fue la razón de que el runner Linux se aislara en su propia distro (`UbuntuRunner`). Irrelevante en la práctica actual (WSL fue eliminado de la máquina el 2026-09-28), pero aplica si algún día se vuelve a usar WSL para dos consumidores a la vez.
- **Aderyn crash**: v0.6.8 crash con `Fatal compiler bug!` al ingestar ASTs de este proyecto. Reproducido en Linux vía WSL — es un bug upstream. Esta lección es histórica: el gate ya corre natively, pero el crash sigue existiendo (gate known-red, no green).
- **pnpm Windows shim**: pnpm 12's Windows shim (pnpm.cmd -> .pnpm-shim-v1.exe) salía 0 cuando pnpm fallaba. Resuelto al migrar a ubuntu-latest con bash.
- **gitleaks no existe para Windows**: la release no publica `.tar.gz` para Windows. Resuelto al migrar a linux x64 binary.
- **actionlint glob no expandido en PowerShell**: PowerShell no expande globs para comandos nativos. Resuelto al migrar a bash.
- **WSL path conversion**: `wslpath` perdía backslashes. Resuelto sin WSL.

## ¿Qué es un runner de GitHub Actions?

Un runner es un agente que ejecuta los jobs de un workflow de GitHub Actions. GitHub ofrece runners alojados (`ubuntu-latest`, `windows-latest`, `macos-latest`).

Para los jobs de deploys se usa **un runner auto-alojado** (self-hosted): un proceso que corre en la máquina del equipo y se registra contra el repositorio.

## Runners configurados

| Nombre del host | Directorio | Labels |
|---|---|---|
| `CHRISTIAN-W11` | `C:\actions-runner` | `self-hosted, Windows, X64, windows-local` |

Nota: **no existen runners Linux**. El job `graph-test-linux` corre sobre `ubuntu-latest` alojado de GitHub (migrado 2026-09-28). `LINUX-RUNNER-1` está siendo removido.

Cada directorio contiene:

- `run.cmd` — launcher del runner.
- `_diag/` — logs detallados del runner (incluye `Runner.Listener` y `Runner.Worker`).
- `_work/` — directorio de trabajo temporal donde se clona el repo y ejecuta cada job.

Los logs de `Runner.Listener` están en `<dir>/_diag/Runner.<fecha>.log`.

## Política de concurrency

**Regla:** cancelar una run superada es lo normal. Lo que varía es a quién se protege, y las excepciones son tres, todas nombradas en la tabla: `deploy-worker` nunca cancela (despliega), `bdd-mutation` nunca cancela (programado y largo), y `main` solo queda protegido en los tres workflows cuya condición lo excluye.

| Grupo | Workflows | `cancel-in-progress` | Group key | ¿Cancela? |
|---|---|---|---|---|
| 15 gates de CI (schedule) | aderyn, bdd, bdd-mutation, contracts-tests, e2e, env-sync, hooks, property-tests, secret-scan, security-audit, skills, slither, subgraph, type-check, workflows-lint | variable (ver workflow) | variable | Según configuración |
| Deploy | deploy-worker | false | deploy-worker | **No** (nunca). |

**Justificación de las excepciones:**

- `deploy-worker` — cancelar un deploy en curso abortaría el despliegue. Debe completar.
- `bdd-mutation` — trigger por `schedule` + `workflow_dispatch`, ejecuciones largas; no hay riesgo de suplantación por push de PR.

## Postura de seguridad

| Aspecto | Detalle |
|---|---|
| **Repo privado** | El runner solo puede ver `cryptoduels-team/cryptoduels`. |
| **Sin secretos almacenados** | El script usa `gh` (ya autenticado en la máquina). No guarda tokens ni claves. |
| **Ejecución de código** | El runner clona y ejecuta código del repo en esta máquina. Un workflow malicioso tendría acceso al filesystem local. |
| **Fase 2 (JIT/ephemeral)** | Se puede migrar a runners efímeros: los efímeros se registran con `--ephemeral` en `config.sh`, y los JIT se crean vía REST API. **No requieren hosted runners.** |

## Comandos útiles

### Ver en seco (dry-run)

```powershell
ci-run.ps1 start -DryRun
ci-run.ps1 stop -DryRun
ci-run.ps1 watch -DryRun -FreshnessHours 24
```

### Ver procesos corriendo

```powershell
Get-CimInstance Win32_Process -Filter "Name LIKE 'Runner.Listener%'"
Get-CimInstance Win32_Process -Filter "Name LIKE 'Runner.Worker%'"
```

### Forzar parada de todos los runners

```
ci-run.ps1 stop
ci-run.ps1 stop -CleanWork  # también borra _work*
```