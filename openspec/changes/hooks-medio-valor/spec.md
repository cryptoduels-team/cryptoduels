# Especificacion - hooks-medio-valor

> SDD spec artifact. Generated 2026-06-20.
> Branch: feature/hooks-medio-valor

## Requisitos Funcionales

### Hook 1: file-guard (pre-edit, deny)

**RF-01**: El hook file-guard debe denegar cualquier operacion de edit/write cuyo filePath coincida con un patron definido en .agentignore.

**RF-02**: El hook file-guard debe evaluar las siguientes reglas de patron (derivadas de .agentignore):
- RF-02a: Archivos .env (.env, .env.local, .env.production, .env.staging, .env.*.local)
- RF-02b: Rutas de deployment solcInputs (contracts/deployments/**/solcInputs/)
- RF-02c: Archivos private-key (cualquier path que contenga private-key)
- RF-02d: Directorios keystore (cualquier path que contenga keystore)
- RF-02e: settings.local.json (.opencode/settings.local.json)
- RF-02f: Directorios de build/cache (node_modules, .next, dist, contracts/artifacts, contracts/cache)

**RF-03**: El hook file-guard debe normalizar paths con path.normalize() para manejar Windows (backslash) y Unix (forward-slash).

**RF-04**: El hook file-guard debe permitir operaciones en archivos que no coincidan con ningun patron.

**RF-05**: El hook file-guard debe permitir operaciones sin filePath (ej. contenido sin path asociado).

### Hook 2: shared-types-change (post-edit, warn)

**RF-06**: El hook shared-types-change debe emitir un warning cuando el filePath de una operacion edit/write comience con packages/shared.

**RF-07**: El hook shared-types-change debe siempre retornar action: allow (nunca bloquea).

**RF-08**: El hook shared-types-change debe ignorar operaciones bash (tool === bash).

**RF-09**: El hook shared-types-change debe incluir en el mensaje de warning una sugerencia de verificar consumers (apps/web, apps/worker).

### Hook 3: inline-eval-guard (extension de destructive-command-guard)

**RF-10**: El hook inline-eval-guard debe denegar comandos bash que contengan bash -c o dash -c con operaciones destructivas (rm -rf, dd, mkfs, > /dev/sda).

**RF-11**: El hook inline-eval-guard debe denegar comandos node -e que contengan: rmdirSync, unlinkSync, renameSync.

**RF-12**: El hook inline-eval-guard debe denegar comandos node -e que contengan writeFileSync con extension .env.

**RF-13**: El hook inline-eval-guard debe denegar comandos python -c que contengan: os.unlink, os.system, os.popen, pathlib.unlink.

**RF-14**: El hook inline-eval-guard debe denegar comandos ruby -e que contengan: File::Path.rmtree.

**RF-15**: El hook inline-eval-guard debe denegar evaluaciones inline que contengan: eval() con contenido dinamico, Function() constructor.

**RF-16**: El hook inline-eval-guard debe denegar comandos perl -e con operaciones destructivas (unlink, rmdir, system).

**RF-17**: El hook inline-eval-guard debe permitir comandos bash que no coincidan con ninguna regla destructiva.

## Requisitos No Funcionales

**RNF-01**: El hook file-guard debe ejecutarse en menos de 50ms (p99) como parte de la secuencia de pre-edit hooks. El timeout global es 2000ms.

**RNF-02**: El hook shared-types-change debe ejecutarse en menos de 10ms (p99) como post-edit hook (no bloquea).

**RNF-03**: El hook inline-eval-guard (extendido) debe mantener el comportamiento fail-safe: exception → allow, timeout → allow.

**RNF-04**: Cada nuevo archivo de hook debe tener menos de 400 lineas (regla AGENTS.md).

**RNF-05**: Los patrones de file-guard deben ser expresables como RegExp compilado en tiempo de carga del modulo (no I/O en runtime).

**RNF-06**: El hook inline-eval-guard extendido no debe exceder las 400 lineas en destructive-command-guard.ts (actualmente 94 lineas, ~17 reglas nuevas ≈ 27 reglas total, ~260 lineas).

## Escenarios

### file-guard (RF-01 a RF-05)

| ID | Escenario | Esperado |
|----|-----------|----------|
| ESC-FG-01 | Editar archivo .env.local con contenido | DENY: Private environment file detected |
| ESC-FG-02 | Editar archivo .env.production con contenido | DENY: Private environment file detected |
| ESC-FG-03 | Editar archivo src/utils.ts (sin match) | ALLOW |
| ESC-FG-04 | Editar archivo contracts/deployments/ronin/solcInputs/1.json | DENY: SolcInputs directory detected |
| ESC-FG-05 | Editar archivo con path que contiene private-key en ruta | DENY: Private key file detected |
| ESC-FG-06 | Editar archivo con path que contiene keystore en ruta | DENY: Keystore directory detected |
| ESC-FG-07 | Editar archivo .opencode/settings.local.json | DENY: Local settings file detected |
| ESC-FG-08 | Editar archivo en node_modules/ | DENY: node_modules directory detected |
| ESC-FG-09 | Editar archivo en contracts/artifacts/ | DENY: Artifacts directory detected |
| ESC-FG-10 | Editar archivo src/app.ts con contenido normal | ALLOW |
| ESC-FG-11 | Editar sin filePath (solo contenido) | ALLOW |
| ESC-FG-12 | Editar archivo .env con contenido que contiene un private key | DENY (por patron .env) |
| ESC-FG-13 | Editar archivo .next/cache/hot-reload.json | DENY (por patron .next) |
| ESC-FG-14 | Editar archivo dist/bundle.js | DENY (por patron dist) |
| ESC-FG-15 | Editar archivo contracts/cache/solidity-files-cache.json | DENY (por patron contracts/cache) |

### shared-types-change (RF-06 a RF-09)

| ID | Escenario | Esperado |
|----|-----------|----------|
| ESC-ST-01 | Editar packages/shared/types/duel.ts | WARN: packages/shared modificado... + ALLOW |
| ESC-ST-02 | Editar packages/shared/lib/matchmaking.ts | WARN: packages/shared modificado... + ALLOW |
| ESC-ST-03 | Editar packages/shared/schema/duel.ts | WARN: packages/shared modificado... + ALLOW |
| ESC-ST-04 | Editar apps/web/src/components/DuelTable.tsx | ALLOW (sin warning) |
| ESC-ST-05 | Editar apps/worker/src/matchmaking/queue.ts | ALLOW (sin warning) |
| ESC-ST-06 | Ejecutar comando bash (tool=bash) | ALLOW (sin warning) |
| ESC-ST-07 | Editar packages/shared sin filePath | ALLOW (sin warning) |

### inline-eval-guard (RF-10 a RF-17)

| ID | Escenario | Esperado |
|----|-----------|----------|
| ESC-IE-01 | bash -c rm -rf /tmp/data | DENY |
| ESC-IE-02 | dash -c dd if=/dev/zero of=/dev/sda | DENY |
| ESC-IE-03 | bash -c echo hello | ALLOW |
| ESC-IE-04 | node -e fs.rmdirSync(/tmp) | DENY |
| ESC-IE-05 | node -e fs.unlinkSync(/tmp/file) | DENY |
| ESC-IE-06 | node -e fs.renameSync(/tmp/a /tmp/b) | DENY |
| ESC-IE-07 | node -e fs.writeFileSync(.env SECRET=1) | DENY |
| ESC-IE-08 | node -e console.log(test) | ALLOW |
| ESC-IE-09 | python -c import os; os.unlink(/tmp/f) | DENY |
| ESC-IE-10 | python -c import os; os.system(rm /tmp/f) | DENY |
| ESC-IE-11 | python -c import os; os.popen(cat /etc/passwd) | DENY |
| ESC-IE-12 | python -c import pathlib; pathlib.Path(/tmp/f).unlink() | DENY |
| ESC-IE-13 | python -c print(hello) | ALLOW |
| ESC-IE-14 | ruby -e require fileutils; FileUtils.rm_rf(/tmp) | DENY (ya cubierto por regla existente) |
| ESC-IE-15 | ruby -e require fileutils; FileUtils::Path.rmtree(/tmp) | DENY |
| ESC-IE-16 | perl -e unlink(/tmp/f) | DENY |
| ESC-IE-17 | perl -e system(rm /tmp/f) | DENY |
| ESC-IE-18 | node -e eval(console.log(1)) | DENY |
| ESC-IE-19 | node -e new Function(return 1)() | DENY |
| ESC-IE-20 | git add . | ALLOW |