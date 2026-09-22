# Feature: dependabot-batch-2

## Objetivo
Liquidar el lote de 5 PRs de dependabot abiertos contra `main` mediante **una sola
rama batch** que los supersede, verificando compatibilidad real y aplicando los
ajustes de código/docs que dependabot no hace por sí solo.

PRs superseded (se cierran referenciándolos):
- #1271 pnpm/action-setup 5.0.0 → 6.1.0
- #1270 github/codeql-action v3 → v4
- #1269 dotenv 17.4.2 → 18.0.0
- #1268 actions/checkout 4.3.1 → 7.0.1
- #1267 gitleaks/gitleaks-action 2.3.9 → 3.0.0

## Decisiones
1. **Batch único** (director, 2026-09-21): una rama `chore/deps-dependabot-batch-2`
   desde `origin/main` (db098455) con los 5 bumps + ajustes; cierre de los 5 PRs
   como superseded. Motivo: solape de ficheros (checkout y action-setup editan los
   mismos 13 workflows) y necesidad de ajustes que dependabot omite.
2. **Provenance**: cherry-pick de los 5 commits de dependabot (autoría bot
   preservada) + commits de ajuste propios.
3. **Seguridad runner**: main ya usa `setup-node@v7`/`upload-artifact@v7`
   (acciones Node 24 ⇒ runner `>= v2.327.1`), así que checkout v7 / codeql v4 /
   gitleaks v3 son compatibles con el runner self-hosted actual.
4. **pnpm/action-setup v6.1.0** es *necesario*: root `packageManager: pnpm@12.1.0`
   y v6.1.0 es la primera release con soporte pnpm v12. Se mantiene el action
   (no migración a `pnpm/setup`, que contradiría `rules.yaml`).
5. **dotenv 18**: el breaking es la retirada del *preload* (`-r`). El export
   `./config` sigue existiendo y el README v18 documenta `import 'dotenv/config'`
   ⇒ los ~35 imports son válidos. Mensaje `injected env` pasa a stderr (sin
   consumidores). No hay `.env.vault`.

## No-goals
- Migrar a `pnpm/setup` (sucesor) — decisión aparte.
- SSH/pin por SHA de `github/codeql-action` (queda `# TODO(pin-by-SHA)`).
- Tocar la rama WIP `chore/verify-reports-remediation-2`.

## Estado
- [ ] Setup: rama desde origin/main + task file + mirror Engram + todo
- [ ] Cherry-pick #1268 actions/checkout → v7.0.1
- [ ] Cherry-pick #1271 pnpm/action-setup → v6.1.0 (+ normalizar comentarios `# v6.1.0`)
- [ ] Cherry-pick #1267 gitleaks/gitleaks-action → v3.0.0
- [ ] Cherry-pick #1270 github/codeql-action → v4
- [ ] Cherry-pick #1269 dotenv → ^18.0.0 (worker + contracts + lockfile)
- [ ] Docs sync: `docs/product/STACK.md` (dotenv), `security-hardening.md` (pins)
- [ ] Verificación local (lockfile frozen, typecheck, biome, actionlint)
- [ ] Push + PR batch + merge + cierre de los 5 PRs de dependabot

## Evidencia de verificación
(pendiente)
