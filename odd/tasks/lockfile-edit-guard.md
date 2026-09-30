# lockfile-edit-guard — bloquear la edición manual de pnpm-lock.yaml

> Estado: **done** — rama `feat/lockfile-edit-guard`, commit `5a697877`
> (cadena pre-commit completa: GGA review ✓, TruffleHog 0 secretos)
> Creado: 2026-09-30
> Trigger: los agentes editan lockfiles a mano como si fueran texto normal
> (hilo viral 27-sep-2026: "opus 5.5 todavía editando pnpm-lock.yaml a mano").

## Contexto

Un lockfile es un artefacto **generado**: es una función determinista de
`package.json` + `pnpm-workspace.yaml` + registry. Editarlo a mano produce
resoluciones inconsistentes, hashes de integridad falsos y drift que
`pnpm install --frozen-lockfile` no siempre detecta. La única escritura
legítima la hace el propio `pnpm install`.

Fuentes consultadas (2026-09-30):

- pnpm docs, *Working with Git* (pnpm.io/git): el lockfile se commitea siempre;
  los conflictos se resuelven ejecutando `pnpm install`, nunca a mano.
  (fetch directo, HTTP 200)
- GitHub Docs, *Customizing how changed files appear on GitHub*
  (docs.github.com, verificado 200): atributo `linguist-generated` en
  `.gitattributes` para ocultar por defecto diffs de archivos generados.
- Plantillas AGENTS.md 2026 (promptessor.com, 2026-08-02): sección estándar
  "Generated Files — do not edit these manually: package-manager lockfiles;
  regenerate them using the documented project command".

## Decisión: defensa en capas (mismo patrón que HOOKS-INVENTORY.md)

| # | Layer | Mecanismo | Cubre |
|---|-------|-----------|-------|
| 1 | Knowledge | regla en `AGENTS.md` | agente que lee las instrucciones |
| 2 | Agent tool guard | `hooks-guard` file-guard (write/edit) | escritura directa vía tool `write`/`edit` |
| 3 | Agent tool guard | `hooks-guard` git-conventions-guard (bash) | mutación vía shell (`>`, `sed -i`, `tee`, `cp`/`mv` destino) |
| 4 | Review | `.gitattributes` `linguist-generated` | diffs de lockfile plegados en PRs |
| 5 | CI (ya existente) | `pnpm install --frozen-lockfile` en workflows | lockfile inconsistente con `package.json` |

### Alternativas consideradas y rechazadas

- **Gate nuevo en pre-commit** que revalide el lockfile (`pnpm install
  --frozen-lockfile` local): CI ya lo hace en todos los workflows; añade
  segundos a cada commit con lockfile y no detecta un hand-edit que mantenga
  la consistencia. Se rechaza por coste/beneficio.
- **`.gitattributes -merge`**: forzaría conflicto en todo merge que toque el
  lockfile; pnpm documenta que `pnpm install` resuelve el conflicto. Se
  rechaza: rompería el flujo documentado upstream.
- **Protección en layer 2 global** (`~/.pi/agent/permissions.json`): no viaja
  con el repo. La regla vive en el guard del proyecto por el mismo motivo que
  el resto de `hooks-guard`.

## Tareas

- [x] T1 — file-guard bloquea rutas de lockfile (`pnpm-lock.yaml`,
      `package-lock.json`, `yarn.lock`, `bun.lock[b]`) en `write`/`edit`,
      con motivo que enseña el flujo correcto (`pnpm install`).
- [x] T2 — git-conventions-guard bloquea mutaciones shell al lockfile
      (redirección `>`/`>>`, `sed -i`/`perl -i`, `tee`, destino de `cp`/`mv`).
      Falso positivo evitado: lecturas (`git diff`, `grep`, `pnpm install`)
      siguen permitidas.
- [x] T3 — `.gitattributes`: `linguist-generated` para los 6 lockfiles
      (verificado con `git check-attr`: a cualquier profundidad, no toca
      `package.json`).
- [x] T4 — sección "Archivos generados (nunca editar a mano)" en `AGENTS.md`.
- [x] T5 — `docs/HOOKS-INVENTORY.md` actualizado (tabla layer 1 + nota
      lockfile-edit-guard + fecha de verificación).
- [x] T6 — verificación: `pnpm test:hooks` **120/120 pass**,
      `biome check .pi/extensions` clean, `type-check:hooks` (tsc) clean,
      `index.ts` 399/400 LoC (gate pre-push sin cruzar umbral).
- [x] T7 — work-unit commit en feature branch `feat/lockfile-edit-guard`
      (main era la rama default; no se hizo push — decisión del usuario).

## Evidencia

| Tarea | Commit | Checks |
|-------|--------|--------|
| T1-T7 | `5a697877` feat(hooks): block hand edits of generated lockfiles | test:hooks 120/120; biome clean; tsc clean; git check-attr OK; pre-commit chain (GGA ✓, TruffleHog 0) |
| T7-doc | `2c06794f` docs(hooks): record evidence | — |

## Ronda 2 — advisory findings de la review nativa (2026-09-30)

Review `review-e1ceb325fbeda2d7` → APPROVED con 4 hallazgos informativos.
Se resuelven siguiendo la misma metodología: fuente primaria primero.

### Fuentes consultadas (ronda 2)

- **Bash Reference Manual §3.6 Redirections** (gnu.org/software/bash/manual,
  HTTP 200): `[n]>[|]word`, `[n]>>word`, `&>word`, `&>>word`;
  `[n]>&word` = fd dup solo si word es dígito/`-`; caso especial
  **`>&word` sin n y word no numérico = stdout+stderr al archivo**;
  redirecciones procesadas en orden, en cualquier punto del comando.
- **GNU sed manual 4.10 §2.2 Command-Line Options** (HTTP 200):
  `-i[SUFFIX]` / `--in-place[=SUFFIX]`; `-e`/`-f` consumen argumento
  requerido; trampa documentada: `sed -Ei` = `-E -i` (in-place), pero
  `sed -iE` = `--in-place=E` (suffix E). `-i` no debe seguirse de cortos.
- **perlrun (perldoc, Perl 5.44, HTTP 200)**: `-i[extension]`; "a
  single-character switch may be clustered" (`-spi.orig`); switches con
  argumento requerido (`-e`,`-E`,`-I`,`-M`,`-m`,`-F`) vs numéricos
  (`-0`,`-l`) con "other switches may precede or follow the digits"
  (ejemplo oficial `perl -n0e unlink`).
- **Pi extensions docs** (del propio harness): "Pi loads direct TypeScript
  files and subdirectories containing an `index.ts`" + "Use a directory for
  a multi-file implementation" → split en `hooks-guard/lockfile-rules.ts`
  es la forma oficial y respeta el gate de 400 LoC (index.ts estaba 399/400).

### Tareas ronda 2

- [x] R2-1 — Tests TDD primero (rojo observado): adyacencia `2>&1>lockfile`,
      `sed -Ei`/`sed -iE` (ejemplos del manual), FP de comillas
      (`echo "… > lockfile"`), FP de gramática (`sed -fix`), lectoras
      (`perl -e`, `perl -lne`, `sed -n`, `perl -Ilib`).
- [x] R2-2 — Nuevo módulo `hooks-guard/lockfile-rules.ts`: tokenizador
      quote-aware + escaneo de redirecciones con gramática bash §3.6
      + cluster switch sed/perl con gramática por binario.
- [x] R2-3 — `index.ts` importa el módulo: 399 → 352 LoC; módulo 391 LoC.
- [x] R2-4 — Fix date-consistency: cabecera HOOKS-INVENTORY a un solo
      evento + fila `docs/README.md` 2026-09-12 → 2026-09-30 (convención:
      fecha = `git log -1 --format=%cs`, nunca inventada).
- [x] R2-5 — Verificación completa + commit work-unit.
- [ ] R2-6 — Review nativa del nuevo candidato.
- [ ] R2-7 — Push + PR + merge a main (autorizado explícitamente).

### Ronda 2b — defectos hallados en review parental (mismo día)

La primera verificación independiente FALLÓ (faltaban asserts `sed -Ei`/
`sed -iE`) y la lectura del código encontró 3 defectos reales, corregidos
con TDD (rojo observado en los 3):

1. `hasInPlaceSwitch`: el case de argumento adjunto hacía `return false`
   global en vez de `break` por token → `sed -efix -i … lockfile` no se
   detectaba.
2. `scanRedirect` clasificaba solo el ÚLTIMO operador `>` de un token y
   resolvía el siguiente token con `tokens.indexOf` (equivocado con tokens
   duplicados) → `cmd > /dev/null > pnpm-lock.yaml` no se detectaba.
3. `resolveRedirectOperand` no comprobaba dígitos en `>&word` (§3.6.8 fd-dup)
   → `>&1` se clasificaba como path.

### Ship (2026-09-30) — audit pre-existente resuelto en el PR

- Gate de review propio del repo (enterprise-review/Engram): sin estado →
  el director eligió **skip-review** (anotado en PR body); la review nativa
  (gentle/RDD) aprobó el candidato dos veces con receipts quemados.
- `pnpm audit --prod --audit-level moderate` (job programado de
  `security-audit.yml`) estaba **ROJO en main desde 2026-09-29**:
  `brace-expansion@5.0.9` (GHSA-qhr7-859c-m2p7, GHSA-6j4f-j2g-mc7p,
  GHSA-q2hr-2g5m-vwhr). Pre-existente, sin relación con el diff del guard.
- Fix **en rango** (el padre minimatch declara `^5.0.x`; no hizo falta
  override de major): `pnpm update brace-expansion -r` → 5.0.9→5.0.12 y
  1.1.18→1.1.21 (ambas publicadas 2026-09-14, 15.5d > freshness gate de 7d).
- Evidencia: prod audit **exit 0** ("No known vulnerabilities found");
  `pnpm test:hooks` 135/135; `turbo type-check` 5/5;
  `pnpm --filter web build` OK (serwist es la cadena afectada);
  diff del lockfile = 8 líneas, `lockfileVersion 9.0` intacto,
  `packageManager pnpm@12.5.1` = versión de CI.
- Deuda restante: 15 vulns **solo dev** (pre-existentes; el CI gatea
  `--prod` únicamente). Documentada en el cuerpo del PR como excepción.

### Evidencia ronda 2

| Paso | Evidencia |
|------|-----------|
| RED (ronda 2) | 4 subtests fallan: adyacencia `2>&1>`, comillas, `sed -fix`, `>&lockfile` |
| RED (ronda 2b) | 3 fallan: `sed -efix -i`, doble redirect con espacio, doble redirect en un token |
| GREEN final | `pnpm test:hooks` **135/135**; `biome check .pi/extensions` 0 errores; `type-check:hooks` limpio; LoC 352 + 391 (<400) |
| Verificación independiente | `gentle-ai-verify` → **PASS** (12/12 aserciones con dirección correcta, typo `esapes`→`escapes`, limitación `$(...)` en docs) |
| Archivos | `hooks-guard/lockfile-rules.ts` (nuevo), `hooks-guard/index.ts`, `hooks-guard/hooks-guard.test.ts`, `docs/HOOKS-INVENTORY.md`, `docs/README.md` |
