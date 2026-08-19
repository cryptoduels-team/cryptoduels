// Manual V5 upgrade — bypasses hardhat-deploy's confused state.
// Reads DEPLOYER_PRIVATE_KEY from contracts/.env (via dotenv).
// Sends upgradeToAndCall + reinitializeV5 directly via viem.
//
// Usage from contracts/:  node --import tsx scripts/manual-upgrade-v5.mjs
// Or:                     node scripts/manual-upgrade-v5.mjs   (if no TS needed)

import 'dotenv/config';
import { createPublicClient, createWalletClient, http, parseAbi, parseEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const RPC = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
const PRIVATE_KEY = process.env.DEPLOYER_PRIVATE_KEY;
const VAULT_PROXY = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const V5_IMPL = '0x5b8b1ae7aba60e83456ee459552d2b0ad6120fe0';
const VRF_FEE_FALLBACK = parseEther('0.05');

if (!PRIVATE_KEY) {
  console.error('Missing DEPLOYER_PRIVATE_KEY in env');
  process.exit(1);
}

const account = privateKeyToAccount(
  PRIVATE_KEY.startsWith('0x') ? PRIVATE_KEY : `0x${PRIVATE_KEY}`,
);

const saigon = {
  id: 202601,
  name: 'saigon',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
};

const publicClient = createPublicClient({ chain: saigon, transport: http(RPC) });
const walletClient = createWalletClient({ chain: saigon, transport: http(RPC), account });

const proxyAbi = parseAbi([
  'function upgradeToAndCall(address newImplementation, bytes data) payable',
  'function reinitializeV5(uint256 initialFallback)',
  'function vrfFeeFallback() view returns (uint256)',
]);

async function main() {
  console.log(`Deployer:       ${account.address}`);
  console.log(`Proxy:          ${VAULT_PROXY}`);
  console.log(`Target impl:    ${V5_IMPL}`);
  console.log(`Initial fee:    ${VRF_FEE_FALLBACK} wei (0.05 RON)`);

  // Step 1: upgradeToAndCall(newImpl, '0x') — point proxy to V5 impl, no init data.
  console.log('\nStep 1: upgradeToAndCall...');
  const txHash1 = await walletClient.writeContract({
    address: VAULT_PROXY,
    abi: proxyAbi,
    functionName: 'upgradeToAndCall',
    args: [V5_IMPL, '0x'],
  });
  console.log(`  tx: ${txHash1}`);
  const r1 = await publicClient.waitForTransactionReceipt({ hash: txHash1 });
  console.log(`  status: ${r1.status}  block: ${r1.blockNumber}  gas: ${r1.gasUsed}`);
  if (r1.status !== 'success') throw new Error('upgradeToAndCall failed');

  // Step 2: reinitializeV5(0.05 RON).
  console.log('\nStep 2: reinitializeV5(0.05 RON)...');
  const txHash2 = await walletClient.writeContract({
    address: VAULT_PROXY,
    abi: proxyAbi,
    functionName: 'reinitializeV5',
    args: [VRF_FEE_FALLBACK],
  });
  console.log(`  tx: ${txHash2}`);
  const r2 = await publicClient.waitForTransactionReceipt({ hash: txHash2 });
  console.log(`  status: ${r2.status}  block: ${r2.blockNumber}  gas: ${r2.gasUsed}`);
  if (r2.status !== 'success') throw new Error('reinitializeV5 failed');

  // Verify.
  const fallback = await publicClient.readContract({
    address: VAULT_PROXY,
    abi: proxyAbi,
    functionName: 'vrfFeeFallback',
  });
  console.log(`\nverify: vrfFeeFallback() = ${fallback} wei (${Number(fallback) / 1e18} RON)`);

  if (fallback !== VRF_FEE_FALLBACK) {
    throw new Error(`unexpected fallback value: ${fallback}`);
  }
  console.log('\nV5 upgrade complete.');
}

main().catch((err) => {
  console.error('\nERROR:', err.message ?? err);
  process.exit(1);
});
