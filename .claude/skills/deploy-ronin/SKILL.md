---
name: deploy-ronin
description: >-
  Deployment operations for Ronin blockchain — Saigon testnet and mainnet.
  Pre-deploy checklists, environment setup, post-deploy initialization (setTier, verify config),
  health checks, Sourcify verification, ownership transfer, upgrade deploys, OP Stack L2 migration prep,
  soft launch strategy (TVL cap, tier activation), and Ronin Trusted Domain System (TDS) registration.
  Use when deploying contracts, running post-deploy scripts, setting up .env for deploy,
  verifying on Sourcify, transferring ownership, preparing for L2 migration, or planning mainnet launch.
  Triggers on deploy, deployment, Saigon, mainnet, Ronin, hardhat deploy, Sourcify, verify,
  allowlist, post-deploy, setTier, ownership, upgrade, migration, L2, OP Stack, env, private key,
  faucet, gas price, health check, tier configuration, TVL cap, soft launch, TDS, verified domain.
trigger: "cuando deploys contratos, configures .env, verifiques en Sourcify, o prepares migration L2"
scope: contracts
auto_invoke:
  - "deploy en Saigon/mainnet"
  - "verificar en Sourcify"
  - "configurar post-deploy (setTier, ownership)"
  - "preparar migration L2/OP Stack"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/deploy/**"
    - "**/.env*"
    - "**/hardhat.config.*"
    - "**/deployments/**"
  bashPattern:
    - "hardhat deploy"
    - "hardhat sourcify"
    - "hardhat verify"
  priority: 85
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/env-setup.md` — load only when configuring `.env` for deployment
> - `references/l2-migration-prep.md` — load only when preparing for OP Stack L2 migration
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Deploy Ronin — CryptoDuels Deployment Operations

## Deploy Pipeline Overview

```
Tests 100% → Slither clean → .env configured → Deployer funded →
→ Saigon deploy → Sourcify verify → Health check → Post-deploy init (tiers) →
→ [Mainnet] Allowlist approved → Mainnet deploy → Sourcify verify → Health check →
→ Post-deploy init → Ownership transfer to multisig
```

> **Deploy scripts and hardhat.config**: See `solidity-ronin/SKILL.md` and `solidity-ronin/references/uups-hardhat-deploy.md`. This skill covers the **operational process**, not the script code.

## Prerequisites

| # | Requirement | How to verify |
|---|-------------|---------------|
| 1 | All tests pass | `cd contracts && npx hardhat test` — zero failures |
| 2 | Coverage > 95% on Vault | `npx hardhat coverage` |
| 3 | Gas budgets OK | `REPORT_GAS=true npx hardhat test` |
| 4 | Slither clean (no high/medium) | `slither .` — see `defi-security` skill |
| 5 | Deployer address funded with RON | Saigon: faucet. Mainnet: buy RON |
| 6 | `.env` configured | See [Environment Setup](#environment-setup) |
| 7 | Mainnet only: deployer in allowlist | Contact Sky Mavis — see [Mainnet Deploy](#deploy-mainnet) |

## Environment Setup

Quick reference — full details in [references/env-setup.md](references/env-setup.md).

```env
# === Required for ALL deploys ===
DEPLOYER_PRIVATE_KEY=0x...           # EOA that deploys. NEVER commit.
OPERATOR_ADDRESS=0x...               # Operator EOA (sends createDuel txs)
FEE_RON_ADDRESS=0x...                # 20% fees → RON staking. IMMUTABLE post-deploy.
FEE_TREASURY_ADDRESS=0x...           # 20% fees → treasury. IMMUTABLE post-deploy.
FEE_OPS_ADDRESS=0x...                # 60% fees → operations. Changeable post-deploy.

# === Network-specific (set ONE per deploy) ===
# Saigon testnet
SAIGON_RPC_URL=https://saigon-testnet.roninchain.com/rpc
SAIGON_USDC=0x067FBFf8990c58Ab90BaE3c97241C5d736053F77
SAIGON_VRF=0xa60c1e07fa030e4b49eb54950adb298ab94dd312

# Mainnet
RONIN_RPC_URL=https://api.roninchain.com/rpc
RONIN_USDC=0x0b7007c13325c48911f73a2dad5fa5dcbf808adc
RONIN_VRF=0x16a62a921e7fec5bf867ff5c805b662db757b778
```

**Key security rules:**
- `.env` MUST be in `.gitignore` — NEVER commit
- Mainnet production: use hardware wallet or KMS, not raw private key
- Triple-check fee addresses — `feeReceiverRON` and `feeReceiverTreasury` are **IMMUTABLE** after deploy

## Pre-Deploy Checklist

Run through this checklist before every deploy. Skip nothing.

| # | Item | Command / Verification |
|---|------|----------------------|
| 1 | Tests pass 100% | `cd contracts && npx hardhat test` |
| 2 | Coverage > 95% (Vault) | `npx hardhat coverage` |
| 3 | Gas within budget | `REPORT_GAS=true npx hardhat test` |
| 4 | Slither no high/medium | `slither .` (see `defi-security` skill) |
| 5 | `.env` complete | All vars present, no placeholders |
| 6 | Deployer has RON | Check balance on explorer |
| 7 | Fee addresses correct | Triple-check: RON + Treasury are **IMMUTABLE** |
| 8 | Operator address correct | Can be changed later but verify |
| 9 | USDC address matches network | Saigon ≠ Mainnet — see table above |
| 10 | VRF coordinator matches network | Saigon ≠ Mainnet — see table above |
| 11 | `deployments/` clean or backed up | Old artifacts won't conflict |

## Deploy Saigon (Testnet)

### Step 1: Fund deployer

Get testnet RON from the faucet: `https://faucet.roninchain.com` (5 requests/day limit).

### Step 2: Deploy

```bash
cd contracts
npx hardhat deploy --network saigon --gasprice 20000000000
```

**`--gasprice 20000000000` is MANDATORY on Ronin.** EIP-1559 floor is 20 gwei. Hardhat's provider sometimes ignores the config value — the CLI flag forces it.

### Step 3: Verify on Sourcify

```bash
npx hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network saigon
```

**Trailing slash is MANDATORY** — without `/` it returns 404.

### Step 4: Commit artifacts

```bash
git add deployments/saigon/
git commit -m "chore(deploy): add Saigon deployment artifacts"
```

The `deployments/` directory contains proxy addresses and implementation addresses needed for future upgrades. Always commit these.

> **Deploy script details**: See `solidity-ronin/references/uups-hardhat-deploy.md` for the full hardhat-deploy UUPS pattern. Do NOT write deploy scripts here.

## Post-Deploy Initialization

After deploy, the contract is live but has no tiers configured. Run these scripts:

### 1. Configure Tiers

```typescript
// scripts/post-deploy/001_set_tiers.ts — key logic:
const vault = await ethers.getContract("CryptoDuelsVault");
await (await vault.setTier(1, ethers.parseUnits("5", 6), 400, true)).wait();   // 5 USDC, 4%
await (await vault.setTier(2, ethers.parseUnits("25", 6), 300, true)).wait();  // 25 USDC, 3%
await (await vault.setTier(3, ethers.parseUnits("100", 6), 200, true)).wait(); // 100 USDC, 2%
```

Run: `npx hardhat run scripts/post-deploy/001_set_tiers.ts --network saigon`

### 2. Verify Configuration

```typescript
// scripts/post-deploy/002_verify_config.ts — reads and logs:
// owner, operator, usdc, vrfCoordinator, feeReceiverRON/Treasury/Ops,
// and tiers(1..3) { amount, feeBps, active }
```

Run: `npx hardhat run scripts/post-deploy/002_verify_config.ts --network saigon`

## Health Check Post-Deploy

After initialization, verify everything works on-chain:

| # | Check | How | Expected |
|---|-------|-----|----------|
| 1 | Proxy responds | Call `vault.owner()` | Returns deployer address |
| 2 | Implementation correct | `vault.getAddress()` matches `deployments/` artifact | Proxy address, not impl |
| 3 | Tiers configured | `vault.tiers(1)`, `.tiers(2)`, `.tiers(3)` | Amount + feeBps + active=true |
| 4 | VRF connected | `vault.vrfCoordinator()` | Matches network VRF address |
| 5 | USDC correct | `vault.usdc()` | Matches network USDC address |
| 6 | Sourcify green | Check contract on Saigon/mainnet explorer | "Verified" badge visible |
| 7 | Functional test | Deposit 1 USDC → withdraw → check balance | Balance restored (minus no fee) |
| 8 | Invariant check | `sum(balances) + sum(escrows) == USDC.balanceOf(vault)` | Must hold true |

## Deploy Mainnet

### Differences from Saigon

| Aspect | Saigon | Mainnet |
|--------|--------|---------|
| Funding | Faucet (free) | Buy RON |
| Allowlist | Not required | **REQUIRED** — contact Sky Mavis |
| RPC | Public OK | Dedicated provider recommended (100/s limit on public) |
| Ownership | Deployer keeps | Transfer to multisig (Gnosis Safe on Ronin) |
| Fee addresses | Test addresses | Production addresses — IMMUTABLE, triple-check |

### Mainnet Allowlist

Before deploying to mainnet, the deployer address must be whitelisted by Sky Mavis:

1. Prepare deployer EOA address
2. Contact Sky Mavis through official channels (Discord / partner program)
3. Provide: deployer address, contract description, audit report
4. Wait for confirmation before attempting deploy

Deploying without allowlist will fail with a revert.

### Mainnet Deploy Steps

```bash
cd contracts
# 1. Deploy
npx hardhat deploy --network ronin --gasprice 20000000000

# 2. Verify
npx hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network ronin

# 3. Post-deploy init (same scripts, different network)
npx hardhat run scripts/post-deploy/001_set_tiers.ts --network ronin
npx hardhat run scripts/post-deploy/002_verify_config.ts --network ronin

# 4. Commit artifacts
git add deployments/ronin/
git commit -m "chore(deploy): add mainnet deployment artifacts"
```

### Ownership Transfer (Mainnet Only)

After verifying everything works, transfer ownership to a multisig:

```typescript
// scripts/post-deploy/003_transfer_ownership.ts — key logic:
const vault = await ethers.getContract("CryptoDuelsVault");
const MULTISIG = process.env.MULTISIG_ADDRESS!;
await (await vault.transferOwnership(MULTISIG)).wait();
// Verify: await vault.owner() === MULTISIG
```

## Upgrade Deploy

Process for deploying CryptoDuelsVaultV2 (or any upgrade):

### Pre-upgrade checklist

| # | Item | Details |
|---|------|---------|
| 1 | Storage layout: append only | NEVER reorder, remove, or change types of existing storage variables |
| 2 | No new `initialize()` needed | Or add `reinitializer(2)` if new init logic required |
| 3 | Upgrade tests pass | See `solidity-testing` skill for upgrade test patterns |
| 4 | `deployments/` artifacts present | From original deploy — needed to detect existing proxy |

### Steps

```bash
# 1. Deploy V2 implementation (hardhat-deploy detects existing proxy)
npx hardhat deploy --network saigon --tags CryptoDuelsVaultV2

# 2. Verify new implementation
npx hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network saigon

# 3. Verify storage preserved
npx hardhat run scripts/post-deploy/002_verify_config.ts --network saigon

# 4. Repeat on mainnet (multisig must execute upgrade via Gnosis Safe)
```

> **Upgrade script pattern**: See `solidity-ronin/references/uups-hardhat-deploy.md` for the hardhat-deploy upgrade detection mechanism.

**Mainnet upgrades**: If ownership was transferred to multisig, the upgrade transaction must be proposed and executed through Gnosis Safe, not directly from deployer.

## Ronin-Specific Deploy Gotchas

| Gotcha | Solution |
|--------|----------|
| `--gasprice 20000000000` mandatory | EIP-1559 floor 20 gwei. CLI flag overrides Hardhat provider quirks |
| Sourcify trailing slash | `https://sourcify.roninchain.com/server/` — without `/` → 404 |
| `TransparentProxy` + OZ v5 broken | ProxyAdmin not whitelisted. Use UUPS only via `hardhat-deploy` |
| `@openzeppelin/hardhat-upgrades` breaks | Uses ProxyAdmin internally. Use `hardhat-deploy` for all deploys |
| CREATE2 `0x4e59b...` blacklisted | Use factory `0x47211409ff98f42834203db289387c71e2275eae` if needed |
| No `selfdestruct` | Prohibited by Ronin guidelines |
| No returnbomb | Do not return arbitrary data amounts to callers |
| Public RPC rate limited | HTTP: 100/s, 140k/day. Use dedicated provider for production |
| Skynet RPC sunsetting | Migrate to Dwellir/Alchemy/QuickNode/Chainstack — Skynet being deprecated |
| Saigon historical queries | `eth_getLogs` cannot span pre/post block 45,528,550 in a single call |
| Contract-creating contracts | May need manual review by Sky Mavis |
| `deployments/` must be committed | Required for upgrades and Sourcify re-verification |
| Mainnet requires allowlist | Deployer address must be whitelisted before first deploy |
| VRF gas estimation | VRF callback gas varies — leave headroom in `callbackGasLimit` |
| VRF address post-L2 hardfork | Monitor docs.roninchain.com/developers/tools/vrf — may change at mainnet L2 hardfork |

## L2 Migration Prep (OP Stack)

Ronin is migrating to an OP Stack L2. Summary here — deep dive in [references/l2-migration-prep.md](references/l2-migration-prep.md).

**Timeline**: Q1-Q2 2026 (still on track as of April 2026). Saigon testnet migrated to OP Stack L2 on **February 5, 2026** at block **45,528,550**. Mainnet chain ID stays **2020**.

> **Hardhat 3.3.0** (April 2026): built-in `--gas-stats` and `--snapshot` for deploy cost tracking. Consider using `--gas-stats-json` in CI to monitor deploy costs post-L2 migration.

### Key L2 Architecture

| Component | Detail |
|-----------|--------|
| Stack | Optimism OP Stack |
| DA layer | EigenDA (up to 1M TPS) |
| ZK proofs | Boundless (fast withdrawals + ZK validity) |
| Sequencer | Conduit (custom, high-availability) |
| Gas token | RON (unchanged) |
| Tokenomics | "Proof of Distribution" — rewards active Contributors (builders), not passive validators |

### Saigon Testnet — Already L2 (CRITICAL)

The Saigon testnet is now an OP Stack L2. This has **immediate developer impact**:

- Blocks 0–45,528,549 = old L1 backend
- Blocks 45,528,550+ = new L2 backend
- **`eth_getLogs` cannot span both ranges in a single call** — split historical queries at this block
- Chain ID remains 202601 (unchanged)

### Skynet RPC Sunsetting

Sky Mavis is **sunsetting Skynet services** as part of the permissionless ecosystem transition. Use a dedicated RPC provider for production:

- Dwellir, Alchemy, QuickNode, Chainstack — all confirmed L2-ready
- Public RPC: `https://api.roninchain.com/rpc` (100/s, 140k/day — dev only)

### What changes

| Aspect | Current | Post-migration |
|--------|---------|----------------|
| Gas model | EIP-1559 only | EIP-1559 + L1 data fee (EigenDA) |
| Skynet RPC | Available | **Sunsetting** — migrate to dedicated provider |
| VRF coordinator | Current addresses | Monitor docs — may get new addresses at hardfork |
| Rewards model | Passive validators | "Proof of Distribution" — active contributors |
| Oracle infra | Chainlink | **API3 feeds** (Chainlink ceasing support on Ronin) |

### What stays the same

- Chain ID: 2020 (mainnet), 202601 (Saigon)
- RON as gas token
- USDC addresses (bridges maintain compatibility)
- Contract state and storage

### Preparation checklist

| # | Action | Status |
|---|--------|--------|
| 1 | No hardcoded gas prices | Use EIP-1559 dynamic + `--gasprice` flag |
| 2 | VRF coordinator via env var | Already abstracted in deploy scripts — monitor for new addresses |
| 3 | No `eth_getLogs` spanning Saigon block 45,528,550 | Split historical queries at this boundary |
| 4 | Migrate off Skynet RPC | Use Dwellir/Alchemy/QuickNode/Chainstack for production |
| 5 | Re-test on Saigon post-migration | Saigon is ALREADY L2 — test there before any mainnet deploy |
| 6 | Budget for L1 data fees | L2 txs include additional EigenDA cost |

## Soft Launch Strategy

Control risk during initial mainnet launch by capping deposits and restricting tiers.

### TVL Cap

Add `maxTVL` to the Vault contract. Check in `deposit()`: `require(totalDeposited + amount <= maxTVL, ExceedsMaxTVL())`. Admin function: `setMaxTVL(uint256) onlyOwner` + emit `MaxTVLUpdated`.

| Phase | maxTVL | Duration | Advance when |
|-------|--------|----------|--------------|
| Soft launch | 10,000 USDC | 2–4 weeks | Zero incidents, 50+ unique players |
| Growth | 50,000 USDC | 4–8 weeks | Stable ops, audit complete |
| Open | `type(uint256).max` | Ongoing | Full confidence |

### Tier Activation

Start with low tiers only. Admin function: `setTierActive(uint8 tierId, bool active) onlyOwner` — requires `tiers[tierId].amount > 0`, emits `TierActiveUpdated`.

| Phase | Active tiers | Entry amounts |
|-------|-------------|---------------|
| Soft launch | Tier 1 only | 1–5 USDC |
| Growth | Tiers 1–2 | 1–25 USDC |
| Open | All tiers | 1–100 USDC |

### Monitoring Alerts

| Alert | Threshold | Action |
|-------|-----------|--------|
| TVL warning | 80% of maxTVL | Notify team — prepare to raise cap or pause deposits |
| TVL critical | 95% of maxTVL | Immediate decision: raise cap or pause new deposits |
| Tier volume spike | >20 duels/hour on a single tier | Review for abuse patterns |

### Post-deploy init for soft launch

```bash
# Set initial TVL cap (10,000 USDC = 10_000_000_000 in 6 decimals)
npx hardhat run scripts/post-deploy/004_set_max_tvl.ts --network ronin
# Configure only Tier 1 as active (Tier 2–3 with active=false)
npx hardhat run scripts/post-deploy/001_set_tiers.ts --network ronin
```

## Ronin Trusted Domain System (TDS)

TDS registration makes CryptoDuels appear as **verified** ("Mavis' Friends") in Ronin Wallet. Without it, users see a **yellow "Unverified" warning banner** when connecting — kills trust and conversion.

| Status | User experience |
|--------|----------------|
| **Not registered** | Yellow warning: "This site is not verified by Ronin" |
| **Registered** | Green verified badge — project name and logo shown, no warning |

### Registration process

1. **Prepare assets**: project name, domain (`cryptoduels.gg`), description, logo (SVG/PNG, min 256x256), deployed contract addresses
2. **Submit PR** to [axieinfinity/ronin-ecosystem-projects](https://github.com/axieinfinity/ronin-ecosystem-projects) on GitHub following their template
3. **Required in PR**: project name, category (Gaming), domain(s), logo file, contract addresses (mainnet), brief description
4. **Review**: Sky Mavis reviews — typically **1–2 weeks** for approval
5. **Merge**: verified status propagates to Ronin Wallet within hours

### Timeline

| Action | When |
|--------|------|
| Prepare assets | During Saigon testing phase |
| Submit TDS PR | **Before mainnet launch** — at least 2 weeks ahead |
| Approval | 1–2 weeks after submission |
| Go live | Only after TDS approval (recommended) |

**Not a hard requirement** — the dApp works without TDS, but UX suffers. Submit as soon as mainnet contract addresses are known. Do NOT launch marketing until TDS is approved.

## Anti-Patterns

| Anti-Pattern | Correct Approach |
|-------------|-----------------|
| Deploy without running tests | Tests + coverage + Slither BEFORE every deploy |
| Commit `.env` to git | `.env` in `.gitignore`, use CI secrets for automation |
| Hardcode gas price in hardhat.config | Use `--gasprice` CLI flag or EIP-1559 dynamic |
| Set fee addresses without triple-checking | RON + Treasury are **IMMUTABLE** — verify 3 times minimum |
| Deploy mainnet without Saigon first | ALWAYS testnet deploy → verify → then mainnet |
| Store deployer key in plaintext (production) | Hardware wallet or KMS for mainnet |
| Skip committing `deployments/` | Artifacts are required for future upgrades |
| Ignore L2 migration warnings | Monitor and re-test on Saigon before mainnet deploys |
| Run post-deploy scripts on wrong network | Always verify `--network` flag matches intent |
| Transfer ownership before health check | Full health check + functional test BEFORE ownership transfer |

## Reference Map

| Reference | Content | When to read |
|-----------|---------|-------------|
| [references/env-setup.md](references/env-setup.md) | Complete .env structure, key management, RPC config | Initial setup |
| [references/l2-migration-prep.md](references/l2-migration-prep.md) | OP Stack timeline, gas changes, migration checklist | Before mainnet deploy in 2026 |
| `solidity-ronin/SKILL.md` | Deploy scripts, hardhat.config, contract patterns | Writing deploy scripts |
| `solidity-ronin/references/uups-hardhat-deploy.md` | hardhat-deploy UUPS pattern, upgrade scripts | Deploy and upgrade scripts |
| `solidity-testing/SKILL.md` | Pre-deploy tests, coverage, gas reporting | Before any deploy |
| `defi-security/SKILL.md` | Slither, audit checklist, security review | Before mainnet deploy |
| `docs/RONIN.md` | Addresses, RPCs, ecosystem info | General reference |
| `docs/ECONOMY.md` | Tier amounts, fee BPS, distribution | Configuring tiers |

## Deployment Log

Track every deployment persistently across sessions. Before deploying, read the log to verify current state.

### Log script

```bash
.claude/skills/deploy-ronin/scripts/log-deployment.sh <network> <contract> <address> <txHash>
```

### Pre-deploy: check existing deployments

Read `deployments.log` (in the scripts directory) to verify what's already deployed. This prevents accidental re-deploys and helps track upgrade history.

### Format

```
TIMESTAMP | NETWORK | CONTRACT | ADDRESS | TX_HASH
```

The log is append-only and persists across conversations.
