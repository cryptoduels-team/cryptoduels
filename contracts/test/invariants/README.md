# Invariant Tests

Security invariant tests for the CryptoDuels Vault and GameResolver contracts.

## Strategy

Hardhat 3 does not yet have a stable Foundry-equivalent invariant runner, and
Vertigo-rs (the only mature Solidity mutation tester in 2026) is Foundry-only.
Migrating the suite to Foundry would force a parallel deploy stack we do not
need. We therefore run invariants **in TypeScript using `fast-check`** against
a contract deployed on the Hardhat Network. Each invariant lives in its own
`*.test.ts` or `*.property.test.ts` file and is part of the constitution
trace matrix (see `docs/constitutions/VAULT-CONSTITUTION.md` §12 and
`docs/constitutions/RESOLVER-CONSTITUTION.md` §12 for the rationale).

## Tests (implemented)

1. `accounting.test.ts` — `sum(balances) + sum(escrows) == USDC.balanceOf(vault)`
2. `fee-exactness.test.ts` — `fee == (2 * entryAmount * feeBps) / 10000`
3. `in-duel-consistency.test.ts` — `inDuel[player] == true iff player is in an active duel`
4. `multi-tier-escrow.test.ts` — escrow accounting across concurrent tiers stays disjoint
5. `vrf-idempotency.test.ts` — VRF callback resolves each duel at most once
6. `vault.property.test.ts` — vault state machine property tests (deposit/withdraw/createDuel/cancel)
7. `resolver.property.test.ts` — `GameResolver` resolver invariants (`INV-Domain`, `INV-Symmetry`, `INV-Tiebreaker`, `INV-DomainGuard`)

A storage-layout sentinel (`storage-layout.sentinel.test.ts`) lives next to
`pnpm storage:check` and locks the slot layout — see
`docs/constitutions/VAULT-CONSTITUTION.md` §11.

## Mutation testing — deferred

Solidity-level mutation testing (Vertigo-rs / Gambit) is intentionally
deferred. Vault is therefore documented as level **A−** rather than **A** in
`TDD-ROADMAP.md`. The property tests above cover the realistic mutation
space; a custom Gambit orchestrator (~200-400 LoC of TypeScript) would close
the remaining gap. See `VAULT-CONSTITUTION.md` §12 for the full tradeoff.
