# Audit Preparation — Deep Dive Reference

Full engagement process, NatSpec templates, audit-ready repo structure, pre-audit self-check tools.
Load this file only when actively preparing for an external audit engagement.

## Audit-Ready Repo Structure

```
contracts/
  src/
    Vault.sol              — production only, no test helpers
    GameResolver.sol
    interfaces/
      IVault.sol
      IGameResolver.sol
  test/
    Vault.test.ts
    GameResolver.test.ts
    invariants/            — Echidna/Foundry invariant tests
  deploy/
    001_deploy_vault.ts
    002_deploy_resolver.ts
  docs/
    SECURITY.md            — invariants, threat model, known risks
    ARCHITECTURE.md        — component diagram, trust boundaries
    THREAT-MODEL.md        — actors, capabilities, attack vectors
  .slither.json            — Slither config (filter false positives)
  hardhat.config.ts
  coverage/                — lcov report generated before engagement
```

Do not include test helpers, mock contracts, or migration scripts in the audit scope.

---

## Pre-Audit Self-Check Tool List

Run these tools and **fix all findings** before contacting audit firms. Auditors who find issues that automated tools would have caught interpret this as low code quality.

| Tool | Type | Command | What it catches |
|---|---|---|---|
| Slither | Static analysis | `slither . --config-file .slither.json` | 80+ vuln classes, reentrancy, access control |
| Mythril | Symbolic execution | `myth analyze src/Vault.sol --solv 0.8.28` | Deep path analysis, integer issues |
| Aderyn | Static analysis (Rust) | `aderyn .` | Low false-positive static analysis |
| solidity-coverage | Coverage | `npx hardhat coverage` | Line/branch coverage report |
| hardhat gas-reporter | Gas | `REPORT_GAS=true npx hardhat test` | Gas baseline for auditors |
| slither-check-upgradeability | UUPS check | `slither-check-upgradeability src/Vault.sol Vault` | Storage collisions, initialize safety |

Install:
```bash
pip install slither-analyzer mythril
cargo install aderyn
```

Count nSLOC:
```bash
find src -name '*.sol' | xargs grep -v '^\s*//' | grep -v '^\s*$' | wc -l
```

---

## Engagement Process (12 steps)

1. **Initial contact** — Send repo link, brief description, scope document, estimated nSLOC
2. **NDA** — Sign NDA before sharing unpublished code
3. **Scope review** — Auditors review docs, estimate time, confirm in/out-of-scope
4. **Quote** — Receive pricing and timeline; negotiate if needed
5. **Letter of Engagement** — Sign LoE, pay deposit (typically 50% upfront)
6. **Code freeze** — Tag the commit hash; no changes to in-scope contracts during audit
7. **Kickoff call** — Walk auditors through architecture, known risks, areas of concern
8. **Weekly syncs** — Answer questions, clarify design intent
9. **Draft report** — Receive preliminary findings (confidential)
10. **Remediation** — Fix findings; see remediation workflow below
11. **Re-review** — Auditors verify fixes; issue final report
12. **Publish** — Share report publicly; required for exchange listings

---

## Per-Finding Remediation Workflow

1. Reproduce using auditor's PoC (or write one)
2. Fix in a dedicated branch — one fix per PR for auditor review clarity
3. Add or update test that covers the fixed path
4. Link PR to finding in the response document
5. Submit fixes to auditors for re-review

Do not batch-fix multiple critical findings in one commit — introduces regression risk.

---

## CryptoDuels Critical Audit Areas

| Area | Key risks | Location |
|---|---|---|
| USDC escrow accounting | `sum(balances) + sum(escrows) == USDC.balanceOf(contract)` | `Vault.sol` |
| `inDuel` mapping | Double-entry prevention | `Vault.sol` |
| Fee calculation | `fee = (2 × entryAmount × feeBps) / 10000` — rounding, precision | `Vault.sol` |
| VRF callback | Late callback after duel cancelled | `GameResolver.sol` |
| UUPS `_authorizeUpgrade` | Only multisig can upgrade | `Vault.sol` |
| Operator permissions | Operator submits duels but cannot touch balances | `Vault.sol` |
| `withdraw()` pausability | MUST remain callable even when paused | `Vault.sol` |
| `cancelDuel()` pausability | MUST remain callable even when paused | `Vault.sol` |
| `initialize()` race condition | `_disableInitializers()` in constructor | Both contracts |

---

## NatSpec Templates

**Function-level:**
```solidity
/// @notice Deposit USDC into the vault. Caller's balance is credited.
/// @dev Uses exact approval pattern — caller must approve this contract
///      for exactly `amount` before calling. Emits Deposited event.
/// @param amount Amount of USDC (6 decimals) to deposit.
/// @custom:security No reentrancy risk — state updated before transfer.
function deposit(uint256 amount) external nonReentrant whenNotPaused {
```

**Contract-level:**
```solidity
/// @title CryptoDuels Vault
/// @author CryptoDuels Team
/// @notice Escrow contract for USDC deposits, duel entries, and withdrawals.
/// @dev UUPS upgradeable proxy. Operator role submits duel creation and
///      resolution. VRF callback resolves randomness. Only USDC (6 dec).
/// @custom:security See docs/SECURITY.md for invariants and threat model.
contract Vault is UUPSUpgradeable, AccessControlUpgradeable, ReentrancyGuardUpgradeable {
```

Tags: `@notice` (end-user), `@dev` (developer detail), `@param`, `@return`, `@inheritdoc`, `@custom:security`

---

## Anti-Patterns

| Anti-pattern | Why it's a problem |
|---|---|
| No NatSpec on public functions | Auditors cannot distinguish intent from implementation |
| Auditing unfinished code | Findings become stale before they're fixed |
| No test suite | Auditors spend time validating basics |
| `require` strings instead of custom errors | Signals outdated codebase |
| Deploying before remediation | Critical/High findings = users still at risk |
| Ignoring Informational findings | Often signal architectural weaknesses |
| Publishing partial audit (cherry-picked) | Destroys trust; auditors often prohibit this |
| Single EOA as upgrade admin | Key compromise = instant contract takeover |
| Skipping re-review after fixes | Fixes can introduce new bugs |
| No code freeze during audit | Changes invalidate findings |
