# Gas Optimization for Ronin Contracts

## Context

Ronin gas model (post-L2 hardfork 2026-05-12): EIP-1559 on OP Stack. `maxPriorityFeePerGas` floor = 20 gwei. `baseFee` dynamic, starts ~1 gwei. Blocks ~2s (OP Stack default; 100–200ms was the marketing target, not the live cadence). **Two-fee structure**: L2 execution fee + L1 data fee (EigenDA). L1 data fee can be 90–99% of total cost during L1 congestion — **optimize calldata size**, not just opcode gas. L2 execution is cheap (~$0.001 per `createDuel` at low congestion).

## Storage Packing

EVM stores data in 32-byte slots. Pack struct fields to minimize slot usage.

```solidity
// BAD: 5 storage slots (160 bytes wasted)
struct DuelBad {
    address player1;      // slot 0 (20 bytes, 12 wasted)
    address player2;      // slot 1
    uint256 amount;       // slot 2
    uint8 gameType;       // slot 3 (1 byte, 31 wasted)
    DuelStatus status;    // slot 4 (1 byte, 31 wasted)
}

// GOOD: 3 storage slots (tightly packed)
struct Duel {
    address player1;      // slot 0: 20 bytes
    uint8 gameType;       //       + 1 byte
    DuelStatus status;    //       + 1 byte
    uint8 tier;           //       + 1 byte  = 23/32 bytes
    address player2;      // slot 1: 20 bytes
    uint256 createdBlock; //         (can't fit, next slot)
    uint256 amount;       // slot 2: 32 bytes
    bytes32 vrfRequestHash; // slot 3: 32 bytes
}
```

**Rule**: Place `address` (20 bytes) + small types (`uint8`, `bool`, `enum`) in the same slot. `uint256` and `bytes32` always take a full slot.

## TierConfig Packing

```solidity
// GOOD: 1 storage slot
struct TierConfig {
    uint128 amount;    // 16 bytes — enough for USDC amounts (6 decimals)
    uint16 feeBps;     // 2 bytes — max 65535 bps
    bool active;       // 1 byte
    // 13 bytes padding = 32 bytes total = 1 slot
}
```

Using `uint128` for `amount` is safe because max USDC amount with 6 decimals fits in 128 bits (up to ~3.4 × 10^32 USDC).

## Unchecked Arithmetic

Use `unchecked` blocks where overflow is impossible. Saves ~60-150 gas per operation.

```solidity
// Fee remainder calculation — feeOps can't underflow because feeRON + feeTreasury < fee
uint256 feeRON = (fee * 2000) / 10000;
uint256 feeTreasury = (fee * 2000) / 10000;
uint256 feeOps;
unchecked {
    feeOps = fee - feeRON - feeTreasury; // Safe: remainder
}

// Loop counter (if ever needed)
unchecked {
    for (uint256 i; i < length; ++i) {
        // ...
    }
}

// Pre-increment is ~5 gas cheaper than post-increment
// ++i vs i++ in unchecked blocks
```

## Cache Storage Reads

Every SLOAD costs 2100 gas (cold) or 100 gas (warm). Cache in memory when reading multiple times.

```solidity
// BAD: 3 SLOADs for balances[player]
function withdraw(uint256 amount) external nonReentrant {
    if (balances[msg.sender] < amount) revert InsufficientBalance(...);
    balances[msg.sender] -= amount;
    // balances[msg.sender] read again for event
}

// GOOD: 1 SLOAD + memory reads
function withdraw(uint256 amount) external nonReentrant {
    uint256 bal = balances[msg.sender]; // 1 SLOAD
    if (bal < amount) revert InsufficientBalance(msg.sender, amount, bal);
    unchecked {
        balances[msg.sender] = bal - amount; // 1 SSTORE
    }
    usdc.safeTransfer(msg.sender, amount);
    emit Withdrawn(msg.sender, amount);
}
```

## Immutable Variables

Variables set once and never changed should be `immutable`. Reads cost 3 gas (inline in bytecode) vs 2100 gas (SLOAD).

```solidity
IERC20 public immutable usdc;
address public immutable feeReceiverRON;
address public immutable feeReceiverTreasury;
```

**Note**: `immutable` variables are set in the constructor, not in `initialize()`. For UUPS contracts, this means passing them to the implementation constructor:

```solidity
constructor(
    address _vrfCoordinator,
    address _usdc,
    address _feeRON,
    address _feeTreasury
) VRFConsumer(_vrfCoordinator) {
    usdc = IERC20(_usdc);
    feeReceiverRON = _feeRON;
    feeReceiverTreasury = _feeTreasury;
    _disableInitializers();
}
```

## Event Optimization

Indexed parameters cost more gas but enable efficient log filtering. Index only what you need to filter by.

```solidity
// Index addresses and IDs you'll query by
event DuelCreated(
    uint256 indexed duelId,
    address indexed player1,
    address indexed player2,  // max 3 indexed per event
    uint8 gameType,
    uint256 amount
);

// Non-indexed for data you only read
event DuelResolved(
    uint256 indexed duelId,
    address indexed winner,
    uint256 seed,
    uint8 gameType,
    uint256 prize,
    uint256 fee
);
```

## Mapping vs Array

For `duels`, use `mapping(uint256 => Duel)` with a counter, not a dynamic array:
- Mapping: O(1) access, no length tracking overhead
- Array: O(1) access but `.push()` costs extra for length update + bounds check

```solidity
uint256 public duelCounter;
mapping(uint256 => Duel) public duels;

function _createDuel(...) internal returns (uint256 duelId) {
    duelId = ++duelCounter; // pre-increment saves ~5 gas
    duels[duelId] = Duel({...});
}
```

## Short-Circuit Evaluation

Order conditions from cheapest to most expensive:

```solidity
// GOOD: memory read (3 gas) before storage read (2100 gas)
if (amount == 0) revert ZeroAmount();        // cheap check first
if (balances[msg.sender] < amount) revert ...; // SLOAD only if needed

// GOOD: local check before external call
if (duel.status != DuelStatus.ACTIVE) return;  // SLOAD once
// ... proceed with resolution
```
