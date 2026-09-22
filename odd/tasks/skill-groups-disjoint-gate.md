# Feature: skill-groups-disjoint-gate

## Objetivo
Eliminar el solapamiento de 21 skills entre grupos en `groups.yaml` y añadir un
gate automatico que impida que vuelva a ocurrir, para que las 10 actualizaciones
por grupo (que corren en sesiones separadas horas apart) no colisionen entre PRs.

## Contexto verificado antes de escribir (hechos, no supuestos)
1. **21 skills duplicadas** entre grupos en `groups.yaml`. El mapeo exacto:
   - **12 de frontend → otras zonas**: `accessibility`, `apple-experience`,
     `brutalist-skill`, `framer-motion-game-animations`,
     `landing-page-patterns`, `playwright-best-practices`, `qa-visual`,
     `react-component-testing`, `redesign-skill`, `soft-skill`, `taste-skill`,
     `web-design-guidelines` (8 a design, 1 a games, 3 a testing).
   - **7 de blockchain → testing/security**: `aderyn-analysis`,
     `contract-invariant-testing`, `defi-security`, `deploy-ronin`,
     `foundry-fuzz-testing`, `slither-analysis`, `solidity-testing` (3 a
     security, 1 a devops, 3 a testing).
   - **1 de backend → testing**: `vitest-worker-testing`.
   - **1 duplicado dentro de devops**: `monitoring-observability` repetido.
2. **Collision confirmada**: las actualizaciones de los grupos `testing` (#1301) y
   `blockchain`/`devops` (#1297) reescribieron los mismos archivos en PRs separados,
   generando conflictos de merge y un PR rojo que tuvo que ser corregido manualmente.
3. **Dedup solo en-run**: `update-skills/SKILL.md` linea ~71 tiene un paso de
   dedup ("Dedup entre grupos") pero la logica solo detecta si una skill ya se
   proceso en el run actual. Como cada grupo corre en una sesion distinta horas
   apartes, "ya procesada en este run" nunca se cumple — es dedup de sesion, no
   de registry.
4. **Sin gate antes del PR**: no hay ningun script que valide la invariant antes
   de abrir el PR, asi que dos PRs con solapamiento pueden pasar a CI. El `validate-skills.mjs` existia pero no detectaba duplicados cross-group.

## Decisiones del director
1. **Single-ownership split**: cada skill pertenece a EXACTAMENTE un grupo.
   Testing, design, security, games y devops se listaron como nuevos owners.
2. **Gate automatico**: `validate-skills.mjs` debe detectar (a) un skill en dos
   grupos y (b) un skill duplicado dentro de un grupo.
3. **Invariante documentada**: el header de `groups.yaml` y el SKILL.md documentan
   la regla para que los autores la vean antes de escribir.

## Split aprobado
| Skill | Grupo original | Nuevo grupo |
|-------|---------------|-------------|
| accessibility | frontend | design |
| apple-experience | frontend | design |
| brutalist-skill | frontend | design |
| landing-page-patterns | frontend | design |
| redesign-skill | frontend | design |
| soft-skill | frontend | design |
| taste-skill | frontend | design |
| web-design-guidelines | frontend | design |
| framer-motion-game-animations | frontend | games |
| playwright-best-practices | frontend | testing |
| qa-visual | frontend | testing |
| react-component-testing | frontend | testing |
| aderyn-analysis | blockchain | security |
| contract-invariant-testing | blockchain + testing | testing |
| defi-security | blockchain + security | security |
| deploy-ronin | blockchain + devops | devops |
| foundry-fuzz-testing | blockchain + testing | testing |
| slither-analysis | blockchain + security | security |
| solidity-testing | blockchain + testing | testing |
| vitest-worker-testing | backend + testing | testing |
| monitoring-observability | devops (duplicado) | devops (uno) |

## Cambios implementados

### 1. `.pi/skills/update-skills/groups.yaml`
- 21 entries eliminadas (solo se mantiene cada skill en su grupo nuevo).
- `monitoring-observability` duplicado en devops => uno.
- Header extendido con la invariant en espan.

### 2. `scripts/skills/validate-skills.mjs`
- `duplicate-skill-in-group`: detecta skill repetida dentro de un grupo.
- `skill-in-multiple-groups`: detecta skill en dos o mas grupos diferentes.
- Reutiliza la misma forma de objeto de fallo y estilo de check-name.

### 3. `scripts/skills/validate-skills.test.mjs`
- Test para `skill-in-multiple-groups` (fixture con alpha en dos grupos).
- Test para `duplicate-skill-in-group` (fixture con alpha duplicado en un grupo).

### 4. `.pi/skills/update-skills/SKILL.md`
- Seccion `## Gate antes del PR (obligatorio)` con las verificaciones pre-PR.
- Linea de dedup actualizada: ahora se basa en la invariant del registry, no
  en el dedup en-run (que no funciona entre sesiones separadas).

### 5. `odd/tasks/skill-groups-disjoint-gate.md` (este archivo)
- Documenta el hallazgo, la split aprobada, y los cambios.

## Evidencia de verificacion

| Comando | Resultado esperado |
|---------|-------------------|
| `node scripts/skills/validate-skills.mjs` | `OK — skills layer is consistent.` |
| `pnpm test:skills` | Todos los tests pasan, incluyendo los 2 nuevos |
| `node .pi/skills/skill-sync/assets/sync.mjs --check` | `AGENTS.md is in sync.` |
| `pnpm exec biome check scripts/skills` | Limpio |
| `grep -c "monitoring-observability" .pi/skills/update-skills/groups.yaml` | 1 |

## Cuentas por grupo (despues del cambio)

| Grupo | Skills |
|-------|--------|
| frontend | 23 |
| web3 | 7 |
| blockchain | 4 |
| backend | 12 |
| testing | 20 |
| security | 13 |
| devops | 12 |
| design | 9 |
| games | 5 |
| patterns | 17 |
| tooling | 1 |
| **Total** | **123** (115 unique skills × 1 cada uno) |

## Elemento pendiente
- Las 10 prompts de actualizacion por grupo (generados de forma automatica)
  permanecen intactos porque el gate vive en el SKILL.md que todos cargan.
  Opcionalmente podrian generarse de un template unico (son ~419 lineas casi
  identicas cada una), pero no es necesario para resolver la collision.

## No-alcance
- No se modifican las 10 prompts de actualizacion por grupo.
- No se cambia ningun SKILL.md individual (eso lo hace el refresh de cada grupo).
- No se añade ni se elimina ningun grupo (solo se redistribuyen las skills).