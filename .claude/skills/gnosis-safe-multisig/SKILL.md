---
name: gnosis-safe-multisig
description: >-
  Gnosis Safe (Safe{Wallet}) multisig deployment and management on Ronin.
  Covers Safe v1.3.0 contract addresses, protocol-kit SDK setup with
  contractNetworks for Ronin, creating new Safes, proposing/confirming/executing
  multisig transactions, UUPS upgrade execution via Safe, and
  multisig.roninchain.com UI workflow.
  Triggers on Safe, multisig, Gnosis, owner, threshold, _authorizeUpgrade,
  transferOwnership, multisig.roninchain.com, governance.
trigger: "cuando se configura ownership multisig o se ejecutan upgrades via Safe"
scope: contracts
auto_invoke:
  - "Deploying or configuring Gnosis Safe on Ronin"
  - "Transferring contract ownership to multisig"
  - "Executing UUPS upgrades via Safe"
  - "Setting up multisig governance for contracts"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/*Safe*"
    - "**/*multisig*"
    - "**/*upgrade*"
    - "**/deploy/**"
  bashPattern:
    - "safe"
    - "multisig"
  priority: 80
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/sdk-examples.md` — load only when implementing Safe SDK code (proposing/confirming/executing transactions programmatically)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Gnosis Safe Multisig on Ronin

## 1. Overview

```
Deploy Safe → Transfer ownership to Safe → Propose tx (UI or SDK)
     → Co-signers confirm → Threshold reached → Execute on-chain
```

Safe acts as the `owner` of UUPS proxies. All privileged calls
(`_authorizeUpgrade`, `pause`, `setOperator`, etc.) require multisig approval.

**UI:** https://multisig.roninchain.com
**Transaction Service:** https://transaction.multisig.roninchain.com
**Chain ID mainnet:** 2020 | **Chain ID Saigon:** 202601

---

## 2. Ronin Contract Addresses (Safe v1.3.0 — Mainnet 2020)

| Contract | Address |
|---|---|
| GnosisSafe (singleton) | `0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552` |
| GnosisSafeL2 (singleton) | `0x3E5c63644E683549055b9Be8653de26E0B4CD36E` |
| GnosisSafeProxyFactory | `0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2` |
| MultiSendCallOnly | `0x40A2aCCbd92BCA938b02010E17A5b8929b49130D` |
| MultiSend | `0xA238CBeb142c10Ef7Ad8442C6D1f9E89e07e7761` |
| FallbackHandler | `0xf48f2B2d2a534e402487b3ee7C18c33Aec0Fe5e4` |
| SignMessageLib | `0xA65387F16B013cf2Af4605Ad8aA5ec25a2cbA3a2` |
| CreateCall | `0x7cbB62EaA69F79e6873cD1ecB2392971036cFAa4` |

> **Saigon (202601):** Not in the official registry — must use `contractNetworks`
> override with the same addresses if they are deployed, or deploy Safe
> contracts manually for testnet testing.

---

## 3. SDK Setup

```bash
npm install @safe-global/protocol-kit @safe-global/api-kit @safe-global/types-kit
```

**CRITICAL:** Use `safeVersion: '1.3.0'`. Ronin has v1.3.0 deployed — v1.4.1
addresses are NOT present and will cause deployment failures.

```typescript
// constants/safe.ts
export const RONIN_CONTRACT_NETWORKS = {
  [2020]: {  // mainnet
    safeSingletonAddress:        '0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552',
    safeProxyFactoryAddress:     '0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2',
    multiSendAddress:            '0xA238CBeb142c10Ef7Ad8442C6D1f9E89e07e7761',
    multiSendCallOnlyAddress:    '0x40A2aCCbd92BCA938b02010E17A5b8929b49130D',
    fallbackHandlerAddress:      '0xf48f2B2d2a534e402487b3ee7C18c33Aec0Fe5e4',
    signMessageLibAddress:       '0xA65387F16B013cf2Af4605Ad8aA5ec25a2cbA3a2',
    createCallAddress:           '0x7cbB62EaA69F79e6873cD1ecB2392971036cFAa4',
    simulateTxAccessorAddress:   '0x59AD6735bCd8152Cb86D1ADED1c12Ded26eCdCc3',
  },
};
```

**Protocol-kit init:**

```typescript
import Safe from '@safe-global/protocol-kit';

const safeSdk = await Safe.init({
  provider: RONIN_RPC_URL,
  signer: PRIVATE_KEY,
  safeAddress: SAFE_ADDRESS,
  contractNetworks: RONIN_CONTRACT_NETWORKS,
});
```

---

## 4. Creating a Safe

```typescript
import Safe, { SafeAccountConfig, SafeDeploymentConfig } from '@safe-global/protocol-kit';

const accountConfig: SafeAccountConfig = {
  owners: [OWNER_1, OWNER_2, OWNER_3],
  threshold: 2,
};

const deploymentConfig: SafeDeploymentConfig = {
  saltNonce: '0',        // deterministic address
  safeVersion: '1.3.0', // REQUIRED for Ronin
};

const predictedSafe = await Safe.init({
  provider: RONIN_RPC_URL,
  signer: DEPLOYER_PRIVATE_KEY,
  predictedSafe: { safeAccountConfig: accountConfig, safeDeploymentConfig: deploymentConfig },
  contractNetworks: RONIN_CONTRACT_NETWORKS,
});

const safeAddress = await predictedSafe.getAddress();
// Deploy
const deployTx = await predictedSafe.createSafeDeploymentTransaction();
// ... sign and send deployTx
```

Full deployment script: [`references/sdk-examples.md#safe-deployment`](references/sdk-examples.md)

---

## 5. Transaction Flow

### With Transaction Service (recommended for mainnet)

Uses https://multisig.roninchain.com UI or `ApiKit`.

```typescript
import SafeApiKit from '@safe-global/api-kit';

const apiKit = new SafeApiKit({ chainId: BigInt(2020) });

// Propose
const safeTx = await safeSdk.createTransaction({ transactions: [txData] });
const txHash = await safeSdk.getTransactionHash(safeTx);
const signature = await safeSdk.signHash(txHash);
await apiKit.proposeTransaction({
  safeAddress: SAFE_ADDRESS,
  safeTransactionData: safeTx.data,
  safeTxHash: txHash,
  senderAddress: OWNER_ADDRESS,
  senderSignature: signature.data,
});

// Co-signer confirms via UI or SDK:
const sig = await safeSdk2.signHash(txHash);
await apiKit.confirmTransaction(txHash, sig.data);

// Execute (any owner after threshold)
const pendingTx = await apiKit.getTransaction(txHash);
await safeSdk.executeTransaction(pendingTx);
```

### Without Transaction Service (offline / Saigon testing)

Exchange signatures out-of-band (file, chat). See full example in
[`references/sdk-examples.md#offline-flow`](references/sdk-examples.md).

---

## 6. UUPS Upgrade via Safe

### Solidity: restrict `_authorizeUpgrade` to Safe owner

```solidity
// contracts/vault/Vault.sol
import "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";

contract Vault is OwnableUpgradeable, UUPSUpgradeable {
    function initialize(address safeAddress) external initializer {
        __Ownable_init(safeAddress); // Safe IS the owner
        __UUPSUpgradeable_init();
    }

    function _authorizeUpgrade(address) internal override onlyOwner {}
}
```

**Preferred ownership pattern:** pass Safe address directly to `initialize()`.
Avoid `transferOwnership()` post-deploy — it is an extra on-chain tx and
an extra risk window.

### TypeScript: propose upgrade via Safe

```typescript
import { encodeFunctionData } from 'viem';

const calldata = encodeFunctionData({
  abi: VaultAbi,
  functionName: 'upgradeToAndCall',
  args: [NEW_IMPL_ADDRESS, '0x'],
});

const safeTx = await safeSdk.createTransaction({
  transactions: [{ to: VAULT_PROXY_ADDRESS, value: '0', data: calldata }],
});
// Then propose/confirm/execute as in Section 5
```

Full upgrade script: [`references/sdk-examples.md#uups-upgrade`](references/sdk-examples.md)

---

## 7. CryptoDuels Workflow

### Recommended Safe setup

| Parameter | Value |
|---|---|
| Owners | Dev wallet + second device + cold backup key |
| Threshold | 2-of-3 |
| safeVersion | `'1.3.0'` |
| Network | Ronin mainnet (2020) |
| UI | https://multisig.roninchain.com |

### Protected contract functions (require Safe approval)

| Function | Contract | Risk if compromised |
|---|---|---|
| `_authorizeUpgrade` | Vault, any UUPS | Full contract replacement |
| `pause` | Vault | Halt all duels |
| `setOperator` | Vault | Operator key rotation |
| `setFeeReceiverOps` | Vault | Fee drain |
| `setGameResolver` | Vault | Game logic swap |

### Pre-upgrade checklist

- [ ] No active duels: `activeDuelCount == 0`
- [ ] Test upgrade on Saigon with same Safe setup
- [ ] New implementation audited and verified on Sourcify
- [ ] All Safe owners online and ready to confirm
- [ ] Rollback plan defined (implementation address of current version noted)
- [ ] Entry fee balances unchanged post-upgrade: `sum(balances) + sum(escrows) == USDC.balanceOf(proxy)`

---

## 8. Ronin Gotchas

| Gotcha | Detail |
|---|---|
| v1.3.0 only | Ronin mainnet has Safe v1.3.0. Using default SDK (v1.4.1) causes "contract not deployed" errors |
| `contractNetworks` mandatory | Protocol-kit does not auto-detect Ronin — always pass `contractNetworks` |
| L2 singleton recommended | Use `GnosisSafeL2` singleton (emits extra events) for better indexer/UI compatibility |
| No `CREATE2` at `0x4e59b...` | Ronin blacklists the canonical CREATE2 factory; Safe proxy factory uses `0x47211...` — covered by v1.3.0 addresses above |
| EIP-1559 gas | Ronin floor is 20 gwei. Never hardcode gas; let SDK estimate or set `maxFeePerGas` dynamically |
| Saigon not in registry | Testnet addresses must be provided manually via `contractNetworks` (same addresses if deployed) |
| Transaction Service URL | Ronin's service: `https://transaction.multisig.roninchain.com` — not the generic Safe API |
| `saltNonce` is permanent | Once a Safe is deployed with a nonce, the address is fixed. Use the same nonce across environments for deterministic addresses |
| WS API key | Backend worker RPC needs `X-API-Key` header for WebSocket; Safe SDK uses HTTP — use `RONIN_RPC_URL` (HTTP) |

---

## 9. Anti-Patterns

| Do NOT | Correct Approach |
|---|---|
| Use `@safe-global/protocol-kit` without `contractNetworks` on Ronin | Always pass `RONIN_CONTRACT_NETWORKS` |
| Default `safeVersion` (1.4.1) | Explicitly set `safeVersion: '1.3.0'` |
| `transferOwnership` after deploy in same script | Pass Safe address to `initialize()` directly |
| Unlimited USDC approval from Safe | Use exact approval matching entry fee amount |
| Skip Saigon test for upgrades | Always test full upgrade flow on Saigon first |
| Hardcode gas price | Use dynamic estimation; respect 20 gwei floor |
| Use `selfdestruct` or `returnbomb` in implementation | Ronin restricts both; will fail or behave unexpectedly |
| Share Safe signer key with operator key | Keep Safe owners and operator key strictly separated |
| Execute upgrade with active duels | Drain duel state to zero before any upgrade |
| Use TransparentProxy or ProxyAdmin pattern | Ronin: UUPS only — ProxyAdmin is not whitelisted |
| Trust Safe UI blindly without raw TX verification | Bybit Feb 2025: $1.5B stolen via compromised Safe UI — signers approved malicious delegatecall without verifying raw calldata. **Always verify raw TX on a separate device or using cast decode** |
| Skip hardware wallet for Safe signers | Software wallets are vulnerable to malware. Use Ledger/Trezor for all Safe owners in production |

---

## 10. Reference Map

| Skill | When to use |
|---|---|
| `deploy-ronin` | Hardhat deploy scripts, `hardhat-deploy`, Sourcify verification |
| `solidity-ronin` | Ronin-specific Solidity patterns, VRF, EIP-1559 |
| `defi-security` | Reentrancy, invariant checks, pre-upgrade security review |

**External refs:**
- Safe SDK docs: https://docs.safe.global/sdk/protocol-kit
- Ronin multisig UI: https://multisig.roninchain.com
- Ronin Transaction Service: https://transaction.multisig.roninchain.com
- Safe v1.3.0 contract repo: https://github.com/safe-global/safe-contracts/tree/v1.3.0
