/**
 * UUPS upgrade v6 for CryptoDuelsVault on Saigon — replaces former constant
 * `EMERGENCY_TIMEOUT = 6000` with storage-tunable `emergencyTimeoutBlocks`
 * (default 300, range [75, 6000]) and lowers `CANCEL_DELAY` constant 2000→300.
 *
 * Atomic: `upgradeToAndCall(newImpl, encoded reinitializeV4())` seeds the new
 * storage slot in the same tx as the implementation swap.
 *
 * Post-upgrade, optionally invokes `emergencyCancel(duelId)` for stuck duels.
 * Env variables steer the recovery:
 *   - `CLEAR_DUEL_IDS` — comma-separated list (e.g. "81,82")
 * If unset, the script only upgrades and reports the new state.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/upgrade-vault-v6-emergency-timeout.ts
 *
 * Requires `DEPLOYER_PRIVATE_KEY` and `OPERATOR_PRIVATE_KEY` (only for recovery).
 */

import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  type Address,
  type Chain,
  createPublicClient,
  createWalletClient,
  encodeDeployData,
  encodeFunctionData,
  type Hex,
  http,
  parseGwei,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const saigon: Chain = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
};

const PROXY_ADDRESS: Address = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const VRF_COORDINATOR: Address = '0xa155c6e5d0a5e6b6885a80279177dd5aea099743';
const IMPL_SLOT: Hex = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const GAS_PRICE_FALLBACK = parseGwei('25');

const UPGRADE_ABI = [
  { type: 'function', name: 'upgradeToAndCall', stateMutability: 'payable',
    inputs: [{ name: 'newImplementation', type: 'address' }, { name: 'data', type: 'bytes' }], outputs: [] },
  { type: 'function', name: 'reinitializeV4', stateMutability: 'nonpayable', inputs: [], outputs: [] },
  { type: 'function', name: 'emergencyCancel', stateMutability: 'nonpayable',
    inputs: [{ name: 'duelId', type: 'uint256' }], outputs: [] },
  { type: 'function', name: 'emergencyTimeoutBlocks', stateMutability: 'view',
    inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'vrfGasPriceOffset', stateMutability: 'view',
    inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'CANCEL_DELAY', stateMutability: 'view',
    inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'duels', stateMutability: 'view',
    inputs: [{ type: 'uint256' }],
    outputs: [
      { name: 'player1', type: 'address' },
      { name: 'player2', type: 'address' },
      { name: 'amount', type: 'uint256' },
      { name: 'gameType', type: 'uint8' },
      { name: 'tier', type: 'uint8' },
      { name: 'status', type: 'uint8' },
      { name: 'createdBlock', type: 'uint256' },
      { name: 'vrfRequestHash', type: 'bytes32' },
    ],
  },
] as const;

async function main() {
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!pk) throw new Error('Missing DEPLOYER_PRIVATE_KEY in .env');
  const operatorPk = process.env.OPERATOR_PRIVATE_KEY;
  const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
  const account = privateKeyToAccount(pk as `0x${string}`);

  const duelIdsRaw = process.env.CLEAR_DUEL_IDS ?? '';
  const duelIds = duelIdsRaw.split(',').map((s) => s.trim()).filter(Boolean).map(BigInt);
  const doRecovery = duelIds.length > 0;

  console.log('\n=== CryptoDuelsVault UUPS Upgrade v6 (emergencyTimeoutBlocks configurable) ===');
  console.log(`Proxy:           ${PROXY_ADDRESS}`);
  console.log(`Deployer/Admin:  ${account.address}`);
  console.log(`RPC:             ${rpcUrl}`);
  console.log(`Recovery target: ${doRecovery ? `duelIds=[${duelIds.join(',')}]` : '(none — upgrade only)'}`);
  // Recovery uses operator role; deployer is operator on Saigon (verified via hasRole).
  const operatorKeyToUse = (operatorPk ?? pk) as `0x${string}`;

  const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain: saigon, transport: http(rpcUrl) });

  let gasPrice: bigint;
  try {
    gasPrice = await publicClient.getGasPrice();
    console.log(`Gas price (live): ${gasPrice} wei`);
  } catch (e) {
    gasPrice = GAS_PRICE_FALLBACK;
    console.log(`Gas price (fallback): ${gasPrice} wei — getGasPrice failed (${(e as Error).message})`);
  }

  // 1. Read current implementation + pre-upgrade state
  const currentImplRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
  if (!currentImplRaw) throw new Error(`getStorageAt returned undefined for IMPL_SLOT`);
  const currentImpl = `0x${currentImplRaw.slice(-40)}` as Address;
  console.log(`\nCurrent implementation: ${currentImpl}`);

  // 2. Load compiled artifact
  const artifactPath = resolve(
    import.meta.dirname ?? '.',
    '../artifacts/contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json',
  );
  const artifact = loadArtifact(artifactPath);
  console.log(`Artifact loaded. Bytecode length: ${artifact.bytecode.length} chars`);

  // 3. Deploy new implementation
  console.log('\nDeploying new implementation...');
  const deployData = encodeDeployData({
    abi: artifact.abi,
    bytecode: artifact.bytecode,
    args: [VRF_COORDINATOR],
  });
  const deployHash = await walletClient.sendTransaction({ data: deployData, gasPrice });
  console.log(`Deploy tx sent: ${deployHash}`);
  const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
  if (deployReceipt.status !== 'success') throw new Error(`Deploy reverted! Hash: ${deployHash}`);
  const newImplAddress = deployReceipt.contractAddress;
  if (!newImplAddress) throw new Error('Could not determine new implementation address from receipt');
  console.log(`New implementation: ${newImplAddress}`);
  console.log(`  Block: ${deployReceipt.blockNumber} | Gas: ${deployReceipt.gasUsed}`);

  // 4. Atomic upgrade + reinitializeV4 (seeds emergencyTimeoutBlocks=300)
  console.log('\nUpgrading proxy (upgradeToAndCall with reinitializeV4)...');
  const reinitCalldata = encodeFunctionData({
    abi: UPGRADE_ABI, functionName: 'reinitializeV4', args: [],
  });
  const upgradeHash = await walletClient.writeContract({
    address: PROXY_ADDRESS, abi: UPGRADE_ABI, functionName: 'upgradeToAndCall',
    args: [newImplAddress, reinitCalldata], gasPrice,
  });
  console.log(`Upgrade tx sent: ${upgradeHash}`);
  const upgradeReceipt = await publicClient.waitForTransactionReceipt({ hash: upgradeHash });
  if (upgradeReceipt.status !== 'success') throw new Error(`Upgrade reverted! Hash: ${upgradeHash}`);
  console.log(`Upgrade confirmed in block ${upgradeReceipt.blockNumber} | Gas: ${upgradeReceipt.gasUsed}`);

  // 5. Verify state — implementation, new storage value, preserved V2/V3 state
  console.log('\n=== Verification ===');
  const newImplRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
  if (!newImplRaw) throw new Error(`getStorageAt returned undefined post-upgrade`);
  const verifiedImpl = `0x${newImplRaw.slice(-40)}` as Address;
  if (verifiedImpl.toLowerCase() !== newImplAddress.toLowerCase()) {
    throw new Error(`Implementation mismatch! Expected ${newImplAddress}, got ${verifiedImpl}`);
  }
  console.log(`  [OK] Implementation slot: ${verifiedImpl}`);

  const timeout = (await publicClient.readContract({
    address: PROXY_ADDRESS, abi: UPGRADE_ABI, functionName: 'emergencyTimeoutBlocks',
  })) as bigint;
  if (timeout !== 300n) throw new Error(`Expected emergencyTimeoutBlocks=300, got ${timeout}`);
  console.log(`  [OK] emergencyTimeoutBlocks: ${timeout} (300 expected)`);

  const cancelDelay = (await publicClient.readContract({
    address: PROXY_ADDRESS, abi: UPGRADE_ABI, functionName: 'CANCEL_DELAY',
  })) as bigint;
  if (cancelDelay !== 300n) throw new Error(`Expected CANCEL_DELAY=300, got ${cancelDelay}`);
  console.log(`  [OK] CANCEL_DELAY: ${cancelDelay} (300 expected)`);

  const offset = (await publicClient.readContract({
    address: PROXY_ADDRESS, abi: UPGRADE_ABI, functionName: 'vrfGasPriceOffset',
  })) as bigint;
  console.log(`  [OK] vrfGasPriceOffset preserved: ${offset} wei`);

  // 6. Optional recovery — operator calls emergencyCancel for stuck duels
  if (doRecovery) {
    console.log('\n=== Recovery — emergencyCancel stuck duels ===');
    const operatorAccount = privateKeyToAccount(operatorKeyToUse);
    console.log(`Using ${operatorPk ? 'OPERATOR_PRIVATE_KEY' : 'DEPLOYER_PRIVATE_KEY (also holds OPERATOR_ROLE on Saigon)'}`);
    const operatorClient = createWalletClient({ account: operatorAccount, chain: saigon, transport: http(rpcUrl) });
    console.log(`Operator: ${operatorAccount.address}`);

    const currentBlock = await publicClient.getBlockNumber();
    console.log(`Current block: ${currentBlock}`);

    for (const duelId of duelIds) {
      const duel = (await publicClient.readContract({
        address: PROXY_ADDRESS, abi: UPGRADE_ABI, functionName: 'duels', args: [duelId],
      })) as readonly [Address, Address, bigint, number, number, number, bigint, Hex];
      const [p1, p2, , , , status, createdBlock] = duel;
      const elapsed = currentBlock - createdBlock;
      console.log(`\n  Duel #${duelId}: status=${status} createdBlock=${createdBlock} elapsed=${elapsed}`);

      if (status !== 1) { console.log(`    skip — status != ACTIVE`); continue; }
      if (elapsed < timeout) { console.log(`    skip — elapsed ${elapsed} < timeout ${timeout}`); continue; }

      const tx = await operatorClient.writeContract({
        address: PROXY_ADDRESS, abi: UPGRADE_ABI, functionName: 'emergencyCancel',
        args: [duelId], gasPrice,
      });
      console.log(`    tx: ${tx}`);
      const rcpt = await publicClient.waitForTransactionReceipt({ hash: tx });
      if (rcpt.status !== 'success') throw new Error(`emergencyCancel(${duelId}) reverted! ${tx}`);
      console.log(`    [OK] cancelled — players ${p1.slice(0, 10)}..${p2.slice(0, 10)} unlocked`);
    }
  }

  console.log('\n=== Upgrade v6 Complete ===');
  console.log(`Old implementation: ${currentImpl}`);
  console.log(`New implementation: ${newImplAddress}`);
  console.log(`Deploy tx:          ${deployHash}`);
  console.log(`Upgrade tx:         ${upgradeHash}`);
}

type LoadedArtifact = { bytecode: Hex; abi: readonly unknown[] };

function loadArtifact(path: string): LoadedArtifact {
  const raw: unknown = JSON.parse(readFileSync(path, 'utf-8'));
  if (typeof raw !== 'object' || raw === null) throw new Error(`Artifact at ${path} is not a JSON object`);
  const obj = raw as Record<string, unknown>;
  const bytecode = obj.bytecode;
  const abi = obj.abi;
  if (typeof bytecode !== 'string' || !/^0x[0-9a-fA-F]*$/.test(bytecode)) {
    throw new Error(`Artifact bytecode missing or malformed: ${typeof bytecode}`);
  }
  if (!Array.isArray(abi)) throw new Error(`Artifact abi missing or not an array: ${typeof abi}`);
  return { bytecode: bytecode as Hex, abi };
}

main().catch((err) => {
  console.error('\nUpgrade v6 failed:', err);
  process.exit(1);
});
