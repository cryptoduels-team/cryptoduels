# Task: Evidence integrity — gates that can fail, ledgers that match the chain

## Origen

Continuación de la sesión que cerró 5702/5703. Cuatro frentes abiertos, todos de
la misma familia: **una afirmación del repositorio que no se corresponde con lo
que ocurre de verdad**.

## Hallazgo 1 — los gates de CI no pueden fallar (el grave)

**Diagnóstico de la sesión anterior: equivocado.** Concluyó "la pérdida está en la
capa de shell" y propuso `defaults: run: { shell: bash }` como *hipótesis*. La
medición de esta sesión identifica la causa real y sube la severidad.

### Dónde se pierde el código de salida (medido)

| Invocación | ¿Propaga el fallo? |
|---|---|
| Git Bash → `pnpm` (lanzador POSIX `.../pnpm/bin/pnpm`) | **sí** (exit 1) |
| `cmd /c pnpm ...` → `pnpm.cmd` | **no** (exit 0) |
| PowerShell → `pnpm` (resuelve a `pnpm.cmd`) | **no** (exit 0) |
| `PNPM_SHIM_BYPASS=1` → PowerShell | exit 1, **pero el comando no se ejecuta** (ruta obsoleta cocida en el shim) — no es un arreglo |

- `pnpm.cmd` es el shim de pnpm 12: `@SETLOCAL` → `.pnpm-shim-v1.exe --shim pnpm …` → `@EXIT /B`.
  El ejecutable devuelve 0 aunque pnpm falle.
- El shell por defecto del runner es **Windows PowerShell 5.1** (`pwsh` no está
  instalado — `WhichUtil` cae a `powershell`): confirmado en el código del runner
  (`ScriptHandler.cs`, v2.337.0) y en el log (`shell: …\powershell.EXE -command ". '{0}'"`).
- Por tanto **todo `run:` que invoque `pnpm` sin `shell:` explícito pasa en verde
  aunque pnpm falle**. La plantilla del runner (`FixUpScriptContents`) sí añade
  `if ((Test-Path -LiteralPath variable:\LASTEXITCODE)) { exit $LASTEXITCODE }`,
  pero lee un `$LASTEXITCODE` que el shim ya dejó en 0: **no hay guarda posible
  que arregle esto desde el script**.

### Prueba de que ocurrió

Job `108606594212` (run `36314524152`), **todos los pasos `success`**:

- `Run contract tests` (`run: pnpm test`): el log imprime `404 passing`, `4 failing`,
  `[ELIFECYCLE] Test failed.` → paso **success**.
- `Type-check contracts` (`pnpm --filter contracts exec tsc --noEmit`): 26 errores
  TS y `Error: ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL` → paso **success**.

### Alcance

Auditoría propia (`.github/workflows/`, 2026-09-27): **53 pasos invocan `pnpm`;
49 sin `shell` explícito**, repartidos en 12 workflows. Incluye `Install
dependencies` y `Build` de casi todos los jobs, `pnpm audit`, `pnpm exec graph
test`, `pnpm run storage:check`, `pnpm test`.

### Arreglo

1. `defaults: run: { shell: bash }` a nivel de workflow en los 12 workflows con
   pasos `pnpm`. Git Bash es lo que resuelve `shell: bash` en este runner
   (`C:\Program Files\Git\usr\bin\bash.EXE --noprofile --norc -e -o pipefail`,
   medido en el log del job `108623911609`) y resuelve el lanzador POSIX de pnpm,
   no el shim roto.
2. Control negativo permanente en `contracts-tests.yml`: una sentencia que DEBE
   fallar y que falla el job si no falla. Sin esto, un cambio de runner vuelve a
   convertir el gate en decorativo y nadie se entera.
3. `docs/runbooks/ci-exit-code-channel.md` con el mecanismo, la hipótesis
   refutada y el comando para re-verificar.

### Nota sobre tres comentarios existentes

`aderyn.yml:52`, `slither.yml:109` y `bdd-mutation.yml:74` afirman que en este
runner `shell: bash` resuelve al shim de WSL (`WindowsApps\bash.EXE`) y falla.
La medición de hoy dice otra cosa para `shell: bash` (Git Bash). No se tocan esos
jobs: no se reproduce su contexto y su `shell: powershell` es correcto para lo que
hacen. Queda registrado en el runbook como divergencia sin resolver.

## Hallazgo 2 — el ledger de la bóveda nombra una implementación que ya no lo es

Medido contra Saigon (chainId 202601):

| Dato | Valor |
|---|---|
| Proxy `0xf46e56fd…` — slot ERC-1967 | `0x80f75706c2cae96c9bba08984108a1beeda29b35` |
| `deployments/saigon/CryptoDuelsVault_Implementation.json` | `0x5b8b1ae7aba60e83456ee459552d2b0ad6120fe0` (V5, 2026-08-20) |
| Código del proxy en la chain vs `CryptoDuelsVault_Proxy.json` | **coincide** (855 bytes) |
| Funciones del artefacto actual ausentes en la impl viva | 2/67: `requestDuelSeed(uint256)`, `resolveSkillDraw(uint256,bytes32)` |

Consecuencias reales:

- El registro de implementación es de hace ~5 semanas y **nada lo detecta**: el
  test `deploy-invariants.test.ts` sólo compara el proxy (`CryptoDuelsVault.json`)
  contra `ADDRESSES`, así que un `_Implementation.json` obsoleto pasa desapercibido.
- `scripts/manual-upgrade-v5.mjs` y `scripts/upgrade-vault.ts` llevan cocidas
  direcciones de implementación retiradas (`0x5b8b1ae7…`, `0x5b25b34c…`) y
  llaman `upgradeToAndCall` sin el gate `activeDuelCount == 0` que sí tienen los
  scripts v7–v10: **ejecutarlos degrada la bóveda viva**.
- La impl viva no tiene `requestDuelSeed`/`resolveSkillDraw`, que HEAD sí usa:
  el rail Saigon está desalineado con el source actual. Eso exige un **upgrade
  deploy** (clave de operador + gate), decisión del director, no un cambio de código.

### Arreglo

- Ledger explícito y medido (`deployments/saigon/implementation-ledger.json` + README)
  separando "lo que está desplegado" de "el snapshot de artefacto que quedó en el repo".
- `contracts/scripts/verify-deployment-ledger.ts`: lee el slot ERC-1967 en la chain,
  compara con el ledger y con el artefacto compilado (immutable-aware) y **falla**
  cuando discrepan. Es el gate que faltaba para esta clase.
- Retirar los dos scripts de downgrade.

## Hallazgo 3 — la política de code freeze promete automatización que no existe

`docs/security/code-freeze.md` declara "Automated gates (CI)" con una tabla de 8
workflows "MUST pass before any deploy". No existe ningún workflow que enforza el
freeze, ni fan-in de gates, ni comprobación antes de un deploy. Un gate "de espera"
en un runner único haría deadlock. Alinear el documento con lo que hay y decir en
voz alta qué es proceso y qué es automatismo.

## Hallazgo 4 — tres silencios deliberados

| Sitio | Qué es | Decisión |
|---|---|---|
| `aderyn.yml:123` | `upload-artifact` del JSON, `if: always()` | justificado: subida best-effort; falta el comentario que lo dice |
| `e2e.yml:173` | specs advisory no bloqueantes | justificado por diseño documentado en el propio archivo |
| `subgraph.yml:86` | `pnpm exec graph test` | **gate muerto**: `Error: Failed to get matchstick binary: Unsupported platform: Windows_NT`. No puede pasar ni fallar; el `continue-on-error` esconde ruido, no riesgo |

## Criterios de aceptación

- [x] 12 workflows declaran `defaults.run.shell: bash` con el comentario del mecanismo.
- [x] Control negativo en `contracts-tests.yml`, y su ejecución observada (verde cuando el canal funciona).
- [x] Runbook con el mecanismo medido, la hipótesis refutada y el comando de re-verificación.
- [x] Ledger de implementación medido + script verificador + scripts de downgrade retirados.
- [x] `code-freeze.md` sin afirmaciones falsas de automatización.
- [x] `continue-on-error` auditado: cada uno con motivo medido o eliminado.
- [x] `tsc --noEmit` 0 errores en shared/worker/web/contracts; `biome check` limpio; `actionlint` limpio.
- [x] `pnpm lint` (biome, repo completo) en verde y con gate en `type-check.yml`.

## Pendiente medido, no arrastrado en silencio

**`contracts/**` queda fuera del alcance de Biome.** `biome.json` incluye
`apps/`, `packages/`, `specs/`, `scripts/`, `skills/` y `.pi/`, pero no
`contracts/`. Medido el 2026-09-27 añadiendo `contracts/**/*.ts` de forma
temporal al alcance: **81 errores + 83 warnings + 18 infos sobre 108 archivos**
(`assist/source/organizeImports` 20, `noUnusedVariables` 25 + `noUnusedImports`
28, `suppressions/unused` 15, `noUnsafeFinally` 2, y menores). No se aplica aquí:
164 diagnósticos en un workspace que nunca se linteó son una unidad de trabajo
propia, no un añadido de esta. La configuración se restauró y se verificó con
`git diff biome.json` (sin cambios).

**Tres comentarios de workflow afirman que `shell: bash` resuelve al shim de WSL**
(`aderyn.yml:52`, `slither.yml:109`, `bdd-mutation.yml:74`). La medición de esta
sesión los contradice para pasos con `shell: bash`, pero esos jobs siguen en
`shell: powershell` porque es lo correcto para los programas que ejecutan. No se
reescribe el comentario sin reproducir antes el contexto original.

**## Hallazgo 5 — el lint del repo no estaba en ningún gate

`pnpm lint` (`biome check .`) estaba en rojo sobre `main` y **ningún workflow lo
ejecutaba**: la CI solo invocaba biome en dos rutas estrechas
(`.pi/extensions` y `scripts/skills skills`). Medido el 2026-09-27:
**9 errores, 5 warnings, 7 infos**, más un `deserialize` porque `biome.json`
declaraba el schema 2.5.13 con la CLI 2.5.14 instalada. Al corregirlo por primera
vez apareció la deuda acumulada desde siempre, porque nada la miraba.

Es la misma clase que el canal de exit codes: un gate que no existe no puede
fallar. El arreglo son los diagnósticos más un paso `pnpm lint` en el job de
`type-check.yml` (workflow existente; la restricción del proyecto prohíbe crear
workflows nuevos), cuyo nombre de check no se toca porque la protección de rama
lo exige.

El rail Saigon no puede correr HEAD.** La implementación viva no expone
`requestDuelSeed` ni `resolveSkillDraw`, que HEAD sí usa. Requiere un upgrade
deploy con la clave del operador; los datos están en `upgradeRequired` de
`contracts/deployments/saigon/implementation-ledger.json`. Es una decisión del
director, no un cambio de código.

## Hallazgo 6 — el escaneo de secretos de pre-push no puede fallar

Medido el 2026-09-27 al empujar: `trufflehog filesystem --no-update --only-verified`
sale con código 0 aunque encuentre secretos verificados. El hook imprimió
"TruffleHog: no verified secrets found." mientras el propio log de trufflehog
reportaba `verified_secrets: 2`. El flag que lo hace honesto es `--fail` ("Exit
with code 183 if results are found"), y no estaba. La guarda `if ! trufflehog`
nunca podía dispararse.

Los dos hallazgos son la clave pública de Sepolia que forge-std lleva en
`StdChains.sol` (`b9794ad1…`), y llegan a este árbol solo por artefactos de build
sin versionar que incrustan el código fuente compilado: `contracts/out-foundry/`
(`.gitignore` 69) y `crytic-export/` (`.gitignore` 138). **No hay fuga**:
`git grep` sobre HEAD no encuentra la cadena en nada versionado. Aun así el gate
tenía que ser honesto, así que ahora lleva `--fail` y esos dos directorios entran
en la lista de exclusiones; sin esa exclusión, un gate honesto bloquearía cada
push por una clave pública de una dependencia.

El escaneo de CI no tiene este problema: `secret-scan.yml` usa gitleaks con
`--exit-code 1`.

Control negativo, que es la prueba de que ahora puede fallar: con `--fail` y sin
la exclusión de `out-foundry`, trufflehog sale **183** sobre este mismo árbol.

Lo que el gate honesto destapó al primer intento

Con el canal de exit codes arreglado, `Contract Tests` falló por primera vez en
lugar de pasar en verde (job `108637049268`, run `36325385213`): **406 passing,
3 failing**, los tres con `ERR_MODULE_NOT_FOUND` sobre
`contracts/node_modules/@cryptoduels/shared/dist/types/...`. `packages/shared/dist`
no existe en un checkout limpio, así que los tres suites
(`game-parity.test.ts`, `security/self-match.test.ts`,
`invariants/resolver.property.test.ts`) no podían importar el paquete compartido.

Es la misma clase que este workflow ya había corregido para su paso de
type-check, y el mismo mecanismo la resuelve: `turbo.json` declara `test` con
dependsOn: ["^build"]. El paso pasa a `pnpm exec turbo run test --filter=./contracts`.

Lo importante es el orden de los hechos: el paso llevaba fallando desde que el
paquete compartido dejó de exportar fuentes, y **no se supo hasta que el código de
salida llegó al runner**. El control negativo del propio job concluyó `success`
(canal sano) y el paso de tests reportó
`Process completed with exit code 1`; los pasos 9-11 quedaron `skipped` en vez de
verdes. Un gate honesto no solo deja de mentir: dice dónde estaba el problema.

## Decisión de contrato aplicada: juegos rápidos no se eligen, juegos de habilidad sí

Decisión del director (2026-09-27): en juegos rápidos el jugador no elige nada — los
dos jugadores entran en un único bucket y el worker asigna el juego concreto **una
vez por pareja, en el momento del emparejamiento, con aleatoriedad criptográfica**
(`crypto.randomInt` sobre `INSTANT_GAME_TYPES`, ya implementado en
`apps/worker/src/matchmaking/instant-game-picker.ts`). En juegos de habilidad el
jugador sí elige: ajedrez o Pong, más el tier.

Consecuencia: `queue:join.gameType` solo puede llevar **preselección de juego de
habilidad**. El rango `min(0).max(4)` estaba declarado en dos sitios
(`apps/worker/src/ws/schemas.ts`, `packages/shared/src/schemas/ws-messages.ts`) y
un tercer validador más permisivo vivía en la capa de comando
(`join-queue.ts`, `Object.values(GameType)` = 0..5). Ahora el conjunto permitido se
declara una sola vez, en el paquete compartido, a partir de la constante que ya
existía (`SKILL_GAME_TYPES`), y los tres puntos lo leen.

También se corrigió un comentario del protocolo que afirmaba `gameType = 0 =
instant pool`: el modo instantáneo se expresa **omitiendo el campo**, y un `0`
explícito era tratado por `join-queue.ts` como una cola concreta de cara o cruz.
La prueba de propiedades, que derivaba su invariante del enum entero, ahora asert
el conjunto declarado e incluye un caso negativo que fija la decisión.

## Hallazgos informativos de la review de `83cd950e` (pendientes, no silenciados)

La review nativa de `83cd950e` (`review-6225ebf325645a59`, tier high, 4 lentes) cerro en
**approved** con 5 hallazgos que el proveedor declara *informativos*: ninguno abrio correccion,
ninguno reabre la review, y no existe transicion de correccion para este candidato. Se dejan
aqui con su ubicacion exacta para que no se pierdan:

| id | lente | severidad | ubicacion | lectura preliminar |
|---|---|---|---|---|
| `R2-contradictory-shell-note` | readability | **WARNING** | `.github/workflows/aderyn.yml:64-70` | dice "the only usable interpreter": sobre-extiende, porque bash existe y es el default del archivo. Lo exacto es "el unico interprete que puede ejecutar este cuerpo". |
| `R2-duplicated-shell-rationale` | readability | SUGGESTION | `.github/workflows/bdd-mutation.yml:86-93` | repite la justificacion que el bloque `defaults:` del propio archivo ya explica 50 lineas arriba. |
| `R2-runner-specific-implicit` | readability | SUGGESTION | `.github/workflows/slither.yml:123-128` | la dependencia del runner concreto queda implicita. |
| `R3-comment-doc-reference` | reliability | SUGGESTION | `.github/workflows/aderyn.yml:69-72` | el puntero al runbook apunta al archivo, no a la seccion. |
| `R3-slither-comment-consistency` | reliability | SUGGESTION | `.github/workflows/slither.yml:123-127` | difiere en forma de los otros dos comentarios del mismo tipo. |

**Por que no se toco el codigo ahora.** El cierre de la review solo expone ids y ubicaciones,
no el texto del hallazgo. Editar tres comentarios a ciegas —y sobre el aviso— seria corregir sin
saber que senalo la lente, y el proveedor declara literalmente que estos hallazgos "are separate
later work, never as a reason to re-run review on this candidate". Siguiente unidad de trabajo,
con su propia review: leer el texto completo del hallazgo, corregir los tres comentarios juntos
(el "only usable interpreter" por "only interpreter that can run this body", y quitar del paso la
justificacion que el bloque `defaults:` ya da), y nada mas.
