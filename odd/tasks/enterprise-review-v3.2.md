# Feature: enterprise-review v3.2.0 — retirar expect-cli, introducir jscpd

**Estado**: en progreso
**Rama**: `feature/enterprise-review-v3.2`
**Autorización**: director aprobó el plan (propuesta del 2026-10-06) con nota: Python disponible vía `uv` en esta máquina (no amplía alcance; `semgrep` ya está en PATH así que R0 no cambia).

## Contexto

Continúa la línea de la reversión v5 de `enforce-skills` (#1386/#1393): el loader
no lleva gates; el gate de calidad es `enterprise-review`. Dos cambios:

1. **Retirar expect-cli** del pipeline y desinstalarlo del proyecto (no se usará).
2. **Introducir jscpd** (DRY gate) en el pipeline de review — ya instalado como
   devDep 5.4.0 con scripts (`test:dry`, `test:dry:gate` con baseline
   `--baseline-from-ref origin/main --fail-on-new-clones`, `check:semantic`) y CI
   (`dry-gate.yml`). El gate es candidate-caused por diseño: solo señala clonación
   nueva del PR, nunca deuda pre-existente.

## Tareas

### T1 — Rama, artefacto ODD y espejo Engram ✅
- Rama `feature/enterprise-review-v3.2` desde `main` (`3763433b`). Artefacto creado.

### T2 — SKILL.md: retirar expect-cli y bump v3.2.0 ✅
- Eliminar la sección 6 de la narrativa final ("expect-cli (browser adversarial,
  opcional)", línea ~460) y renumerar a 5 secciones fijas.
- La verificación visual adversarial de UI queda en manos de `qa-visual`
  (agent-browser + Playwright), que permanece en cross-references.
- `version: 3.2.0`, `verified` actualizado.
- **Evidencia**: commit `a4aeeb33` — narrativa renumerada a 5 secciones (1-5), `version: 3.2.0`, `verified: 2026-10-06`.

### T3 — Introducir jscpd ✅
- **R1, nuevo Paso 1.1d "DRY gate (jscpd)"**: `pnpm test:dry:gate`. Clones nuevos
  = findings: MEDIUM por defecto, HIGH si el clon cruza paths críticos o supera
  ~50 líneas. Indisponible → skip registrado en dashboard, nunca silencioso
  (mismo patrón que Semgrep R0).
- **R2, opcional**: `pnpm check:semantic` (worker + shared) como advisory —
  no gate (falsos positivos del semántico no deben bloquear).
- **`references/quality-gates.md`**: fila del gate DRY.
- **Evidencia**: commit `a4aeeb33` — Paso 1.1d (SKILL.md:303), Paso 2.1c (SKILL.md:377), fila "Code Duplication (DRY — jscpd, candidate-caused)" en quality-gates.md.

### T4 — Desinstalar expect-cli ✅
- Borrar `.pi/skills/expect-cli/` (SKILL.md + references/rules.yaml).
- Actualizar `update-skills/groups.yaml` y
  `.pi/automations/verify-reports/verify-testing.md`.
- `docs/verify-resolution-2026-09-30.md` es histórico: NO se toca.
- **Evidencia**: commit `f14a883f` — directorio borrado, groups.yaml sin `expect-cli`, nota de deprecación en verify-testing.md (reporte intacto).

### T5 — skill-sync: regenerar AGENTS.md ✅
- Quitar la fila `expect-cli` del registro; validar sin huérfanos/fantasmas.
- **Evidencia**: commit `dc7743df` — sync.mjs regeneró AGENTS.md (diff de 1 línea: solo la fila eliminada); 124 skills procesadas.

### T6 — Verificación, commits y PR ✅
- Inspección final de todos los archivos tocados; commits convencionales por
  unidad de trabajo; PR (github-pr o gh fallback); reportar #N.
- **Evidencia**: verificación final sin referencias vivas a expect-cli (solo históricos: verify-testing.md con nota, .agents-backup.md, docs/verify-resolution); 3 commits `a4aeeb33`, `f14a883f`, `dc7743df`; PR **#1397**.

## Review nativa del candidato

- Lineage `review-606325afc06f14a0`, tier **high** (8 archivos, 531 líneas), 4 lentes (risk, resilience, readability, reliability) — **approved** y autoridad quemada.
- Los hooks de pre-push ejecutaron `type-check` (verde) y el propio `pnpm test:dry:gate` (sin clones nuevos) — verificación funcional del comando documentado en el Paso 1.1d.

## Follow-ups post-merge (deuda documental, NO reabren el review)

7 hallazgos advisory/informativos, en su mayoría sobre el Paso 1.1d:

1. `R4-jscpd-skip-path` (WARNING, SKILL:312-315) — la ruta de skip del gate DRY.
2. `R4-high-threshold-vague` (SKILL:308-311) — el umbral "~50 líneas" es vago; fijar número exacto.
3. `R2-approx-threshold` (SKILL:311-313) — mismo tema del umbral aproximado.
4. `R2-dangling-script-ref` (SKILL:303-306) — referencia al script `test:dry:gate`.
5. `R3-001` (SKILL:317) — línea suelta del Paso 1.1d.
6. `R3-002` (SKILL:305-313) — redacción del bloque del Paso 1.1d.
7. `R3-003` (verify-testing.md:3) — la nota de deprecación.

Batch a revisar cuando toque; el criterio del director prevalece: cero hallazgos es inalcanzable con este reviewer, así que se registran y se sigue.

## Decisiones registradas

- expect-cli se elimina, no se reemplaza: la sección 6 de la narrativa desaparece
  (5 secciones fijas) y la verificación UI adversarial ya tiene dueño (`qa-visual`).
- jscpd entra como gate en R1 (`test:dry:gate`) y advisory en R2
  (`check:semantic`); no en R0 (R0 es seguridad, no calidad de código).
- Severidad de clones nuevos: MEDIUM default; HIGH si cruza paths críticos
  (`contracts/`, `apps/worker/`, auth/wallet/operator) o >50 líneas.
- Python vía `uv` disponible en esta máquina — registrado para futuras sesiones;
  R0 Semgrep no requiere cambio (binario ya en PATH).
