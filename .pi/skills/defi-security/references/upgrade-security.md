# Upgrade Security — UUPS Proxy Deep Dive

Reference for `defi-security` skill. Detailed proxy pitfalls, real incidents, and patterns.

## Caso Real: Wormhole Bridge (Febrero 2022)

**Perdida**: $326M (uno de los hacks mas grandes de la historia).

**Causa raiz**: La implementation del proxy no tenia `_disableInitializers()`. Un atacante llamo `initialize()` directamente en la implementation (no el proxy), se hizo owner, y upgrado el contrato a uno que le permitio mintear tokens.

**Leccion**: SIEMPRE `_disableInitializers()` en el constructor de la implementation.

```solidity
/// @custom:oz-upgrades-unsafe-allow constructor
constructor(address vrfCoordinator) VRFConsumer(vrfCoordinator) {
    _disableInitializers();
}
```

## Las 6 Vulnerabilidades UUPS — Detalle

### 1. Uninitialized Implementation

```solidity
// VULNERABLE: sin _disableInitializers
contract VaultV1 is UUPSUpgradeable {
    function initialize(address owner) external initializer {
        // ...
    }
    // Atacante puede llamar VaultV1(implementation).initialize(attacker)
    // y luego upgradar la implementation
}

// SECURE: constructor bloquea initialize en implementation
contract VaultV1 is UUPSUpgradeable {
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }
    function initialize(address owner) external initializer {
        // Solo ejecutable via proxy
    }
}
```

### 2. Storage Layout Collision (EIP-1967 + EIP-7201)

EIP-1967 define slots especificos para el proxy:
- `0x360894...` — implementation address
- `0xb53127...` — admin address

EIP-7201 (namespaced storage) para evitar colisiones en herencia compleja:

```solidity
// EIP-7201 pattern para storage namespace
library VaultStorage {
    /// @custom:storage-location erc7201:cryptoduels.storage.vault
    struct Layout {
        mapping(address => uint256) balances;
        mapping(uint256 => Duel) duels;
        mapping(address => bool) inDuel;
        uint256 nextDuelId;
    }

    // keccak256(abi.encode(uint256(keccak256("cryptoduels.storage.vault")) - 1)) & ~bytes32(uint256(0xff))
    bytes32 private constant STORAGE_SLOT =
        0x...; // computed hash

    function layout() internal pure returns (Layout storage l) {
        bytes32 slot = STORAGE_SLOT;
        assembly {
            l.slot := slot
        }
    }
}
```

**CryptoDuels**: Usa layout plano con `__gap` (mas simple, suficiente para nuestro caso). EIP-7201 es overkill para un contrato con herencia limitada.

### Reglas de Layout (append-only)

```
V1 Storage Layout:
slot 0: balances     (mapping)
slot 1: duels        (mapping)
slot 2: inDuel       (mapping)
slot 3: nextDuelId   (uint256)
slot 4-53: __gap     (uint256[50])

V2 Storage Layout (CORRECTO — append after gap):
slot 0: balances     (mapping)    — sin cambio
slot 1: duels        (mapping)    — sin cambio
slot 2: inDuel       (mapping)    — sin cambio
slot 3: nextDuelId   (uint256)    — sin cambio
slot 4: newFeature   (uint256)    — NUEVO (usa un slot del gap)
slot 5-53: __gap     (uint256[49]) — reducido en 1

V2 INCORRECTO — storage corruption:
slot 0: balances     (mapping)
slot 1: newFeature   (uint256)    — COLISION con duels!
slot 2: duels        (mapping)    — desplazado, datos corruptos
```

### 3. Missing _authorizeUpgrade Guards

```solidity
// PELIGROSO: sin restriccion
function _authorizeUpgrade(address) internal override {}
// Cualquier EOA puede llamar upgradeTo()

// SEGURO: solo multisig admin
function _authorizeUpgrade(address newImplementation)
    internal
    override
    onlyRole(DEFAULT_ADMIN_ROLE)
{
    // Opcionalmente, verificar que newImplementation es valido
    // Ej: verificar que tiene UUPSUpgradeable interface
}
```

### 4. Upgrade Bricking

Si la nueva implementation NO hereda `UUPSUpgradeable`, se pierde `upgradeTo()` y el proxy queda permanentemente en esa version.

**Test automatizado** (debe estar en CI):

```typescript
import { ethers, upgrades } from "hardhat";

describe("Upgrade Safety", () => {
    it("should be upgradeable from V1 to V2", async () => {
        const V1 = await ethers.getContractFactory("CryptoDuelsVaultV1");
        const V2 = await ethers.getContractFactory("CryptoDuelsVaultV2");

        // Deploy V1 como proxy
        const proxy = await upgrades.deployProxy(V1, [/* init args */], {
            kind: "uups",
        });

        // Upgrade a V2 — falla si V2 no es UUPS compatible
        await upgrades.upgradeProxy(proxy.address, V2);

        // Verificar que upgrade funciono
        expect(await proxy.version()).to.equal(2);
    });

    it("should preserve storage across upgrade", async () => {
        // Deploy V1, deposit some funds
        // Upgrade to V2
        // Verify balances are intact
    });
});
```

**Nota**: Este test usa `@openzeppelin/hardhat-upgrades` que NO funciona en Ronin deploy. Usarlo SOLO para tests locales. Deploy real via `hardhat-deploy`.

### 5. Timelock para Upgrades (Mainnet)

En produccion, agregar un timelock entre propuesta y ejecucion de upgrade:

```
1. Admin propone upgrade → TimelockController.schedule()
2. Espera minDelay (e.g., 48 horas)
3. Comunidad puede revisar nueva implementation
4. Despues del delay → TimelockController.execute() → proxy.upgradeTo()
```

**CryptoDuels roadmap**: Implementar timelock para mainnet. Testnet sin timelock para agilidad.

### 6. Admin Key Compromise — Defense in Depth

Capas de proteccion para la wallet admin:

| Capa | Mecanismo |
|------|-----------|
| 1. Multisig | Gnosis Safe 2-of-3 (minimo) |
| 2. Timelock | 48h delay para upgrades |
| 3. Guardian | Direccion que puede cancelar upgrades pendientes |
| 4. Emergency | `pause()` accesible por admin Y por guardian separado |
| 5. Monitoring | Alertas on-chain para eventos de upgrade |

## Checklist Pre-Upgrade

Antes de ejecutar un upgrade en produccion:

- [ ] Storage layout verificado (append-only, gap reducido correctamente)
- [ ] `_disableInitializers()` en constructor de nueva implementation
- [ ] `_authorizeUpgrade` tiene guard de acceso
- [ ] Nueva implementation hereda `UUPSUpgradeable`
- [ ] Tests de upgrade pasan (deploy V1 → upgrade V2 → verify state)
- [ ] Slither ejecutado en nueva implementation
- [ ] Code review por al menos 2 personas
- [ ] Timelock scheduled (mainnet)
