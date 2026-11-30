# Sprint Journal — enterprise-review skills-automation (PRs #1755-#1764)

**Branch**: review/skills-automation-1764 · **Base**: cbe315dfa · **Fecha**: 2026-11-30

```
review-metrics: rounds=4 findings=1/6/8/20 escapes=0
```
(findings tras refutación: 1 CRITICAL-degradado, 6 HIGH, 8 MEDIUM, 20 LOW/NIT; escapes: 0)

## Decisiones

1. **Los 9 PRs se fusionaron en una rama de review única** en vez de 9 merges a main: los fixes de R1 (siwe nonce, gsap leak, aderyn, VRF address) tocaban el mismo árbol que los PRs, y revisar/mergear 9 PRs abiertos con el árbol cambiando bajo ellos habría generado 9 conflictos. La rama `review/skills-automation-1764` contiene los 9 merges + los fixes + el R4-K; se mergea una vez a main.
2. **El BLOCKER se degradó por el refuter con el diseño del propio sistema**: generateSiweNonce en la API route era real, pero la skill documenta que el nonce es single-use con safeCompare + binding de domain/URI — la unicidad no es la propiedad de seguridad. Quedó como higiene (fix aplicado igualmente, con tests).
3. **La salida permanente dominante fue verificación ejecutable**: tests nuevos (NC.1-4, LS.7/LS.8, testSetOracleKeyRejectsOffCurvePk) con mutación observada; 97 reglas STALE → 0 con check:rules como gate.
4. **El conocimiento permanente se corrigió con jueces ciegos**: la estructura fija del reporte verify (5b) ahora vive en los 10 runbooks con markers de paridad; la convención pre-impl→llm-eval quedó en el header del check-rules.

## Hallazgos por severidad (tras refutación)

- **CRITICAL degradado (1)**: generateSiweNonce en API route — higiene, fix con tests NC.1-4.
- **HIGH (6)**: ScrollSmoother leak real (header mentía); verify reports registrando items resueltos como abiertos; aderyn vivo en 3 superficies post-retiro (17 días half-done); VRF address stale en 8 sitios; 97 reglas STALE enterrando drift real; 2 any en paths fund-adjacent.
- **MEDIUM (8)**: regla require-string triplicada; regla siwe flaggeando comentarios; zod .strict(); min-h-screen; report verify-design con claims fabricadas (2, refutadas); report verify-backend pins stale; invariant de estructura sin enforcement.
- **LOW/NIT (20)**: dead code, typos de reportes, fechas de índice, eslint-disable sobrante, etc. Todos resueltos.

## Scope drift

Controlado: el mandato del director (implementar NOT_IMPL, resolver DRIFT/VIOLATION) llevó los fixes al código de producto (web/worker/contracts) — cubierto por los gates correspondientes (forge+storage+abi-parity). El item KG-E (gate de unicidad cross-skill) quedó PROPUESTO, no implementado: es un gate nuevo del director.

## Security grade

**A**: la superficie de ataque quedó MEJOR que antes (nonce con 256 bits de entropía real + tests; CSPRNG rate-limited con headers documentados; XState sin any en la máquina VRF; ws.send con la union real). 0 findings de seguridad abiertos.

## Verificación final (evidencia de cierre)

- worker: 3109 passed · web (áreas tocadas): 299 passed
- tsc web + worker: 0 · biome: 0
- validate:skills OK · test:skills 93/93 · check:rules 0 STALE · parity 3/3
- forge CoordinatorTest 13/13 (mutation check: quitar guard → FAIL observado) · hardhat Prover 4/4
- storage:check ✓ · check:abi-parity ✓ · dry-gate 0 ✓ · semgrep 0 ✓ · audit 0 ✓
- Judgment-day curador: APPROVED (2 jueces ciegos, 1 ronda de corrección + fixes del re-pass)
- review-metrics: rounds=4 findings=1/6/8/20 escapes=0
