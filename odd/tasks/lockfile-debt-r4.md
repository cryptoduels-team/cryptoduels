# lockfile-debt-r4 — ronda 5: los 13 advisories sobre el gate de expiración

> Estado: **in_progress**
> Creado: 2026-09-30
> Continuación de `lockfile-debt-r3` (PR #1356, merge `3fde296e`). Los PRs
> no reabren tras el merge → PR follow-up #1357.
> Receipt: `39ce11eb` — 13 hallazgos informativos sobre
> `check-allowlist-expiry.mjs` y su cableado (3 WARNING).

## Fuentes consultadas (2026-09-30)

- **MDN, `Date`** (developer.mozilla.org, HTTP 200, pub. 2025-12-08):
  `Date.UTC` + getters UTC → round-trip como validación canónica de
  calendario (detecta `2026-02-30` que el regex de forma no detecta);
  fechas `YYYY-MM-DD` sin timezone → comparación lexicográfica ==
  comparación de días UTC.
- **`yaml` package docs** (eemeli.github.io/yaml → eemeli.org/yaml,
  HTTP 200): `YAML.parse(str)`, ISC, sin dependencias externas, YAML
  1.1/1.2. **Precedente interno**: `scripts/skills/validate-skills.mjs`
  ya hace `import YAML from 'yaml'` → usar el parser real en el gate
  elimina en la raíz 4 findings (regex frágil ×3 + alt redundante).
- **ENISA / CISA** (ronda 4): política de excepciones con expiración —
  la ronda 5 refuerza su enforcement (intervalo exacto de 90 días).

## Mapeo de los 13 findings → acciones

| Finding | Acción |
|---|---|
| `R3-expiry-interval-unenforced` (WARNING) | Nueva regla: `expiresAt − reviewDate` debe ser **exactamente 90 días** (diff de medianoches UTC vía `Date.UTC` round-trip); mensaje muestra intervalo calculado y `expiresAt` esperado + tests (89d/91d bloquean, 90d pasa) |
| `R4-silent-main-module-skip` (WARNING) | `isMainModule` con normalización `realpathSync.native` (inyectable) + **fallback por basename**: si el script se ejecuta directamente pero la comparación de URLs falla, corre igualmente con aviso en stderr (fail-closed); el caso import (tests) sigue sin ejecutar + tests |
| `R4-yaml-regex-parser` (WARNING) + `R1-yaml-regex-parser` + `R3-ignore-extractor-heuristic` + `R2-redundant-audit-alt` | Reemplazar el scanner regex por **`YAML.parse`** (parser real, precedente en `validate-skills.mjs`); estructura no-lista → throw → fail-closed; test con flow style `ignore: [GHSA-a, GHSA-b]`; el alt redundante `/^(audit:\|audit\s*:)/` desaparece con el regex |
| `R3-date-shape-only` (SUG) | Validación de calendario real para AMBAS fechas (`Date.UTC` round-trip): `2026-02-30`, `2026-13-01` bloquean + tests |
| `R4-utc-date-boundary` (SUG) | `reviewDate > now+1 día` bloquea; `== now+1 día` permitido (gracia de 1 día por día de calendario local del autor vs día UTC) + comentario + tests de boundary |
| `R2-rule-number-collision` (SUG) | Renumeración sin colisiones: allowlist = Reglas 1-5, consistencia = Reglas 6-7 (hoy hay dos "Rule 4") |
| `R2-rule-span-miscount` (SUG) | Comentario "(rules 1-3)" → "(rules 1-5)" |
| `R3-no-invalid-reviewdate-format-test` (SUG) | Test con `reviewDate: "2026/09/30"` → bloquea |
| `R4-readerror-diagnostics` (SUG) | Los mensajes fail-closed incluyen el `err.message` subyacente (ENOENT vs EACCES vs error de parseo) + test con reader inyectado |
| `R1-skip-on-missing-node` (SUG) | El skip por `node` ausente pasa a advertir en stderr **explícitamente que la política NO se está exigiendo** (consistente con los demás gates de la cadena) + nota en HOOKS-INVENTORY |

### Fixtures que toca recalcular (derivado de la regla de 90 días)

- test6 (`expiresAt === hoy`): reviewDate/expiresAt deben ser 90d exactos
  (2026-07-17 → 2026-10-15).
- test5 (future reviewDate): expiresAt 2027-03-28 → 2027-03-29 (89d → 90d)
  para aislar la violación futura.

## Tareas

- [x] T1 — Tracking (doc + engram + todo).
- [x] T2 — Writer delegado + polish parent (typos "calendar"→"calendario",
      entrada de excepción `next@16.3.7`).
- [x] T3 — Verificación independiente: **ALL PASS** (9 comandos con exit
      code + 30+ aserciones grep + aritmética de fixtures verificada con node).
- [x] T4 — Commits work-unit (A: gate; B: security bumps).
- [ ] T5 — Review nativa del nuevo candidato.
- [ ] T6 — Push + PR #1357 + merge + V1-V5.

### Evento externo durante la ronda (Unit B)

Entre las 13:00 y 17:00 se publicaron advisories contra `next@16.3.5`
(crítico, parcheado en 16.3.6) y `axios@1.18.1` (7 GHSAs, parcheado en
1.20.0) — el audit total pasó de "4 ignored / exit 0" a 8 activos, con
`--prod` también en rojo (el CI programado se pondría rojo). La rama no
tocaba dependencias → pre-existente + fix disponible → política de ship:
aplicar en este PR como commit separado. `pnpm update -r next axios`:
next → 16.3.7 (el más nuevo del rango; el truco de minimumReleaseAge no
aplica a update), axios → 1.20.0; manifest de apps/web sube el suelo de
seguridad a `^16.3.7` (next es dependencia directa). `next@16.3.7` tiene
1.3d → entrada justificada en `dependency-exceptions.txt` (mecanismo
diseñado para security patches <7d; la justificación obligatoria vive en
el PR según el propio archivo). Validación del bump de framework:
type-check 5/5, `next build` OK, **2331/2331 tests de web** (288 files).

## Evidencia

| Tarea | Commit | Checks |
|-------|--------|--------|
| T2+T3 | (en estos commits) | test:hooks **175/175** · biome 0 (9 archivos) · tsc clean · gate CLI exit 0 + smoke negativo · audit total exit 0 (4 ignored, medida por redirect) · audit prod exit 0 · frozen OK · LoC gate 384 (<400) · type-check 5/5 · web build OK · web vitest **2331/2331** |
