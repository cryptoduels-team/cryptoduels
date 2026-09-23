# Endurecer el cableado WSL de los gates de análisis estático

## Contexto

La review nativa `review-204301262e5ecdc1` aprobó el cableado inicial de WSL
(que hizo real el gate de Slither) y dejó **16 advisories informativos**, de los
cuales los más sustantivos apuntan todos al mismo sitio: el cableado del
workflow a WSL. No bloquean ni reabren el linaje (ya quemado), pero varios
señalan **defectos reales** que conviene pagar ahora.

## Evidencia recogida antes de escribir

| Hecho | Verificación |
|---|---|
| `wsl --` **sí** propaga el exit code | `exit 7` dentro → `wsl` devolvió 7; comando inexistente → 127 |
| `slither-check-upgradeability` **no existe** en la distro | `command -v` → NO EXISTE; el venv sólo tiene `slither` |
| `/mnt/y/cryptoduels` está **hardcodeado** en el workflow | `slither.yml:65` contiene la ruta literal del disco |
| `wslpath -a 'Y:/cryptoduels'` → `/mnt/y/cryptoduels` | resuelve la ruta sin hardcodear nada |
| El header promete cobertura de *upgradeability* | `git log -S'upgradeability'` → la palabra la añadió `508c1aa5` (el comentario), nunca hubo un paso |
| El runbook enlaza un symlink inexistente | `slither-check-upgradeability` aparece en el runbook y no fue creado |
| `--exclude-dependencies` vs `--filter-paths` | El header dice uno y el comando usa el otro |

## Alcance

1. **Script propio del repo** `scripts/ci/slither-wsl.sh`: sin rutas del disco ni
   del host, `set -euo pipefail`, resumen de hallazgos por impacto en stdout y en
   el job summary de GitHub cuando está disponible.
2. `slither.yml`: invocarlo resolviendo la ruta con `wslpath -a` desde
   `$GITHUB_WORKSPACE`; corregir el header (quitar la promesa de upgradeability,
   documentar la propagación del exit code ya verificada).
3. `aderyn.yml`: llevar el aviso de skip también al **job summary** (hoy sólo hay
   una anotación fácil de perder).
4. `type-check.yml`: eliminar la duplicación literal de la lista de `paths`
   entre `pull_request` y `push` (riesgo de deriva: divergir bajo-gatea en silencio).
5. `docs/runbooks/wsl-setup.md`: quitar el symlink falso, apuntar al script como
   fuente única y declarar honestamente el hueco de *upgrade safety*.
6. `contracts/test/commit-reveal-resolver.test.ts`: el comentario del cast está
   repetido.

## No-objetivos

- No se reintenta Aderyn: su crash es un bug upstream ya reproducido en Linux.
- No se añade SARIF: Slither 0.11.6 no lo emite de forma nativa; el artefacto
  JSON es el honesto y el comentario ya no promete lo contrario.

## Criterio de cierre

`turbo run type-check` 5/5, tests de contratos en verde, `slither` por WSL con
exit 0 y su resumen impreso, y los 4 workflows validados como YAML.
