# Handler Pattern + Ghost Variables — Reference

> Extraído de SKILL.md (split por G3 > 500 líneas). Cargar bajo demanda cuando
> escribas un Handler nuevo o necesites entender ghost-variable accounting.
> Para invariants formales del protocolo, ver skill `contract-invariant-testing`.

## Por qué un Handler

Direct invariant tests call random contract functions — but real users follow logical
sequences (deposit before duel, etc.). A Handler wraps your contract to:

1. Enforce realistic call ordering (no withdraw without deposit)
2. Track ghost state for cumulative invariants
3. Bound inputs to realistic ranges so `fail_on_revert = true` works
4. Manage actor pools for multi-player scenarios

## Plantilla completa — VaultHandler

```solidity
import {Test} from "forge-std/Test.sol";

contract VaultHandler is Test {
    Vault public vault;
    MockUSDC public usdc;

    // Ghost variables track state the invariant checker needs
    uint256 public ghost_totalDeposited;
    uint256 public ghost_totalWithdrawn;
    uint256 public ghost_totalEscrowed;
    uint256 public ghost_resolvedFees;
    mapping(address => bool) public ghost_hasDeposit;

    // Actor management
    address[] public actors;
    address internal currentActor;

    modifier useActor(uint256 actorSeed) {
        currentActor = actors[bound(actorSeed, 0, actors.length - 1)];
        vm.startPrank(currentActor);
        _;
        vm.stopPrank();
    }

    constructor(Vault _vault, MockUSDC _usdc) {
        vault = _vault;
        usdc = _usdc;
        for (uint256 i = 0; i < 10; i++) {
            actors.push(makeAddr(string(abi.encode("actor", i))));
        }
    }

    function deposit(uint256 amount, uint256 actorSeed) external useActor(actorSeed) {
        amount = bound(amount, 1e6, 10_000e6); // 1 to 10k USDC

        deal(address(usdc), currentActor, amount);
        usdc.approve(address(vault), amount);
        vault.deposit(amount);

        ghost_totalDeposited += amount;
        ghost_hasDeposit[currentActor] = true;
    }

    function withdraw(uint256 amount, uint256 actorSeed) external useActor(actorSeed) {
        uint256 balance = vault.balances(currentActor);
        if (balance == 0) return; // skip if nothing to withdraw

        amount = bound(amount, 1, balance);
        vault.withdraw(amount);

        ghost_totalWithdrawn += amount;
    }
}
```

## AccountingInvariantTest — uso del Handler

```solidity
contract AccountingInvariantTest is Test {
    Vault vault;
    MockUSDC usdc;
    VaultHandler handler;

    function setUp() public {
        usdc = new MockUSDC();
        vault = new Vault(address(usdc));
        handler = new VaultHandler(vault, usdc);

        // CRITICAL: only target the handler, not the vault directly
        targetContract(address(handler));
    }

    /// Accounting invariant: vault USDC balance == tracked deposits - withdrawals
    function invariant_accountingBalances() public view {
        assertEq(
            usdc.balanceOf(address(vault)),
            handler.ghost_totalDeposited() - handler.ghost_totalWithdrawn(),
            "Vault balance must equal deposits minus withdrawals"
        );
    }

    /// No tokens created from thin air
    function invariant_noFreeTokens() public view {
        assertGe(
            handler.ghost_totalDeposited(),
            handler.ghost_totalWithdrawn(),
            "Cannot withdraw more than deposited"
        );
    }

    /// Call summary for debugging (printed on failure)
    function invariant_callSummary() public view {}
}
```

## Catálogo de Ghost Variables (CryptoDuels)

| Ghost Variable | Tracks | Usado en invariant |
|---------------|--------|--------------------|
| `ghost_totalDeposited` | Sum of all deposits ever made | Accounting balance |
| `ghost_totalWithdrawn` | Sum of all withdrawals ever made | Accounting balance |
| `ghost_totalEscrowed` | Sum currently locked in active duels | `sum(escrows) <= USDC.balanceOf(vault)` |
| `ghost_activeDuelCount` | Number of duels in ACTIVE status | inDuel consistency |
| `ghost_resolvedFees` | Sum of fees collected from resolved duels | Fee exactness |

## Targeting fino (forge-std v1.10+)

Más allá de `targetContract`, puedes restringir qué selectors fuzzear:

```solidity
function setUp() public {
    // ... deploy ...
    targetContract(address(handler));

    // Solo estos selectors entran al fuzz (excluye view/admin functions)
    bytes4[] memory selectors = new bytes4[](2);
    selectors[0] = handler.deposit.selector;
    selectors[1] = handler.withdraw.selector;
    targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));

    // Excluye actores específicos del fuzzer (e.g. el operator)
    excludeSender(operator);
}
```

## Reglas de oro

1. **NUNCA** llames `targetContract(vault)` directamente en invariant tests — siempre handler
2. **SIEMPRE** incluye `invariant_callSummary()` vacío — Forge imprime call sequence al fallar
3. **NUNCA** uses conditional logic dentro del invariant — split en invariants separados
4. **`fail_on_revert = false`** al inicio (cuando handler es WIP), `true` cuando todos los `bound()`
   están afilados (ningún call debería revertir si tu logic es correcta)
5. **Ghost variables son tu source of truth** — el invariant compara estado on-chain contra ghosts
