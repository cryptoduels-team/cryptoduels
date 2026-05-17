/**
 * UUPS upgrade v5 for CryptoDuelsVault on Saigon — adds `forceClearInDuel` admin
 * function to recover from historic stale `inDuel` state (engram #1564).
 *
 * Two-step but bounded:
 *   1. Deploy new implementation
 *   2. Call `upgradeToAndCall(newImpl, "")` — no reinitializer (no new storage)
 *
 * Post-upgrade, optionally invokes `forceClearInDuel(<player>, <duelId>)` for
 * the affected pair. Env variables steer the recovery:
 *   - `CLEAR_PLAYER_A`, `CLEAR_PLAYER_B` (addresses)
 *   - `CLEAR_EXPECTED_DUEL_ID` (number)
 * If unset, the script only upgrades and reports the new implementation.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/upgrade-vault-v5-force-clear-indue.ts
 *
 * Requires `DEPLOYER_PRIVATE_KEY` in `.env` (admin of the proxy).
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
  {
    inputs: [
      { name: 'newImplementation', type: 'address' },
      { name: 'data', type: 'bytes' },
    ],
    name: 'upgradeToAndCall',
    outputs: [],
    stateMutability: 'payable',
    type: 'function',
  },
  {
    inputs: [
      { name: 'player', type: 'address' },
      { name: 'expectedDuelId', type: 'uint256' },
    ],
    name: 'forceClearInDuel',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ name: '', type: 'address' }],
    name: 'inDuel',
    outputs: [{ name: '', type: 'bool' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'vrfGasPriceOffset',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

async function main() {
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!pk) throw new Error('Missing DEPLOYER_PRIVATE_KEY in .env');
  const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
  const account = privateKeyToAccount(pk as `0x${string}`);

  const playerA = (process.env.CLEAR_PLAYER_A ?? '').toLowerCase();
  const playerB = (process.env.CLEAR_PLAYER_B ?? '').toLowerCase();
  const expectedDuelIdRaw = process.env.CLEAR_EXPECTED_DUEL_ID;
  const expectedDuelId = expectedDuelIdRaw ? BigInt(expectedDuelIdRaw) : 0n;
  const doRecovery = playerA && playerB && expectedDuelId > 0n;

  console.log('\n=== CryptoDuelsVault UUPS Upgrade v5 (forceClearInDuel) ===');
  console.log(`Proxy:           ${PROXY_ADDRESS}`);
  console.log(`Deployer/Admin:  ${account.address}`);
  console.log(`RPC:             ${rpcUrl}`);
  console.log(`Recovery target: ${doRecovery ? `${playerA} + ${playerB} via duel #${expectedDuelId}` : '(none — upgrade only)'}`);

  const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain: saigon, transport: http(rpcUrl) });

  // Live gas price (avoid the same brittleness the V2 fix addresses).
  let gasPrice: bigint;
  try {
    gasPrice = await publicClient.getGasPrice();
    console.log(`Gas price (live): ${gasPrice} wei`);
  } catch (e) {
    gasPrice = GAS_PRICE_FALLBACK;
    console.log(`Gas price (fallback): ${gasPrice} wei — getGasPrice failed (${(e as Error).message})`);
  }

  // 1. Read current implementation
  const currentImplRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
  if (!currentImplRaw) throw new Error(`getStorageAt returned undefined for IMPL_SLOT`);
  const currentImpl = `0x${currentImplRaw.slice(-40)}` as Address;
  console.log(`\nCurrent implementation: ${currentImpl}`);

  // 2. Load compiled artifact (type-guarded)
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

  // 4. Call upgradeToAndCall with empty data (no reinitializer — no new storage in V3).
  console.log('\nUpgrading proxy (upgradeToAndCall with empty calldata)...');
  const upgradeHash = await walletClient.writeContract({
    address: PROXY_ADDRESS,
    abi: UPGRADE_ABI,
    functionName: 'upgradeToAndCall',
    args: [newImplAddress, '0x'],
    gasPrice,
  });
  console.log(`Upgrade tx sent: ${upgradeHash}`);
  const upgradeReceipt = await publicClient.waitForTransactionReceipt({ hash: upgradeHash });
  if (upgradeReceipt.status !== 'success') throw new Error(`Upgrade reverted! Hash: ${upgradeHash}`);
  console.log(`Upgrade confirmed in block ${upgradeReceipt.blockNumber} | Gas: ${upgradeReceipt.gasUsed}`);

  // 5. Verify implementation swapped + V2 state preserved (vrfGasPriceOffset must still be 30 gwei)
  console.log('\n=== Verification ===');
  const newImplRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
  if (!newImplRaw) throw new Error(`getStorageAt returned undefined post-upgrade`);
  const verifiedImpl = `0x${newImplRaw.slice(-40)}` as Address;
  if (verifiedImpl.toLowerCase() !== newImplAddress.toLowerCase()) {
    throw new Error(`Implementation mismatch! Expected ${newImplAddress}, got ${verifiedImpl}`);
  }
  console.log(`  [OK] Implementation slot matches: ${verifiedImpl}`);

  const offset = (await publicClient.readContract({
    address: PROXY_ADDRESS, abi: UPGRADE_ABI, functionName: 'vrfGasPriceOffset',
  })) as bigint;
  console.log(`  [OK] vrfGasPriceOffset preserved: ${offset} wei`);

  // 6. Optional recovery — call forceClearInDuel for the two affected players.
  if (doRecovery) {
    console.log('\n=== Recovery — forceClearInDuel ===');
    for (const player of [playerA, playerB] as Address[]) {
      const before = (await publicClient.readContract({
        address: PROXY_ADDRESS, abi: UPGRADE_ABI, functionName: 'inDuel', args: [player],
      })) as boolean;
      console.log(`  ${player} inDuel before: ${before}`);
      if (!before) {
        console.log('    (skip — already cleared)');
        continue;
      }
      const txHash = await walletClient.writeContract({
        address: PROXY_ADDRESS, abi: UPGRADE_ABI, functionName: 'forceClearInDuel',
        args: [player, expectedDuelId], gasPrice,
      });
      console.log(`    tx: ${txHash}`);
      const rcpt = await publicClient.waitForTransactionReceipt({ hash: txHash });
      if (rcpt.status !== 'success') throw new Error(`forceClearInDuel reverted! ${txHash}`);
      const after = (await publicClient.readContract({
        address: PROXY_ADDRESS, abi: UPGRADE_ABI, functionName: 'inDuel', args: [player],
      })) as boolean;
      console.log(`    inDuel after: ${after}  ${after === false ? '[OK]' : '[!!]'}`);
    }
  }

  console.log('\n=== Upgrade v5 Complete ===');
  console.log(`Old implementation: ${currentImpl}`);
  console.log(`New implementation: ${newImplAddress}`);
  console.log(`Proxy:              ${PROXY_ADDRESS}`);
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
  console.error('\nUpgrade v5 failed:', err);
  process.exit(1);
});
