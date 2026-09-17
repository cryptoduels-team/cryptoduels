# ODD — Auditoría docs/ + Diagramas de flujo (Screaming Architecture)

**Feature**: `docs-audit-flow-diagrams`
**Creado**: 2026-09-16 · **Estado**: in progress
**Clasificación**: SUSTANCIAL (68 ficheros auditados, ~17 purgas, ~16 updates, 9 HTML nuevos)
**Rama**: `docs/docs-audit-flow-diagrams`

## Objetivo

1. Auditar `docs/`: revisar contenido, actualizar lo caducado, eliminar basura.
2. Añadir diagramas de flujo HTML autocontenidos en `docs/diagrams/` aplicando
   Screaming Architecture, cubriendo TODAS las vertientes de CryptoDuels.

## Decisiones del director (grill 2026-09-16)

1. **Autonomía total de purga** — incluye `bdd-roadmap/` completo (git history preserva todo).
2. **Idioma diagramas**: español (prosa/etiquetas) + identificadores técnicos EN.
3. **SPEC.md → índice fino** (era ~70% duplicado de ARCHITECTURE/GAMES/ECONOMY/STACK).
4. **9 páginas HTML**: índice + 7 vertientes + operaciones + deploy/CI.

## Alcance

- Purge: 17 ficheros (ver T1).
- Updates: ~16 constituciones (SUTs vs código), SPEC.md, PHASES.md, COMPETITORS.md.
- Refs cruzadas: 2 skills con referencias a ficheros purgados.
- Nuevos: `docs/diagrams/` × 9 HTML.
- Regeneración: `docs/README.md` (reglas de sync-project-docs).

## Restricciones

- Sin build tooling ni CDN en los HTML: `<style>` + SVG/CSS inline, 300-500 L/página.
- Load-bearing docs NO se tocan sin evidencia: HOOKS-INVENTORY, templates/*, runbooks
  operativos, compliance, threat-model, ADRs, dependencies.md, NOTICE-alfred-dev.
- ADRs/openspec/specs-audits: registros históricos, NUNCA se reescriben.
- `qa-saigon-railway-setup.md` se MANTIENE (runbook operativo de setup QA).
- Cada claim de los diagramas grounded en docs/constituciones; lo no verificable → UNVERIFIED.
- Motor de revisión designado por el director: `code-review` inline-first (P13.5).

## Checklist (IDs estables)

- [x] T1: PURGE 18 ficheros (bdd-roadmap: 11) — `narrativas/` (3), `desglose/` (1), `bdd-audit/` (1),
      `bdd-roadmap/` (10), `HOOKS-PLAN.md`, `runbooks/postmortem-2026-08-31-vercel-preview-pnpm-cache.md`.
- [x] T2: fijar refs cruzadas (bdd-gherkin ×3, sync-project-docs ×1, + incident-response L30 y vercel-preview-build-cache L89 arregladas inline; dirs fantasma eliminados) — `.pi/skills/bdd-gherkin/SKILL.md` (L18/L155/L306),
      `.pi/skills/sync-project-docs/SKILL.md` (L45).
- [x] T3: constituciones — 17 auditadas vs código (writer B): 3 drift fixes + SIWE Map→Redis y NONCE retry-manager→rbf.ts corregidos inline; Currency actualizadas (mayoría partial con caveat honesto); INFRA rework diferido a tech-debt (obs engram) — verificar SUTs contra código real, corregir drift,
      Currency → 2026-09-16 (prioridad: las de fecha < 2026-08: matchmaking 05-03,
      ws-saga/ws-server 05-05, wallet 05-06, siwe/schemas/duels/listener/nonce/resolver/vault 06-20).
- [x] T4: SPEC.md → índice fino T4: SPEC.md → índice fino (36 L) (~60 L); PHASES.md verificado contra fases reales;
      COMPETITORS.md nota explícita de snapshot de mercado.
- [x] T5: docs/README.md regenerado — índice fiel, sección Diagramas nueva, secciones purgadas eliminadas, staleness actualizado (índice fiel a disco + freshness + sección diagrams/).
- [x] T6: 10 ficheros en docs/diagrams/ (README + 9 páginas), 87-134 L c/u, 0 URLs externas, grounded con fuentes citadas, badges UNVERIFIED donde aplica: README (índice) + 01-system-architecture,
      02-money-flow, 03-duel-lifecycle, 04-matchmaking, 05-auth, 06-ws-protocol,
      07-game-resolution, 08-operations (operator wallet + VRF recovery),
      09-deploy-ci (Vercel/Railway + workflows).
- [x] T7: verificación independiente (gentle-ai-verify): 8/9 PASS + gaps menores corregidos inline (dependencies.md al índice, links duplicados en sección stale, Currency doble en PROCESSOR). Reporte completo en sesión.
- [ ] T8: PR (P13.5) + code-review inline + narrativa P12 + espejo Engram final.

## Criterios de aceptación

- 0 ficheros basura; dirs `narrativas/`, `desglose/`, `bdd-audit/`, `bdd-roadmap/` eliminadas.
- 0 referencias vivas a ficheros purgados (excluye históricos inmutables).
- `docs/README.md` lista exactamente lo que hay en disco con fechas de vigencia.
- 9/9 HTML: abren sin red, sin errores, navegación entre páginas, contenido grounded.
- Constituciones: Currency 2026-09-16 y sin claims contradichos por el código.
- SPEC.md índice fino; PHASES.md sin checklists falsas.

## Verificación

- P5 brief: delegado a gentle-ai-explore (68 ficheros leídos + código cruzado). ✓
- T1-T8: pendiente de ejecución.

## Próximo paso

T1+T2+T4 vía writer A.
