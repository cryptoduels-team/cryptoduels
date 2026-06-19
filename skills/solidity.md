# Solidity (Ronin) Review Rules

REJECT if:

- `require` with strings — use custom errors only
- `selfdestruct` or `returnbomb`
- `block.timestamp` or `block.number` as randomness source — only VRF
- Constructor instead of `initialize()` (UUPS proxy)
- `approve()` to change existing allowance without `safeIncreaseAllowance`/`safeDecreaseAllowance`
- Missing `duel.status == ACTIVE` check in VRF callback (late callbacks)
- `withdraw()` or `cancelDuel()` paused — must NEVER be paused

REQUIRE:

- Checks-effects-interactions pattern
- Emit events for EVERY operation that moves funds or changes state
- Re-verify balances atomically in `createDuel()` (race condition with `withdraw()`)
- Commit-reveal: hash choice BEFORE requesting VRF, set `revealed` flag atomically with check-effects

PREFER:

- Only UUPS proxy — TransparentProxy broken on Ronin
