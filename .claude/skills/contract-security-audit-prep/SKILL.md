---
name: contract-security-audit-prep
description: >-
  Preparing CryptoDuels smart contracts for third-party security audit.
  Documentation requirements (NatSpec, invariants, threat model),
  audit-ready repo structure, pre-audit self-check (Slither, Mythril),
  scope definition and LOC estimation, audit firm selection and pricing,
  engagement timeline, Ronin ecosystem audit requirement, and
  post-audit remediation workflow.
  Triggers on audit, security audit, audit prep, NatSpec, threat model,
  audit firm, Slither, pre-audit, remediation, audit scope.
trigger: "cuando se prepara el proyecto para auditoría de seguridad externa"
scope: contracts
auto_invoke:
  - "Preparing contracts for external security audit"
  - "Writing NatSpec documentation for audit"
  - "Running pre-audit automated security checks"
  - "Selecting audit firm and defining scope"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/*.sol"
    - "**/docs/SECURITY.md"
    - "**/.slither*"
  priority: 65
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/audit-checklist.md` — load only when running through the pre-audit checklist or filling out audit documentation
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Contract Security Audit Preparation

## Why Audit

CryptoDuels holds user USDC in escrow on-chain. A single critical vulnerability can drain the entire contract. Ronin ecosystem projects — including Sky Mavis's own contracts — are all third-party audited before mainnet launch. Exchanges, investors, and institutional users require a published audit report before engaging. This is non-negotiable before mainnet deployment.

The $625M Ronin Bridge hack (2022) and $3.35B stolen across Web3 in 2025 illustrate what one unreviewed bug costs.

## Audit Timeline

```
Pre-audit prep        Engagement           Audit            Post-audit        Deploy
(2–4 weeks)           (1–2 weeks)       (2–6 weeks)        (1–2 weeks)
     |                     |                 |                   |              |
[NatSpec +]     [Scope + quote +]   [Auditors review] [Fix findings +]  [Mainnet]
[tests +    ]   [NDA + kickoff  ]   [Weekly syncs   ] [re-review      ]
[Slither run]   [code freeze    ]   [Draft report   ] [Final report   ]
```

Total calendar time from prep-start to deploy: **8–14 weeks minimum**. Top-tier firms have 2–3 month waiting lists — start engagement **before code is 100% complete** (85–90% is sufficient for scoping).

## Documentation Package

Auditors need a complete picture before they start. Provide all of these:

| Document | Location | Status needed |
|---|---|---|
| NatSpec on all public/external functions | `contracts/src/*.sol` | All functions annotated |
| Architecture overview | `docs/ARCHITECTURE.md` | Exists — keep updated |
| Security invariants | `docs/SECURITY.md` | All invariants listed |
| Threat model | `docs/THREAT-MODEL.md` | Create before engagement |
| Known issues / accepted risks | `docs/SECURITY.md` | Documented with rationale |
| Test suite + coverage report | `contracts/test/` | >90% line coverage |
| Deploy and upgrade procedure | `contracts/deploy/` | Documented scripts |
| Operator role permissions | inline + threat model | Full access control matrix |

## NatSpec Standards

All `public` and `external` functions require NatSpec. Use `///` style.

```solidity
/// @notice Deposit USDC into the vault. Caller's balance is credited.
/// @dev Uses exact approval pattern — caller must approve this contract
///      for exactly `amount` before calling. Emits Deposited event.
/// @param amount Amount of USDC (6 decimals) to deposit.
/// @custom:security No reentrancy risk — state updated before transfer.
function deposit(uint256 amount) external nonReentrant whenNotPaused {
```

```solidity
/// @notice Withdraw available USDC balance. Cannot be paused.
/// @dev `inDuel` mapping prevents withdrawal while player is in active duel.
///      Uses pull pattern — no push to external addresses.
/// @param amount Amount of USDC (6 decimals) to withdraw.
/// @custom:security CEI pattern enforced. withdraw() is unpauseable by design.
function withdraw(uint256 amount) external nonReentrant {
```

Contract-level NatSpec:

```solidity
/// @title CryptoDuels Vault
/// @author CryptoDuels Team
/// @notice Escrow contract for USDC deposits, duel entries, and withdrawals.
/// @dev UUPS upgradeable proxy. Operator role submits duel creation and
///      resolution. VRF callback resolves randomness. Only USDC (6 dec).
/// @custom:security See docs/SECURITY.md for invariants and threat model.
contract Vault is UUPSUpgradeable, AccessControlUpgradeable, ReentrancyGuardUpgradeable {
```

Tags reference: `@notice` (end-user readable), `@dev` (developer detail), `@param`, `@return`, `@inheritdoc`, `@custom:security` (audit focus areas).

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

Do not include test helpers, mock contracts, or migration scripts in the audit scope unless specifically requested.

## Pre-Audit Self-Check

Run these tools and **fix all findings** before contacting audit firms. Auditors who find issues that automated tools would have caught interpret this as low code quality — it raises their estimate.

| Tool | Type | Command | What it catches |
|---|---|---|---|
| Slither | Static analysis | `slither . --config-file .slither.json` | 80+ vuln classes, reentrancy, access control, etc. |
| Mythril | Symbolic execution | `myth analyze src/Vault.sol --solv 0.8.28` | Deep path analysis, integer issues, selfdestruct |
| Aderyn | Static analysis (Rust) | `aderyn .` | Low false-positive static analysis |
| solidity-coverage | Coverage | `npx hardhat coverage` | Line/branch coverage report |
| hardhat gas-reporter | Gas | `REPORT_GAS=true npx hardhat test` | Gas baseline for auditors |
| slither-check-upgradeability | UUPS check | `slither-check-upgradeability src/Vault.sol Vault` | Storage collisions, initialize safety |

Install Slither: `pip install slither-analyzer`
Install Mythril: `pip install mythril`
Install Aderyn: `cargo install aderyn`

See `references/audit-checklist.md` for the `.slither.json` config and pre-audit checklist.

## Scope Definition

Define scope precisely before first contact with audit firms. Vague scope = inaccurate quotes.

**In-scope (CryptoDuels):**

| Contract | Purpose | Est. nSLOC |
|---|---|---|
| `Vault.sol` | Deposits, escrows, fees, withdrawals | ~300 |
| `GameResolver.sol` | VRF callback, seed→result mapping | ~150 |
| `interfaces/IVault.sol` | Public interface | ~40 |
| `interfaces/IGameResolver.sol` | Public interface | ~30 |

**Out-of-scope:**
- OpenZeppelin contracts (UUPSUpgradeable, AccessControl, ReentrancyGuard)
- Ronin VRF oracle (`0x16a62...` / `0xa60c...`) — third-party
- Frontend, backend worker, WebSocket protocol

Count nSLOC:
```bash
# In contracts/
find src -name '*.sol' | xargs grep -v '^\s*//' | grep -v '^\s*$' | wc -l
```

Pricing scales with nSLOC. CryptoDuels scope (~520 nSLOC) is **small** — well-suited for a competitive audit or boutique firm engagement ($15K–$40K range).

## Audit Firm Selection

| Firm | Model | EVM specialty | Est. price (our scope) | Timeline |
|---|---|---|---|---|
| **Cyfrin** | Private audit | EVM, DeFi, modern patterns | $15K–$35K | 2–4 weeks |
| **Sherlock** | Competitive contest | EVM, DeFi | $20K–$50K prize pool | 2–3 weeks |
| **Code4rena** | Competitive contest | EVM broad | $15K–$40K prize pool | 1–2 weeks |
| **OpenZeppelin** | Private audit | OZ stack, proxies | $60K–$150K | 4–8 weeks |
| **Trail of Bits** | Private audit | Crypto, ZK, EVM | $80K–$200K | 6–12 weeks |
| **Hacken** | Private audit | EVM, DeFi | $10K–$30K | 2–4 weeks |
| **Dedaub** | Private audit | EVM, storage analysis | $20K–$60K | 3–6 weeks |

**Recommendation for CryptoDuels:** Cyfrin or a Sherlock/Code4rena contest. Small scope, modern Solidity, no novel cryptography — contest breadth finds more issues per dollar at this scale. Budget $20K–$45K for audit + one remediation review.

Trail of Bits and OpenZeppelin are overkill for ~520 nSLOC of standard EVM patterns. Use them if TVL > $10M or if adding ZK.

## Engagement Process

1. **Initial contact** — Send repo link, brief description, scope document, estimated nSLOC
2. **NDA** — Sign NDA before sharing unpublished code
3. **Scope review** — Auditors review docs, estimate time, confirm in/out-of-scope
4. **Quote** — Receive pricing and timeline; negotiate if needed
5. **Letter of Engagement** — Sign LoE, pay deposit (typically 50% upfront)
6. **Code freeze** — Tag the commit hash; no changes to in-scope contracts during audit
7. **Kickoff call** — Walk auditors through architecture, known risks, areas of concern
8. **Weekly syncs** — Answer questions, clarify design intent
9. **Draft report** — Receive preliminary findings (confidential)
10. **Remediation** — Fix findings; see section below
11. **Re-review** — Auditors verify fixes; issue final report
12. **Publish** — Share report publicly; required for exchange listings and user trust

## Post-Audit Remediation

Draft report findings come with severity levels. Response required for each:

| Severity | Meaning | Required response |
|---|---|---|
| **Critical** | Funds can be drained | Fix before re-review. No exceptions. |
| **High** | Significant loss risk or privilege escalation | Fix before re-review. |
| **Medium** | Partial loss or degraded function | Fix or formally acknowledge with documented rationale. |
| **Low** | Best practice violation, minor risk | Fix or acknowledge. |
| **Informational** | Gas, style, suggestion | Address at discretion. |

Workflow per finding:
1. Reproduce using auditor's PoC (or write one)
2. Fix in a dedicated branch — one fix per PR for auditor review clarity
3. Add or update test that covers the fixed path
4. Link PR to finding in the response document
5. Submit fixes to auditors for re-review
6. Auditors mark each finding: **Fixed / Partially Fixed / Acknowledged / Disputed**

Do not batch-fix multiple critical findings in one commit — makes re-review harder and introduces regression risk.

## CryptoDuels Specific Audit Scope

Critical areas auditors will focus on for this project:

| Area | Key risks | Location |
|---|---|---|
| USDC escrow accounting | `sum(balances) + sum(escrows) == USDC.balanceOf(contract)` invariant | `Vault.sol` |
| `inDuel` mapping | Player locked into one duel at a time — double-entry prevention | `Vault.sol` |
| Fee calculation | `fee = (2 × entryAmount × feeBps) / 10000` — rounding, precision | `Vault.sol` |
| VRF callback | Late callback after duel cancelled — `duel.status == ACTIVE` check | `GameResolver.sol` |
| UUPS `_authorizeUpgrade` | Only multisig can upgrade — no EOA admin | `Vault.sol` |
| Operator permissions | Operator submits duels but cannot touch balances — role separation | `Vault.sol` |
| `withdraw()` pausability | MUST remain callable even when contract is paused | `Vault.sol` |
| `cancelDuel()` pausability | MUST remain callable even when contract is paused | `Vault.sol` |
| `initialize()` race condition | `_disableInitializers()` in constructor — prevent uninitialized takeover | Both contracts |

## Anti-Patterns

| Anti-pattern | Why it's a problem |
|---|---|
| No NatSpec on public functions | Auditors cannot distinguish intent from implementation — miss logic bugs |
| Auditing unfinished code | Findings become stale before they're fixed; wastes auditor time and your money |
| No test suite | Auditors spend time validating basics instead of finding deep vulnerabilities |
| `require` strings instead of custom errors | Gas waste; also signals outdated codebase to auditors |
| Deploying before remediation | Critical/High findings mean the audit is irrelevant — users are still at risk |
| Ignoring Informational findings | Often signal architectural weaknesses that become exploitable under composition |
| Publishing partial audit (cherry-picked) | Destroys trust; auditors often prohibit this — publish the full report |
| Single EOA as upgrade admin | Key compromise = instant contract takeover; use Gnosis Safe multisig |
| Skipping re-review after fixes | Fixes can introduce new bugs; re-review confirms resolution |
| No code freeze during audit | Changes invalidate findings; auditors may refuse to continue |

## Reference Map

| Skill / Doc | When to use |
|---|---|
| `defi-security` | Specific vulnerability patterns (reentrancy, oracle, flash loan) |
| `solidity-testing` | Test suite structure, loadFixture, coverage targets |
| `gnosis-safe-multisig` | Setting up multisig for upgrade admin before audit |
| `docs/SECURITY.md` | Invariants and known risks list — share with auditors |
| `docs/ARCHITECTURE.md` | Architecture doc — provide to auditors at kickoff |
| `references/audit-checklist.md` | Step-by-step pre-audit checklist and templates |
