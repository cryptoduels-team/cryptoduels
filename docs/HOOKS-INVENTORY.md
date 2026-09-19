# Inventario de Hooks

> Fuente única de verdad para cada hook de enforcement en este repositorio.
> Última verificación: 2026-09-12 (layer 2b verificado: el harness sí envía un guard, y su
> configuración por defecto confirmó cada `git push`).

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

### Layer 1 — `.pi/extensions/hooks-guard.ts`

| Guard | Aplica a | Acción | Bloquea / avisa sobre |
|-------|----------|--------|----------------------|
| secrets-guard | `write`, `edit` (content) | block | private keys, tokens AWS/GitHub/provider, bloques PEM, JWTs, strings de conexión con credenciales, webhooks Slack/Discord, passwords hardcodeadas, `eval` dinámico, `innerHTML` inseguro |
| file-guard | `write`, `edit` (path) | block | `*.env` / `.env*`, private keys y keystores, `solcInputs`, `node_modules`, `.next`, `dist`, `contracts/artifacts`, `contracts/cache` |
| git-conventions-guard | `bash` | block | `git push` sobre `main`/`master` (cualquier forma, incluyendo chained commands), `npm`/`yarn` (usar pnpm) |
| code-hygiene | `write`, `edit` (content) | warn | `console.log`, `debugger`, `forwardRef`, `TODO` sin issue ref, archivo cruzando 400 líneas |

Ambos guards de seguridad **fallan closed**: si el propio guard lanza, la tool call
se bloquea en lugar de permitirse.

El markdown está exento de los escaneos de content (docs cita formatos de key legítimamente).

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

Instalados por `scripts/hooks/install-hooks.mjs` (postinstall → `simple-git-hooks`).
Verificar con `pnpm test:hooks`.

| Hook | Chain |
|------|-------|
| pre-commit | PATH bootstrap → política skip/only/todo → gate de storage-drift → Solhint + Aderyn (` .sol` staged) → revisión GGA (provider: `pi`) → TruffleHog (staged, solo verificado) |
| pre-push | PATH bootstrap → **F3-G7 file-size gate (fail-hard, differential >400 LoC)** → Semgrep → TruffleHog |
| commit-msg | PATH bootstrap → commitlint (`.commitlintrc.json`) |
| post-merge | PATH bootstrap → `pnpm install` cuando lockfile/package.json cambiaron |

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
| solidity-guard | **Dropped** → Aderyn (`aderyn.yml`) + Slither + `contracts/AGENTS.md` own patterns de dominio; un regex a nivel de transport es la capa incorrecta para semántica de Solidity |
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
- Layer 3 pre-push trata Semgrep/TruffleHog faltantes como un warning, no un block
  (fail-open por decisión: un developer sin las herramientas no queda bloqueado).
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