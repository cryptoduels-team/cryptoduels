# Security Tests

Targeted security tests for known attack vectors.

## Tests (to implement when contracts are written)

1. `Reentrancy.t.sol` — Attacker contract tries reentrancy on withdraw() and cancelDuel()
2. `VRFCallbackSafety.t.sol` — Late callback, double callback, callback on cancelled duel
3. `SelfMatch.t.sol` — Operator tries to match same address against itself
4. `OverflowFees.t.sol` — Edge case fee calculations with max/min amounts
