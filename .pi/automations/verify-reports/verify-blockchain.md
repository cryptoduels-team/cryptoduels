# Verify-skills — Grupo blockchain (2026-11-24)

Run de `update-skills --deep --group blockchain` (worktree `auto-a-skills-blockchain-run-17-20261124T0300`).
Verificación ejecutada por sub-agente con `verify-skills --no-agents --group blockchain` (metodología: `.pi/skills/verify-skills/SKILL.md`). Read-only: no se editó código ni skills.

## Resultado por skill (4 skills, 55 reglas)

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| gnosis-safe-multisig (12) | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| solidity-ronin (17) | 14 | 2 | 1 | 0 | 0 | 82% | **Violation (preexistente)** |
| subgraph-indexing (14) | 13 | 0 | 1 | 0 | 0 | 93% | Completo |
| uups-proxy-patterns (12) | 12 | 0 | 0 | 0 | 0 | 100% | Completo |

## VIOLATION

- [x] Violación 1 — `solidity-ronin/custom-errors` — RESUELTA en el review de skills 2026-11-30: `setOracleKey` ahora reverts con el custom error `PkNotOnCurve` (+ test forge `testSetOracleKeyRejectsOffCurvePk`; storage:check y abi-parity en verde — un custom error no toca storage ni ABI de funciones).
- [x] Descartado como falso positivo: `contracts/contracts/vendor/VRF.sol` (20+ matches) es vendored verbatim de chainlink v2.0.0, header "Do not edit"; matches en `foundry/*.t.sol` y `contracts/test/*` son tests, fuera del alcance de la regla.
- [x] Violación 2 — `solidity-ronin/aderyn-ci` — RESUELTA en el review de skills 2026-11-30: `aderyn.yml` eliminado (con el script `security:aderyn` y el gate local del pre-commit).

## NOT_IMPL (descartados como falsos positivos tras verificar contra código real)

- [x] `solidity-ronin/nonce-mgmt` (`getFeeData`, `contracts/**/*.sol`): la regla se declara "N/A for contracts — fee management lives in the worker/operator by design". No aplica.
- [x] `subgraph-indexing/graphql-first-limit` (`first:`, `apps/web/**`): único match es una clase CSS (`apps/web/src/landing/FAQSection.tsx:105`); `apps/web/package.json` sin cliente GraphQL (pre-consumo del subgraph, como declara la note). No aplica.

## Falsos positivos verificados y descartados

- `pragma solidity ^0.8.0` solo en `vendor/VRF.sol:11` (vendored do-not-edit) → pragma-pinned OK.
- Constructor único de producción (`CryptoDuelsVault.sol:32`) solo llama `_disableInitializers()` → patrón UUPS estándar (0 matches de inicialización real).

## Gates del run (Fase 5/6)

- [x] `pnpm validate:skills` — OK (skills layer consistent) tras corrección de frontmatter `description` >1024 chars en subgraph-indexing.
- [x] `pnpm test:skills` — pass 93 / fail 0.
- [x] `pnpm lint` — biome clean.

## Notas para la próxima pasada

- Añadir exclusión formal de `contracts/vendor/` y directorios de test a los targets de reglas afectadas en `rules.yaml`, si el vendored crece (clasificación actual por header de archivo, no exclude list).
- El bug de Solidity 0.8.39 (corrupción de storage en structs recursivos) no alcanza a los structs actuales de `contracts/` (planos); el bump de pin 0.8.38 → 0.8.39 es decisión de ADR, no de este refresh.
