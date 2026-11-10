# verify-games-remediation — cerrar los hallazgos de verify-skills del grupo games

Remediación de los 2 hallazgos de violación y 2 de no-implementación del reporte
`.pi/automations/verify-reports/verify-games.md` (run 2026-11-10), más el bump de
Effect-TS a estable y el plan de migración a Wagmi v3.

## Specs

- **S1**: "implementa las violaciones y los 2 not_impl."
- **S2**: "1. Effect-TS: repo fija 4.0.0-rc.115; existe stable 4.0.0/4.1.3. No breaking,
  pero el bump de pin es decisión de dependencias, no de skill."
- **S3**: "2. Wagmi v3 (3.7.11) disponible: elimina ./experimental, añade ./internal,
  type: module, TS ≥ 5.7.3. Planificar aparte."
- **S4**: "Aplica mejores prácticas y estándares de 2026."
- **S5**: "Al terminar, PR de todo y merge directo"

## Verificación de los 4 hallazgos contra el código y los ADR (hecha antes de escribir)

| Hallazgo | Veredicto | Evidencia |
|---|---|---|
| `add-game/evm-version-explicit` | Regla defectuosa | `contracts/hardhat.config.ts:34` fija `evmVersion: 'prague'` y ADR-0028 lo decide. El doc manda: la regla debe exigir prague explícito, no prohibirlo |
| `add-game/phosphor-ssr-import` | Regla defectuosa | `ChessControls.tsx:1` y `PongForfeitButton.tsx:1` son `'use client'`; el entry `/dist/ssr` es para Server Components. En `apps/web/src/games/` solo hay además un `import type`. Cambiar el código sería incorrecto |
| `add-game/motion-version` | Regla defectuosa (target) | `motion` vive en `apps/web/package.json:60` (`^14.8.0`), no en el `package.json` raíz |
| `chess-anti-cheat/replay-hash` | Falso negativo del verificador | `apps/worker/src/chess/resolver.ts:220-223` ya calcula `computeReplayHash` con `keccak256`. La regla usa `expect: "hash"` en minúsculas y el código dice `computeReplayHash`: no hay match literal |

Conclusión: las dos "violaciones" son defectos de regla, no del código de producto. El
arreglo correcto es endurecer/precisar las reglas, no degradar el código.

## Tasks

| ID | Spec | Ruta | Commit |
|---|---|---|---|
| T1 | S1 | Precisar `add-game/evm-version-explicit`: exigir `evmVersion: 'prague'` explícito (ADR-0028) | C1 |
| T2 | S1 | Reemplazar `add-game-phosphor-ssr-import` por `add-game-phosphor-only` (anti-pattern de otras librerías de iconos); mover la guía SSR a la prosa del SKILL.md | C1 |
| T3 | S1 | Corregir el target de `add-game/motion-version` a `apps/web/package.json` con `expect: motion.*14` | C1 |
| T4 | S1 | Precisar `chess-anti-cheat/replay-hash`: `expect` insensible a mayúsculas / `computeReplayHash\|keccak256` | C1 |
| T5 | S2 | `effect` 4.0.0-rc.115 → 4.1.3 en `apps/worker/package.json`; type-check + tests del worker; ADR-0009 ya fija la revisión "cuando 4.0 estable salga" | C2 |
| T6 | S3 | ADR de migración wagmi v2 → v3 (plan con coste, riesgos y orden); sin tocar código | C3 |
| T7 | S4, S5 | Actualizar el reporte `verify-games.md` con el estado resuelto + PR + merge | C4 |

## Fuera de alcance, dicho explícitamente

- **Migración de código a Wagmi v3**: 44 archivos y ~380 usos de hooks; v3 renombra
  `useAccount`→`useConnection`, cambia los mutateFn y convierte los connectors en
  peer deps (afecta a la integración Ronin/Tanto). S3 pide planificarlo aparte.
- **Cambios en `contracts/`**: el `replayHash` ya existe on-chain (ADR-0024) y el worker
  ya lo calcula. No hay nada que añadir.

## Log

- **L1** (verbatim): "Run the enforce-skills (v5.1.0) skill loader for the task:
  implementa las violaciones y los 2 not_impl. Procede también con 1. Effect-TS: repo
  fija 4.0.0-rc.115; existe stable 4.0.0/4.1.3. No breaking, pero el bump de pin es
  decisión de dependencias, no de skill. 2. Wagmi v3 (3.7.11) disponible: elimina
  ./experimental, añade ./internal, type: module, TS ≥ 5.7.3. Planificar aparte.. Aplica
  mejores prácticas y estándares de 2026. Al terminar, PR de todo y merge directo"
- **L2**: PR #1650 (refresh de skills del grupo games) fusionado antes de empezar, para
  partir de `main` sin conflicto con `rules.yaml`. Rama nueva
  `feat/verify-games-remediation`.
- **L3**: reconocimiento que reencuadra la tarea: los dos hallazgos de "violación" son
  defectos de regla, no del código. Evidencia en la tabla de arriba.
