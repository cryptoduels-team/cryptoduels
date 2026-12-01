# Runbook — Política de runners de CI (sesión, no sondeo)

> **Clase: N (norma)**

## Política actual: todo hospedado en GitHub, cero infraestructura local

**Fecha de decisión:** 2026-09-28 (tercer mensaje del director: se restaura el modelo de agosto — deploys por integraciones, no por Actions).

### Principio rector

**Todo CI corre sobre GitHub-hosted runners, nada local en ejecución.** No hay
distros WSL (eliminadas), no hay daemon ni acceso de Inicio, y `LINUX-RUNNER-1`
y `CHRISTIAN-W11-2` fueron desregistrados. No queda infraestructura self-hosted:
`CHRISTIAN-W11` se desregistra y se borra `C:\actions-runner` directamente con
este cambio; no queda fallback transitorio.

### Cadencia

**Desde 2026-12-01 no hay CI por PR ni por push. NINGUNA excepción: todo es schedule-only** (director, 2026-12-01: racionar los 2 000 min del free tier desde el reset de diciembre). La excepción previa (type-check en PRs, 2026-10-09/2026-11-11) queda retirada: medida con la API de timing sobre noviembre completo, 2 010 runs de PR ≈ **~1 050 minutos facturados** (~31 s/run) — el segundo consumidor de cuota, más que el sweep completo de */4 (209 min medidos sobre los 169 runs). La señal de tipo/lint cubre el gate local: `pnpm lint`, `pnpm type-check`, `pnpm ci:local`, y el hook pre-push (type-check corre ahí, en el batch paralelo junto al DRY gate — ver HOOKS-INVENTORY).
Una pasada completa cada 4 días (`cron '0 3 */4 * *'`); `workflow_dispatch`
queda disponible pero `_policy-guard.yml` lo bloquea a propósito.

Motivo medido: entre el 2026-11-01 y el 2026-11-11 se hicieron **2 500 ejecuciones
y ~1 800 minutos facturables** (endpoint `/actions/runs/{id}/timing`) contra los
2 000 del plan Free. Ningún workflow estaba mal configurado — 21 de 23 ya tenían
filtros `paths:` y 22 `cancel-in-progress` — y el gasto venía del volumen: cada
push a un PR que toca `apps/**` lanzaba ~13 gates. Con los disparadores de PR y
push eliminados, el consumo baja a la foto de cada 4 días (~8 ejecuciones/mes).

**Contrapartida aceptada por el director:** ningún PR se valida en CI antes de
mergear. Los gates siguen existiendo en local (`pnpm ci:local`, hooks de
pre-push y `hooks-guard`), y la pasada de cada 4 días detecta la deriva en main
con retraso máximo de 4 días.


Todos los checks de CI se ejecutan sobre un único sweep programado cada 4 días del mes, a las **03:00 UTC**. Todos los workflows comparten el mismo minuto a propósito: son independientes entre sí, y escalonarlos uno por minuto convertía 28 minutos de trabajo en 74 minutos de reloj (medido 2026-11-05).

**Medición de partida (2026-11-05, antes de consolidar):** 16 jobs reales, 1 702 s de tiempo de job, **74 minutos de reloj** de extremo a extremo (10:35:39 → 11:49:56 UTC). La diferencia no era trabajo: era el cron, que lanzaba un workflow por minuto en minutos 02–59.

**Compromiso de medición:** el primer sweep tras este cambio debe medirse con la misma técnica (`gh run list --event schedule` + `gh api .../runs/<id>/jobs`) y el resultado se anota aquí. Si el reloj no baja, la marcha atrás es devolver el minuto propio a cada workflow, que es exactamente lo que la tabla de abajo conservaba antes del 2026-11-06.

Los límites de concurrencia de GitHub encolan los jobs que exceden el cupo en lugar de fallarlos, así que 20 workflows en el mismo minuto no pierden trabajo: esperan turno. Lo que se pierde al consolidar es el orden entre workflows, que nadie consumía.

### Excepción retirada (2026-12-01): `type-check` ya no corre en pull requests

La excepción del 2026-10-09 (mantenida el 2026-11-11) queda **retirada**. Medición
con la API de timing sobre noviembre completo: 2 010 runs de type-check por PR
(~31 s de promedio) ≈ **~1 050 minutos facturados** — el segundo consumidor de cuota del
plan, más que el sweep */4 completo. El tipo-check local ya corre:

- `pnpm type-check` / `pnpm ci:local` en cada sesión de trabajo
- hook pre-push: type-check corre en el batch paralelo de gates (junto a
  affected-tests y DRY — el orden es concurrente, ver docs/HOOKS-INVENTORY.md)

La marcha atrás, si el director quiere la señal de vuelta, es restaurar el
bloque `pull_request:` con paths y `if: schedule || pull_request`. El texto
de referencia vive en el commit que lo retiró:
`git show 2b549e194^:.github/workflows/type-check.yml` (bloque `pull_request:`
de 14 líneas con los paths + el `if` doble).

### Corrección (2026-11-01): la política no estaba aplicada

Medido con la API de facturación: **772 minutos el 2026-11-01**, el 39 % de los
2 000 del plan Free en el primer día del periodo (octubre: 2 359; septiembre:
2 259 — los dos por encima del límite). La causa no era la cadencia sino su
implementación: siete workflows ejecutaban el trabajo real en cada
`pull_request` y en cada `push` — `web-smoke` (151 min de pared ese día),
`contracts-tests` (78), `unit-tests` (76), `subgraph` (20),
`security-audit` (16), `slither` (10) y `e2e`. Además **`unit-tests` y
`web-smoke` no tenían trigger `schedule`**: no corrían en el sweep, solo en PR.

Corregido el mismo día: guarda `if: github.event_name == 'schedule'` en los jobs
reales de los siete, trigger `schedule` en los dos que no lo tenían (minutos 15 y
09) y `policy-guard` en ambos. (Registro histórico: los gates baratos habían
corrido en PR «a propósito» hasta el 2026-11-11; esa vía se cerró — hoy
ningún workflow declara PR/push.)

**Lección**: una política escrita en prosa no se aplica sola. La verificación es
`gh api repos/…/actions/runs` agrupado por `event`: si un job tiene minutos en
`pull_request`, la guarda falta, diga lo que diga este documento.

| Workflow | Minuto UTC |
|---|---|
| todos | 00 |

Hasta el 2026-11-06 cada workflow tenía su propio minuto (type-check 02, workflows-lint 05, web-smoke 09, aderyn 11, bdd 13, unit-tests 15, bdd-mutation 17, contracts-tests 19, e2e 23, env-sync 29, hooks 31, integration-tests 33, property-tests 37, secret-scan 41, security-audit 43, skills 47, slither 53, subgraph 59, dry-gate 07, test-hygiene 11). El escalonado era la causa de los 74 minutos de reloj; la tabla se deja aquí solo como registro histórico de qué minuto tenía cada uno, no como instrucción.

### Push / PR runs: sin trigger desde 2026-12-01

Desde el retiro de la excepción type-check (2026-12-01), **ningún workflow del
árbol declara `push` ni `pull_request`**: un PR no dispara runs ni skipped.
La invariante es ejecutable: `scripts/check-workflow-triggers.mjs` falla si un
workflow reintroduce un trigger prohibido — corre en `workflows-lint.yml`
(nuevo step "Quota policy") y en el batch del hook pre-push (JD-A-001, gate
con fixtures RED/GREEN en `scripts/check-workflow-triggers.test.mjs`).

### Manual dispatch: bloqueado con un matiz

Un `workflow_dispatch` activa el job `policy-guard`, que termina con `exit 1` y
un mensaje indicando cómo ejecutar fuera de cadencia. **Matiz medido**: un job
que falla no cancela a sus hermanos — en seis workflows (`dead-code`,
`dry-gate`, `env-sync`, `performance`, `skills`, `workflows-lint`) el job real
carece de guarda `schedule` y corre también en dispatch (~checkout + install).
No es la vía de tests caros, pero no es gratis: úsalo solo cuando el escape
hatch de abajo no alcance.

El guardián vive en un único workflow reutilable `.github/workflows/_policy-guard.yml` (fuente única de verdad) que todas las gates invocan con `uses:`. Su mensaje de rechazo incluye la razón de cuota (2,236 min usados en septiembre 2026 sobre los 2,000 del Free plan) y enlaza a esta runbook. El workflow reutilable declara explícitamente `permissions: contents: read`. El nombre visible del job (`CI policy block (schedule only)`) se mantiene en el callable, no en los llamadores.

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

### Tensión sin señal pre-merge y la respuesta: gate local

La cuota prohíbe triggers de pull_request para tests, así que no hay señal de que los
tests pasen antes de un merge. Esto es intencional: cada push/PR con 16 checks en
hosted habría consumido ~20 min, y la cuenta ya estaba bloqueada en septiembre 2026.

La respuesta es un gate local que corre solo los tests afectados por lo que se empuja.
No cuesta nada en Actions:

- `pnpm check:affected-tests` — ejecuta manualmente el gate (lee stdin o usa `--range` /
  `--files`).
- `--dry-run` — imprime el plan sin ejecutar nada (útil para verificar qué se ejecutaría).
- `--range <base>..<head>` — compara un rango de commits (ej: `HEAD~3..HEAD`).
- `--files <path ...>` — lista archivos manualmente.

El gate usa `vitest --related` para web/worker (selección granular por dependencias);
~7 s medidos para web, ~22 s para contratos. Si `vitest related` no encuentra archivos
de test, escala automáticamente a la suite completa. El gate nunca bloquea cuando no
puede determinar los archivos cambiados (fail-open) — solo bloquea en un fallo real
de tests.

Para el push, el gate se ejecuta automáticamente en el hook pre-push (después de
type-check y antes del DRY gate). Ver `docs/HOOKS-INVENTORY.md` para detalles.

### Cron es best-effort

GitHub documenta delays de 5–30 minutos para cron; reportes de la comunidad 2026 muestran horas (este repo midió 6.5 h de delay el 2026-09-28). La cadencia, no la precisión, es el contrato.

## Quota math (free tier, hosted only)

Fuente: [docs.github.com/en/actions/concepts/billing-and-usage](https://docs.github.com/en/actions/concepts/billing-and-usage), verificado 2026-09-28.

- **2,000 min/mes** incluidos (Linux x1 multiplier, private repos)
- Sweep completo medido (noviembre, API de timing sobre los 169 runs): ≈ 209 min/mes — 1,2 min/run de media porque la mayoría de los runs son los gates baratos; el sweep pesado mensual completo está dentro de esa cifra
- Presupuesto diciembre estimado: ~209 min (schedule) + ~115 min (dependabot weekly) ≈ 325 min ≈ 16% de la cuota
- **Dependabot (2026-12-01): de daily a weekly** — sus update runs ejecutan Actions
  en repos privados y facturan contra la cuota (medido noviembre: 129 runs ≈ 802 min,
  avg ~400 s/run). Weekly ≈ 1/7 (115–120 min/mes). Las security updates no
  dependen del intervalo. Medición completa de noviembre (API de timing,
  todos los runs): PR type-check 2 010 runs ≈ 1 050 min (retirado, ver arriba),
  schedule 169 runs = 209 min, dependabot 129 runs = 802 min. Total ≈ 2 060 min
  — coherente con los ~1 800 min de los primeros 11 días documentados arriba.
- Sin un payment method válido, el uso se **bloquea** una vez que se agota la cuota — esto no afecta el uso de la cuota incluida, pero sí cualquier excedente
- Los runners self-hosted son gratuitos, pero **ya no existen** en este repositorio (decisión 2026-09-28, supraseda decisiones anteriores)

### ¿Por qué está bloqueado el hosted?

La cuenta actualmente falla antes del step 1 con la anotación de GitHub: "recent account payments have failed or your spending limit needs to be increased". Para diagnosticar:

1. Ir a **Settings → Billing & plans**
2. Verificar usage-vs-quota (si usage está en 2,000 min, el reset mensual lo libera)
3. Verificar cualquier alerta de pago (que debe arreglarse manualmente)

No podemos leer esto de forma no interactiva (`gh auth refresh -s user` requiere intervención del user).

### Límites relevantes (docs.github.com/en/actions/reference/limits)

- 6h por job (workflow puede configurar menos; este repo usa `timeout-minutes`)
- Archivo de workflow ≤ 500KB
- Matrix ≤ 256 jobs
- Cache ≤ 10GB/repo

## Historial (lecciones y prácticas ya no vigentes)

#### deploy-worker.yml: workflow retirado (2026-09-22 → 2026-09-28)

El workflow `deploy-worker.yml` existió del 2026-09-22 al 2026-09-28 como camino
authoritativo de deploy para el worker service a través de GitHub Actions hosted.
Fallo desde 2026-09-24 y fue retirado el 2026-09-28 (tercer mensaje) porque:

1. Los hosted runs están bloqueados por billing (ya no ejecuta nada).
2. El director decide que **no debe usarse GitHub Actions para deploys**, como en
   agosto: los deploys regresan a las integraciones (Railway → GitHub→Railway
   integration, Vercel → integración Vercel verificada en vivo con un Preview por
   push hoy).
3. Esto elimina toda razón para mantener un runner self-hosted local.

**Caveat:** La integración GitHub→Railway se encontró previamente no confiable en
este proyecto (saltó deploys y dejó producción 234 commits atrasada). El director
debe confirmar en el dashboard de Railway que **Auto-deploy está habilitado** para
el servicio worker; no se puede verificar desde el repositorio (no existe webhook
de repo).

Deploys de Vercel funcionan normalmente por integración: hoy hay un deploy `Preview`
por push (ej. sha `3fa8c5ca`), verificable en `https://api.github.com/repos/{repo}/deployments`.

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