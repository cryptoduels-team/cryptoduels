# lockfile-debt-r3 — ronda 4: policy-as-code del allowlist + gaps del receipt da2bed3be

> Estado: **in_progress**
> Creado: 2026-09-30
> Continuación de `lockfile-debt-r2` (PR #1355, merge `6047955a`). Como los
> PRs no reabren tras el merge, esta ronda se entrega como PR follow-up.
> Receipt: `da2bed3be` — 12 hallazgos informativos; el director ordena la
> ronda 4 con los accionables.

## Fuentes consultadas (2026-09-30)

- **ENISA, Secure by Design and Default Playbook (v0.4, draft 2026)** —
  PDF verificado vivo (HTTP 200, europa.eu): recomienda una
  *"Risk Acceptance & Exceptions policy"* documentada de una página →
  fundamenta que las tolerancias de seguridad tengan expiración explícita
  y revisión periódica.
- **CISA, Defense in Depth** (PDF verificado vivo): incluye "documenting
  any exceptions to security policy" como práctica recomendada.
- **GHSA-5j98-mcp5-4vw2** (ya verificado en rondas previas): segunda línea
  afectada `>=10.2.0 <10.5.0` con parche en `10.5.0` — hoy sin consumidores
  en el árbol, pero sin cobertura en el selector del override.
- Patrón interno: `scripts/hooks/check-new-deps.mjs` + `check-new-deps.test.mjs`
  (funciones puras, guard `isMainModule`, test propio en `test:hooks`).

## Mapeo de los 12 findings → acciones

| Finding | Acción |
|---|---|
| `R4-allowlist-clock-drift` (SUG) | **Policy-as-code**: campo `expiresAt` explícito por entrada + gate pre-commit nuevo `check-allowlist-expiry.mjs` que bloquea (5 modos): `expiresAt` ausente/inválido, vencido, `reviewDate` en el futuro (drift), GHSAs de `audit.ignore` sin entrada en el allowlist, y entradas huérfanas en el allowlist. Wire en `pre-commit.sh` + test propio + fila en HOOKS-INVENTORY (ENISA/CISA como fundamento) |
| `R1-glob-selector-range` + `R3-glob-selector-range-gap` (SUG×2) | Segundo selector `"glob@>=10.2.0 <10.5.0": "^10.5.0"` (parche oficial de la segunda línea afectada; preventivo/inerte hoy) |
| `R3-new-tests-only-assert-notEqual` (SUG) | Los tests `>\|` y `>>\|` pasan a asertar el motivo de bloqueo (`/pnpm install/`), no solo `notEqual(undefined)` |
| `R2-001` (SUG) | Comentario de dedupe plegado en el comentario `>>>` existente (sin duplicar) |
| `R2-002` (SUG) | Comentario de gobernanza de `audit.ignore` reestructurado en viñetas (POLICY / ESCALATION / AUTOCLEAN) |
| `R2-003` (SUG) | Comentario de `commandSegments` precisa los separadores y por qué el lookbehind basta (clobber: `\|` siempre va tras `>`; `> \|` con espacio es error de sintaxis de bash) |
| `R2-004` (SUG) | Doc de feature reestructurado (resumen ejecutivo arriba) — parent-owned |
| `R1-decompress-ignore` (WARN), `R1-subgraph-schedule-only` (SUG), `R4-cron-coverage-window` (WARN) | **No-acción documentada**: decisiones del director (`42204da5`: CI gated a cron de 4 días por cuota) y `decompress` sin fix upstream — la tolerancia ya tiene gobernanza (ronda 3) |

## Tareas

- [x] S1 — Tracking (doc + engram + todo).
- [x] S2 — Writer delegado + correcciones parent (UTC comment, reviewDate
      obligatorio, workspace fail-closed, newline, y los 2 fallos de la
      verificación: JSDoc "local date" → UTC y descripción factual del gate
      en HOOKS-INVENTORY con citas ENISA/CISA).
- [x] S3 — Verificación independiente: primer pase FAIL (2 hallazgos
      precisos, corregidos) → re-verificación manual de ambos + batería
      completa en verde.
- [x] S4 — Commit work-unit.
- [ ] S5 — Review nativa del nuevo candidato.
- [ ] S6 — Push + PR follow-up + merge + V1-V5.

### Nota: test file de 425 líneas

`scripts/hooks/check-allowlist-expiry.test.mjs` = 425 LoC. Los archivos
`.test.*` están EXENTOS del gate de 400 LoC (`check-file-size.mjs`,
EXCLUDED_PATTERNS: "fixtures + variation budget") — sin violación.

### No-acción documentada (hallazgos sin resolver a propósito)

- `R1-decompress-ignore` / `R1-subgraph-schedule-only` /
  `R4-cron-coverage-window`: decisiones del director (commit `42204da5`,
  CI gated a cron de 4 días por cuota de 2000 min) y `decompress` sin fix
  upstream — la tolerancia ya tiene gobernanza (ronda 3) y el header de
  subgraph.yml quedó alineado con la política.

## Evidencia

| Tarea | Commit | Checks |
|-------|--------|--------|
| S2+S3 | (en este commit) | 159/159 tests (18 del gate nuevo) · gate CLI exit 0 + smoke negativo (2027-01-01 → expired) · biome 0 (9 archivos) · tsc clean · audit total exit 0 (4 ignored) · frozen OK · lockfile +1 línea (declaración del selector glob 10.x, sin resolución nueva) · LoC 358+394+276+425(test, exento) |
