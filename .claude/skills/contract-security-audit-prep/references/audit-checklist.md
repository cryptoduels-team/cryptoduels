# Audit Preparation Checklist & Templates

## 1. Pre-Audit Documentation Checklist

Complete all items before contacting audit firms.

- [ ] NatSpec `@notice` on every `public` and `external` function
- [ ] NatSpec `@dev` on functions with non-obvious logic
- [ ] NatSpec `@param` and `@return` on all parameterized functions
- [ ] `@custom:security` tag on functions with external calls or state transitions
- [ ] Contract-level `@title`, `@author`, `@notice`, `@dev`, `@custom:security`
- [ ] `docs/ARCHITECTURE.md` updated — includes component diagram and trust boundaries
- [ ] `docs/SECURITY.md` updated — all invariants listed (see template below)
- [ ] `docs/THREAT-MODEL.md` created — actors, capabilities, attack surfaces (see template below)
- [ ] Known issues / accepted risks documented with rationale
- [ ] Access control matrix documented — which role can call which function
- [ ] Storage layout documented — especially critical for UUPS upgrade safety
- [ ] Deploy and upgrade procedure written as step-by-step runbook
- [ ] Testnet deployment verified (Saigon) — auditors may want a live testnet instance
- [ ] README explains one-command setup: clone, install, compile, test
- [ ] All dependency versions pinned in `package.json` / `hardhat.config.ts`
- [ ] No private dependencies without documented setup

## 2. Pre-Audit Code Quality Checklist

- [ ] Slither run clean: `slither . --config-file .slither.json` — zero high/medium findings
- [ ] Mythril run: `myth analyze src/Vault.sol --solv 0.8.28` — zero critical findings
- [ ] Aderyn run: `aderyn .` — zero high/medium findings
- [ ] `slither-check-upgradeability` clean — no storage collision or init issues
- [ ] Test suite passes: `npx hardhat test`
- [ ] Coverage ≥ 90% line coverage: `npx hardhat coverage`
- [ ] Gas report generated: `REPORT_GAS=true npx hardhat test`
- [ ] Custom errors used everywhere (no `require` strings)
- [ ] No `console.log` imports in production contracts
- [ ] Dead code removed, no commented-out code blocks
- [ ] `_disableInitializers()` called in constructor of all implementation contracts

## 3. SECURITY.md Template for Auditors

Add this section to `docs/SECURITY.md` before engagement:

```markdown
## Invariants

The following invariants must hold at all times:

1. **Balance conservation**: `sum(player_balances) + sum(active_escrows) == USDC.balanceOf(address(this))`
2. **Single active duel**: `inDuel[player] == true` iff player has exactly one ACTIVE duel
3. **Escrow non-negative**: No player balance can go below zero
4. **Fee bounds**: `fee == (2 * entryAmount * feeBps) / 10000` — no other fee path exists
5. **VRF integrity**: Only the Ronin VRF oracle address can trigger `_fulfillRandomSeed`
6. **Upgrade authority**: Only the Gnosis Safe multisig can call `upgradeTo`
7. **Withdraw always available**: `withdraw()` is callable regardless of pause state
8. **Cancel always available**: `cancelDuel()` is callable regardless of pause state

## Accepted Risks / Known Limitations

| Risk | Rationale | Mitigation |
|---|---|---|
| Operator key compromise | Operator can create duels but cannot touch balances directly | Multisig for critical ops; monitor operator nonce |
| VRF oracle unavailability | VRF downtime blocks duel resolution | `cancelDuel()` available after timeout; unpauseable |
| USDC blacklist | Bridged USDC can blacklist addresses | Documented; out of protocol control |
| Upgrade admin centralization | Gnosis Safe is 2-of-3 multisig | Acceptable for current stage; DAO upgrade path planned |
```

## 4. Threat Model Template

Create `docs/THREAT-MODEL.md` with this structure:

```markdown
# CryptoDuels Threat Model

## Actors

| Actor | Trust Level | Capabilities |
|---|---|---|
| Player | Untrusted | deposit(), withdraw(), no direct duel control |
| Operator | Partially trusted | createDuel(), resolve via VRF — cannot move balances directly |
| VRF Oracle | Trusted (Ronin native) | _fulfillRandomSeed() only — cannot initiate |
| Upgrade Admin (Gnosis Safe) | Trusted (multisig) | upgradeTo() — requires 2-of-3 signers |
| Pauser | Trusted (operator or admin) | pause()/unpause() — cannot pause withdraw or cancel |

## Attack Surfaces

### External Calls
- `USDC.transferFrom()` — player → vault on deposit
- `USDC.transfer()` — vault → player on withdrawal
- VRF oracle callback — `_fulfillRandomSeed(bytes32, uint256)`

### Privileged Operations
- `createDuel()` — OPERATOR_ROLE only
- `cancelDuel()` — OPERATOR_ROLE or player (after timeout)
- `pause()` / `unpause()` — PAUSER_ROLE only
- `upgradeTo()` — upgrade admin (Gnosis Safe) only

### Economic Attack Vectors
- Front-running duel creation to manipulate matchmaking
- Griefing via repeated duel creation without resolution
- Fee manipulation through rounding in edge-case entry amounts

## Out of Scope
- Ronin bridge security
- USDC issuer (Circle) blacklist decisions
- VRF oracle liveness / randomness quality
- Frontend or backend worker code
```

## 5. Slither Config for CryptoDuels

Create `.slither.json` in `contracts/`:

```json
{
  "detectors_to_exclude": [
    "naming-convention",
    "solc-version",
    "low-level-calls"
  ],
  "exclude_dependencies": true,
  "filter_paths": [
    "node_modules",
    "test",
    "deploy",
    "lib"
  ],
  "solc_remaps": [],
  "compile_force_framework": "hardhat"
}
```

Run upgradeability check separately:

```bash
# Check UUPS storage layout and initialize safety
slither-check-upgradeability contracts/src/Vault.sol Vault \
  --proxy-filename contracts/src/Vault.sol \
  --proxy-name VaultProxy

# Full static analysis
slither . --config-file .slither.json --json slither-output.json

# Print call graph (useful to include in audit docs)
slither . --print call-graph

# Print inheritance tree
slither . --print inheritance-graph
```

## 6. Mythril Commands for CryptoDuels

```bash
# Analyze Vault (increase execution timeout for complex contract)
myth analyze contracts/src/Vault.sol \
  --solv 0.8.28 \
  --execution-timeout 300 \
  --max-depth 12 \
  -o json > mythril-vault.json

# Analyze GameResolver
myth analyze contracts/src/GameResolver.sol \
  --solv 0.8.28 \
  --execution-timeout 180 \
  -o json > mythril-resolver.json
```

## 7. Coverage Report Command

```bash
cd contracts

# Generate coverage (Hardhat)
npx hardhat coverage

# Output: coverage/lcov.info + coverage/index.html
# Share lcov.info with auditors or host coverage/index.html
```

Target: **≥ 90% line coverage, ≥ 80% branch coverage** before engagement.

## 8. Scope Document Template

Send this to audit firms on first contact:

```
## CryptoDuels Audit Scope

**Repository:** https://github.com/org/cryptoduels
**Branch:** main
**Commit hash:** [tag before freeze, e.g. abc1234]

### In-Scope Contracts

| File | nSLOC (approx) | Description |
|---|---|---|
| contracts/src/Vault.sol | ~300 | USDC escrow, deposits, withdrawals, fee distribution |
| contracts/src/GameResolver.sol | ~150 | VRF callback, seed-to-result, duel resolution |
| contracts/src/interfaces/IVault.sol | ~40 | Vault interface |
| contracts/src/interfaces/IGameResolver.sol | ~30 | Resolver interface |

**Total approx. nSLOC: ~520**

### Out of Scope
- OpenZeppelin contracts (imported dependencies)
- Ronin VRF oracle contract
- Frontend (Next.js)
- Backend worker (Node.js)

### Chain
- Ronin (EVM-compatible, Chain ID 2020)
- Solidity 0.8.28, UUPS proxy pattern

### Key Concerns
1. USDC escrow accounting invariant
2. UUPS upgrade authorization (no unauthorized upgrades)
3. VRF late-callback safety (duel may be cancelled when callback arrives)
4. Operator role scope (cannot directly move player balances)

### Documentation Provided
- docs/ARCHITECTURE.md
- docs/SECURITY.md (invariants + accepted risks)
- docs/THREAT-MODEL.md
- Test suite with coverage report
- Slither output (pre-filtered)
```
