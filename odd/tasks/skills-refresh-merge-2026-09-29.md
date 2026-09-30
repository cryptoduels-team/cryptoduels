# Feature: merge del deep refresh semanal de skills (10 PRs)

- **Estado**: done
- **Creado**: 2026-09-29
- **Cerrado**: 2026-09-30
- **Rama**: main (merges de PRs existentes, sin rama feature nueva)
- **Alcance autorizado**: revisar, mergear y cerrar los PRs #1330, #1332, #1333, #1335, #1336, #1337, #1338, #1339, #1340, #1341

## Contexto

Diez PRs automáticos de `.pi/automations/update-skills-*.md` con refresh profundo de
`.pi/skills/**`. Nueve están `MERGEABLE/CLEAN`; **#1336 (security) está
`CONFLICTING/DIRTY`** porque además del refresh toca `apps/web/package.json` y
`pnpm-lock.yaml` (bump `next ^16.3.5 → 16.3.6`), cambio ya **superado** por main
(`^16.3.7` vía PR #1357).

### Hallazgos de la exploración

| PR | Grupo | Archivos | Estado | Nota |
|----|-------|----------|--------|------|
| 1341 | testing | 20 | CLEAN | solo `.pi/**` |
| 1340 | web3 | 15 | CLEAN | solo `.pi/**` |
| 1339 | patterns | 10 | CLEAN | solo `.pi/**` |
| 1338 | devops | 3 | CLEAN | solo `.pi/**` |
| 1337 | design | 17 | CLEAN | solo `.pi/**` |
| 1336 | security | 10 | **DIRTY** | toca `apps/web/package.json` + `pnpm-lock.yaml` |
| 1335 | blockchain | 8 | CLEAN | solo `.pi/**` |
| 1333 | games | 6 | CLEAN | solo `.pi/**` |
| 1332 | backend | 15 | CLEAN | solo `.pi/**` |
| 1330 | frontend | 24 | CLEAN | solo `.pi/**` |

- Ningún PR toca `AGENTS.md` → sin conflicto de skill-sync entre sí.
- Sin solape de archivos entre PRs → el orden de merge no genera conflictos.
- Check `Skills Layer` aparece **SKIPPED** en los 10 → `validate:skills` no está
  corriendo en CI para estos PRs; hay que validar localmente tras el merge.
- Convención del repo: **merge commit** (`Merge pull request #N from ...`).

## Tareas

- [x] T1 — Review de contenido de los 9 PRs limpios (anti-hallucination, versiones, quality gates)
- [x] T2 — Merge de los 9 PRs limpios
- [x] T3 — Resolver #1336: retirar el bump obsoleto de `next` + lockfile, rebase sobre main
- [x] T4 — Merge de #1336
- [x] T5 — Verificación post-merge en main: `skill-sync --check`, `validate:skills`, `test:skills`
- [x] T6 — Cierre: confirmar los 10 PRs en estado `MERGED`, reporte final

## Hallazgos de la review y correcciones aplicadas en los branches

| # | Hallazgo | Archivo(s) | Corrección |
|---|----------|-----------|------------|
| 1 | **Path absoluto de la maquina del runner** dentro de la doc (`C:/Users/.../orca/workspaces/...`) — fuga de layout local y link roto para cualquier otro lector | `.pi/skills/sileo-toast-notifications/SKILL.md` (#1330) | Reescrito a path relativo al repo (`apps/web/app/layout.tsx`); commit `e76a13c0` |
| 2 | **Claim semver falso repetido 16 veces**: "viem 2.57.x esta OUTSIDE `^2.56.7`". `^2.56.7` = `>=2.56.7 <3.0.0` y **si** incluye 2.57.x; lo que fija 2.56.7 es el lockfile + `--frozen-lockfile`, no el caret. La guia invertia el sentido de la proteccion (decia que el range blindaba, cuando un `pnpm update` si traeria 2.57.1) | 12 archivos del grupo web3 (#1340) | Reescrito: caret incluye 2.57.x, lockfile es la contencion, bump = migration controlada; ademas 2 `rules.yaml` que el propio PR dejó en `^2.55.19` mientras actualizaba sus 4 hermanos, alineados a `^2.56.7` + descripcion "latest stable 2.56.1" (stale) corregida. Commit `1fba4fdf` |
| 3 | **#1336 CONFLICTING**: bump `next ^16.3.5 -> 16.3.6` (pin exacto) ya superado por `^16.3.7` (PR #1357) | `apps/web/package.json`, `pnpm-lock.yaml` | Retirado: los 2 archivos restaurados desde `origin/main` tal cual (nunca editados a mano) |
| 4 | **Vercel preview roto** tras el paso anterior: el branch estaba cortado antes de #1345-#1357, asi que mezclaba `pnpm-lock.yaml` nuevo con `package.json`/`pnpm-workspace.yaml` viejos y `--frozen-lockfile` no resolvia | branch de #1336 | Branch reconstruido sobre `origin/main` (solo los 8 `.pi/**`) y luego mergeada su historia original, **sin force-push** (arbol final = main + 8 archivos) |

### Descartados como falsos positivos de los sub-agentes

Los sub-agentes `code-reviewer` no tenian shell, asi que evaluaron `main` (sin los
PRs) y reportaron como alucinacion/version-fantasma cosas que si existen y se
verificaron con `pnpm view`: `pino@10.3.1`, `@tanstack/react-query@5.104.0`,
`ws@8.22.0`, `react-doctor@0.9.14`, `agentation@3.1.2`, `web-vitals@6.2.2`,
`hardhat@3.18.0`, `vitest@5.0.3`, `biome@2.5.15`, y el advisory
`GHSA-vcvr-r3jv-pc5j` (critical, `next/og` ImageResponse RCE). Solo se atendio
lo que se reproduce contra el branch real.

## Evidencia de commits

Merge commits en `main` (orden de merge):

| PR | Merge commit |
|----|--------------|
| #1341 testing | `6dff197f` |
| #1339 patterns | `01c9b632` |
| #1338 devops | `146fb42a` |
| #1337 design | `b1855f0c` |
| #1335 blockchain | `76c6192a` |
| #1333 games | `6f363b41` |
| #1332 backend | `b85f560f` |
| #1330 frontend | `1228f620` |
| #1340 web3 | `07e6d00a` |
| #1336 security | `8971a7c3` |

Commits de review aplicados dentro de los branches antes del merge:

- `e76a13c0` — `docs(skills): replace machine-local absolute path with repo-relative path` (en #1330)
- `1fba4fdf` — `docs(skills): correct viem caret claim — ^2.56.7 does include 2.57.x` (en #1340)
- `4ec8a031` + `0f142fd0` — reconstruccion del branch de #1336 sobre `main`

## Verificacion final (sobre `main` @ `8971a7c3`)

| Check | Resultado |
|-------|-----------|
| `node .pi/skills/skill-sync/assets/sync.mjs --check` | `AGENTS.md is in sync` (exit 0) |
| `pnpm run validate:skills` | OK — 127 skills, 114 rules.yaml, **1569 rules** |
| `pnpm run test:skills` | **51/51 pass**, 0 fail |
| Huella de los 10 PRs vs `da2c658c` | **100% `.pi/`** — cero cambios de codigo o dependencias |
| `apps/web/package.json` `next` | `^16.3.7` intacto |
| `git diff da2c658c..main -- package.json pnpm-lock.yaml pnpm-workspace.yaml` | vacio |
| Path local residual en `.pi/` | 0 |
| Claim `OUTSIDE ^2.56.7` residual | 0 |

## Deuda detectada fuera de alcance (no bloqueante, sin tocar)

- `railway-general-knowledge/references/rules.yaml`: 10 reglas apuntan a `**/railway.json`; el repo migro a `.railway/railway.ts`.
- `github-actions-templates`: template y rules usan `pnpm/setup@v2` + `11.5.0`; los workflows reales usan `corepack` + `actions/setup-node@v7` y el `packageManager` es `pnpm@12.5.1`.
- `turborepo-monorepo/SKILL.md`: 4 menciones a `pnpm@12.1.0` frente a `12.5.1`.
- Paths absolutos locales preexistentes en `.pi/skills/agent-browser/SKILL.md` y `.pi/skills/expect-cli/SKILL.md` (no introducidos por estos PRs).
- Estos 10 PRs NO ejecutaron el check de CI `Skills Layer` (sale `SKIPPED`); la validacion se hizo localmente.
