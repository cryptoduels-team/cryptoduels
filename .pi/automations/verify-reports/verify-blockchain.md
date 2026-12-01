# Verify-skills — Grupo blockchain (2026-12-01)

Run de `update-skills --deep --group blockchain` (worktree `auto-a-skills-blockchain-run-18-20261201T0300`, PR #1785).
Verificación ejecutada por sub-agente con `verify-skills --no-agents --group blockchain` (metodología: `.pi/skills/verify-skills/SKILL.md`). Read-only: no se editó código ni skills.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| gnosis-safe-multisig | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| solidity-ronin | 16 | 0 | 0 | 0 | 1 | 100% | Completo |
| subgraph-indexing | 14 | 0 | 3 | 0 | 0 | 82% | Completo |
| uups-proxy-patterns | 13 | 0 | 0 | 0 | 0 | 100% | Completo |

## Hallazgos abiertos

- [ ] `solidity-ronin/custom-errors` (error→revisión de regla) — `contracts/contracts/test/MockConsumer.sol:38` — `require(success, "VRF call failed")`. El description de la regla exime vendor y tests foundry, pero este mock hardhat queda fuera de la exención. Para cerrar: ampliar la exención a `contracts/contracts/test/**` (mocks no desplegables) o convertir el mock a custom error. No es violación del código desplegable (9 .sol fuente limpios).
- [ ] `subgraph-indexing/graphql-first-limit` (error, higiene de regla) — `apps/web/src/landing/FAQSection.tsx:105` — el regex `first:` es demasiado laxo: su único match es la clase Tailwind `first:pt-0`, no queries GraphQL. La regla ya se declara pre-impl. Para cerrar: acotar a `first:\s*[0-9]+` en queries o `severity: info` hasta que apps/web consuma el subgraph.

## Traspasado desde el run anterior (2026-11-24)

- [x] `solidity-ronin/custom-errors` (caso setOracleKey) — RESUELTO en el review de skills 2026-11-30: `setOracleKey` revierte con custom error `PkNotOnCurve` (+ test forge `testSetOracleKeyRejectsOffCurvePk`). El caso MockConsumer.sol:38 es OTRO defecto de la misma regla y sigue abierto arriba — no cerrar por este item.
- [x] `solidity-ronin/aderyn-ci` — RESUELTO en el review de skills 2026-11-30: `aderyn.yml` eliminado con su gate local (skill retirada 2026-11-13).
- [x] `solidity-ronin/nonce-mgmt` — descartado como N/A por diseño (fee management vive en worker/operator; la regla lo declara).
- [x] `subgraph-indexing/graphql-first-limit` — descartado en 2026-11-24 como falso positivo (único match era CSS); REAPARECE arriba como hallazgo de higiene de regla con propuesta de cierre.

## Reglas STALE nuevas

0 — ninguna. Fuente: `pnpm check:rules` (`evaluated 958 | stale 0 | unresolved 0 | skipped (non-grep types) 966` — "OK — every retargeted rule matches its target").

## Notas del verificador

- NOT_IMPL justificados (no bloquean): `subgraph-indexing/no-subql-common-5.8.3`, `subql-node-core-version`, `envio-version-baseline` son reglas de adopción condicional — ni `@subql/*` ni `envio` figuran en `subgraph/package.json` (el workspace usa The Graph: `specVersion 1.3.0`, `network: ronin`). `no-subql-common-5.8.3` verifica lockfiles y hoy no hay lockfile que contenga `@subql/common`.
- `solidity-ronin/pragma-pinned`: `pragma ^0.8.0` solo en `vendor/VRF.sol` (vendored verbatim de Chainlink, out of scope por política declarada).
- `uups-proxy-patterns/hardhat-major`: verificada deterministamente — `contracts/package.json:44` `"hardhat": "^3.21.2"` satisface ^3.x.
- Falsos positivos descartados con evidencia: `abi-match` (Deposited/Withdrawn coinciden con CryptoDuelsVault.sol:101-102), `initialize-not-constructor` (0 constructores de inicialización en .sol del repo).
- Gates del run: `validate:skills` exit 0 (131 skills, 1924 reglas), `test:skills` 93/93, biome sobre los 4 directorios del grupo exit 0.
