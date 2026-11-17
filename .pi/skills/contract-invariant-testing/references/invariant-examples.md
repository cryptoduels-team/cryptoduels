# Invariant Testing — Full Code Examples

## 1. `foundry.toml` — Invariant Section (CryptoDuels)

```toml
[profile.default]
src        = "contracts"
test       = "foundry"          # raiz real de los tests de Foundry (no "test")
out        = "out-foundry"
libs       = ["../node_modules", "node_modules", "lib"]
solc_version = "0.8.38"
evm_version  = "prague"         # ADR-0028: Ronin no es Amsterdam
via_ir       = true             # paridad con hardhat.config.ts (y sin esto el stack revienta)
optimizer        = true
optimizer_runs   = 200
isolate          = true
remappings = [
    "@openzeppelin/contracts/=../node_modules/@openzeppelin/contracts/",
    "@openzeppelin/contracts-upgradeable/=../node_modules/@openzeppelin/contracts-upgradeable/",
    "forge-std/=../node_modules/forge-std/src/",
]

[fuzz]
runs             = 10000
seed             = "0x1"
max_test_rejects = 65536

[invariant]
runs             = 500
depth            = 100
fail_on_revert   = false        # valor actual del repo; subir a true cuando el handler acote todo
show_metrics     = true
shrink_run_limit = 5000
corpus_dir       = "foundry/corpus"
```

Copia literal de `contracts/foundry.toml` (2026-11-17). Si tu `foundry.toml` difiere de esto, la diferencia es el drift: el CI compila con `via_ir` y `solc 0.8.38`, y un suite de invariantes que compile distinto valida bytecode que mainnet nunca ve.

---

## 2. `MockVRFCoordinator.sol` — Controlled VRF Callbacks

> **El mock real del repo es `contracts/foundry/mocks/MockVRFCoordinator.sol`**, con `fulfill(bytes32,uint256)`, `fulfill(bytes32,uint256,address)`, `fulfillTwice(...)` y un `_alreadyFulfilled[reqHash]` interno. Usa ese, no el de abajo.
>
> **Aviso de estructura:** el vault expone `internal override _fulfillRandomSeed(bytes32,uint256)` (`CryptoDuelsVault.sol:317`). Un mock **no puede** llamar a una funcion `internal` de otro contrato: el mock debe llamar al entrypoint externo del coordinator (`rawFulfillRandomSeed`) o, mejor, replicar el coordinator y llamar a la ruta que el vault ya tiene cableada. El ejemplo siguiente es didactico (el vault antiguo exponia el callback como external); si lo copias tal cual, no compila.

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;   // el repo compila 0.8.38; 0.8.28 rompe contra el resto del arbol

interface IVRFConsumer {
    function _fulfillRandomSeed(bytes32 requestId, uint256 seed) external;
}

/// @dev MockVRF allows tests to fire VRF callbacks at will,
///      including duplicate and out-of-order callbacks.
contract MockVRF {
    // Last requestId generated — tests can retrieve it
    bytes32 public lastRequestId;
    uint256 private _nonce;

    event RandomnessRequested(bytes32 indexed requestId, address indexed consumer);
    event RandomnessFulfilled(bytes32 indexed requestId);

    /// @dev Called by Vault when it needs randomness (replaces real VRF coordinator)
    function requestRandomSeed(address consumer) external returns (bytes32 requestId) {
        requestId = keccak256(abi.encodePacked(block.timestamp, consumer, _nonce++));
        lastRequestId = requestId;
        emit RandomnessRequested(requestId, consumer);
    }

    /// @dev Fulfill normally — simulates Ronin VRF oracle
    function fulfill(bytes32 requestId, uint256 seed, address consumer) external {
        IVRFConsumer(consumer)._fulfillRandomSeed(requestId, seed);
        emit RandomnessFulfilled(requestId);
    }

    /// @dev Fulfill the same requestId twice — tests idempotency invariant
    function fulfillTwice(bytes32 requestId, uint256 seed, address consumer) external {
        IVRFConsumer(consumer)._fulfillRandomSeed(requestId, seed);
        // Second call must be a no-op (status != ACTIVE)
        IVRFConsumer(consumer)._fulfillRandomSeed(requestId, seed);
        emit RandomnessFulfilled(requestId);
    }

    /// @dev Fulfill with a random unknown requestId — must not revert, must be no-op
    function fulfillUnknown(uint256 seed, address consumer) external {
        bytes32 unknown = keccak256(abi.encodePacked("unknown", seed));
        IVRFConsumer(consumer)._fulfillRandomSeed(unknown, seed);
    }
}
```

---

## 3. `VaultHandler.sol` — Handler Contract

> **Nombres reales vs. este ejemplo.** El handler didactico de abajo usa una interfaz `IVault` con `collectedFees()` y `feeBps()`. **El `CryptoDuelsVault` no tiene ninguna de las dos.** Traduccion antes de copiar:
>
> | Ejemplo | Real (`contracts/contracts/`) |
> |---|---|
> | `collectedFees()` | `accumulatedFees(address receiver)` — pull pattern, un slot por receiver (`CryptoDuelsVaultAdmin.sol:141`) |
> | `feeBps()` | `tiers(uint8).feeBps` **o** `duel.feeBpsAtMatch` via `_matchedFeeBps(duel)` (snapshot al emparejar) |
> | `createDuel(opponent, entryAmount, gameType)` | `createDuel(address p1, address p2, uint8 gameType, uint8 tierId) payable` + `OPERATOR_ROLE` |
> | `MockVRF` | `MockVRFCoordinator` (`foundry/mocks/`) |
>
> Un handler que llame a `feeBps()` no compila; uno que calcule el fee con el tier **actual** en vez del snapshot falla en produccion en cuanto el admin toca `setTier` con duelos vivos.

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import {Test, stdMath} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MockVRF} from "./MockVRF.sol";
// import {Vault} from "../../contracts/vault/Vault.sol";

/// @dev Placeholder interface — replace with actual Vault interface
interface IVault {
    function deposit(uint256 amount) external;
    function withdraw(uint256 amount) external;
    function createDuel(address opponent, uint256 entryAmount, uint8 gameType) external returns (uint256 duelId);
    function cancelDuel(uint256 duelId) external;
    function balances(address player) external view returns (uint256);
    function inDuel(address player) external view returns (bool);
    function collectedFees() external view returns (uint256);
    function feeBps() external view returns (uint256);
    function pause() external;
    function unpause() external;
}

/// @title VaultHandler
/// @notice Handler contract for CryptoDuels Vault invariant tests.
///         All fuzzer calls go through this handler to enforce realistic
///         preconditions, bound inputs, and track ghost variables.
contract VaultHandler is Test {
    IVault   public vault;
    IERC20   public usdc;
    MockVRF  public mockVrf;

    // ── Ghost Variables ───────────────────────────────────────────────────
    uint256 public ghost_totalDeposited;
    uint256 public ghost_totalWithdrawn;
    uint256 public ghost_expectedFees;
    uint256 public ghost_duplicateResolveDelta; // must stay 0

    // Active duel tracking
    uint256[] public activeDuelIds;
    mapping(uint256 => uint256) public escrowOf;        // duelId => escrowed USDC
    mapping(address => uint256) public playerDuelId;    // player => duelId (0 = none)

    // Selector call counters (for show_metrics)
    mapping(bytes4 => uint256) public callCount;

    // ── Actors ────────────────────────────────────────────────────────────
    address[] public actors;
    address internal currentActor;

    uint256 private constant USDC_DECIMALS = 6;
    uint256 private constant MIN_ENTRY     = 1   * 10**USDC_DECIMALS;  // 1 USDC
    uint256 private constant MAX_ENTRY     = 100 * 10**USDC_DECIMALS;  // 100 USDC

    modifier useActor(uint256 seed) {
        currentActor = actors[bound(seed, 0, actors.length - 1)];
        vm.startPrank(currentActor);
        _;
        vm.stopPrank();
    }

    constructor(IVault _vault, IERC20 _usdc, MockVRF _mockVrf) {
        vault   = _vault;
        usdc    = _usdc;
        mockVrf = _mockVrf;

        // Initialize 5 realistic player actors
        for (uint256 i = 0; i < 5; i++) {
            actors.push(makeAddr(string(abi.encode("player", i))));
        }
    }

    // ── Handler Actions ───────────────────────────────────────────────────

    function deposit(uint256 amount, uint256 actorSeed) external useActor(actorSeed) {
        callCount[this.deposit.selector]++;
        amount = bound(amount, MIN_ENTRY, MAX_ENTRY * 10);

        deal(address(usdc), currentActor, amount);
        usdc.approve(address(vault), amount);

        vault.deposit(amount);
        ghost_totalDeposited += amount;
    }

    function withdraw(uint256 amount, uint256 actorSeed) external useActor(actorSeed) {
        callCount[this.withdraw.selector]++;
        uint256 balance = vault.balances(currentActor);
        if (balance == 0) return;

        amount = bound(amount, 1, balance);
        vault.withdraw(amount);
        ghost_totalWithdrawn += amount;
    }

    function createDuel(uint256 initiatorSeed, uint256 opponentSeed, uint256 entryAmount, uint8 gameType) external {
        callCount[this.createDuel.selector]++;
        address initiator = actors[bound(initiatorSeed, 0, actors.length - 1)];
        address opponent  = actors[bound(opponentSeed,  0, actors.length - 1)];

        if (initiator == opponent)           return;
        if (vault.inDuel(initiator))         return;
        if (vault.inDuel(opponent))          return;

        uint256 entry = bound(entryAmount, MIN_ENTRY, MAX_ENTRY);
        gameType = uint8(bound(gameType, 0, 2)); // 3 game types: 0=CoinFlip, 1=Dice, 2=HigherLower

        // Both players need sufficient balance
        if (vault.balances(initiator) < entry) return;
        if (vault.balances(opponent)  < entry) return;

        vm.prank(initiator);
        uint256 duelId = vault.createDuel(opponent, entry, gameType);

        // Track escrow: both players' entry amounts locked
        uint256 escrow = entry * 2;
        activeDuelIds.push(duelId);
        escrowOf[duelId]         = escrow;
        playerDuelId[initiator]  = duelId;
        playerDuelId[opponent]   = duelId;

        // Track expected fee: fee = (2 * entry * feeBps) / 10000
        uint256 fee = (2 * entry * vault.feeBps()) / 10000;
        ghost_expectedFees += fee;
    }

    function resolveDuel(uint256 duelIndexSeed, uint256 seed) external {
        callCount[this.resolveDuel.selector]++;
        if (activeDuelIds.length == 0) return;

        uint256 idx    = bound(duelIndexSeed, 0, activeDuelIds.length - 1);
        uint256 duelId = activeDuelIds[idx];

        bytes32 requestId = mockVrf.lastRequestId();
        mockVrf.fulfill(requestId, seed, address(vault));

        // Remove from tracking
        _removeDuel(idx, duelId);
    }

    function cancelDuel(uint256 duelIndexSeed) external {
        callCount[this.cancelDuel.selector]++;
        if (activeDuelIds.length == 0) return;

        uint256 idx    = bound(duelIndexSeed, 0, activeDuelIds.length - 1);
        uint256 duelId = activeDuelIds[idx];

        // cancelDuel is callable by operator or player — use a player
        // This also tests that cancel reverts fail_on_revert = true
        vm.prank(actors[0]);
        vault.cancelDuel(duelId);

        // Revert fee expectation since no fee on cancel
        uint256 refundedEscrow = escrowOf[duelId];
        uint256 entry = refundedEscrow / 2;
        uint256 fee   = (2 * entry * vault.feeBps()) / 10000;
        ghost_expectedFees -= fee;

        _removeDuel(idx, duelId);
    }

    /// @dev Fire a duplicate VRF callback — must be a pure no-op
    function duplicateVrfCallback(uint256 duelIndexSeed, uint256 seed) external {
        callCount[this.duplicateVrfCallback.selector]++;
        if (activeDuelIds.length == 0) return;

        uint256 idx    = bound(duelIndexSeed, 0, activeDuelIds.length - 1);
        uint256 duelId = activeDuelIds[idx];

        // Snapshot state before
        uint256 feesBefore = vault.collectedFees();
        bytes32 requestId  = mockVrf.lastRequestId();

        // Resolve once legitimately
        mockVrf.fulfill(requestId, seed, address(vault));
        _removeDuel(idx, duelId);

        // Fire duplicate callback — must not change state
        uint256 feesAfterFirst  = vault.collectedFees();
        mockVrf.fulfillUnknown(seed, address(vault)); // unknown id — no-op
        uint256 feesAfterSecond = vault.collectedFees();

        // Any state change on duplicate = invariant violation
        if (feesAfterSecond != feesAfterFirst) {
            ghost_duplicateResolveDelta += (feesAfterSecond - feesAfterFirst);
        }
    }

    // ── Helpers ───────────────────────────────────────────────────────────

    function getActors() external view returns (address[] memory) {
        return actors;
    }

    function activeDuelCount() external view returns (uint256) {
        return activeDuelIds.length;
    }

    function hasActiveDuel(address player) external view returns (bool) {
        return playerDuelId[player] != 0;
    }

    function _removeDuel(uint256 idx, uint256 duelId) internal {
        address[] memory plays = actors;
        for (uint256 i = 0; i < plays.length; i++) {
            if (playerDuelId[plays[i]] == duelId) {
                playerDuelId[plays[i]] = 0;
            }
        }
        escrowOf[duelId] = 0;
        activeDuelIds[idx] = activeDuelIds[activeDuelIds.length - 1];
        activeDuelIds.pop();
    }
}
```

---

> Suite `VaultInvariantTest.t.sol`, ghost variables y property file de Echidna → [`invariant-test-and-echidna-examples.md`](invariant-test-and-echidna-examples.md)
