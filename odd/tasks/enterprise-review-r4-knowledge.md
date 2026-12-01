# Feature: R4 de enterprise-review (permanencia + knowledge factory)

Cierra el hueco del pipeline: los findings corregidos hoy no dejan mecanismo que impida
repetirlos, y lo que los agentes aprenden sobre skills/docs desactualizadas muere en el
dashboard. Portado de `Y:/proyecto-zec` (R4.1 + R4.2) adaptado a este repo.

## Specs

- **S1 — Director (encargo literal):** «Quiero esa R4 en nuestro enterprise-review, con esos
  parámetros de revisión: "¿puedo rediseñar para que el error sea imposible? → ¿lo detecta
  lint/tipo? → ¿lo detecta verificación ejecutable? → ¿hace falta hook? → ¿regla escrita
  (ADR)? Para en la primera que sirva. El 'Verificado' no es decorativo: exige escribir la
  violación real y ver que el gate la marca; un gate que nunca se ha visto fallar no cuenta".
  Y añadido el concepto de Knowledge Factory de "durante R1–R3 cada agente puede emitir un
  flag knowledge-gap: <qué está roto> — <fuente que lo prueba> cuando detecta una skill/doc/ADR
  desactualizada o una regla demasiado estrecha. Ningún agente corrige nada (son read-only).
  Al final, un único curador (subagente knowledge-curator) convierte esos flags en
  conocimiento compartido actualizado, y su diff pasa por jueces ciegos con protocolo
  judgment-day. Si no converge en 2 re-judgments, el flag queda open — curador no convergió
  para el siguiente review; el orchestrator nunca asume el rol de curador".»
- **S2 — Una ronda, no un bucle.** R4 corre **una sola vez**, tras la salida limpia del loop
  adaptativo (CLEARED/STABLE) y tras judgment-day `APPROVED`. Si el review escaló → R4 no corre.
- **S3 — R4.1 Ledger de permanencia.** Tabla con `# | Error | Severidad | Fix aplicado
  (ronda) | Salida permanente | Dónde queda | Verificado`, una fila por finding confirmado y
  corregido. Orden de salidas: rediseño → lint/tipo → verificación ejecutable → hook → regla
  escrita. Parar en la primera que sirva.
- **S4 — "Verificado" no es decorativo.** Cada fila demuestra que el gate dispara: se escribe
  la violación real y se observa el gate marcarla (`pnpm lint`, `pnpm ci:local`, el script del
  hook). Un gate nunca visto fallar no cuenta; sin esa evidencia la fila no queda `Verificado`.
- **S5 — R4.2 Knowledge Factory.** Los 6 agentes del toolkit (read-only) emiten
  `knowledge-gap: <qué está roto o falta> — <fuente que lo prueba>`; no corrigen nada. El
  orquestador los acumula en el dashboard de cada ronda.
- **S6 — Curador único.** Subagente `knowledge-curator` en `.pi/agents/`, único escritor de
  conocimiento compartido (`.pi/skills/**`, `docs/adr/**`, `docs/escaped-defects.md`, y la
  salida mecánica del ledger si es de ese tipo). Nunca toca código fuente.
- **S7 — Jueces ciegos.** El diff del curador pasa por `jd-judge-a` + `jd-judge-b` con el
  protocolo de `judgment-day` (ciegos al review y sus motivaciones). Ambos CLEARED → commit
  `docs(knowledge): curator sync — R4`. NEEDS-FIXES → máx 2 re-judgments; si persiste, el flag
  queda `open — curador no convergió` en el dashboard para el siguiente review.
- **S8 — Nunca el orquestador.** Curador indisponible tras 1 reintento → `curator unavailable`,
  los flags quedan pendientes y se para. El orquestador no asume el rol.
- **S9 — Sin colisión de nombres.** La ronda extra de re-enfoque deja de llamarse `R4` y pasa a
  `Rx` (R4/R5 por ordinal). `R4` queda reservado a esta ronda de conocimiento.
- **S10 — Ponytail.** No duplicar la mecánica existente: la permanencia ya vive en
  `references/permanencia.md` y el blind dual review en la skill `judgment-day`. R4.1 consolida,
  R4.2 recicla el gate. Nada de infraestructura nueva ni ceremonia.

## Tasks

| ID | Specs | Route | Commit |
|----|-------|-------|--------|
| T1 | S9 | docs | — |
| T2 | S2, S3, S4 | docs | — |
| T3 | S5, S6, S7, S8 | docs + agent | — |
| T4 | S10 | docs | — |

## Log

- **L1 (2026-11-27, director):** «Es que quiero esa mejora. Quiero esa R4 en nuestro
  enterprise-review, con esos parámetros de revisión: [...] Todos esos conceptos, con
  perspectiva ponytail deben quedar como flujo de trabajo en el proyecto.»

- **L2 (2026-11-27, implementado):** T1-T4 aplicados. `R4` = ronda de conocimiento;
  re-enfoque renumerado a `Rx` (R4/R5 por ordinal, sin contar contra el tope de 5).
  `SKILL.md` §R4 con R4.1 (ledger + 5 salidas adaptadas + "Verificado" estricto) y R4.2
  (flags `knowledge-gap`, curador único, jueces ciegos, `no convergió`, `curator unavailable`);
  `references/knowledge-factory.md` (circuito completo); `references/permanencia.md` §R4.1;
  agente nuevo `.pi/agents/knowledge-curator.md` (registrado y listado por el runtime, tools
  read/grep/find/find_files/edit/write); reglas duras + team composition + min rondas +
  dashboard + narrativa; `.pi/prompts/enterprise-review.md` actualizado.
  Verificación (prosa, sin runner aplicable): `rg` clasifica toda aparición de `R4` sin
  ambigüedad (re-enfoque = `Rx`; conocimiento = `R4`/`R4.1`/`R4.2`), cero `R4+`/`R0-R4`
  residuales, `check-file-size` exit 0, agente listado con el toolset correcto.

## Tasks (segunda ronda — Judgment Day)

| ID | Hallazgo | Route | Commit |
|----|----------|-------|--------|
| T5 | PER sin gate (jueces A6/B008) | scripts + skill | — |
| T6 | Escalera triple inconsistente (A5/B002) | docs | — |
| T7 | Numeración y vocabulario de veredictos (A8/B001/A3/B011) | docs | — |
| T8 | Poderes del curador y verificación (A1/A4/A7/B006/B007/B010) | agent + docs | — |
| T9 | Metadata de la skill (A9/B013) + residual (A10) | docs | — |
| T10 | Emisión real de flags (B005) | docs | — |

- **L3 (2026-11-27, Judgment Day ciego A+B):** A: 1 BLOCKER, 5 HIGH, 2 MEDIUM, 2 LOW.
  B: 2 BLOCKER, 6 HIGH, 4 MEDIUM, 1 LOW. Confirmados contra fuente primaria: escalera
  triple (permanencia.md 5 salidas vs SKILL 5 distintas vs AGENTS 3), `NEEDS-FIXES`/
  `CLEARED` inexistentes (judgment-day: «only terminal verdicts are APPROVED | ESCALATED»),
  R4 inejecutable (exige APPROVED pero judgment-day es opcional/no auto-ejecuta),
  `knowledge-gap` ausente de los 6 agentes (`rg` solo lo halla en knowledge-curator.md),
  scope del curador incluye `.pi/skills/**` + `biome.json` + `scripts/check-*.mjs` +
  `scripts/hooks/*` (puede debilitar sus propios gates), colisión de claves Engram `Rx`
  vs `R4`, `write-adr` sin PER, ci-local sin etapa de docs/skills.
  **Refutado (B012)**: las fechas del índice son «último cambio» y el último commit real de
  esos documentos es 2026-11-23; la comprobación del gate es unidireccional por diseño.

- **L4 (2026-11-27, fixes de Judgment Day + PER con gate):** T5-T10 aplicados y revisados
  por el padre. `scripts/check-adr-per.mjs` (256 LoC) + `check-adr-per.test.mjs` (17 tests)
  con rango merge-base (grandfathering de los ADRs existentes), enganchado en
  `pre-commit.sh` y `ci-local.stages.mjs` (+ pin en `ci-local.stages.test.mjs`); `write-adr`
  actualizado. Escalera canónica única (permanencia.md; AGENTS cita las 5 salidas y declara
  la regla escrita legítima, no deuda). Numeración `R4-K` para la ronda de conocimiento y
  claves Engram por ordinal. Veredictos reales (`CLEARED|FINDINGS` → `APPROVED|ESCALATED`),
  precondición «judgment-day APPROVED o no aplicable» y excepción de auto-lanzamiento en
  R4.2. Scope del curador sin `.pi/skills/enterprise-review/**`, `.pi/agents/**`, `biome.json`
  ni scripts de gate; la salida mecánica la ejecuta el orquestador/director y firma la
  evidencia. Metadata de la skill v3.6.0 + description. Cláusula `knowledge-gap` añadida al
  prompt del toolkit (antes no existía: ningún agente la emitía).
  Verificación: 17/17 tests del gate, disparo real con ADR temporal (exit 1 + mensaje) y
  borrado confirmado, 14/14 pins de ci-local, doc-classifier y file-size verdes, `pnpm lint`
  exit 0 (1871 archivos).
  **Refutado (B012)**: las fechas del índice son «último cambio» real de cada documento.
