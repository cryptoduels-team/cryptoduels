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
