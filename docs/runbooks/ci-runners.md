# Runbook — Política de runners de CI (sesión, no sondeo)

## Política actual: todo hospedado en GitHub, cero infraestructura local

**Fecha de decisión:** 2026-09-28 (segundo mensaje del director, suprime la decisión anterior de mantener deploys en self-hosted).

### Principio rector

**Todo CI corre sobre GitHub-hosted runners, nada local en ejecución.** No hay
distros WSL (eliminadas), no hay daemon ni acceso de Inicio, y `LINUX-RUNNER-1`
y `CHRISTIAN-W11-2` fueron desregistrados. Única excepción, deliberada:
`CHRISTIAN-W11` sigue registrado pero **parado y offline** como fallback
transitorio hasta que Billing & plans esté arreglado y un deploy hosted salga
en verde; recién entonces se desregistra y se borra `C:\actions-runner` (ver
"Consecuencia para el deploy" más abajo y la secuencia de salida).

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

## Quota math (free tier, hosted only)

Fuente: [docs.github.com/en/actions/concepts/billing-and-usage](https://docs.github.com/en/actions/concepts/billing-and-usage), verificado 2026-09-28.

- **2,000 min/mes** incluidos (Linux x1 multiplier, private repos)
- Sweep completo medido: ≈ 22 min de job time ≈ 35–45 min de runner time (incluyendo checkout, setup, installs)
- 8 sweeps/mes ≈ 280–360 min (14–18% de quota)
- Per-merge deploy ≈ 1–2 min (esta rama, `deploy-worker.yml`)
- Sin un payment method válido, el uso se **bloquea** una vez que se agota la cuota — esto no afecta el uso de la cuota incluida, pero sí cualquier excedente
- Los runners self-hosted son gratuitos, pero **ya no existen** en este repositorio (decisión 2026-09-28, supraseda decisiones anteriores)

### ¿Por qué está bloqueado el hosted?

La cuenta actualmente falla antes del step 1 con la anotación de GitHub: "recent account payments have failed or your spending limit needs to be increased". Para diagnosticar:

1. Ir a **Settings → Billing & plans**
2. Verificar usage-vs-quota (si usage está en 2,000 min, el reset mensual lo libera)
3. Verificar cualquier alerta de pago (que debe arreglarse manualmente)

No podemos leer esto de forma no interactiva (`gh auth refresh -s user` requiere intervención del user).

- **Consecuencia para el deploy:** `deploy-worker.yml` ya corre en hosted, así
  que mientras el bloqueo de billing siga en pie **cada merge a main falla el
  deploy y producción no se actualiza** — el mismo fallo de "234 commits de
  retraso" que ese workflow existe para evitar. Secuencia de salida:
  (1) arreglar Billing & plans, (2) verificar un deploy hosted en verde,
  (3) recién entonces desregistrar `CHRISTIAN-W11` y borrar `C:\actions-runner`.

### Límites relevantes (docs.github.com/en/actions/reference/limits)

- 6h por job (workflow puede configurar menos; este repo usa `timeout-minutes`)
- Archivo de workflow ≤ 500KB
- Matrix ≤ 256 jobs
- Cache ≤ 10GB/repo

## Historial (lecciones y prácticas ya no vigentes)

### Era self-hosted (2026-09-20 → 2026-09-28)

Inicialmente los hosted runners aparecieron como no disponibles (bloqueos de billing), por lo que se migró `deploy-worker.yml` a un runner self-hosted Windows (`CHRISTIAN-W11`) para evitar costo en deploys. Esto fue la única justificación para mantener infraestructura local.

**Suprasedado por decisión del director 2026-09-28 (segundo mensaje):** zero local infrastructure — no self-hosted runners, no WSL, no daemon; todo CI en GitHub-hosted Free-plan runners. El runner fue desregistrado.

### WSL distro collision (medida)

Compartir una sola distro de WSL `Ubuntu` entre dos runners simultáneos provocó failures en tres checks que antes pasaban. Fue la razón de que el runner Linux se aislara en su propia distro (`UbuntuRunner`). Irrelevante en la práctica actual (WSL fue eliminado de la máquina el 2026-09-28), pero aplica si algún día se vuelve a usar WSL para dos consumidores a la vez.

### Aderyn crash

v0.6.8 crash con `Fatal compiler bug!` al ingestar ASTs de este proyecto. Reproducido en Linux vía WSL — es un bug upstream. Esta lección es histórica: el gate ya corre natively, pero el crash sigue existiendo (gate known-red, no green).

### On-demand daemon — RETIRADO

El daemon `scripts/runner-on-demand.mjs` se eliminó junto con esta decisión. Ya no existe infraestructura local que despertar.

- **CHRISTIAN-W11**: runner Windows self-hosted que el daemon despertaba solo para deploys tras merge a main. Fue desregistrado de GitHub Actions.
- **LINUX-RUNNER-1** y distros WSL (`UbuntuRunner`, `Ubuntu`): eliminados de la máquina.
- **Startup shortcut**: `CryptoDuels Runner On-Demand.lnk` removido de `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup`.

La tabla de runners configurados, los comandos PowerShell de verificación y toda la sección del daemon son **historia**. No dejar ninguna sección que se lea como instrucciones vigentes para runners self-hosted, WSL o el daemon.

### pnpm Windows shim

pnpm 12's Windows shim (pnpm.cmd -> .pnpm-shim-v1.exe) salía 0 cuando pnpm fallaba. Resuelto al migrar a ubuntu-latest con bash.

### gitleaks no existe para Windows

la release no publica `.tar.gz` para Windows. Resuelto al migrar a linux x64 binary.

### actionlint glob no expandido en PowerShell

PowerShell no expande globs para comandos nativos. Resuelto al migrar a bash.

### WSL path conversion

`wslpath` perdía backslashes. Resuelto sin WSL.

## ¿Qué es un runner de GitHub Actions?

Un runner es un agente que ejecuta los jobs de un workflow de GitHub Actions. GitHub ofrece runners alojados (`ubuntu-latest`, `windows-latest`, `macos-latest`).

**No existen runners self-hosted.** Todos los workflows (checks y deploys) ejecutan sobre hosted runners de GitHub.

## Postura de seguridad

| Aspecto | Detalle |
|---|---|
| **Repo privado** | Los hosted runners tienen acceso al repo `cryptoduels-team/cryptoduels`. |
| **Sin secretos almacenados** | El workflow usa secrets de GitHub Actions, no tokens locales. |
| **Ejecución de código** | El runner clona y ejecuta código del repo. Un workflow malicioso tendría acceso al filesystem efímero del runner. |
| **Infraestructura cero local** | No hay runner, daemon, ni WSL en la máquina del desarrollador. |

## Comandos útiles

> **Nota:** todos los comandos que siguen corresponden a la era self-hosted ya retirada. No ejecutar ninguno de ellos en el contexto actual.

### Ver en seco (dry-run) — HISTÓRICO

```powershell
ci-run.ps1 start -DryRun
ci-run.ps1 stop -DryRun
ci-run.ps1 watch -DryRun -FreshnessHours 24
```

### Ver procesos corriendo — HISTÓRICO

```powershell
Get-CimInstance Win32_Process -Filter "Name LIKE 'Runner.Listener%'"
Get-CimInstance Win32_Process -Filter "Name LIKE 'Runner.Worker%'"
```

### Forzar parada de todos los runners — HISTÓRICO

```
ci-run.ps1 stop
ci-run.ps1 stop -CleanWork  # también borra _work*
```