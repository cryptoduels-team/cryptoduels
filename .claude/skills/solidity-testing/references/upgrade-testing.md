# UUPS Upgrade Testing Patterns

## Contexto Ronin

`@openzeppelin/hardhat-upgrades` funciona para **tests locales** en Hardhat Network pero **NO para deploy en Ronin** (ProxyAdmin no whitelisted). Deploy real → `hardhat-deploy` con deploy manual de proxy.

Este archivo cubre el testing de upgrades usando `@openzeppelin/hardhat-upgrades` en tests locales.

## Setup

```bash
npm install --save-dev @openzeppelin/hardhat-upgrades
```

```typescript
// hardhat.config.ts
import "@openzeppelin/hardhat-upgrades";
```

## API Principal

| Función | Propósito |
|---------|-----------|
| `upgrades.deployProxy(Factory, args, opts)` | Deploy proxy + implementation |
| `upgrades.upgradeProxy(proxyAddr, NewFactory)` | Upgrade implementation |
| `upgrades.validateUpgrade(proxyAddr, NewFactory, opts)` | Validar compatibilidad sin deploy |
| `upgrades.validateImplementation(Factory, opts)` | Validar que impl es upgrade-safe |

**Opciones comunes**:
```typescript
{
  kind: "uups",                    // SIEMPRE para CryptoDuels
  initializer: "initialize",      // nombre del initializer (default)
  unsafeAllow: ["constructor"],    // solo si _disableInitializers() en constructor
}
```

## Patrón Completo de Test

### Archivo: `test/CryptoDuelsVault.upgrade.test.ts`

```typescript
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";
import { expect } from "chai";
import { ethers, upgrades } from "hardhat";

describe("CryptoDuelsVault Upgrades", function () {
  async function deployV1Fixture() {
    const [owner, operator, player1, feeRON, feeTreasury, feeOps] =
      await ethers.getSigners();

    const MockERC20 = await ethers.getContractFactory("MockERC20");
    const usdc = await MockERC20.deploy("USDC", "USDC", 6);

    const MockVRF = await ethers.getContractFactory("MockVRFCoordinator");
    const vrfCoordinator = await MockVRF.deploy();

    const GameResolver = await ethers.getContractFactory("GameResolver");
    const resolver = await GameResolver.deploy();

    const V1 = await ethers.getContractFactory("CryptoDuelsVault");
    const proxy = await upgrades.deployProxy(V1, [
      owner.address,
      operator.address,
      feeRON.address,
      feeTreasury.address,
      feeOps.address,
      resolver.target,
      usdc.target,
    ], { kind: "uups" });

    // Mint and deposit to have state
    await usdc.mint(player1.address, ethers.parseUnits("1000", 6));
    await usdc.connect(player1).approve(proxy.target, ethers.MaxUint256);
    await proxy.connect(player1).deposit(ethers.parseUnits("100", 6));

    return { proxy, usdc, owner, operator, player1, feeRON, feeTreasury, feeOps };
  }

  describe("V1 → V2 Upgrade", function () {
    it("preserves all storage after upgrade", async function () {
      const { proxy, player1 } = await loadFixture(deployV1Fixture);

      // Capture state before upgrade
      const balanceBefore = await proxy.balances(player1.address);
      const ownerBefore = await proxy.owner();

      // Upgrade
      const V2 = await ethers.getContractFactory("CryptoDuelsVaultV2");
      const upgraded = await upgrades.upgradeProxy(proxy.target, V2);

      // Verify storage preservation
      expect(await upgraded.balances(player1.address)).to.equal(balanceBefore);
      expect(await upgraded.owner()).to.equal(ownerBefore);
      // Proxy address unchanged
      expect(upgraded.target).to.equal(proxy.target);
    });

    it("new functionality is accessible", async function () {
      const { proxy } = await loadFixture(deployV1Fixture);

      const V2 = await ethers.getContractFactory("CryptoDuelsVaultV2");
      const upgraded = await upgrades.upgradeProxy(proxy.target, V2);

      // V2 introduces a new function
      expect(await upgraded.version()).to.equal(2);
    });

    it("rejects upgrade from non-admin", async function () {
      const { proxy, operator } = await loadFixture(deployV1Fixture);

      // operator is NOT admin
      const V2 = await ethers.getContractFactory("CryptoDuelsVaultV2", operator);

      await expect(
        upgrades.upgradeProxy(proxy.target, V2)
      ).to.be.revertedWithCustomError(proxy, "AccessControlUnauthorizedAccount");
    });
  });

  describe("Storage Layout Validation", function () {
    it("detects incompatible storage layout changes", async function () {
      const { proxy } = await loadFixture(deployV1Fixture);

      // V2Bad reorders storage variables → incompatible
      const V2Bad = await ethers.getContractFactory("CryptoDuelsVaultV2Bad");

      await expect(
        upgrades.validateUpgrade(proxy.target, V2Bad, { kind: "uups" })
      ).to.be.rejected;
    });

    it("accepts compatible storage layout additions", async function () {
      const { proxy } = await loadFixture(deployV1Fixture);

      const V2 = await ethers.getContractFactory("CryptoDuelsVaultV2");

      // Should not throw — V2 only appends new storage
      await upgrades.validateUpgrade(proxy.target, V2, { kind: "uups" });
    });
  });

  describe("Initializer Protection", function () {
    it("cannot re-initialize after upgrade", async function () {
      const { proxy, owner, operator, feeRON, feeTreasury, feeOps } =
        await loadFixture(deployV1Fixture);

      const V2 = await ethers.getContractFactory("CryptoDuelsVaultV2");
      const upgraded = await upgrades.upgradeProxy(proxy.target, V2);

      // Attempt to re-initialize
      await expect(
        upgraded.initialize(
          owner.address, operator.address,
          feeRON.address, feeTreasury.address, feeOps.address,
          ethers.ZeroAddress, ethers.ZeroAddress
        )
      ).to.be.revertedWithCustomError(upgraded, "InvalidInitialization");
    });

    it("implementation contract has initializers disabled", async function () {
      // Direct deploy (not proxy) should have initializers disabled
      const V1 = await ethers.getContractFactory("CryptoDuelsVault");
      const impl = await V1.deploy();

      await expect(
        impl.initialize(
          ethers.ZeroAddress, ethers.ZeroAddress,
          ethers.ZeroAddress, ethers.ZeroAddress, ethers.ZeroAddress,
          ethers.ZeroAddress, ethers.ZeroAddress
        )
      ).to.be.revertedWithCustomError(impl, "InvalidInitialization");
    });
  });
});
```

## Storage Layout Rules

### Correcto: Agregar variables al final

```solidity
// V1
contract CryptoDuelsVault {
    mapping(address => uint256) public balances;
    mapping(uint256 => Duel) public duels;
    uint256 public duelCounter;
    // gap para futuras variables
    uint256[50] private __gap;
}

// V2 — OK: usa slots del gap
contract CryptoDuelsVaultV2 {
    mapping(address => uint256) public balances;
    mapping(uint256 => Duel) public duels;
    uint256 public duelCounter;
    uint256 public newVariable;    // usa slot del gap
    uint256[49] private __gap;     // gap reducido en 1
}
```

### Incorrecto: Insertar variables

```solidity
// V2Bad — ROMPE storage layout
contract CryptoDuelsVaultV2Bad {
    uint256 public newVariable;    // ← insertado ANTES de balances
    mapping(address => uint256) public balances; // ← desplazado
    // ... todo corrupto
}
```

## EIP-7201: Namespaced Storage

Para upgrades más seguros, OZ v5 soporta namespaced storage:

```solidity
/// @custom:storage-location erc7201:cryptoduels.storage.Vault
struct VaultStorage {
    mapping(address => uint256) balances;
    mapping(uint256 => Duel) duels;
    uint256 duelCounter;
}
```

Cada struct tiene su propio slot calculado por hash, eliminando riesgo de colisión entre herencia.

## Checklist de Test de Upgrade

1. **Storage preservation**: Todos los valores persisten post-upgrade
2. **Nueva funcionalidad**: Nuevas funciones accesibles
3. **Authorization**: Solo admin puede upgrade (`_authorizeUpgrade`)
4. **Re-initialization**: `initialize()` reverts post-upgrade
5. **`_disableInitializers`**: Implementation directa no es inicializable
6. **Layout validation**: OZ plugin valida compatibilidad
7. **Gap management**: `__gap` reducido correctamente
8. **Events**: Upgrade emite eventos esperados
9. **Invariant**: `checkInvariant()` pasa antes y después del upgrade
