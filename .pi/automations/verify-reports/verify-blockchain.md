# Verify-skills — Grupo blockchain (2026-11-05)

Verificación read-only de las 4 skills del grupo `blockchain` contra el código real del repo,
ejecutada inline (`--no-agents`) tras el refresh profundo de la PR #1618.

Método: por cada regla de `references/rules.yaml` se resolvieron sus `target` globs sobre el árbol
real y se aplicó el `expect` como regex multilínea. Los `anti-pattern` se invierten (match = violación).
Herramientas: `fast-glob` + `yaml` sobre `node_modules` del propio repo; `tgrep`/`rg` para la
inspección manual de los hallazgos.

## Resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| `gnosis-safe-multisig` | 12 | 0 | 0 | 0 | 0 | 100% | OK |
| `subgraph-indexing` | 14 | 0 | 0 | 0 | 0 | 100% | OK |
| `solidity-ronin` | 15 | 1 | 1 | 0 | 0 | 88% | 1 violación (falso positivo) + 1 NImpl conocido |
| `uups-proxy-patterns` | 12 | 0 | 0 | 0 | 0 | 100% | OK |
| **Total** | **53** | **1** | **1** | **0** | **0** | **96%** | **OK con 2 falsos positivos de regla** |

Exit code equivalente: `0` — la única violación es un falso positivo por alcance de regla, no un
defecto de código.

## VIOLATION

- [ ] `solidity-ronin/custom-errors` — `contracts/foundry/invariant/Handler.t.sol:179`
      `require(ok, "reentryAttack: fulfill failed");`
      **Falso positivo.** El `target` de la regla es `contracts/**/*.sol`, que incluye los contratos
      de test de Foundry. La regla prohíbe `require` con string en contratos de producción; este
      `require` vive en un handler de test de invariantes, donde el string es el mensaje de fallo
      del propio test. Acción sugerida (fuera de alcance de verify-skills, que es read-only):
      acotar el `target` de la regla a `contracts/contracts/**/*.sol` para que excluya `test/` y
      `foundry/`.

## NOT_IMPLEMENTED

- [ ] `solidity-ronin/nonce-mgmt` (severity `warn`) — sin match de `getFeeData` en 35 archivos.
      **Esperado por diseño.** La propia regla lo documenta en su `note`: los contratos no pueden
      llamar `getFeeData`; la gestión de gas vive en el worker y en los scripts. El `target` de la
      regla debería ser `contracts/scripts/**/*.ts`, no `contracts/**/*.sol`. No es deuda del código.

## Descartados tras inspección manual

Los siguientes salieron como NImpl en una primera pasada y se descartaron como artefactos del
verificador, no del repo:

- `gnosis-safe-multisig/initialize-with-safe` y `gnosis-safe-multisig/owner-operator-separation`:
  sus `target` separan alternativas con `|`, no con `,`. Al resolver ambos separadores los dos
  archivos existen y ambas reglas pasan (`contracts/contracts/CryptoDuelsVaultSkill.sol`,
  `packages/shared/src/constants/safe.ts`).
- `subgraph-indexing/*` (9 reglas): el directorio `subgraph/` **sí existe** en la raíz
  (`subgraph.yaml`, `schema.graphql`, `src/`, `abis/`); la primera pasada falló por el mismo motivo
  de separador. Las 14 reglas del grupo pasan contra el subgraph real.

## Drift corregido en esta misma PR

No es un hallazgo de verify-skills sino del refresh, y se deja constancia porque cambia el contenido
verificado:

- [x] `solidity-ronin` y `uups-proxy-patterns` afirmaban `pragma solidity 0.8.28`,
  `evmVersion: "amsterdam"` y «CryptoDuels NO usa `--via-ir`». El estado real del repo es
  `solidity.version: '0.8.38'`, `evmVersion: 'prague'` y `viaIR: true`
  (`contracts/hardhat.config.ts`), decisión documentada en
  `docs/adr/0028-solc-0.8.38-and-prague-evm.md`. Ambas skills quedaron alineadas con el ADR,
  incluida la regla `solidity-ronin/solidity-version` (`expect: "0.8.38"`) y
  `solidity-ronin/evm-version-pinned` (`expect: "prague"`).

## Fuera de alcance

`pnpm run validate:skills` (capa de skills: frontmatter, rules.yaml e índice de grupos) pasó con
`OK — skills layer is consistent.` antes de abrir la PR. La verificación de tipos de `contracts/`
(`pnpm --filter @cryptoduels/contracts type-check`) también pasa tras `compile`.

## Notas del run

- `Context7` sin cuota esta ejecución: todo el research de la Fase 2 salió de búsqueda web contra
  fuentes primarias (GitHub releases, CHANGELOG, docs oficiales).
- Los sub-agentes `gentle-ai-worker` y `gentle-ai-verify` fueron rechazados por el runtime (no hay
  feature document ODD ni `Risk: item N` declarado), así que las Fases 3 y 6 se ejecutaron inline.
  Queda registrado como desviación del diseño de 3 capas de la automatización.
