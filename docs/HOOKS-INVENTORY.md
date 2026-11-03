# Inventario de Hooks

> **Clase: F (ficha técnica)**
>
> Fuente única de verdad para cada hook de enforcement en este repositorio.
> Última verificación: 2026-10-27 (layer 3: staged token-budget gate añadido al
> pre-commit; layer 1: ecc-adapted-rules — config-guard,
> no-verify-guard y evidence-gate portados de ECC; layer 1: lockfile-edit-guard
> desde 2026-09-30).

## Qué cuenta como un hook

Un **hook** es una automatización conectada a la ejecución de un paso: bloquea o
avisa en runtime sin que el agente decida si cumplir (bloquear un push a
`main`, una escritura con secretos, una ruta destructiva, la forma de un mensaje de commit).

Una **skill** es conocimiento: instrucciones que el agente lee y puede seguir. Las
skills no pueden hacer enforcement, así que una regla de enforcement nunca debe residir solo en una skill.
Si alguna automatización con forma de hook se encuentra dentro de `.pi/skills/`, corresponde
aquí en su lugar.

## Layers activos

| # | Layer | Ubicación | Se ejecuta para | Mecanismo |
|---|-------|-----------|-----------------|-----------|
| 1 | Guard de tool del agente | `.pi/extensions/hooks-guard.ts` | Sesiones del agente Pi en este repositorio | hook `tool_call` (bash, write, edit) |
| 2 | Tabla de permisos del agente | `~/.pi/agent/extensions/permission-guard.ts` (global) | Sesiones del agente Pi en cada proyecto | hook `tool_call` (bash ask-list, read deny-list) |
| 2b | Guardrails del harness | extensión `gentle-pi` `gentle-ai.ts` (global, package-owned) | Sesiones del agente Pi en cada proyecto | hook `tool_call` (hard deny-list + 5 comandos guardados) |
| 3 | Git hooks | `scripts/hooks/*.sh` vía `simple-git-hooks` | humanos **y** agentes | protocolo de hook de git |

El layer 3 es el único que también cubre a un humano escribiendo `git push` directamente,
y el único con un hard file-size gate.

### Layer 1 — `.pi/extensions/hooks-guard/index.ts`

| Guard | Aplica a | Acción | Bloquea / avisa sobre |
|-------|----------|--------|----------------------|
| secrets-guard | `write`, `edit` (content) | block | private keys, tokens AWS/GitHub/provider, bloques PEM, JWTs, strings de conexión con credenciales, webhooks Slack/Discord, passwords hardcodeadas, `eval` dinámico, `innerHTML` inseguro |
| file-guard | `write`, `edit` (path) | block | `*.env` / `.env*`, private keys y keystores, `solcInputs`, `node_modules`, `.next`, `dist`, `contracts/artifacts`, `contracts/cache`, **lockfiles generados** (`pnpm-lock.yaml`, `package-lock.json`, `npm-shrinkwrap.json`, `yarn.lock`, `bun.lock[b]`, a cualquier profundidad) |
| git-conventions-guard | `bash` | block | `git push` sobre `main`/`master` (cualquier forma, incluyendo chained commands), `npm`/`yarn` (usar pnpm), **mutación de lockfile vía shell** (redirección `>`/`>>`, `sed -i`/`perl -pi`, `tee`, destino de `cp`/`mv`) — lector (`git diff`, `grep`, `pnpm install`) sigue permitido |
| config-guard | `write`, `edit` (path) | block | configs activas de lint/format: `.eslintrc*`, `eslint.config.*`, `.prettierrc*`, `prettier.config.*`, `.stylelintrc*`, `stylelint.config.*`, `commitlint.config.*`, `oxlint.config.*` — el agente arregla el código, no relaja el check |
| no-verify-guard | `bash` | block | `git --no-verify` (commit/merge/push) y overrides `git -c core.hooksPath=` (formas separada y adjunta) — la capa 3 no se salta |
| evidence-gate | `bash` (destructivo) + tracking de `read`/`grep`/`glob` | block | `rm` de paths fuente no leídos (dirs generados exentos), `git restore`/`git checkout --` de cambios no leídos, y descartes repo-wide (`git reset --hard`, `git clean -f…`) sin ninguna lectura previa en sesión |
| code-hygiene | `write`, `edit` (content) | warn | `console.log`, `debugger`, `forwardRef`, `TODO` sin issue ref, archivo cruzando 400 líneas |
| search-guard | `bash` | block + warn | **grep recursivo**: bloquea `grep -r`/`-R`/`--recursive` nombrando tgrep/rg/git grep como reemplazo. **Avisa** cuando `tgrep` responde desde un índice sin servidor vigilando (resultados silenciosamente viejos) o sin índice |

Ambos guards de seguridad **fallan closed**: si el propio guard lanza, la tool call
se bloquea en lugar de permitirse.

El markdown está exento de los escaneos de content (docs cita formatos de key legítimamente).

**ecc-adapted-rules (2026-10-11).** Tres patrones portados de los hooks de Claude
Code de ECC (`config-protection`, `block-no-verify`, subset destructivo de
`gateguard-fact-force`), reimplementados contra nuestra API sin código ni
dependencias de ECC (política ADR-0020: portar el patrón, no el código). Viven en
`hooks-guard/ecc-adapted-rules.ts` (reglas puras) y se cablean en `index.ts`.
Notas de diseño honestas:

- **Solapamiento con layer 2.** La tabla `deny` de `permission-guard` ya bloquea
  `git reset --hard`, `git clean -f`, `git checkout .` y `rm -r*` en esta máquina,
  así que para esas clases el evidence-gate es redundante en sesión. Se mantiene
  porque (a) esta capa **viaja con el repositorio** y layer 2 es de máquina, y
  (b) aporta cobertura neta donde layer 2 no lista: `rm` simple (sin `-r`), y
  discard dirigido (`git restore <paths>`, `git checkout -- <paths>`).
- **Condicionales, no absolutos.** A diferencia de layer 2, el evidence-gate se
  *abre* con evidencia: una lectura previa del archivo, de su directorio ancestro
  o de un archivo dentro del objetivo (match de subsecuencia contigua de
  segmentos, tolerante a read absoluto Windows vs target relativo) habilita el
  comando. Los dirs generados (`node_modules`, `dist`, `.next`, `coverage`,
  `artifacts`, `cache`, `.turbo`) quedan exentos de gate: regenerables.
- **Estado de sesión.** El buffer de lecturas vive en la factory de la extensión
  (cap 100, FIFO), sin estado en disco. Heurística por diseño: no pretende
  parsear shell completo ni resolver expansiones `$VAR`/`$(...)` en targets.

**lockfile-edit-guard (2026-09-30).** Un lockfile es un artefacto generado: su
único escritor legítimo es `pnpm install`. La detección en bash, ahora en
`hooks-guard/lockfile-rules.ts`, es gramaticalmente precisa por Bash Manual §3.6
(fd-dup vs. both-streams, `>&word`), GNU sed 4.10 §2.2 (`-Ei`, `-iE`, `-fix`)
y perlrun (`-spi.orig`, `-n0e`), con tokens conscientes de comillas y separación
por cualquier whitespace (espacio, tab). No pretende parsear shell completo (un
`node -e "fs.writeFileSync(...)"` no se detecta). Las limitaciones actuales:
wrappers (`xargs tee`), backslash escapes dentro de comillas, switches de perl
tras el archivo de programa no se detectan, y expansiones de variables o command
substitution (`$VAR`, `$(...)`) en el objetivo no se resuelven. Esta capa bash es
una heurística y NO constituye una seguridad perimetral — la red de seguridad
real es layer 3 + CI: el lockfile pasa por `pnpm install --frozen-lockfile` en
todos los workflows, y `pre-push` cubre el file-size gate. La capa de
conocimiento (regla en `AGENTS.md`) y `.gitattributes` (`linguist-generated`,
diffs plegados en PR) completan el paquete.

**search-guard (2026-11-01, medido).** Reglas puras en `hooks-guard/search-rules.ts`,
cableadas en `index.ts`. Nace de una comparación medida en este árbol (3 151 archivos,
mejor de 3 ejecuciones): `tgrep` 27-36 ms, `rg` 38-42 ms, `git grep` 46-47 ms y
`grep -r` **29 545 ms** — recorre `node_modules`, `.git`, `.tgrep` y `.next`.
Por eso se bloquea **solo la forma recursiva**: `grep` en tubería, `rg`, `tgrep` y
`git grep` quedan permitidos, porque cada uno cubre un caso que los otros no
(rutas ocultas o ignoradas, `--no-index` cuando no hay servidor, y "qué está
rastreado por git" respectivamente). Bloquear el binario entero habría dejado sin
salida de emergencia al propio agente.

El aviso de frescura existe por una medición concreta: con un índice construido y
**sin servidor**, un token añadido después de indexar **no aparece** y la búsqueda
sale con éxito. Un "no hay coincidencias" falso es peor que uno lento. El aviso se
emite como máximo una vez por minuto (la sonda `tgrep status` cuesta 28 ms) y
nombra la continuación ejecutable: `tgrep serve .` o `rg`.

Limitaciones, igual que el resto de esta capa: no resuelve alias, funciones ni
expansiones (`$CMD -r`, `bash -c "grep -r ..."`), y solo mira la palabra de comando
literal de cada segmento.

### Layer 2 — tabla de permisos (extensión global)

`~/.pi/agent/extensions/permission-guard.ts`, configurado por
`~/.pi/agent/permissions.json` (`allow` / `ask` / `deny`, match de prefijo aplicado a
cada segmento del comando, así que `cd x && git commit` se inspecciona por partes). Editar el
JSON se detecta en la próxima tool call; no necesita reinicio.

| Fuente | Regla | Acción |
|--------|-------|--------|
| built-in | `rm -rf`, `rm -fr`, `dd if=`, `mkfs`, `format `, `chmod 777`, `chmod 0777`, `sudo` | ask (block en headless) |
| config `allow` | `git commit` | silent |
| config `ask` | `git rebase`, `git commit --amend`, `git worktree remove`, `pnpm publish`, `npm publish`, `pi remove`, `docker `, `sed -i`, `sudo` | ask (block en headless) |
| config `deny` | `git push --force`/`-f`/`--delete`/`-d`/`origin :`, `git branch -D`, `git reset --hard`, `git clean -f`/`--force`, `git stash drop`/`clear`, `git checkout -f`/`.`/`-- .`, `git tag -d`, `git update-ref -d`, `git reflog expire`, `git gc --prune`, `git filter-branch`, `git worktree remove --force`, `gh repo delete`, `gh release delete`, `rm -r`/`-R`/`-fr`/`-fR`/`--recursive`, `dd if=`, `mkfs`, `format `, `chmod -R 777`, `chown -R` | block, sin prompt, **sin override de sesión** |
| built-in | `read`: `.key`/`.pem`, `.env*`, `.ssh`, `secrets/`, `.aws/credentials`, `gh hosts.yml`, `.credentials`, `Library/Keychains`, `credentials.json` | deny |

- **Afirmación corregida.** Una revisión anterior indicaba que gentle-pi no envía ningún guard
  de permisos, "verificado: cero matches para force-push, `reset --hard`, `clean -fd`,
  `npm publish`, `chmod -R`, `chown -R`". Esa verificación fue errónea: cada uno de
  esos patrones vive en la extensión propia del package (el instalado
  `gentle-pi/extensions/gentle-ai.ts`), no en `~/.pi/agent/extensions/` donde
  la búsqueda se ejecutó. Ver layer 2b. Ambos layers interceptan `bash`: la lista `deny`
  aquí es la mitad no-interactiva, y los denies duros de layer 2b (force-push, `reset --hard`,
  `clean -fd`) son la mitad que ninguna config puede anular.
- **Memoria de sesión.** El dialog ofrece *Allow once* / *Always allow for this
  session* / *Deny*; el prefijo recordado suprime preguntas repetidas por el resto
  del proceso.
- **Headless.** Un match de `ask` bloquea, porque ningún humano puede responder; `allow` y
  los comandos no coincidentes aún se ejecutan. `git commit` solía estar en la lista built-in,
  lo que bloqueaba commits headless; ahora es una entrada de `allow` explícita.
- **Config malformada.** Se ignora con un warning mientras las protecciones built-in se mantienen
  activas; las entradas `ask` adicionales del archivo se pierden hasta que se corrige.
- **No interceptado.** Un comando bash que meramente *referencia* una ruta de secret
  (`cat .env`) no matchea la deny-list de read. Esa limitación de paridad es
  heredada de OpenCode y no cambió.

### Layer 2b — guardrails del harness (`gentle-pi`)

La extensión `gentle-ai.ts` dentro del package `gentle-pi` instalado (global, cada
proyecto) inspecciona cada tool call `bash` por su cuenta.

| Block | Detalle |
|-------|---------|
| Hard deny (ninguna config puede anular) | `rm -rf` sobre `/`, `~`, `$HOME`, `.`, `..`; `git reset --hard`; `git clean -fd`; `git push --force`/`-f`/`--force-with-lease` (tolerando flags globales de git); `chmod -R 777`; `chown -R` |
| Comandos guardados (las únicas 5 keys que conoce) | `gitPush`, `gitRebase`, `gitBranchDeleteForce`, `npmPublish`, `piRemove` |
| Config | `~/.pi/gentle-ai/runtime-guardrails.json` (global) más `<repo>/.pi/gentle-ai/runtime-guardrails.json` (project, merged on top). Un error de parseo en cualquier lado falla safe a "confirmar cada comando guardado". `GENTLE_PI_AUTONOMOUS_MODE=1` fuerza el modo autónomo con las acciones built-in |

- **El default es la trampa.** Sin archivo de config, `autonomousMode` es `false`, y en
  ese modo *cada* match de guardado es `confirm` — un `git push` plano incluido. Ese era
  el "por qué pregunta por un push?" recurrente de fricción, y la falsa afirmación de "no delegation"
  que esta sección reemplaza es por qué pasó sin rastrear.
- **Nuestra configuración** (`~/.pi/gentle-ai/runtime-guardrails.json`, máquina-local):
  `autonomousMode: true` con las cinco keys escritas explícitamente — `gitPush: allow`,
  `gitRebase: confirm`, `gitBranchDeleteForce: confirm`, `npmPublish: block`,
  `piRemove: confirm` — para que una actualización de package no cambie la policy silenciosamente.
- **Brecha.** `git push --delete` y `git push -d` matchean `gitPush`, así que `allow` pasaría
  ellos por esta layer; la `deny` de layer 2 es lo que los detiene. Ninguna layer matchea un
  flag global de git (`git -C repo push --delete`), la misma limitación de prefijo que layer 2
  documenta.
- **Gotcha: los hard denies son substring matches sobre el comando completo.** Escribir el
  pattern es suficiente para activarlos — un heredoc, un mensaje de commit o un `echo` que cite
  `chown -R` se bloquea aunque nada se ejecute. Autorizar tal texto con la file tool y pasarlo con `--file`,
  y mantener el literal fuera del shell command.

### Layer 3 — git hooks

Cinco hooks instalados por `scripts/hooks/install-hooks.mjs` (postinstall → `simple-git-hooks`).
El instalador es worktree-aware: en un worktree de git, `.git` es un archivo de puntero, así que el instalador detecta que `.git/hooks` no es un directorio y sale silenciosamente con 0 (los hooks ya viven en el directorio común). En un checkout normal, delega al CLI de `simple-git-hooks` y verifica que cada hook landed en `.git/hooks`. Si falla, falla loudly. Verificar con `pnpm test:hooks`.

| Hook | Chain |
|------|-------|
| pre-commit | PATH bootstrap → collect_staged → staged token-budget gate → Biome staged → supply-chain freshness → build-scripts allowlist → Railway IaC → audit-allowlist expiry → .only/.skip/.todo → storage-drift → doc-classifier → Solhint/Aderyn → GGA → TruffleHog |
| pre-push | PATH bootstrap → F3-G7 file-size gate → skills-layer gate → type-check → affected-tests gate → DRY new-clones (jscpd) → Semgrep → TruffleHog (pushed range) |
| commit-msg | PATH bootstrap → commitlint |
| post-merge | PATH bootstrap → `pnpm install` si lockfile/package.json cambiaron |
| post-checkout | PATH bootstrap → `pnpm install` si lockfile/package.json cambiaron en branch checkout (flag=1) |

#### Chain detallada de cada hook

**pre-commit** (`scripts/hooks/pre-commit.sh`):

1. **PATH bootstrap** — `scripts/hooks/path-bootstrap.sh`. Fallback al registry de Windows si `node` no está en PATH.
2. **collect_staged helper** — `scripts/hooks/collect-staged.sh`. Copia archivos staged al directorio destino preservando estructura de directorios (evita colisiones de basename en scans posteriores).
3. **Staged token-budget gate** — `scripts/hooks/check-staged-token-size.mjs`. Un archivo cuesta a un agente aproximadamente `bytes / 4` tokens leerlo, así que por encima de 5.000 tokens (20.000 bytes) deja de leerse entero: el agente lo hojea y la regla enterrada en la línea 700 deja de ser conocimiento. **Differential, misma regla que F3-G7**: solo bloquea el archivo que **este** commit empuja a través del presupuesto. 223 archivos rastreados ya lo superan (docs, skills, fixtures), así que un gate absoluto congelaría el repo y el equipo aprendería a saltárselo. Exentos: lockfiles, codegen y output de build, fixtures golden capturados, binarios, bundles minificados y restos de editor. **Markdown NO está exento**: la documentación es justo lo que un agente debe leer entera. El mensaje de error incluye los pasos de división, porque un gate que dice «demasiado grande» sin decir cómo dividir no enseña nada. Manual: `pnpm check:token-size <path…>` reporta de forma absoluta todo lo que ya está por encima.
4. **Biome staged check** — `biome check --staged` sobre archivos staged filtrados por extensión (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.json`, `.jsonc`, `.css`). Sin `eval`, el exit code de Biome decide. Warnings pasan (no es bloqueante). Si `pnpm` no está en PATH → skip + warn.
5. **Supply-chain freshness gate** — `scripts/hooks/check-new-deps.mjs`. Bloquea commits que añaden o bump dependencies con versiones publicadas hace menos de 7 días. Exceptions file: `scripts/hooks/dependency-exceptions.txt`. Si el lockfile está staged → `pnpm audit --prod --audit-level high`.
6. **Build-scripts allowlist gate** — `scripts/hooks/check-build-scripts-allowlist.mjs`. Bloquea dependencias con lifecycle scripts (install/postinstall) que no estén en `onlyBuiltDependencies` (pnpm 10.6+/12+). Fail-open si `node` falta.
7. **Railway IaC drift guard** — `scripts/check-railway-iac.mjs`. Assert de los invariantes de `.railway/railway.ts` antes de commitear. Fail-open si `node` falta.
8. **Audit-allowlist expiry gate** — `scripts/hooks/check-allowlist-expiry.mjs`. Parser `yaml` real (no regex scanner). 7 reglas: (R1) expiresAt fecha de calendario real; (R2) reviewDate fecha de calendario real; (R5) reviewDate ≤ hoy UTC + 1d (gracia de calendario del autor); (R3) intervalo exacto de 90 días (medianoche UTC); (R4) no expirado (`expiresAt ≥ hoy`); (R6) cada GHSA en `audit.ignore` tiene entrada de allowlist; (R7) cada entrada de allowlist está en `audit.ignore`. Fechas UTC canónicas con gracia de 1 día para el autor. Fail-closed con detalle del error subyacente (`err.message`). Si `node` no está en PATH → aviso explícito de que la política **NO se exige** en este commit (apunta a `scripts/hooks/path-bootstrap.sh`). Fundamento de política: ENISA *Secure by Design and Default Playbook* ("Risk Acceptance & Exceptions policy") y CISA *Defense in Depth* ("documenting any exceptions to security policy").
9. **.only/.skip/.todo policy** — `scripts/check-skip-todo-markers.mjs`. Bloquea `.only` sin remediar, `it.todo` sin marker `// TODO-SPEC:`, `test.skip(true,...)` sin marker `// BLOCKED-BY:`.
10. **Storage-drift gate** — `scripts/check-storage-on-dep-bump.mjs`. Si el commit bupa una dependency `@openzeppelin/*`, ejecuta el storage check para detectar AST drift.
11. **Solhint + Aderyn** — Si hay archivos `.sol` staged (`--diff-filter=ACMR`), corre `solhint` sobre staged files, luego Aderyn sobre producción contracts (`--highs-only`, custom detector check para `cryptoduels-player-single-duel` y `cryptoduels-vrf-callback-safety`). Aderyn crash → warn + skip; findings → block.
12. **GGA review** — `gga run` (provider leído de `.gga`, hoy `pi:nan/qwen3.6`). Si GGA CLI no está instalado → skip + warn. Si provider CLI no está → skip + warn. Si RULES_FILE no existe → skip + warn. Si falla → block.
13. **TruffleHog staged scan** — Solo si hay staged files (`--diff-filter=ACMR`). Usa `collect_staged` preservando estructura de directorios, `-x .trufflehogignore` (single exclude file). Si no hay staged → skip silencioso. Si collection falla → block. Si encuentra secreto verificado → block.

**pre-push** (`scripts/hooks/pre-push.sh`):

1. **PATH bootstrap** — `scripts/hooks/path-bootstrap.sh`.
2. **F3-G7 file-size gate** — `scripts/check-file-size.mjs`. Diferencial (ratchet): solo bloquea cuando el push mueve un archivo a través del threshold de 400 LoC. Los violadores preexistentes **no bloquean pero sí se reportan** en stderr, con su recuento y su límite: el silencio los hacía invisibles para siempre y el recuento no bajaba nunca (2026-11-02). Si el gate no pudo medir —ref ilegible, stream truncado— sale 0 pero escribe un `WARNING` explícito de que los archivos quedaron sin comprobar; antes ese caso era indistinguible de un pase limpio.
3. **Skills-layer gate** — `scripts/hooks/skills-gate-lib.sh` (`skills_layer_gate` + `push_touches_skills_layer`). Solo corre cuando el push toca una ruta de la capa de skills (`.pi/skills/`, `scripts/skills/`, `skills/`, `AGENTS.md`, `package.json`, `pnpm-lock.yaml`, `biome.json`, `.github/workflows/skills.yml` — idéntico al `paths:` del CI `skills.yml`). Cuando aplica, corre cuatro pasos en secuencia y se detiene en el primer fallo: (1) `pnpm run validate:skills` — schema/frontmatter; (2) `pnpm run test:skills` — tests de la capa; (3) `pnpm exec biome check scripts/skills skills` — linter del tooling; (4) `node scripts/skills/check-rules.mjs --baseline-from-ref <ref> --require-baseline` — reglas retargeteadas. Fail-closed: cualquier validador que falle → bloquea. Fail-open: si `pnpm` no está en PATH → WARNING y continúa (política consistente con los otros gates del hook). Baseline: remote sha para updates, `origin/main` para new branches; si `origin/main` no es resoluble → usa `HEAD` (gate barato, fail-safe). Condicional: si el push no toca rutas de skills, skip inmediato sin coste. Coste cuando aplica: 18,5 s medidos (2026-10-20).

4. **Type-check gate** — `pnpm type-check`. Bloquea regressiones de tipo antes del push. Si `pnpm` no está en PATH → skip + warn.
5. **Affected-tests gate** — `scripts/check-affected-tests.mjs`. Ejecuta solo los tests afectados por lo que se empuja (vitest --related para web/worker/shared; hardhat test para contracts). Fail-open: `pnpm` ausente, `origin/main` no disponible (new branch), o el script no corre → warning + continue; bloquea solo en fallo real de tests. El gate existe porque la cuota de CI (2,000 min/mes, agotada sep 2026 a 2,236 min) prohíbe triggers de pull_request para tests. Ver `docs/runbooks/ci-runners.md`.
6. **DRY new-clones gate** — `pnpm test:dry:gate` (`jscpd --baseline-from-ref origin/main --fail-on-new-clones`). Solo bloquea clones NUEVOS vs origin/main; los ~110 clones legacy quedan tolerados (2026-10-04). `contracts/scripts/**` queda fuera del escaneo (2026-10-27): son runbooks de un solo uso, congelados en el tiempo, que se duplican a propósito entre versiones (v7…v11) y que la baseline re-fingerprinta ante cualquier edición, incluso de un comentario. Stateless: sin archivo de baseline que mantener. Fail-open: `pnpm` ausente u `origin/main` inaccesible (shallow/fresh clone) → warn + continue; y como jscpd sale 1 tanto por gate disparado como por config ilegible (docs oficiales, exit codes), la decisión lee el output: bloquea solo con marcadores `[NEW]`; salida no-cero sin `[NEW]` = fallo de herramienta → warn + continue. En CI replica `dry-gate.yml` (cadencia */4, cuota Free).
7. **Semgrep security scan** — `semgrep scan` con `p/security-audit` + `p/smart-contracts` sobre `*.ts`, `*.tsx`, `*.sol` (excluye `node_modules`, `.next`, `dist`). Crashed Semgrep → warn + continue. Semgrep findings → set `SEMGREP_BLOCK=1` (deferred block, evaluated after TruffleHog).
8. **TruffleHog pushed range scan** — lee stdin (protocolo pre-push: `<local ref> <local sha> <remote ref> <remote sha>`). New branch (all-zeros remote sha) → full history scan. `rev-list --count` → `--since-commit=<remote_sha>` + `--max-depth=<N>` bounded scan (trufflehog recorre los **descendientes** del base, así que la base es la cabeza remota: empezar en el tip del push escanearía **cero** commits). `rev-list` failure → warn + full history scan. Empty stdin → full history scan. Single exclude file: `.trufflehogignore`.

**commit-msg** (`scripts/hooks/commit-msg.sh`):

1. **PATH bootstrap** — `scripts/hooks/path-bootstrap.sh`.
2. **commitlint** — `npx --no-install commitlint --edit` sobre el mensaje de commit. Fallback: `git rev-parse --git-path COMMIT_EDITMSG` cuando `$1` está vacío. commitlint missing → warn + pass. node missing → skip + pass.

**post-merge** (`scripts/hooks/post-merge.sh`):

1. **PATH bootstrap** — `scripts/hooks/path-bootstrap.sh`.
2. **`pnpm install`** — solo si `git diff-tree HEAD@{1} HEAD` detectó cambios en `pnpm-lock.yaml` o `package.json`. Post-merge debe NEVER fallar (git requirement): `|| echo WARNING`.

**post-checkout** (`scripts/hooks/post-checkout.sh`):

Nuevo hook (T3). Solo en branch checkout (`flag=1`). Detecta cambios en `pnpm-lock.yaml` / `package.json` vía `git diff --name-only`. Si hubo cambios → `pnpm install`. Nunca falla el hook (`|| echo WARNING`, `exit 0` al final). File checkout (`flag=0`) → skip inmediato.

#### Excluido único

`.trufflehogignore` es la única lista de exclusión para TruffleHog (absorbe los patrones de `scripts/hooks/trufflehog-excludes.txt`, que fue eliminado). Incluye: `node_modules`, `.next`, `dist`, `.turbo`, `pnpm-lock.yaml`, etc.

#### Matriz fail-open / fail-closed

| Gate | Tool/entrada no disponible | Resultado |
|------|--------------------------|----------|
| Biome (`pnpm` ausente) | `pnpm` no está en PATH | Skip + warn — no bloquea |
| Supply-chain freshness | `node` ausente | Skip + warn (raro) |
| Supply-chain freshness | npm registry sin publish-time | Warn — no bloquea (findings 3/8) | |
| `.only/.skip/.todo` | `node` ausente | Skip (raro) |
| Storage-drift | `node` ausente | Skip (raro) |
| Solhint | `solhint` no instalado | Skip + warn |
| Aderyn (crash) | Aderyn crash (exit != 0) | Warn + skip — no bloquea |
| Aderyn (missing) | No npx, no aderyn en PATH | Skip + warn |
| GGA provider missing | Provider CLI ausente | Skip + warn — no bloquea |
| GGA CLI missing | `gga` no instalado | Skip + warn |
| GGA rules file missing | `RULES_FILE` no existe | Skip + warn |
| GGA findings | `gga run` falla | **Block** |
| TruffleHog missing | No `trufflehog` en PATH | Skip + warn |
| TruffleHog finding | Secreto verificado | **Block** |
| TruffleHog collection | `collect_staged` falla | **Block** — fail-closed |
| TruffleHog exclude file missing | `.trufflehogignore` no existe (pre-push) | **Block** — fail-closed |
| commitlint missing | commitlint no instalado | Warn + pass |
| F3-G7 | `check-file-size.mjs` falla | **Block** |
| Token-budget gate (`node` ausente) | `node` no está en PATH | Skip + warn — no bloquea |
| Token-budget gate | Archivo staged cruza 5.000 tokens | **Block** — con pasos de división |
| Type-check failure | `pnpm type-check` falla | **Block** |
| Skills-layer gate (pnpm missing) | `pnpm` no está en PATH | Skip + warn — no bloquea |
| Skills-layer gate (validation failure) | `validate:skills` encuentra errores | **Block** — frontmatter/rules.yaml inválidos |
| Skills-layer gate (test failure) | `test:skills` falla | **Block** |
| Skills-layer gate (biome failure) | `biome check` encuentra errores | **Block** |
| Skills-layer gate (rules gate failure) | `check-rules:gate` no encuentra matches | **Block** — regla retargeteada sin targets válidos |
| Skills-layer gate (origin/main missing) | `origin/main` no es resoluble (new branch) | Usa `HEAD` — el gate corre igual, fail-safe |
| Affected-tests gate (pnpm missing) | `pnpm` no está en PATH | Skip + warn — no bloquea |
| Affected-tests gate (no refs/unknown) | stdin empty, origin/main unavailable, or git diff fails | Skip + warn — fail-open |
| Affected-tests gate (test failure) | vitest or hardhat test fails | **Block** |
| Semgrep missing | `semgrep` no instalado | Warn + continue |
| Semgrep findings | `semgrep scan` encuentra issues | Block (deferred, after TruffleHog) |
| Semgrep crash | `semgrep` crash (exit != 0, != 1) | Warn + continue |
| `rev-list` failure | `git rev-list --count` falla | Warn + full history scan |

#### Mediciones

| Check | Resultado |
|-------|----------|
| `biome check --staged` (nothing staged) | 0.20 s |
| `pnpm lint` (árbol actual) | 0.59 s, 0 errors, 16 warnings → seguro como staged gate |
| `pnpm type-check` (turbo, warm) | ~15 s (5 tasks, FULL TURBO) |
| Skills-layer gate (combined: validate + test + biome + check-rules) | 18.5 s medido 2026-10-20 (898 reglas evaluadas; 4 arranques de pnpm incluidos) |
| Skills-layer gate (conditional skip) | <0.01 s (sin rutas de skills en el push) |
| TruffleHog filesystem worktree | 8.5 s |
| TruffleHog full history git | 12.3 s |
| TruffleHog bounded `--max-depth=10` scan | 5.6 s (≈5 s startup fijo) |
| `pnpm audit --prod --audit-level high` | 0.57 s, network reachable |
| Biome `noConsole` sobre repo scope | 2,298 warnings / 1,601 files → no se habilita |
| `gitleaks` en esta máquina | no instalado → el edge gate local permanece TruffleHog |

#### Archivos eliminados / añadidos

**Eliminados** (T5):
- `scripts/setup-hooks.sh` (dead entry point)
- `.pre-commit-hooks.yaml` (dead config)
- `.commit-msg-auto-seq.txt` (dead config)
- `scripts/hooks/trufflehog-excludes.txt` (absorbido por `.trufflehogignore`)

**Añadidos**:
- `scripts/hooks/collect-staged.sh` (preserves nested paths)
- `scripts/hooks/check-new-deps.mjs` (supply-chain freshness gate)
- `scripts/hooks/check-new-deps.test.mjs` (tests para freshness gate)
- `scripts/hooks/check-allowlist-expiry.mjs` (audit-allowlist expiry gate)
- `scripts/hooks/check-allowlist-expiry.test.mjs` (tests para expiry gate)
- `scripts/hooks/dependency-exceptions.txt` (lista blanca de deps)
- `scripts/hooks/post-checkout.sh` (nuevo hook)

#### Resultados de review (RDD)

| Commit | Outcome | Detalle |
|--------|---------|--------|
| `review-72ea6717551d5d7c` | approved + acknowledged | 7 advisory findings (2 readability, 2 reliability, 3 resilience) |
| `review-64a2f2b141fd9401` | approved + acknowledged | 17 advisory findings, all informational |
| `review-18e6cd83bb245c8c` | correction issued → committed `43f6f17e` → **blocked** at `targeted_validation_required` | binding rejected on every capture route (validator stuck) |
| `review-9f093e05ac868219` | escalated → `native_stop_required` (terminal) con `R1-supply-audit-dead` | root-caused y fixed en `5f667ff4` |
| `review-d98c601d2684a87a` | in progress | reliability lens admission refusing con `binding_mismatch` |

## Plugin OpenCode retirado — disposición de cada hook

El plugin `.opencode/plugins/hooks-bridge/` se eliminó con OpenCode
(2026-09-09, commit `54c45be7`). La fuente completa está preservada en
`Desktop/opencode-backup-20260909/repo-.opencode/plugins/hooks-bridge/`.
Cada hook que registró tiene un hogar explícito hoy:

| Hook retirado | Disposición |
|---------------|-------------|
| secrets-guard | **Ported** → layer 1 `detectSecret` (18 patterns de content) |
| file-guard | **Ported** → layer 1 `findBlockedWritePath`; patterns de ruta relativa anclados reemplazados por match de segmentos para que las rutas absolutas no lo bypaseen |
| git-conventions-guard | **Split**: push-to-main + npm/yarn → layer 1 `findBlockedCommand`; formato de mensaje de commit → layer 3 `commit-msg` (commitlint) |
| code-hygiene | **Ported como advisory** → layer 1 `findHygieneWarnings`; el hard block de 400 líneas vive en layer 3 `pre-push` (differential, así que los violadores pre-existentes permanecen silenciosos) |
| destructive-command-guard | **Cubierto** por `deny` de layer 2 (force-push, `reset --hard`, `clean -f`, `rm -r`, `stash drop`) más los hard denies de layer 2b (`rm -rf` sobre `/`/`~`/`.`/`..`, `reset --hard`, `clean -fd`, force-push, `chmod -R 777`) |
| solidity-guard | **Dropped** → Aderyn (`aderyn.yml`) + Slither + las skills de dominio (`solidity-ronin`, `contract-security`); un regex a nivel de transport es la capa incorrecta para semántica de Solidity |
| solidity-compile-check | **Dropped** → `hardhat compile` en CI y el paso Aderyn de pre-commit |
| format-on-save | **Dropped** → `biome check` (script de lint + CI) |
| commit-quality | **Dropped** → chain pre-commit de layer 3 + CI |
| output-secrets-scanner | **Dropped** → TruffleHog en archivos (secretos verificados) en pre-commit/pre-push; scanning tool *output* era la capa ruidosa |
| auto-test-runner | **Dropped (dead)** → descartó su resultado vitest: latency sin una señal |
| evidence-guard | **Dropped (dead)** → escribió `.opencode/evidence.json`, ningún consumer nunca lo leyó |
| dependency-watch | **Dropped (solo informativo)** → nunca bloqueó |
| shared-types-change | **Dropped (solo informativo)** → nunca bloqueó |
| design-tokens | **Dropped (solo warn, cosmético)** → cubierto por las skills de diseño como conocimiento |

`~/.pi/agent/permissions.json` es layer 2 hoy.

El `opencode.json` retirado del repo tenía reglas de permiso scoped al repo; nada en
este repositorio las lee ahora. Dos tablas machine-local están activas: este JSON y
`~/.pi/gentle-ai/runtime-guardrails.json` (layer 2b).

## Brechas conocidas

- **Provider de revisión GGA**: resuelto añadiendo un backend `pi` a GGA upstream (véase
  más abajo) y ejecutando la build instalada con `PROVIDER="pi:nan/qwen3.6"`. El
  paso GGA está, por tanto, activo de nuevo, y ya no depende de un CLI que está
  ausente de esta toolchain. Si una máquina carece de la build parcheada GGA, el paso
  se salta con un warning nombrando el provider CLI faltante en vez de bloquear cada
  commit (`.gga` → `PROVIDER`).
- `commit-msg` recibe el archivo del mensaje sin argumentos (el wrapper de simple-git-hooks
  adjunta el comando literalmente), así que el script hace fallback a
  `git rev-parse --git-path COMMIT_EDITMSG` cuando `$1` está vacío.
- Layer 2 no intercepta comandos bash que meramente *referencian* una ruta de secret
  (`cat .env`); solo los ask-prefixes coincidentes y `read` están cubiertos.
- Layer 3 pre-push: Affected-tests gate (pnpm missing or origin/main unavailable) → warn + continue; vitest related finds no test files → escalates to full suite; test failure → block. Semgrep missing → warn + continue; Semgrep findings → deferred block after TruffleHog. TruffleHog missing → warn + continue. Si `rev-list` falla → warn + full history scan. Ver matriz fail-open/fail-closed.
- Layer 1 guarda `bash`/`write`/`edit` solo; `read` es trabajo de layer 2.

## GGA — provider Pi (contributed, pending upstream)

La lista de providers de GGA (v2.10.1: claude, gemini, codex, opencode, cursor, kilo,
kiro, ollama, lmstudio, github, minimax) no tenía backend Pi, lo que forzaba a este
repositorio a apuntar su revisión de pre-commit a `opencode` — un CLI eliminado aquí —
y el transcript de OpenCode también activó el parser posicional STATUS de GGA (#113).

Se desarrolló e instaló localmente un provider `pi`:

- `pi` usa print mode (`pi -p`) con el prompt en stdin, así que GGA recibe solo
  la respuesta del assistant (sin filtrado de transcript, a diferencia de codex/opencode).
- Siempre pasa `--no-session` (un hook no debe crear archivos de sesión) y
  `-ne` (discovery de extensiones off) para que las propias extensiones Pi del
  repositorio reviewado no interfieran con una revisión.
- Modelo opcional: `PROVIDER="pi:nan/qwen3.6"`.

Estado: implementado, cubierto por specs y verificado end-to-end (un `console.log` staged
fue reportado correctamente como una violación). La contribución upstream está
**pendiente**: el issue de GGA #124 ("add Grok CLI and Pi as review backends") aún
está abierto sin la etiqueta `status:approved` del maintainer que su CONTRIBUTING
requiere antes de abrir un PR. La mitad de Grok de ese issue permanece sin atender.

El patch es una build GGA local, no un cambio de repositorio, así que se mantiene
re-aplicable en vez de como una edición one-off — una edición dentro de un clone desechable se
pierde en el próximo reimage, que es cómo la primera versión desapareció:

- `~/.local/src/gga` contiene el clone, en la rama `feat/pi-provider`, así que el patch
  sobrevive un `git checkout`.
- `~/.local/src/gga-pi-provider.mjs` lo re-aplica, idempotentemente: ejecutarlo contra
  el clone, luego `./install.sh`, tras cada upgrade GGA. Falla loudly cuando un refactor
  upstream mueve un anchor, en vez de producir una build silenciosamente sin patch.
- La pin `.gga` también requiere que el modelo esté declarado en
  `~/.pi/agent/models.json`: un id no declarado se reenvía como un "custom model
  id", que hace warning en cada revisión y falla con 401 cuando el id no es real.

## Notas operativas

- Reinstalar git hooks: `node scripts/hooks/install-hooks.mjs` (también se ejecuta en
  `pnpm install`). Falla loudly si algún hook falta después.
- Ejecutar los tests de hooks: `pnpm test:hooks`.
- Añadir una regla de extensión de project editando `.pi/extensions/hooks-guard.ts` y
  cubriéndola en `.pi/extensions/hooks-guard.test.ts`; las extensiones de project cargan
  una vez que el project está trusteado.