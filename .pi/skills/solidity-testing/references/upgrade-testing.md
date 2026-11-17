# UUPS upgrade testing — patrón real de este repo

> Verificado: 2026-11-17. `@openzeppelin/hardhat-upgrades`, `ethers` y chai **no están instalados** en
> `contracts/`. El upgrade se prueba con viem (`upgradeToAndCall` + una implementación V2 de prueba) y el
> layout de storage se valida con un script propio en CI, no con `upgrades.validateUpgrade`.

## Reglas que no se negocian

- **UUPS, no TransparentProxy**: `TransparentProxy` + OZ v5 está roto en Ronin (ADR + `AGENTS.md`).
- **`initialize()`, no constructor**; la implementación lleva `_disableInitializers()`. Los upgrades que
  necesitan inicializar estado nuevo usan **`reinitializer(N)`** con versión monótona
  (`reinitializeV2`…`reinitializeV6` en `contracts/contracts/CryptoDuelsVault.sol`), nunca `initialize()`
  otra vez.
- **`_authorizeUpgrade` con `onlyRole(DEFAULT_ADMIN_ROLE)`** y timelock: quien upgragea es el owner
  (Safe multisig en mainnet), nunca el operator.
- **El layout de storage no se rompe**: añadir variables al final, nunca reordenar ni borrar. El gate es
  `pnpm --filter contracts storage:check` (step "Storage layout drift gate" en `contracts-tests.yml`),
  que compara contra `contracts/storage-layouts/`.

## Cómo se prueba (código real)

```typescript
// test/security/upgrade-authorization.test.ts — forma real
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deployFixture } from '../helpers/fixtures.js';

describe('Security: UUPS Upgrade Authorization', () => {
  it('admin upgrades proxy to V2 successfully', async () => {
    const { vault, vrfCoordinator, owner, viem } = await deployFixture();

    const v2Impl = await viem.deployContract('CryptoDuelsVaultV2Mock', [vrfCoordinator.address]);
    await vault.write.upgradeToAndCall([v2Impl.address, '0x'], { account: owner.account });

    const v2 = await viem.getContractAt('CryptoDuelsVaultV2Mock', vault.address);
    assert.equal(await v2.read.versionV2(), 2n);
  });

  it('operator cannot upgrade', async () => {
    const { vault, vrfCoordinator, operator, viem } = await deployFixture();
    const v2Impl = await viem.deployContract('CryptoDuelsVaultV2Mock', [vrfCoordinator.address]);

    await assert.rejects(
      vault.write.upgradeToAndCall([v2Impl.address, '0x'], { account: operator.account }),
      (err: unknown) => {
        assert.ok((err as Error).message.includes('AccessControlUnauthorizedAccount'));
        return true;
      },
    );
  });
});
```

La implementación de prueba vive en `contracts/contracts/test/CryptoDuelsVaultV2Mock.sol` y solo añade
una función de lectura (`versionV2()`), que es exactamente lo que hace detectable un upgrade: si el
proxy no cambió de implementación, la lectura revierte.

## Qué cubre la suite (no duplicar)

| Caso | Archivo / comando |
|---|---|
| Autorización: admin sí, operator/outsider no | `test/security/upgrade-authorization.test.ts` |
| Timelock del upgrade | `test/security/upgrade-timelock.test.ts` |
| Upgrade que cambia el coordinador VRF conserva balances y escrows | `test/VaultUpgradeVrfCoordinator.test.ts` |
| `initialize()` única vez; `_disableInitializers()` en la impl | `test/security/initialize-guards.test.ts`, `test/safe-initialization.test.ts` |
| `UPGRADE_INTERFACE_VERSION` / `ProxiableUUID` | `foundry/proxy/ProxiableUUID.t.sol` |
| Layout de storage | `pnpm --filter contracts storage:check` |

## Storage layout: por qué script propio y no el plugin OZ

El script (`contracts/scripts/storage-layout/cli.ts`) compara el layout compilado
(`outputSelection` incluye `storageLayout` en `hardhat.config.ts`) contra el snapshot commiteado por
contrato. Ventajas sobre `validateUpgrade`: no arrastra ethers ni un plugin que no funciona en Ronin, y el
mismo gate corre en local y en CI con el mismo comando.

Flujo al añadir storage:

```bash
pnpm --filter contracts storage:update   # regenera el snapshot tras un cambio deliberado
pnpm --filter contracts storage:check    # lo que corre CI: falla si hay drift
```

Un `storage:update` sin justificación en el PR es un cambio de layout: revisa antes de commitear.

## Upgrade en Ronin (fuera de tests)

El upgrade real es una tx `upgradeToAndCall(nuevaImpl, initData)` firmada por el owner del proxy. Se
prepara con `hardhat-deploy` (`deploy/`), se firma en el Safe (`gnosis-safe-multisig`) y se verifica en
Sourcify. `@openzeppelin/hardhat-upgrades` **no** aplica en Ronin. Detalle de los contratos y del gas:
`uups-proxy-patterns` y `deploy-ronin`.

## Anti-patterns

| Anti-pattern | Correcto |
|---|---|
| `upgrades.deployProxy(...)` / `upgrades.upgradeProxy(...)` | `viem.deployContract` + `vault.write.upgradeToAndCall` |
| `ethers.getContractFactory` en tests HH3 | `viem.deployContract(nombre, args)` |
| `approve(vault, MaxUint256)` en el fixture | `approve` **exacta** por el importe (`parseUnits(x, 6)`) |
| Reordenar campos del struct `Duel` para "limpiar" | añadir al final; el struct es storage del proxy |
| `.to.be.reverted` / `.to.emit` | `assert.rejects` + `waitForTransactionReceipt` |
