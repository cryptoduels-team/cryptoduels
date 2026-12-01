# Verify-skills — Grupo security

> **REVISADO 2026-12-01 (enterprise-review R2)**: el contenido semántico de este reporte es del run 2026-11-17; el run 2026-12-01 solo pegó gates mecánicos (la re-verificación semántica no se ejecutó — ver cola). Las afirmaciones marcadas `[STALE 2026-11-24]` quedaron invalidadas por el bump de ws del 24-nov y se corrigen inline.

Verificación de las 13 skills del grupo contra el código real del repositorio, en la
rama `cryptoduels-team/auto-a-skills-security-run-12-20261117T0500` (PR #1718).
Metodología: `.pi/skills/verify-skills/SKILL.md`, en 3 porciones despachadas como
sub-agentes read-only. Cada `rules.yaml` se comprobó por `target` + `expect` contra
el árbol del repo (`git grep`, nunca `grep -r`).

Criterio de los estados: `OK` = regla implementada y coincide; `NOT_IMPL` = la regla
describe algo que el código todavía no tiene; `VIOLATION` = el código contradice la
regla; `DRIFT` = la skill afirma algo distinto de la realidad del repo o de la
herramienta; `UNKNOWN` = no se puede comprobar mecánicamente.

## Tabla consolidada

> **Las columnas numéricas reflejan el run 2026-11-17; las correcciones inline marcadas `[STALE 2026-11-24]` (2026-12-01) no recalculan las columnas.**
> Leer la fila junto con su corrección inline, no solo la columna `Coverage`.

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| aderyn-analysis | 8 | 0 | 0 | 0 | 0 | 100% | Completo |
| slither-analysis | 7 | 0 | 2 | 0 | 3 | 70% | Parcial |
| defi-security | 12 | 0 | 0 | 0 | 4 | 75% | Parcial |
| self-security-audit | 9 | 0 | 3 | 0 | 1 | 75% | Parcial |
| blockchain-game-security | 18 | 0 | 3 | 0 | 4 | 82% | Parcial |
| security-hardening-app | 23 | 0 | 1 | 0 | 0 | 96% | Parcial |
| ws-security-testing | 12 | 0 | 7 | 0 | 1 | 63% | Parcial |
| vulnerability-scanner | 9 | 0 | 5 | 0 | 0 | 64% | Parcial |
| bountyforge | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| mcp-security | 60 | 0 | 0 | 0 | 0 | 100% | Completo |
| rag-security | 52 | 0 | 0 | 0 | 0 | 100% | Completo |
| compliance-check | 4 | 1 | 0 | 0 | 0 | 80% | Con hallazgo |
| threat-model | 5 | 0 | 0 | 0 | 0 | 100% | Completo |

Totales: 13 skills, 0 violaciones de código, 21 reglas `NOT_IMPL` declaradas,
1 defecto introducido por este PR (corregido abajo), 2 hallazgos fuera de alcance.

## Defecto introducido por este PR — corregido

- [x] **URL muerta del CRA.** `compliance-check` y `threat-model` citaban
      `https://digital-strategy.ec.europa.eu/en/policies/cyber-resilience-act-summary-legislative-text`,
      que devuelve 404. Sustituida por
      `https://digital-strategy.ec.europa.eu/en/policies/cyber-resilience-act`
      (verificada en vivo, HTTP 200). El claim regulatorio en sí no cambia.

## Hallazgos fuera de alcance de esta automatización — no tocados

- [ ] **`docs/compliance.md` C5 no recoge el plazo de 1 mes ni el canal SRP.** La
      matriz actual dice `24h/72h/14d`; el artículo 14 del CRA añade el informe final
      de incidente a 1 mes y el canal es la Single Reporting Platform de ENISA. La
      skill de `compliance-check` ya instruye al autor de la matriz a cerrar esa fila;
      el documento no lo está. Es trabajo de la próxima pasada de `compliance-check`,
      no de un refresh de skills: `docs/` queda fuera de la superficie de este flujo.
- [ ] **`rag-security` tiene identificadores `G#` duplicados** en `SKILL.md`
      (G14 en líneas 184 y 219, y lo mismo con G15, G16, G17 y G19). Defecto
      preexistente, no introducido por este PR: el checklist
      `references/security-checklist.md` sí está numerado sin duplicados, así que la
      discrepancia es entre el cuerpo y el checklist. Una renumeración completa es una
      edición propia, no un delta de research; queda como deuda declarada.
- [ ] **Fuentes de terceros en `mcp-security`.** Las estadísticas de prevalencia
      (82% path traversal, 43% command injection, 36.7% SSRF) siguen apoyadas en
      `blog.bonfy.ai`, y tres CVE en Noma y Pluto Security. No son fuentes primarias.
      Este PR sustituyó tres referencias a `developersdigest.tech` por la
      especificación oficial; estas quedan pendientes de encontrar su advisory
      original o de retirarse.

## NOT_IMPL declarados (12 reglas itemizadas; las 9 restantes viven en reglas `type: n/a` del rules.yaml y se re-evalúan mecánicamente)

Codebase no implementa todavía el comportamiento que la regla describe. Cada uno se
comprobó contra el árbol real y no es un falso positivo.

- [x] `security-hardening-app/config/zod-cuid2` — `packages/shared/src/**/*.ts` no usa `z.cuid2()`.
- [x] `ws-security-testing/fuzzing-property-based` — sin tests `fast-check` para WS.
- [x] `ws-security-testing/multi-instance-rate-limit` — rate limiting por `WeakMap` en proceso, sin respaldo Redis.
- [x] `ws-security-testing/compression-dos-test` — sin tests CRIME/DoS. `perMessageDeflate: false` cubre el vector.
- [x] `ws-security-testing/memory-exhaustion-test` — [STALE 2026-11-24, corregido] el vector ya no aplica: pin `^8.23.0` + `maxPendingAutoPongs: 10`. El test dedicado del vector sigue sin existir (pre-impl), pero la mitigación está en su lugar y verificada por DF.4.
- [x] `ws-security-testing/connection-exhaustion-test` — sin test de agotamiento de conexiones.
- [x] `ws-security-testing/max-pending-auto-pongs` — [STALE 2026-11-24, corregido] el server SÍ configura `maxPendingAutoPongs: 10` (`apps/worker/src/ws/server.ts:49`) y el pin es `^8.23.0` (`apps/worker/package.json:50`); DF.4 en `server-dos-defense.test.ts:163-186` verifica la mitigación.
- [x] `vulnerability-scanner/config/socket-dev` — Socket.dev sin integrar en CI.
- [x] `slither-analysis/upgradeability-check` — `slither-check-upgradeability` no está en el pipeline.
- [x] `self-security-audit/config/code-freeze` — el code freeze es procedimiento operativo, no código.
- [x] `self-security-audit/config/certiK-or-equivalent` — CertiK AI Auditor no se ejecuta en CI.
- [x] `self-security-audit/config/oZ-monitor` — OZ Monitor no configurado; el gap está documentado en la propia skill.

## Afirmaciones de versión comprobadas contra el repo

- [x] Aderyn 0.6.8 aparece solo como RETIRADO (13 nov 2026). Ninguna de las cinco
      skills que lo citaban lo presenta ya como herramienta instalable.
- [x] Slither 0.11.6 coincide con `scripts/security-slither-wsl.sh`.
- [x] Foundry v1.9.0 coincide con `foundry.toml` y `foundry/invariant/`.
- [x] Next.js 16.4.5 coincide con `apps/web/package.json`.
- [x] OpenZeppelin 5.7.0 coincide con `contracts/package.json`; sin `StorageLayoutUpgradeable`
      ni `.at()`.
- [x] [STALE 2026-11-24, corregido] `apps/worker/package.json:50` pinnea `ws ^8.23.0` desde el 2026-11-24; `node_modules/ws` resuelve 8.23.0. Las skills que decían "8.22.2 vulnerable" (blockchain-game-security, security-hardening-app, ws-security-testing) se actualizaron en el review enterprise 2026-12-01.
- [x] Zod 4.6.7 coincide.
- [x] Los advisories de mayo de 2026 de `ws` están correctamente descritos como ya
      parcheados en 8.22.2 (no son falsas alarmas pendientes).

## Contradicciones entre skills

- [x] CVSS: `threat-model`, `vulnerability-scanner` y `bountyforge` usan CVSS 4.0 con
      la misma referencia a FIRST. Sin contradicción. <!-- vr: scope=cvss-consistency -->
- [x] ws 8.22.2 vulnerable: `security-hardening-app`, `ws-security-testing` y
      `blockchain-game-security` coinciden en versión afectada, versión de parche y
      opción de mitigación.
- [x] Alcance: las cuatro skills advisory (`compliance-check`, `threat-model`,
      `vulnerability-scanner`, `rag-security`) siguen declarándose advisory y ninguna
      se presenta como gate. Sin violación de alcance. <!-- vr: scope=advisory-scope -->

## Gaps conocidos, no bloqueantes

- [ ] `mcp-security` describe el escenario de un MCP server HTTP con OAuth 2.1 (PRM,
      RFC 8707, RFC 9207, CIMD) sin marcarlo explícitamente como no implementado. No es
      una afirmación falsa sobre el repo, pero un lector puede asumirlo. Candidato a
      clarificar en el próximo refresh.
- [ ] `threat-model` describe las seis fronteras de confianza en inglés y el documento
      real (`docs/security/threat-model.md`) las nombra en español. Mismo contenido,
      mismo número; discrepancia de idioma, no de alcance.

## Gates de este run

```
pnpm validate:skills  → 131 skills | 115 rules.yaml | 1924 reglas | 0 targets muertos → OK (salida del run 12-01 del refresh; el árbol final tras el review enterprise evalúa ~1930 reglas — la diferencia son reglas añadidas/retipeadas por el review, no drift)
pnpm test:skills      → 93 tests, 93 pass, 0 fail
pnpm lint             → biome check: no fixes applied
pnpm check:rules      → evaluated 958 | stale 0 | unresolved 0 — OK (conteo del run 2026-12-01 del refresh; el review enterprise del mismo día evalúa 963 tras retipear 3 reglas config→pattern — la diferencia es de cobertura de gate, no de contenido)
```

- [ ] Verify-skills: fallo/resultado vacío el 2026-12-01 (revisar manualmente)
  - Los 3 sub-agentes verify de esta porción (gentle-ai-verify, 5/4/4 skills) fueron
    rechazados por el runtime antes de ejecutar: el gate de admisión exige una línea
    `Risk: item N` de tarea high-risk, que un refresh de skills no declara. La
    re-verificación semántica de las 13 skills NO se ejecutó en este run.
  - Capa mecánica ejecutada inline: salida real de `pnpm check:rules` en el bloque
    "Gates de este run" (958 reglas evaluadas, 0 STALE, 0 unresolved).
  - Los hallazgos abiertos de la sección anterior (C5 de docs/compliance.md,
    G# duplicados en rag-security, fuentes de terceros en mcp-security, MCP server
    HTTP sin marcar NOT_IMPL, idioma del threat-model) quedan pendientes de una
    pasada verify-skills completa en el próximo run.
