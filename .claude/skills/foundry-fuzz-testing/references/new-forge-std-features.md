# forge-std v1.11–v1.16 Features + Table Testing

> Extraído de SKILL.md (overflow > 500 líneas). Verificado: 2026-05-29.
> Fuentes: GitHub forge-std releases (WebFetch directo), Context7 /foundry-rs/book.

## Table Testing (Foundry v1.3.0+)

Table testing ejecuta un test función contra un **dataset determinístico** definido como fixtures.
Es el complemento a fuzz testing: donde fuzz busca valores inesperados con inputs aleatorios,
table testing garantiza que valores concretos (edge cases conocidos) se ejecutan SIEMPRE.

Reglas:
- Función prefijada con `table` (en lugar de `test` o `testFuzz`)
- Parámetro nombrado igual que el suffix del fixture (`fixtureAmount` → param `amount`)
- Fixtures son arrays o funciones que devuelven arrays — mismo mecanismo que fuzz fixtures
- Datasets múltiples se emparejan por posición (índice 0 de fixture A + índice 0 de fixture B)

```solidity
// Single dataset — struct fixture
struct FeeCase {
    uint256 entryAmount;
    uint256 feeBps;
    uint256 expectedFee;
}

function fixtureFeeCase() public pure returns (FeeCase[] memory) {
    FeeCase[] memory cases = new FeeCase[](4);
    cases[0] = FeeCase(10e6,  250,  50_000);   // 10 USDC, 2.5% → 0.05 USDC fee (per player)
    cases[1] = FeeCase(100e6, 250, 500_000);   // 100 USDC, 2.5% → 0.5 USDC fee
    cases[2] = FeeCase(1e6,   100,  10_000);   // 1 USDC, 1% → edge case low tier
    cases[3] = FeeCase(1000e6, 500, 50_000e2); // 1000 USDC, 5% → boundary high tier
    return cases;
}

// Parameter name "feeCase" matches fixture "fixtureFeeCase"
function tableFeeFormula(FeeCase memory feeCase) public pure {
    uint256 fee = (2 * feeCase.entryAmount * feeCase.feeBps) / 10_000;
    assertEq(fee, feeCase.expectedFee, "Fee formula mismatch");
}
```

```solidity
// Multiple datasets — positional pairing
struct Player { address addr; uint256 balance; }
struct DuelParams { uint256 tier; bool shouldSucceed; }

Player[] public fixturePlayer;
DuelParams[] public fixtureDuel;

function setUp() public {
    fixturePlayer.push(Player(makeAddr("alice"), 100e6));
    fixtureDuel.push(DuelParams(1, true));   // alice has enough for tier 1

    fixturePlayer.push(Player(makeAddr("bob"), 5e6));
    fixtureDuel.push(DuelParams(2, false));  // bob doesn't have enough for tier 2
}

// Both arrays paired by index
function tableDuelEligibility(Player memory player, DuelParams memory duel) public {
    // table test logic here
}
```

**Cuándo usar table vs fuzz en CryptoDuels:**
- `table`: fee formula con valores conocidos, tier boundaries exactas, VRF edge cases específicos
- `fuzz`: rangos amplios de amounts, secuencias de llamadas aleatorias, fuzzing de actor pools

---

## forge-std v1.11.0 Nuevos Cheatcodes

### `vm.bound()` como VmSafe

`bound()` ahora está disponible como cheatcode directo en `VmSafe`, además del helper de `StdUtils`.
Permite usar `vm.bound()` sin `import {StdUtils}`:

```solidity
// Antes: requería heredar StdUtils o usar bound() de Test
uint256 clamped = bound(amount, 1e6, 100_000e6);

// Ahora también funciona como cheatcode VmSafe
uint256 clamped = vm.bound(amount, 1e6, 100_000e6);
```

### `vm.getChainId()` y `vm.resolveEnv()`

```solidity
// Lee chain ID del fork activo
uint256 chainId = vm.getChainId(); // 2020 en Ronin mainnet, 2021 en Saigon testnet

// Lee env con fallback (non-reverting)
string memory rpc = vm.resolveEnv("RONIN_RPC_URL", "https://api.roninchain.com/rpc");
```

### `vm.getStorageAccesses(address)`

Retorna todas las lecturas y escrituras de storage tras una llamada. Útil para auditar
que una función no lee slots inesperados (e.g., en duelos pausados):

```solidity
vm.startStateDiffRecording();
vault.deposit(100e6);
VmSafe.StorageAccess[] memory accesses = vm.getStorageAccesses(address(vault));
// Verifica que deposit solo tocó slots esperados
```

---

## forge-std v1.12.0 Nuevos Cheatcodes

### `vm.getEvmVersion()` / `vm.setEvmVersion()`

Permite override de EVM version dentro de un test específico sin cambiar `foundry.toml`:

```solidity
function test_pragueSpecificBehavior() public {
    vm.setEvmVersion("prague");  // Activa EIP-7702 opcodes
    // ... test EIP-7702 delegation
    vm.setEvmVersion("cancun");  // Restaura para el resto
}
```

> En CryptoDuels: útil solo si se testean escenarios futuros de EIP-7702.
> Ronin mainnet es Cancun en mayo 2026.

### `vm.getStorageSlots(address contract, bytes32[] slots)`

Lectura batch de slots de storage — más eficiente que llamadas individuales a `vm.load`:

```solidity
bytes32[] memory slots = new bytes32[](2);
slots[0] = keccak256(abi.encode(player, 0)); // balances mapping slot
slots[1] = keccak256(abi.encode(duelId, 1)); // duels mapping slot
bytes32[] memory values = vm.getStorageSlots(address(vault), slots);
```

---

## forge-std v1.15.0 Nuevos Cheatcodes

### Ed25519 (para bridges / social recovery — no aplica a Ronin hoy)

```solidity
// Para sistemas con passkeys o ed25519-based signing
(bytes32 privKey, bytes32 pubKey) = vm.createEd25519Key("test-key");
bytes memory sig = vm.signEd25519(privKey, messageHash);
bool valid = vm.verifyEd25519(pubKey, messageHash, sig);
```

### `vm.getRecordedLogsJson()`

```solidity
// Obtener logs como JSON (útil para off-chain verification scripts)
string memory logsJson = vm.getRecordedLogsJson();
```

---

## forge-std v1.16.0 Nuevos Cheatcodes

### `expectAndMockCall` — Simplifica VRF tests

Combina `vm.expectCall` + `vm.mockCall` en una sola declaración:

```solidity
// Antes (dos líneas):
vm.expectCall(address(vrfCoordinator), abi.encodeCall(IVRFCoordinator.requestRandomSeed, (100_000)));
vm.mockCall(address(vrfCoordinator), abi.encodeCall(...), abi.encode(bytes32(uint256(42))));

// Ahora (una línea):
vm.expectAndMockCall(
    address(vrfCoordinator),
    abi.encodeCall(IVRFCoordinator.requestRandomSeed, (100_000)),
    abi.encode(bytes32(uint256(42)))  // return value
);
vault.createDuel{value: 0.001 ether}(player1, player2, 1);
```

### `console.table()`

```solidity
// Log estructurado de arrays de structs — útil para debugging de ghost variables
console.table(handler.getActorBalances()); // muestra tabla por address
```

### `currentFilePath()`

```solidity
// Retorna el path del archivo .t.sol corriendo — útil para logs y fixtures dinámicas
string memory file = vm.currentFilePath();
```

---

## forge-std v1.16.1 — Breaking Note

Solidity `0.8.35` reserva `error` como keyword futuro. El parámetro `error` en `Vm.sol`
fue renombrado a `err`. No afecta a CryptoDuels en `0.8.28`, pero actualizar si se sube a `0.8.35+`.

---

## StdConfig (forge-std v1.11.0+)

Helper para configuración multi-chain desde TOML. Útil en tests de deploy cross-chain:

```solidity
import {StdConfig} from "forge-std/StdConfig.sol";

contract DeployTest is Test, StdConfig {
    function setUp() public {
        // Lee config desde un .toml con datos por chainId
        address vrfCoord = config.get(2020, "vrf_coordinator").toAddress(); // Ronin mainnet
    }
}
```
