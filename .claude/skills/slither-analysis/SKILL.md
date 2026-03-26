---
name: slither-analysis
description: >-
  Run and interpret Slither static analysis on CryptoDuels Solidity contracts.
  Covers: detector configuration, false positive handling for UUPS proxies,
  Ronin-specific patterns, triage of findings by severity.
triggers:
  - slither
  - static analysis
  - security scan solidity
  - vulnerability scan contracts
verified: 2026-03-26
auto_invoke:
  - "run slither on contracts"
  - "static analysis solidity"
  - "security scan smart contracts"
  - "triage slither findings"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# Slither Analysis for CryptoDuels

> Static analysis is the first line of defense. Run Slither early, run it often, but know what to trust and what to ignore.

## Prerequisites

- **Python 3.10+** installed
- **slither-analyzer** installed: `pip3 install slither-analyzer`
- **solc 0.8.28** selected: `solc-select install 0.8.28 && solc-select use 0.8.28`
- Contracts compile cleanly: `cd contracts && npx hardhat compile` must succeed before running Slither

---

## When to Run

| Trigger | Why |
|---------|-----|
| Before every PR that touches `.sol` files | Catch regressions before review |
| After UUPS upgrade implementation | Verify storage layout compatibility, no unprotected upgrade paths |
| Before testnet deploy (Saigon) | Last automated gate before on-chain code |
| Before mainnet deploy | Mandatory — no exceptions |
| After adding new game resolver | New VRF callback paths may introduce reentrancy |
| After modifying fee logic | Arithmetic issues, rounding, overflow |

---

## Running Slither

### Basic run (all detectors)

```bash
cd contracts && slither .
```

### With specific detectors (focused scan)

```bash
cd contracts && slither . --detect reentrancy-eth,reentrancy-no-eth,unprotected-upgrade,arbitrary-send-erc20
```

### Exclude OpenZeppelin false positives

```bash
cd contracts && slither . --exclude-dependencies
```

### Human-readable summary

```bash
cd contracts && slither . --print human-summary
```

### JSON output for CI or structured review

```bash
cd contracts && slither . --json slither-output.json
```

### Upgradeability check (UUPS-specific)

```bash
cd contracts && slither-check-upgradeability . CryptoDuelsVault --proxy-filename contracts/CryptoDuelsVault.sol
```

### Recommended dev command (daily use)

```bash
cd contracts && slither . --exclude-dependencies --filter-paths "node_modules|lib" --json slither-output.json
```

---

## Configuration File

Create `contracts/slither.config.json` for reproducible runs:

```json
{
  "filter_paths": [
    "node_modules",
    "lib",
    "@openzeppelin"
  ],
  "exclude_dependencies": true,
  "detectors_to_exclude": [
    "pragma",
    "solc-version"
  ],
  "solc_remaps": [
    "@openzeppelin/=node_modules/@openzeppelin/"
  ]
}
```

With config in place, simply run:

```bash
cd contracts && slither .
```

Slither auto-reads `slither.config.json` from the working directory.

---

## Critical Detectors for CryptoDuels

### High Severity — Must Fix Before Merge

| Detector | What It Finds | CryptoDuels Relevance |
|----------|---------------|----------------------|
| `reentrancy-eth` | Reentrancy on ETH/token transfers | `withdraw()`, `cancelDuel()` — external calls before state updates |
| `reentrancy-no-eth` | Reentrancy without ETH transfers | State changes in `_fulfillRandomSeed` VRF callback |
| `unprotected-upgrade` | UUPS upgrade callable by anyone | Our UUPS proxy pattern — `_authorizeUpgrade` must have `onlyOwner` |
| `arbitrary-send-erc20` | Unauthorized `transferFrom` calls | USDC handling — `msg.sender` must be validated as `from` |
| `unchecked-transfer` | Transfer return value not checked | SafeERC20 mitigates, but verify all USDC calls use it |
| `controlled-delegatecall` | User-controlled `delegatecall` target | UUPS proxy — OZ implementation is safe, custom code is not |
| `arbitrary-send-eth` | Unprotected ETH sends | VRF fee refunds, operator withdrawals |
| `suicidal` | Unprotected `selfdestruct` | Not applicable on Ronin (disabled), but flag anyway |

### Medium Severity — Evaluate Before Merge

| Detector | What It Finds | CryptoDuels Relevance |
|----------|---------------|----------------------|
| `reentrancy-benign` | Reentrancy with no harmful effect | May still indicate CEI pattern violations |
| `tx-origin` | `tx.origin` used for auth | Must never appear — use `msg.sender` only |
| `locked-ether` | ETH stuck in contract with no withdraw | VRF fee handling — contract receives ETH for VRF `msg.value` |
| `erc20-interface` | Non-standard ERC20 interface | USDC interaction — we depend on standard interface |
| `domain-separator-collision` | EIP-712 domain collision | Permit/approval flows if added later |
| `divide-before-multiply` | Precision loss from integer division | Fee calculation: `fee = (2 * entryAmount * feeBps) / 10000` — order matters |
| `unused-return` | Return value of external call ignored | All USDC transfer results must be captured |

### Low / Informational — Review but Rarely Block

| Detector | What It Finds | CryptoDuels Relevance |
|----------|---------------|----------------------|
| `naming-convention` | Non-standard naming | `__gap` storage gaps are intentional — false positive |
| `missing-zero-check` | No zero-address validation on params | We use `initialize()` not constructor — different pattern |
| `reentrancy-events` | Events emitted after external calls | May indicate CEI violation, usually benign |
| `too-many-digits` | Large numeric literals | Tier amounts in wei — expected, not a bug |
| `dead-code` | Unreachable functions | May indicate unused game resolvers |

---

## False Positives to Expect

CryptoDuels uses UUPS proxies with OpenZeppelin, which triggers several known false positives:

### 1. `unprotected-upgradeable-contract` on OZ base contracts

**What Slither says:** "Anyone can delete the contract with UUPSUpgradeable.upgradeTo()"

**Why it's false:** `_authorizeUpgrade` is overridden with `onlyOwner`. The `initializer` modifier protects `initialize()`. Slither checks for the word "Proxy" in contract names and misidentifies patterns.

**Fix:** Use `--exclude-dependencies` to suppress OZ internals.

### 2. `controlled-delegatecall` on ERC1967 internals

**What Slither says:** Delegatecall target is user-controlled in ERC1967Upgrade.

**Why it's false:** This is the standard UUPS upgrade mechanism. The target is validated through `_authorizeUpgrade`.

**Fix:** Suppress with `--exclude-dependencies`. Verify custom contracts do NOT add their own `delegatecall`.

### 3. `pragma` version warnings

**What Slither says:** Version constraint too loose, use a specific version.

**Why it's false:** We pin `pragma solidity 0.8.28` — not a range. Slither sometimes misreads.

**Fix:** Exclude with `--exclude pragma` or ignore in triage.

### 4. `naming-convention` on storage gaps

**What Slither says:** Variable `__gap` does not follow naming convention.

**Why it's false:** `__gap` is the standard OpenZeppelin convention for proxy storage gaps.

**Fix:** Ignore or exclude with `--exclude naming-convention`.

### 5. `missing-zero-check` on initializer parameters

**What Slither says:** Missing zero-address check on constructor parameter.

**Why it's false:** We use `initialize()` not constructors. Zero-checks may be intentionally deferred or handled by OZ `initializer` modifier.

**Fix:** Evaluate case-by-case. Add zero-checks where genuinely missing.

---

## Interpreting Results

### Severity Triage Matrix

| Slither Severity | Action | Timeline |
|------------------|--------|----------|
| **High** (red) | Fix immediately. Block deploy and PR merge. | Before next commit |
| **Medium** (orange) | Fix before merge. May be false positive for proxy patterns — verify manually. | Before PR approval |
| **Low** (yellow) | Review in triage. Usually false positives or style issues. | Same sprint |
| **Informational** (blue) | Acknowledge. Document if intentional. | Backlog |
| **Optimization** (green) | Consider if gas savings are significant. | Optional |

### Triage Workflow

1. Run Slither with `--exclude-dependencies` to filter OZ noise
2. Review HIGH findings first — these are almost always real for custom code
3. For MEDIUM: cross-reference with the false positives list above
4. For each finding: confirm whether it's in OUR code or inherited from OZ
5. Document suppressed findings with reason in PR description
6. If a HIGH finding is genuinely a false positive, add a `// slither-disable-next-line <detector>` comment with justification

### Inline Suppression (use sparingly)

```solidity
// slither-disable-next-line reentrancy-eth — CEI pattern verified, SafeERC20 used
function withdraw(uint256 amount) external nonReentrant {
    // ...
}
```

**Rule:** Every inline suppression MUST have a comment explaining why.

---

## CryptoDuels-Specific Checks

Beyond Slither's built-in detectors, manually verify these CryptoDuels invariants after each run:

### Duel Lifecycle

- [ ] `inDuel` mapping is checked in `createDuel()` — prevents double-duel
- [ ] `duel.status == ACTIVE` verified in `_fulfillRandomSeed` — handles late VRF callbacks
- [ ] `duel.status` transitions are monotonic: `PENDING → ACTIVE → RESOLVED` or `PENDING → CANCELLED`

### CEI Pattern in VRF Callback

- [ ] `_fulfillRandomSeed` updates state BEFORE any external calls
- [ ] No token transfers inside the VRF callback itself (credits only, withdraw separate)
- [ ] Winner credit is an internal balance update, not an external transfer

### Fee Calculation

- [ ] Formula matches spec: `fee = (2 * entryAmount * feeBps) / 10000`
- [ ] Multiplication happens BEFORE division (no precision loss)
- [ ] `feeBps` is bounded (e.g., max 1000 = 10%)
- [ ] Fee collected equals `pot - winnerPayout` (no rounding dust leaks)

### Access Control

- [ ] `withdraw()` has `nonReentrant` modifier
- [ ] `cancelDuel()` has `nonReentrant` modifier
- [ ] `withdraw()` and `cancelDuel()` are NEVER pausable (funds must always be recoverable)
- [ ] `_authorizeUpgrade` restricted to `onlyOwner`
- [ ] Operator role is separate from owner role

### USDC Safety

- [ ] ALL USDC interactions use `SafeERC20` (`safeTransfer`, `safeTransferFrom`)
- [ ] No raw `.transfer()` or `.transferFrom()` on USDC
- [ ] Approval amounts are exact (no unlimited approval from contract side)

### Ronin-Specific

- [ ] No `selfdestruct` anywhere in custom code
- [ ] VRF fee sent via `msg.value` (not subscription)
- [ ] `_fulfillRandomSeed(bytes32, uint256)` signature matches Ronin VRF interface (internal override)
- [ ] No hardcoded gas prices — EIP-1559 is active on Ronin

---

## Anti-Patterns

| Anti-Pattern | Why It's Bad | Do Instead |
|--------------|-------------|------------|
| Running without `--exclude-dependencies` | Floods output with 50+ OZ false positives, real issues get buried | Always use `--exclude-dependencies` for triage |
| Ignoring MEDIUM findings | They may be real for custom code even if common false positives for OZ | Evaluate each MEDIUM finding against your own contracts |
| Using `--exclude-informational --exclude-low` in dev | Hides issues that evolve into HIGH when code changes | Show all severities in dev, filter only in CI summary |
| Bulk `// slither-disable` without justification | Creates audit debt, hides real bugs | Every suppression needs a written reason |
| Running on dirty compilation cache | Stale artifacts cause phantom findings | `npx hardhat clean && npx hardhat compile` before Slither |
| Only running Slither before deploy | Late findings are expensive to fix | Run on every PR that touches `.sol` files |
| Trusting Slither alone for UUPS security | Slither misses storage collision, upgrade compatibility | Complement with `slither-check-upgradeability` and manual review |

---

## Custom Detectors (Advanced)

Slither supports custom detectors via Python plugins. For CryptoDuels-specific patterns:

### When to Write a Custom Detector

- Enforcing `inDuel` check in every duel-entry function
- Verifying CEI pattern in all VRF callbacks
- Ensuring `nonReentrant` on every function that transfers USDC
- Checking that fee formula matches the spec

### Custom Detector Skeleton

```python
from slither.detectors.abstract_detector import AbstractDetector, DetectorClassification

class MissingInDuelCheck(AbstractDetector):
    ARGUMENT = "missing-induel-check"
    HELP = "Function creates duel without checking inDuel mapping"
    IMPACT = DetectorClassification.HIGH
    CONFIDENCE = DetectorClassification.HIGH

    WIKI = "https://github.com/cryptoduels/wiki/missing-induel-check"
    WIKI_TITLE = "Missing inDuel Check"
    WIKI_DESCRIPTION = "Detects duel creation without verifying player is not already in a duel"
    WIKI_RECOMMENDATION = "Add require(!inDuel[player]) before creating a duel"

    def _detect(self):
        results = []
        for contract in self.compilation_unit.contracts_derived:
            for function in contract.functions:
                if "createDuel" in function.name or "joinDuel" in function.name:
                    # Check if function reads inDuel mapping
                    has_induel_check = any(
                        "inDuel" in str(node) for node in function.nodes
                    )
                    if not has_induel_check:
                        info = [function, " does not check inDuel mapping\n"]
                        results.append(self.generate_result(info))
        return results
```

Run with: `slither . --detect missing-induel-check` (after registering the plugin).

---

## CI Integration (GitHub Actions)

### Basic workflow step

```yaml
- name: Run Slither
  uses: crytic/slither-action@v0.4.0
  with:
    target: contracts/
    slither-args: --exclude-dependencies --json slither-output.json
    fail-on: high
    sarif: slither.sarif
```

### PR comment with findings

```yaml
- name: Upload SARIF
  uses: github/codeql-action/upload-sarif@v3
  with:
    sarif_file: slither.sarif
  if: always()
```

**Note:** SARIF upload requires the repository to be public or have GitHub Advanced Security enabled.

---

## Printers (Supplementary Analysis)

| Printer | Command | Use Case |
|---------|---------|----------|
| `human-summary` | `slither . --print human-summary` | Quick overview of contract complexity |
| `inheritance-graph` | `slither . --print inheritance-graph` | Visualize UUPS inheritance chain |
| `function-summary` | `slither . --print function-summary` | List all functions with visibility/modifiers |
| `vars-and-auth` | `slither . --print vars-and-auth` | Map state variables to functions that modify them |
| `call-graph` | `slither . --print call-graph` | Trace execution flow through VRF callback |

---

## Quick Reference

```bash
# Full analysis (dev)
cd contracts && slither . --exclude-dependencies

# Focused security scan
cd contracts && slither . --detect reentrancy-eth,reentrancy-no-eth,unprotected-upgrade,arbitrary-send-erc20,unchecked-transfer,controlled-delegatecall,locked-ether

# Pre-deploy check
cd contracts && npx hardhat clean && npx hardhat compile && slither . --exclude-dependencies --json slither-report-$(date +%Y%m%d).json

# UUPS upgrade safety
cd contracts && slither-check-upgradeability . CryptoDuelsVault

# List all available detectors
slither --list-detectors

# List all available printers
slither --list-printers
```
