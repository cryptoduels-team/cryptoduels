# Invariant Tests

Security invariant tests for CryptoDuels Vault contract.
These tests use Hardhat 3's native Solidity test support with fuzz/invariant testing.

## Tests (to implement when contracts are written)

1. `AccountingInvariant.t.sol` — sum(balances) + sum(escrows) == USDC.balanceOf(vault)
2. `InDuelConsistency.t.sol` — inDuel[player] == true iff player is in an active duel
3. `FeeExactness.t.sol` — fee == (2 * entryAmount * feeBps) / 10000
4. `VRFIdempotency.t.sol` — VRF callback only resolves each duel once
