# Tarea — Autoscale de Runners de CI y reparación de bdd-mutation

## Qué

1. Crear `scripts/runner-autoscale.ps1` — controlador PowerShell que inicia/apaga runners de GitHub Actions según la cola de trabajo.
2. Crear `docs/runbooks/ci-runners.md` — runbook en español explicando el modelo de runners auto-alojados.
3. Arreglar `.github/workflows/bdd-mutation.yml` — cambiar `runs-on` a `self-hosted, windows-local`, añadir `--frozen-lockfile`, forzar `shell: bash` en el step de mutation.
4. Registrar la tarea en `odd/tasks/ci-runner-autoscale.md` (este archivo).

## Por qué

- Los runners auto-alojados se iniciaban por Startup del Menú Inicio, quedando siempre encendidos incluso sin trabajo. Con ~73 MB + 0.17% CPU cada uno en idle, es desperdicio innecesario.
- `bdd-mutation.yml` ejecutaba contra `ubuntu-latest` — pero los hosted runners están deshabilitados en esta cuenta, así que el workflow nunca arrancaba (runner vacío, cero steps).
- Se necesita un mecanismo on-demand que arranque runners solo cuando hay trabajo y los apague tras 10 min de inactividad.

## Dónde

| Archivo | Acción |
|---|---|
| `scripts/runner-autoscale.ps1` | Nuevo — controlador principal |
| `docs/runbooks/ci-runners.md` | Nuevo — runbook en español |
| `.github/workflows/bdd-mutation.yml` | Modificado — `runs-on`, `--frozen-lockfile`, `shell: bash` |
| `odd/tasks/ci-runner-autoscale.md` | Nuevo — registro de tarea (este archivo) |

## Verificación

- Ejecutar el script en modo `-DryRun` y comprobar que lee la API real de GitHub sin cambiar estado.
- Verificar que `gh` está en PATH.
- Parsear el `.ps1` con el parser de PowerShell y el `.yml` con PyYAML (vía WSL).
- Confirmar `git status --short` y `git diff --stat`.