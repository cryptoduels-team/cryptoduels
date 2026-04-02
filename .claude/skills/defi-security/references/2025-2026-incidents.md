# 2025-2026 Security Incidents & Developments — Deep Dive

Reference for `defi-security` skill. Load only when discussing recent hacks, EIP-7702, or Ronin OP Stack security.

## 1. Bybit Hack (February 21, 2025) — $1.4B

The largest cryptocurrency theft in history. Attributed to North Korea's Lazarus Group.

### Attack Flow

1. **Supply chain compromise**: Attackers infiltrated Safe{Wallet}'s development/cloud infrastructure
2. **Malicious JS injection**: Modified Safe UI code hosted on AWS S3 bucket
3. **Transaction manipulation**: When Bybit initiated a routine ETH cold-to-warm transfer via multisig, the malicious JS altered the transaction payload
4. **`delegatecall` exploit**: Replaced legitimate TX with a `delegatecall` to a pre-deployed attacker contract that introduced `sweepETH` and `sweepERC20` functions
5. **Blind signing**: Hardware wallets displayed only the TX hash, not the decoded payload — signers couldn't see the manipulation
6. **UI restoration**: After signing, the malicious JS restored original TX details to hide the attack
7. **Fund drain**: Attacker's contract drained 401,347 ETH (~$1.46B) without needing further multisig approval

### Root Causes

- **Single point of failure in infrastructure**: Safe UI on centralized AWS S3 = single compromise point
- **No independent TX verification**: Signers trusted the UI instead of verifying raw calldata
- **`delegatecall` in wallet contract**: Allowed arbitrary code execution within the wallet's storage context
- **Blind signing on hardware wallets**: Devices couldn't decode the full transaction for human review
- **Routine complacency**: Frequent cold-to-warm transfers became rubber-stamp approvals

### CryptoDuels Lessons

1. **No arbitrary `delegatecall`**: CryptoDuelsVault MUST NOT contain any user-controlled `delegatecall`. Our contracts don't have this — verify during audit.
2. **Multisig operational security**: When using Gnosis Safe for admin/upgrade operations:
   - Always verify raw TX data against expected calldata on a separate device
   - Never blind-sign upgrade or admin transactions
   - Use offline signing devices for cold wallet operations
3. **Monitor `delegatecall` events**: Set up on-chain monitoring for any unexpected `delegatecall` patterns targeting our proxy
4. **Minimize attack surface**: UUPS upgrade function only callable by DEFAULT_ADMIN_ROLE behind multisig + timelock

### Sources
- [Sygnia Investigation](https://www.sygnia.co/blog/sygnia-investigation-bybit-hack/)
- [NCC Group Analysis](https://www.nccgroup.com/research/in-depth-technical-analysis-of-the-bybit-hack/)
- [Certora: Multisig Security Lessons](https://www.certora.com/blog/bybit-hack-multisig-wallet-security)

---

## 2. EIP-7702 Security Implications (Pectra Fork, May 2025)

### What Changed

EIP-7702 allows EOAs (externally owned accounts) to temporarily execute smart contract code via delegation. This was part of the Pectra hard fork on May 21, 2025.

### Broken Assumptions

| Pattern | Status Post-7702 | Risk |
|---------|-----------------|------|
| `tx.origin == msg.sender` | **BROKEN** — EOAs can now trigger contract logic | Access control bypass |
| `isContract(addr)` / `extcodesize` | **BROKEN** — EOAs with delegation have code | Whitelist bypass |
| "EOAs are simple signers" | **FALSE** — EOAs can batch, delegate, execute | Reentrancy vectors |
| Flash loan protections via `tx.origin` | **BROKEN** — delegation allows same-tx execution | Flash loan amplification |

### Real-World Damage

- **$12M+ drained** via EIP-7702 phishing by August 2025
- **90%+ of observed delegations** linked to malicious sweeper contracts (Wintermute analysis)
- $1.54M drained in a single transaction via fake Uniswap delegation (Aug 2025)
- 80-97% of EIP-7702 delegations were reused sweeper contracts

### CryptoDuels Impact Assessment: LOW

Our contracts do NOT use:
- `tx.origin` for access control
- `isContract()` for any security decision
- Any pattern that assumes EOAs cannot execute code

However, be aware when:
- Reviewing third-party libraries or integrations
- Writing frontend wallet interaction code (delegation abuse potential)
- Evaluating future features that might interact with EIP-7702 wallets

### Mitigations (General)

```solidity
// VULNERABLE post-7702:
require(tx.origin == msg.sender, "No contracts");

// SAFE: Use role-based access control instead
function createDuel(...) external onlyRole(OPERATOR_ROLE) { ... }
```

### Sources
- [Halborn: EIP-7702 Security](https://www.halborn.com/blog/post/eip-7702-security-considerations)
- [Fireblocks: Security First Approach](https://www.fireblocks.com/blog/security-first-approach-to-eip-7702)
- [OpenZeppelin: 2025 Rewind](https://www.openzeppelin.com/news/web3-security-auditors-2025-rewind)

---

## 3. Ronin OP Stack Migration (Q1-Q2 2026)

### Overview

Ronin is transitioning from an independent sidechain to a full Ethereum Layer 2 using Optimism's OP Stack. This is termed Ronin's "Homecoming to Ethereum."

### Timeline

- **Phase 1**: Initial L2 infrastructure setup (Q1 2026)
- **Phase 2**: Final hardfork to full Ethereum-aligned L2 (Q2 2026)

### Security Model Changes

| Aspect | Before (Sidechain) | After (OP Stack L2) |
|--------|--------------------|--------------------|
| **Consensus** | DPoS with Governing Validators | Ethereum L1 security + optimistic rollup |
| **Finality** | ~3s blocks, immediate | Optimistic finality + 7-day challenge window |
| **Verification** | Validator set (22 validators) | Permissionless verification (anyone can validate) |
| **Bridge** | Custom bridge (hacked 2022) | OP Stack native bridge |
| **MEV** | Limited mempool exposure | Sequencer-managed, potentially more MEV |
| **Block time** | ~3 seconds | TBD (OP Stack default ~2s) |

### CryptoDuels Impact

1. **VRF Coordinator**: Address may change post-migration. Verify and update if needed.
2. **Gas model**: EIP-1559 parameters may change. The 20 gwei floor is a Ronin-specific setting that could change post-OP Stack.
3. **Block time assumptions**: If block times change, VRF callback timing and duel timeout logic may need adjustment.
4. **Finality**: With optimistic rollup, "finality" includes a challenge period. Consider whether this affects deposit/withdrawal confirmation logic.
5. **Contract redeployment**: May need fresh deploys on the new L2. Storage migration plan required.
6. **Oracle infrastructure**: Compound DAO already moving from Chainlink to API3 on Ronin (Feb 2026). Monitor oracle ecosystem changes.

### Action Items Pre-Migration

- [ ] Monitor official Ronin announcements for migration timeline
- [ ] Test contracts on OP Stack testnet when available
- [ ] Verify VRF coordinator address post-migration
- [ ] Validate gas estimation logic with new OP Stack parameters
- [ ] Plan contract redeployment or state migration strategy
- [ ] Update RPC endpoints and WebSocket connections

### Sources
- [Ronin Blog: Homecoming](https://roninchain.com/blog/posts/ronins-homecoming-to-ethereum)
- [The Block: Ronin L2 Transition](https://www.theblock.co/post/367152/ethereum-is-back-ronin-chain-to-transition-into-layer-2-citing-network-security-scalability-and-success)

---

## 4. 2025-2026 DeFi Threat Landscape

### Key Statistics

- **$137M** lost in DeFi exploits in 2026 (Q1, Ethereum ecosystem)
- **$1.42B** lost across 149 incidents in 2024
- **80.5%** of stolen funds came from off-chain vectors (2024-2025)
- **55.6%** of all incidents were compromised accounts (not smart contract bugs)
- Flash loan attacks: **83.3%** of eligible exploits in 2024

### Shift to Off-Chain Attacks

The biggest shift in 2025-2026: smart contract bugs are no longer the #1 vector. Off-chain attacks (compromised keys, supply chain, UI manipulation) now dominate. This means:

1. **Operational security** is as critical as code security
2. **Infrastructure hardening** (CI/CD, deployment pipeline, hosting)
3. **Key management** (multisig, hardware wallets, operational procedures)
4. **Dependency management** (pinned versions, SBOM, audit trail)

### AI in Security Tooling

- AI models now flag business logic patterns that rule-based scanners miss
- AI-assisted invariant discovery: automatically identifying protocol rules that must hold
- On-chain monitoring evolving into active defense (auto-pause within 1-2 blocks of attack)
- Formal verification (Certora, Halmos) becoming standard pre-audit requirement

### OpenZeppelin Advisories (2025-2026)

- **GHSA-9rcw-c2f9-2j55** (Jul 2025, Low): `Bytes.lastIndexOf` out-of-bound memory access on empty buffers
- No critical/high advisories affecting CryptoDuels' OZ v5 stack
- OZ completed 900+ audits since 2017; phasing out Defender in favor of open-source tools
- Bug bounty on Immunefi remains active

### Sources
- [Halborn: Top 100 DeFi Hacks 2025](https://www.halborn.com/reports/top-100-defi-hacks-2025)
- [OWASP Smart Contract Top 10](https://owasp.org/www-project-smart-contract-top-10/)
- [OZ Security Advisories](https://github.com/OpenZeppelin/openzeppelin-contracts/security/advisories)
- [OZ 2025 Rewind](https://www.openzeppelin.com/news/web3-security-auditors-2025-rewind)
