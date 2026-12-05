# Feature: REA Platform Study — aprender de plataformas existentes

**Creado:** 2026-11-26 · **Estado:** T1-T7 completadas 2026-11-26 (hallazgos en `rea-research/studies/`, gitignored — carpeta consolidada 2026-12-03)
**Objetivo:** aplicar REA (ingeniería inversa) y lectura de proyectos open source
referentes para resolver los tres cuellos de botella actuales de CryptoDuels:
**matchmaking, VRF/aleatoriedad y pagos por duelo (escrow/settlement)**.
**Naturaleza:** feature de investigación. Sin cambios de código de producto.
Los hallazgos se guardan como conocimiento local (gitignored) + Engram.

## Artefactos

- Hallazgos: **`rea-research/studies/`** (gitignored, estructura screaming
  architecture — consolidada 2026-12-03 desde la antigua `odd/rea-intelligence/`;
  índice, roadmap y mapa de plataformas en `rea-research/README.md` y
  `rea-research/roadmap.md`)
  - `matchmaking/` — colas, emparejamiento, gracia por desconexión
  - `vrf-randomness/` — VRF, commit-reveal, beacons, provably fair
  - `duel-payments/` — escrow, settlement off/on-chain, liquidez de premios
  - `duel-lifecycle/` — ciclos de vida de duelo/draw e incentivos de trigger
  - `README.md` — índice y síntesis final
- Nota: `odd/` está versionado; el conocimiento REA vive todo en `rea-research/`
  (raíz, gitignored). La evidencia persistente vive en Engram (topic_key
  `rea-platform-study`).

## Tareas

### T1 — Scaffold de hallazgos (hecho al crear este doc)
- [x] Crear `odd/rea-intelligence/` con subcarpetas por dominio + README índice.
- [x] Añadir exclusión a `.gitignore`.
- Sin commit: el feature es solo-lectura sobre el producto y sus artefactos son locales.

### T2 — PoolTogether V5: lifecycle + incentivos de trigger
- Fuente: https://dev.pooltogether.com/protocol/design/ (open source, audited).
- Extraer: ciclo Open→Closed→Awarded→Finalized; subastas para incentivar a
  terceros a ejecutar funciones de mantenimiento (análogo: quién empuja el
  callback VRF de resolución de duelo).
- Entregar: `duel-lifecycle/pooltogether-v5.md` con patrón aplicable a duelos.
- [x] Hecho

### T3 — quip.gg: ejecución off-chain, settlement on-chain
- Fuente: https://quip.gg/whitepaper
- Extraer: commitment on-chain que ata el log de input off-chain al resultado
  (match id, fingerprint del árbitro); qué va off-chain y qué va on-chain.
- Entregar: `duel-payments/quipgg-settlement.md` + comparación con nuestro flujo
  de depósito/duelo actual.
- [x] Hecho

### T4 — Nakama matchmaker: benchmark del diseño Redis propio
- Fuente: https://heroiclabs.com/docs/nakama/concepts/multiplayer/matchmaker/
- Extraer: modelo de cola, criterios de emparejamiento, gracia por desconexión,
  reconexión; contrastar con `matchmaking-engine` (colas por tier en Redis).
- Entregar: `matchmaking/nakama-benchmark.md` con deltas y posibles mejoras.
- [x] Hecho

### T5 — REA sobre contratos wager activos (EVM bytecode)
- Usar REA (MCP mcp__rea) en modo managed code/EVM: decompilar proxy +
  implementation de 1-2 plataformas de duelos/apuestas 1v1 activas
  (buscar targets en Ronin/BSC/Polygon), extraer ABI y storage layout.
- Extraer: patrón de escrow de stake, resolución, fee, y mecanismo de refund.
- Entregar: `duel-payments/rea-wager-contract-<name>.md` (hallazgos + ABI).
- [x] Hecho

### T6 — Azuro: liquidez de premios y payouts programáticos
- Fuente: docs de Azuro + https://chain.link/article/prediction-markets-market-makers
- Extraer: pool único de liquidez, condiciones, payouts sin operador como
  contraparte; aplicabilidad a la contabilidad de premios de CryptoDuels.
- Entregar: `duel-payments/azuro-prize-liquidity.md`.
- [x] Hecho

### T7 — Síntesis y recomendaciones
- Consolidar en `odd/rea-intelligence/README.md`: patrones adoptables por
  riesgo, descartados y por qué; candidatos a ADR (`write-adr`) y a cambios en
  las skills existentes (matchmaking-engine, saga-orchestration).
- Guardar síntesis en Engram (topic_key `rea-platform-study`).
- [x] Hecho

## Criterios de aceptación
- Cada hallazgo cita fuente oficial y distingue "patrón" de "implementación".
- T5 usa REA realmente (no lectura web) y documenta el proceso de RE.
- La síntesis contrasta siempre contra el código actual de CryptoDuels y
  termina en acciones concretas (ADR o cambio de skill), nunca en vaguedades.

## Fuera de alcance
- Adoptar/instalar cualquier plataforma externa.
- Cambios de código de producto (contratos, worker, web).
- Deploy o infraestructura nueva.
