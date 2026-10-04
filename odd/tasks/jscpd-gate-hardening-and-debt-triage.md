# Feature: hardening del DRY gate + triage de deuda dead-code

## Objetivo
Continuar el trabajo de jscpd 5.4 (rama feat/jscpd-54-dead-code-semantic) con los
tres frentes aprobados por el director:
1. Resolver los 3 advisories informativos de la revisión nativa (package.json:53-54,
   .jscpd.json:36).
2. Gate de CI `--baseline --fail-on-new-clones`: fallar solo por clones NUEVOS
   (protege al reviewer sin bloquear la deuda existente).
3. Backlog triaged de dead-code (~100 módulos test-only/sin importadores en apps/web)
   y remoción de archivos scratch de raíz verificados como huérfanos.

## Contexto verificado antes de escribir (hechos, no supuestos)
1. Docs oficiales (docs/rust.md @ master): `--baseline-from-ref origin/main
   --fail-on-new-clones` compara contra un worktree temporal del ref (coste: doble
   scan; en CI requiere fetch-depth 0). `--update-baseline` crea/actualiza baseline
   comprometido (un solo scan). Keys de config: `baseline`, `baselineFromRef`,
   `failOnNewClones`. `--fail-on-new-clones[=N]` es independiente de `--threshold`;
   exit 1 al exceder. Marcadores `[NEW]` en console, `isNew`/`newClones` en JSON.
2. Los 3 findings de la revisión nativa (R3-001..003) son SUGGESTION informativos;
   el texto exacto no es recuperable (artefactos limpiados al quemar la autoridad,
   verificado en .git/gentle-ai/review-transactions/terminal-consumption/). Se
   auditarán las 3 ubicaciones con las mismas lentes (reliability) antes de cerrar.
3. Archivos scratch de raíz TRACKED y sin ninguna referencia en el repo (grep
   global sobre *.mjs/*.json/*.yml/*.sh/*.md excluyendo los propios):
   `_cucumber-api.mjs`, `_cucumber-api2..5.mjs`, `_cucumber-api-test.mjs`,
   `_cucumber-test4.mjs`, `check.js` (contenido: `console.log(1);`),
   `_scandeps/audit.cjs`, `_scandeps/audit-prod.js` (auditoría one-off de
   specs/step-definitions). Deletion reversible vía git.
4. El gate actual: `test:dry` (threshold 5, pasa a 2.51%) y `test:dry:diff`
   (dry-diff.mjs, diff-scan de PR). pre-push.sh NO invoca jscpd. Verificar si
   algún workflow de CI lo ejecuta antes de cablear.

## Decisiones
- Gate sin estado (`--baseline-from-ref origin/main`) para PRs: sin archivo de
  baseline que mantener, imposible de desincronizar. scripts: `test:dry:gate`.
- Cableado: pre-push hook (bloquea push con clones nuevos) + job de CI dedicado.
- Backlog de dead-code: documento con triage por evidencia (0 importadores vs
  solo-tests vs falso positivo), NO borrado masivo en este PR (protege al reviewer).

## Tareas
- [x] T1: Auditar y resolver los 3 advisories informativos → auditados con las mismas
      lentes (reliability): `check:*` correctos (config auto-descubierta, threshold 100
      mantiene advisory, exit 0 verificado en runs reales); ignores de .jscpd.json
      necesarios (`report/` = salida JSON del reporter en Windows, `reports/` = dir del
      repo). Disposición: sin acción — documentado aquí como evidencia.
- [x] T2: Remoción de archivos scratch huérfanos → commit `7fc41e5a`.
- [x] T3: `test:dry:gate` verificado bidireccionalmente: GREEN (0 clones nuevos,
      exit 0) y RED (clon sonda duplicado → exit 1 + marcador [NEW], revertido
      después). Con config actualizada: 1032 archivos, 110 clones, ~1.9s.
- [x] T4: Cableado completo: pre-push.sh (después de type-check, fail-open si no
      hay pnpm u origin/main) + workflow `dry-gate.yml` (cadencia */4 minuto 7,
      fetch-depth 0, actionlint OK, política de cuota Free respetada) + test de
      wiring (hooks.test.mjs 11b) + HOOKS-INVENTORY.md actualizado. test:hooks 176/176.
- [x] T5: Backlog triaged → `docs/dead-code-backlog.md` generado deterministamente
      desde `scripts/deadcode-triage.mjs` (grep de especificadores por ítem).
      Subagente explorador desechado por defectos de calidad (filas duplicadas
      entre buckets, líneas templadas); reemplazado por verificación programática.
      Resultado: A=56 archivos/3.912 líneas sin referencias; B=48/2.643 solo tests;
      C=8 NO borrar (format.ts con 9 refs reales, dialog.tsx, table.tsx…);
      D=3 docs-only. Chess anti-cheat excluido del batch 1 (decisión de producto).
- [x] T6: Cierre: commits de este doc.

## Evidencia de commits
- `7fc41e5a` chore(repo): remove orphaned root scratch files
- `f2b619d8` feat(tooling): dry new-clones gate (pre-push hook + scheduled workflow)
- `f81b6f2a` docs(tooling): triaged dead-code backlog for apps/ + triage script

## Ronda 2 — resolución de los 14 advisories informativos (2026-10-04)

Texto exacto no recuperable (autoridad quemada); auditadas las ubicaciones con
las lentes correspondientes. Cambios aplicados:
- **pre-push.sh (R3-001/R4-002 WARNING)**: el gate ahora discrimina fallo de
  herramienta vs hallazgo — jscpd sale 1 tanto por gate disparado como por
  config ilegible (docs oficiales, exit codes), así que bloquea solo con
  marcadores `[NEW]`; salida no-cero sin `[NEW]` → warn + continue. Verificado
  end-to-end: PASS / BLOCK (sonda RED) / WARN (config inexistente).
- **deadcode-triage.mjs (R4-001 WARNING, R3-003/R3-004, R2-01/R2-02)**: catch
  que tragaba fallos reales de git (falso "cero referencias") → ahora distingue
  exit 1 (sin matches) de fallo real (stderr + contador `grepFailures` en el
  output); \r de Windows trimmeado; agrupación porPath refactorizada.
- **hooks.test.mjs (R2-03)**: el test 11b ahora también asegura paridad CI —
  dry-gate.yml ejecuta `pnpm test:dry:gate` y usa `fetch-depth: 0`.
- **dry-gate.yml (R4-003/R3-005)**: paso `Verify pnpm` añadido (paridad con
  type-check.yml).
- **.jscpd.json (R3-006)**: ignores `**/.deepsec/**` (workspace de herramienta
  con copia de pnpm-lock.yaml — ruido real detectado), `**/*.log`, y
  `**/.github/workflows/**` (convención deliberada del repo: los workflows no
  usan anchors YAML — "Deliberately duplicated", type-check.yml:58; ~20 clones
  preexistentes de boilerplate CI). El propio gate detectó 3 clones nuevos por
  el paso Verify pnpm copiado — evidencia de que funciona.
- **backlog doc (R2-04)**: auditado, sin acción (generado por script para
  exactitud; sugerencias de redacción no justifican churn).

Verificación: test:hooks 176/176, biome limpio, actionlint OK, gate GREEN
post-cambios, 3 caminos de decisión del hook probados funcionalmente.

## Ronda 3 — resolución de los 15 advisories de la 2ª revisión (2026-10-04)

Directiva del director: convergencia — resolver y no acumular. Cambios:
- **pre-push.sh (R1-002/R3-002/R4-004, hint incorrecto)**: el mensaje de
  remediación recomendaba `jscpd --update-baseline`, pero el gate stateless
  (`--baseline-from-ref`) no tiene archivo de baseline que refrescar → mensaje
  honesto (extraer bloque o wrapper `jscpd:ignore-start/end`).
- **pre-push.sh (R3-001/R4-001, match laxo)**: el bloqueo ahora ancla el marker
  a las líneas de clone (`grep 'Clone found.*\[NEW\]'`), no a cualquier texto
  que contenga `[NEW]`. Test 11b assertion añadida.
- **deadcode-triage.mjs (R3-001/R3-003/R4-003)**: basenames son datos, no
  patrones → `escapeRegExp` antes de construir el patrón de grep (un basename
  con metacaracteres habría alterado el match); header documenta la semántica
  de `grepFailures`.
- **hooks.test.mjs (R2-01)**: test 11b dividido en wiring (11b) + paridad CI
  (11c) — 177/177.
- **dry-gate.yml (R2-03/R3-004)**: preflight `git rev-parse --verify
  origin/main` con mensaje claro antes del gate.
- **backlog doc (R1-001 WARNING, bucket A)**: sección `Protocolo de borrado` —
  caducidad del inventario, re-triage obligatorio pre-borrado, verificación por
  batch (suite + build + gate), batches por área, tests hermanos.

Verificación: test:hooks 177/177, biome limpio, actionlint OK, gate GREEN,
RED con match anclado verificado (1 marker, exit 1, revert → exit 0), triage
sin cambio de comportamiento (mismos buckets, grepFailures 0).

## Ronda 4 — análisis de convergencia del loop de findings (2026-10-04)

3ª revisión del candidato (lineage review-1a8213eeacb00c80): **approved**, 14
findings informativos (4 WARNING) — el conteo NO converge a cero: 3 → 15 → 14.

**Diagnóstico (hecho, no opinión):** los findings se concentran en las mismas
cuatro familias en cada ronda — (a) sección shell del pre-push hook que lanza
procesos, (b) execSync en el triage script, (c) backlog de borrado, (d) workflow
CI. Son propiedades inherentes del candidato, no defectos acumulables: cada
remediación añade código que las lenses vuelven a señalar por razones nuevas
(estilo, robustez hipotética, redacción). Ejemplo: la ronda 2 pidió dividir el
test 11b; la ronda 3 marcó esa división como duplicación (R2-duplicate-11b).

**Resuelto en esta ronda:** consolidación 11b/11c en un solo test con helper
`expectWired` (menos líneas, cero duplicación, mismas assertions) — test:hooks
176/176, biome limpio.

**Decisión que corresponde al director** (no al agente): continuar el loop
(cada iteración = 4 runs de revisores sobre un diff que crece, rendimiento
decreciente) o aceptar los advisories residuales como deuda documentada — el
receipt APPROVED queda en pie y ningún finding es bloqueante. Recomendación:
aceptar el estado actual; reabrir solo si un finding futuro llega con texto
concreto y defecto demostrable.

## Ronda 5 — meseta de convergencia confirmada (2026-10-04)

4ª revisión del candidato (lineage review-228a3920fc386fa0): **approved**, 14
findings informativos (2 WARNING, 12 SUGGESTION) — misma meseta que la ronda 3
(14), mismas ubicaciones. Serie completa: 3 → 15 → 14 → 14. Los dos WARNINGs
de la ronda 3 (triage catch, hint del hook) desaparecieron tras la remediación;
los WARNINGs restantes (pre-push.sh gate block, secciones del workflow) son
propiedades inherentes que las lenses señalan en cada pasada sin defecto
demostrable nuevo. Confirmado empíricamente: el loop no converge a cero.

Disposición: loop cerrado por evidencia. Los advisories residuales quedan como
deuda documentada en esta ronda; el receipt APPROVED (revision 804ac639)
queda en pie para el candidato completo.

## Cierre final (2026-10-04)
- Batches 1-2 ejecutados con re-triage obligatorio (el protocolo detectó el bug
  del matcher rev 1 — execSync/cmd.exe — y evitó borrar ~47 archivos vivos;
  batch 2 v1 revertido y reclasificado en 69 pares own-test + 12 helpers de
  infraestructura conservados).
- Chess anti-cheat: cadena muerta eliminada (1d614a8a); multigame.ts vivo
  conservado; diseño en skill chess-anti-cheat + git history.
- Verificación: tsc limpio ×2, build turbo verde, web 2018 + worker 2495 tests
  passed, DRY gate GREEN, pre-push chain completa en vivo.
- Push: origin/feat/jscpd-54-dead-code-semantic. PR: #1378.
