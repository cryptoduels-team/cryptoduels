# Ronin VRF Integration

## Overview

Ronin VRF is a native chain service (NOT Chainlink VRF). There are no subscriptions, no LINK tokens, no `VRFCoordinatorV2`. Payment is direct via `msg.value` in RON.

## Coordinator Addresses

| Network | Address |
|---------|---------|
| Mainnet (2020) | `0x16a62a921e7fec5bf867ff5c805b662db757b778` |
| Testnet Saigon (202601) | `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` |

## VRFConsumer Base Contract

Source: [ronin-chain/ronin-random-beacon](https://github.com/ronin-chain/ronin-random-beacon)

```solidity
// Inherit VRFConsumer and pass coordinator to constructor
contract CryptoDuelsVault is VRFConsumer {
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address vrfCoordinator) VRFConsumer(vrfCoordinator) {
        _disableInitializers();
    }
}
```

## Request Flow

```solidity
function _requestVRF(uint256 vrfGasPriceOffset) internal returns (bytes32 reqHash) {
    uint256 callbackGasLimit = 500_000;
    // Post-L2 hardfork: maxPriorityFeePerGas floor is 20 gwei on Ronin.
    // block.basefee is micro-gwei in L2, so basefee*2+20gwei ≈ 22 gwei — just above the floor.
    // The live contract uses block.basefee + vrfGasPriceOffset (storage var, default 30 gwei)
    // so the oracle callback always clears the 20 gwei priority floor even at basefee=0.
    uint256 gasPriceToFulfill = block.basefee + vrfGasPriceOffset;

    reqHash = _requestRandomness(
        msg.value,           // RON payment for VRF fee
        callbackGasLimit,
        gasPriceToFulfill,
        address(this),       // consumer address (CryptoDuelsVault)
        msg.sender           // sender context
    );
}
```

**Parameters:**
- `msg.value`: RON sent to pay for VRF. Excess is refunded by the oracle.
- `callbackGasLimit`: Gas budget for the callback execution. 500k is recommended.
- `gasPriceToFulfill`: Gas price the oracle should use for callback. Use `block.basefee + vrfGasPriceOffset`. The offset (default 30 gwei) ensures the value clears the 20 gwei `maxPriorityFeePerGas` floor that Ronin enforces post-hardfork. Admin-tunable via `setVrfGasPriceOffset` (bounds `[1, 500] gwei`).
- `sender`: Address context for the request.

> **⚠️ Docs mismatch (2026-05-22):** `docs.roninchain.com/developers/tools/vrf` still publishes the pre-hardfork formula `basefee * 2 + 20 gwei` (not updated post-migration). The live `CryptoDuelsVault` uses `block.basefee + vrfGasPriceOffset` instead. If Ronin publishes an official post-L2 formula, adjust `vrfGasPriceOffset` via admin setter without an upgrade.

## Callback Implementation

The coordinator calls `rawFulfillRandomSeed(bytes32, uint256)` externally on your contract. The `VRFConsumer` base contract verifies the caller is the coordinator and routes to your internal override:

```solidity
function _fulfillRandomSeed(
    bytes32 reqHash,
    uint256 randomSeed
) internal override {
    uint256 duelId = vrfRequestToDuelId[reqHash];
    Duel storage duel = duels[duelId];

    // CRITICAL: check status before resolving (late callback protection)
    if (duel.status != DuelStatus.ACTIVE) return;

    // Resolve game
    uint8 winner = IGameResolver(gameResolver).resolve(
        duel.gameType,
        randomSeed
    );

    // Calculate fee and prize
    uint256 pot = 2 * duel.amount;
    TierConfig memory tier = tiers[duel.tier];
    uint256 fee = (pot * tier.feeBps) / 10000;
    uint256 prize = pot - fee;

    // Effects: update state BEFORE external calls
    address winnerAddr = winner == 1 ? duel.player1 : duel.player2;
    duel.status = DuelStatus.RESOLVED;
    inDuel[duel.player1] = false;
    inDuel[duel.player2] = false;
    balances[winnerAddr] += prize;

    // Interactions: transfer fees to external wallets
    _distributeFee(fee);

    emit DuelResolved(duelId, winnerAddr, randomSeed, duel.gameType, prize, fee);
}
```

## Cost Estimation

```
VRF fee = service_charge + fulfillment_gas_fee
service_charge ≈ $0.01 USD in RON
fulfillment_gas_fee = gasPrice × (callbackGas + 500_000 overhead)

Example with callback 250k gas at 22 gwei:
  fulfillment = 22 gwei × 750_000 = 0.0165 RON
  total ≈ 0.0175 RON (~$0.07 USD)
```

The oracle **refunds unused gas** after the callback completes.

## Funding the Contract

The contract needs a RON balance to pay for VRF requests. There are two approaches:

**Approach A: Operator funds each request**
```solidity
function createDuel(...) external payable onlyRole(OPERATOR_ROLE) {
    // msg.value goes to VRF payment
    bytes32 reqHash = _requestRandomness(msg.value, ...);
}
```

**Approach B: Contract holds RON reserve**
```solidity
receive() external payable {} // Accept RON deposits

function createDuel(...) external onlyRole(OPERATOR_ROLE) {
    uint256 vrfFee = estimateVRFFee();
    bytes32 reqHash = _requestRandomness(vrfFee, ...);
}
```

For CryptoDuels, **Approach A** is simpler — the operator wallet sends RON with each `createDuel()` call.

## Late Callback Handling

```
Timeline:
  T+0s: createDuel() → VRF request sent
  T+6s: Normal callback → duel resolved ✓
  T+300s: No callback → player calls cancelDuel() → funds returned
  T+310s: Late callback arrives → _fulfillRandomSeed checks status
          → status == CANCELLED → return silently (no state change)
```

This is safe because:
1. `cancelDuel()` sets `status = CANCELLED` and returns funds
2. `_fulfillRandomSeed` checks `status == ACTIVE` before resolving
3. No double-spend is possible

## Testing VRF Locally

Create a mock VRF coordinator for Hardhat tests:

```solidity
// contracts/test/MockVRFCoordinator.sol
contract MockVRFCoordinator {
    function fulfillRandomSeed(
        address consumer,
        bytes32 reqHash,
        uint256 randomSeed
    ) external {
        IVRFConsumer(consumer).rawFulfillRandomSeed(reqHash, randomSeed);
    }
}
```

In tests, deploy the mock and call `fulfillRandomSeed` to simulate the oracle callback with controlled seeds.
