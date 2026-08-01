# Solidity (Ronin)

> Part of CryptoDuels GGA rules — see GGA-rules.md

REJECT if:
- `require` with strings — use custom errors only
- Constructor used instead of `initialize()` (UUPS proxy)
- `selfdestruct` or `returnbomb`
- TransparentProxy used — only UUPS proxy (TransparentProxy broken on Ronin)
- `block.timestamp` or `block.number` as randomness source (BLOCKER — miner-influenceable)
- Commit-reveal: hash choice AFTER requesting VRF (must be BEFORE)
- `approve()` to change existing allowance — use `safeIncreaseAllowance`/`safeDecreaseAllowance` (BLOCKER)
- `withdraw()` or `cancelDuel()` that can be paused

REQUIRE:
- Checks-effects-interactions pattern always
- Re-verify balances atomically in `createDuel()` (race condition with `withdraw()`)
- Verify `duel.status == ACTIVE` in VRF callback (late callbacks)
- Emit events for EVERY operation that moves funds or changes state
- VRF-dependent state changes must implement timeout/cancellation — if VRF callback never arrives, users must be able to refund/cancel after N blocks (prevents fund lockup)
- UUPS upgrade implementation must preserve storage layout gaps (`__gap`) — storage collision on upgrade is a BLOCKER