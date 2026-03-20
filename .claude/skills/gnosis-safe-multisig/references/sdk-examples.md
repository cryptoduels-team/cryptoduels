# Safe SDK Examples — CryptoDuels / Ronin

Full code examples referenced from `SKILL.md`. All examples target Ronin
mainnet (chain ID 2020) with Safe v1.3.0.

---

## Safe Deployment

`scripts/deploy-safe.ts`

```typescript
import Safe, {
  SafeAccountConfig,
  SafeDeploymentConfig,
} from '@safe-global/protocol-kit';
import { createWalletClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { RONIN_CONTRACT_NETWORKS } from '../constants/safe';

const RONIN_RPC_URL = process.env.RONIN_RPC_URL!;
const DEPLOYER_PRIVATE_KEY = process.env.DEPLOYER_PRIVATE_KEY! as `0x${string}`;

// Owners: dev wallet, second device, cold backup
const OWNER_1 = process.env.SAFE_OWNER_1! as `0x${string}`;
const OWNER_2 = process.env.SAFE_OWNER_2! as `0x${string}`;
const OWNER_3 = process.env.SAFE_OWNER_3! as `0x${string}`;

async function deploySafe() {
  const safeAccountConfig: SafeAccountConfig = {
    owners: [OWNER_1, OWNER_2, OWNER_3],
    threshold: 2,
  };

  const safeDeploymentConfig: SafeDeploymentConfig = {
    saltNonce: '0',        // deterministic — same address across networks if owners match
    safeVersion: '1.3.0', // REQUIRED: Ronin only has v1.3.0
  };

  // Init in "predict" mode (no safeAddress yet)
  const predictedSafe = await Safe.init({
    provider: RONIN_RPC_URL,
    signer: DEPLOYER_PRIVATE_KEY,
    predictedSafe: {
      safeAccountConfig,
      safeDeploymentConfig,
    },
    contractNetworks: RONIN_CONTRACT_NETWORKS,
  });

  const safeAddress = await predictedSafe.getAddress();
  console.log('Predicted Safe address:', safeAddress);

  const isDeployed = await predictedSafe.isSafeDeployed();
  if (isDeployed) {
    console.log('Safe already deployed at', safeAddress);
    return safeAddress;
  }

  // Build deployment transaction
  const deploymentTransaction = await predictedSafe.createSafeDeploymentTransaction();

  // Send via viem
  const account = privateKeyToAccount(DEPLOYER_PRIVATE_KEY);
  const walletClient = createWalletClient({
    account,
    transport: http(RONIN_RPC_URL),
  });

  const txHash = await walletClient.sendTransaction({
    to: deploymentTransaction.to as `0x${string}`,
    value: BigInt(deploymentTransaction.value),
    data: deploymentTransaction.data as `0x${string}`,
  });

  console.log('Deploy tx hash:', txHash);
  console.log('Safe deployed at:', safeAddress);
  return safeAddress;
}

deploySafe().catch(console.error);
```

---

## Offline Propose / Confirm / Execute Flow

For Saigon testing or when the Transaction Service is unavailable.
Signatures are shared out-of-band between owners.

`scripts/safe-offline-flow.ts`

```typescript
import Safe from '@safe-global/protocol-kit';
import { MetaTransactionData } from '@safe-global/types-kit';
import { RONIN_CONTRACT_NETWORKS } from '../constants/safe';

const RONIN_RPC_URL   = process.env.RONIN_RPC_URL!;
const SAFE_ADDRESS    = process.env.SAFE_ADDRESS!;
const OWNER_1_KEY     = process.env.OWNER_1_PRIVATE_KEY! as `0x${string}`;
const OWNER_2_KEY     = process.env.OWNER_2_PRIVATE_KEY! as `0x${string}`;

// ── STEP 1: Owner 1 proposes & signs ──────────────────────────────────────────

async function proposeAndSign(txData: MetaTransactionData) {
  const safe1 = await Safe.init({
    provider: RONIN_RPC_URL,
    signer: OWNER_1_KEY,
    safeAddress: SAFE_ADDRESS,
    contractNetworks: RONIN_CONTRACT_NETWORKS,
  });

  const safeTx = await safe1.createTransaction({ transactions: [txData] });
  const txHash = await safe1.getTransactionHash(safeTx);
  const signedTx = await safe1.signTransaction(safeTx);

  console.log('Safe tx hash:', txHash);
  // Share signedTx.encodedSignatures() with owner 2 out-of-band
  return { safeTx: signedTx, txHash };
}

// ── STEP 2: Owner 2 adds signature ────────────────────────────────────────────

async function addSignature(safeTx: any) {
  const safe2 = await Safe.init({
    provider: RONIN_RPC_URL,
    signer: OWNER_2_KEY,
    safeAddress: SAFE_ADDRESS,
    contractNetworks: RONIN_CONTRACT_NETWORKS,
  });

  const signedTx = await safe2.signTransaction(safeTx);
  return signedTx;
}

// ── STEP 3: Execute (threshold reached) ───────────────────────────────────────

async function execute(signedTx: any) {
  const safe1 = await Safe.init({
    provider: RONIN_RPC_URL,
    signer: OWNER_1_KEY,
    safeAddress: SAFE_ADDRESS,
    contractNetworks: RONIN_CONTRACT_NETWORKS,
  });

  const result = await safe1.executeTransaction(signedTx);
  await result.transactionResponse?.wait();
  console.log('Executed:', result.hash);
}
```

---

## Online Flow with Transaction Service

`scripts/safe-online-flow.ts`

```typescript
import Safe from '@safe-global/protocol-kit';
import SafeApiKit from '@safe-global/api-kit';
import { MetaTransactionData } from '@safe-global/types-kit';
import { RONIN_CONTRACT_NETWORKS } from '../constants/safe';

const CHAIN_ID     = BigInt(2020);  // mainnet; use BigInt(202601) for Saigon
const SAFE_ADDRESS = process.env.SAFE_ADDRESS!;
const RONIN_RPC    = process.env.RONIN_RPC_URL!;
const OWNER_1_KEY  = process.env.OWNER_1_PRIVATE_KEY! as `0x${string}`;
const OWNER_1_ADDR = process.env.OWNER_1_ADDRESS!;
const OWNER_2_KEY  = process.env.OWNER_2_PRIVATE_KEY! as `0x${string}`;

// Ronin's own Transaction Service endpoint
const apiKit = new SafeApiKit({
  chainId: CHAIN_ID,
  txServiceUrl: 'https://transaction.multisig.roninchain.com',
});

async function initSafe(signerKey: `0x${string}`) {
  return Safe.init({
    provider: RONIN_RPC,
    signer: signerKey,
    safeAddress: SAFE_ADDRESS,
    contractNetworks: RONIN_CONTRACT_NETWORKS,
  });
}

// ── STEP 1: Propose ───────────────────────────────────────────────────────────

async function propose(txData: MetaTransactionData) {
  const safe = await initSafe(OWNER_1_KEY);
  const safeTx = await safe.createTransaction({ transactions: [txData] });
  const txHash = await safe.getTransactionHash(safeTx);
  const signature = await safe.signHash(txHash);

  await apiKit.proposeTransaction({
    safeAddress: SAFE_ADDRESS,
    safeTransactionData: safeTx.data,
    safeTxHash: txHash,
    senderAddress: OWNER_1_ADDR,
    senderSignature: signature.data,
  });

  console.log('Proposed. Tx hash:', txHash);
  return txHash;
}

// ── STEP 2: Confirm (owner 2) ─────────────────────────────────────────────────

async function confirm(txHash: string) {
  const safe = await initSafe(OWNER_2_KEY);
  const signature = await safe.signHash(txHash);
  await apiKit.confirmTransaction(txHash, signature.data);
  console.log('Confirmed by owner 2');
}

// ── STEP 3: Execute ───────────────────────────────────────────────────────────

async function execute(txHash: string) {
  const safe = await initSafe(OWNER_1_KEY);
  const pendingTx = await apiKit.getTransaction(txHash);
  const result = await safe.executeTransaction(pendingTx);
  await result.transactionResponse?.wait();
  console.log('Executed:', result.hash);
}
```

---

## UUPS Upgrade Script

`scripts/upgrade-vault.ts`

```typescript
import Safe from '@safe-global/protocol-kit';
import SafeApiKit from '@safe-global/api-kit';
import { encodeFunctionData } from 'viem';
import { RONIN_CONTRACT_NETWORKS } from '../constants/safe';
import VaultAbi from '../artifacts/contracts/vault/Vault.sol/Vault.json';

const RONIN_RPC        = process.env.RONIN_RPC_URL!;
const SAFE_ADDRESS     = process.env.SAFE_ADDRESS!;
const VAULT_PROXY      = process.env.VAULT_ADDRESS!;
const NEW_IMPL_ADDRESS = process.env.NEW_VAULT_IMPL! as `0x${string}`;
const OWNER_1_KEY      = process.env.OWNER_1_PRIVATE_KEY! as `0x${string}`;
const OWNER_1_ADDR     = process.env.OWNER_1_ADDRESS!;

const apiKit = new SafeApiKit({
  chainId: BigInt(2020),
  txServiceUrl: 'https://transaction.multisig.roninchain.com',
});

async function proposeUpgrade() {
  // Encode upgradeToAndCall (no migration data needed for pure upgrade)
  const calldata = encodeFunctionData({
    abi: VaultAbi.abi,
    functionName: 'upgradeToAndCall',
    args: [NEW_IMPL_ADDRESS, '0x'],
  });

  const safe = await Safe.init({
    provider: RONIN_RPC,
    signer: OWNER_1_KEY,
    safeAddress: SAFE_ADDRESS,
    contractNetworks: RONIN_CONTRACT_NETWORKS,
  });

  const safeTx = await safe.createTransaction({
    transactions: [{
      to: VAULT_PROXY,
      value: '0',
      data: calldata,
    }],
  });

  const txHash = await safe.getTransactionHash(safeTx);
  const sig    = await safe.signHash(txHash);

  await apiKit.proposeTransaction({
    safeAddress: SAFE_ADDRESS,
    safeTransactionData: safeTx.data,
    safeTxHash: txHash,
    senderAddress: OWNER_1_ADDR,
    senderSignature: sig.data,
  });

  console.log('Upgrade proposed. Tx hash:', txHash);
  console.log('Remaining owners: confirm at https://multisig.roninchain.com');
}

proposeUpgrade().catch(console.error);
```

**Pre-flight checks before running this script:**

```typescript
// Verify no active duels before upgrade
import { createPublicClient, http } from 'viem';

const client = createPublicClient({ transport: http(RONIN_RPC) });
const activeDuels = await client.readContract({
  address: VAULT_PROXY as `0x${string}`,
  abi: VaultAbi.abi,
  functionName: 'activeDuelCount',
});

if (activeDuels !== 0n) {
  throw new Error(`Cannot upgrade: ${activeDuels} active duels in progress`);
}
console.log('No active duels — safe to upgrade');
```

---

## constants/safe.ts (full file)

```typescript
// packages/shared/src/safe.ts  (or contracts/constants/safe.ts)

export const SAFE_V130_ADDRESSES = {
  safeSingletonAddress:       '0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552',
  safeL2SingletonAddress:     '0x3E5c63644E683549055b9Be8653de26E0B4CD36E',
  safeProxyFactoryAddress:    '0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2',
  multiSendAddress:           '0xA238CBeb142c10Ef7Ad8442C6D1f9E89e07e7761',
  multiSendCallOnlyAddress:   '0x40A2aCCbd92BCA938b02010E17A5b8929b49130D',
  fallbackHandlerAddress:     '0xf48f2B2d2a534e402487b3ee7C18c33Aec0Fe5e4',
  signMessageLibAddress:      '0xA65387F16B013cf2Af4605Ad8aA5ec25a2cbA3a2',
  createCallAddress:          '0x7cbB62EaA69F79e6873cD1ecB2392971036cFAa4',
  simulateTxAccessorAddress:  '0x59AD6735bCd8152Cb86D1ADED1c12Ded26eCdCc3',
} as const;

// Use for both mainnet (2020) and Saigon (202601) if v1.3.0 is deployed there
export const RONIN_CONTRACT_NETWORKS = {
  [2020]:   SAFE_V130_ADDRESSES,
  [202601]: SAFE_V130_ADDRESSES, // only if manually verified on Saigon
};
```
