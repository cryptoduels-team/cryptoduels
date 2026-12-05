# Solidity Format — `forge fmt` (K&R, strict)

Decision recorded in the transfer session 2026-12-05 (ranked T0.3 in
`odd/tasks/tier-transfer-rea.md`): the constructor adopted Foundry's K&R
braces globally — 35 files reformatted with bytecode verified intact
(`hardhat` and `forge` tests, `check:abi-parity`, `storage:check` all green).

## Rules

- The gate is **strict**: any `forge fmt --check` diff blocks the commit.
  The Allman baseline ratchet was scaffolding for the adoption window and is
  deleted.
- Fail-closed twice over: `forge` absent, or `--check` exiting 1 with no
  parsable diff headers, is a broken run and never reads as green
  (`check-forge-fmt.branches.test.mjs` pins the branches with a fake shim).
- Runs in the pre-commit hook whenever staged non-vendor `.sol` files exist —
  the check itself is repository-wide — and as an extra ~5 s step inside the
  4-day `contracts-tests.yml` cron, not a new CI job (free tier).
- `contracts/foundry.toml` has no `[fmt]` section on purpose: Foundry defaults
  apply (line length 120, double quotes, hugging braces). Do not add a
  formatter config; the value is one format everywhere.
- `check-file-size` measures LoC (400 cap / 500 for skill docs); when a
  `forge fmt` expansion crosses the cap, the token multiset proves the growth
  was balanced braces only (`formattingInvariantOutgrowth`) and reclassifies —
  carve-out requires both blob texts readable, so it never applies to new
  files.
