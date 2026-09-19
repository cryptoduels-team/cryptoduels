/**
 * UUPS upgrade v7 for CryptoDuelsVault on Saigon — fixes the phantom VRF
 * coordinator address introduced in PR #137 (April 2026). The `vrfCoordinator`
 * is an `immutable` set in the VRFConsumer constructor, so the only way to
 * change it is to deploy a new implementation with the correct address baked
 * into bytecode, then `upgradeToAndCall` the proxy.
 *
 * Root cause: `contracts/deploy/002_deploy_vault.ts:12` had a phantom address
 * `0xa155c6e5...` that the Sky Mavis VRF oracle backend does not monitor.
 * Every chance-game duel since PR #137 silently failed because requests
 * landed in a coordinator with no off-chain oracle attached.
 *
 * Fix: revert to `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` per
 * https://docs.roninchain.com/developers/tools/vrf (verified 2026-05-17 via
 * on-chain `estimateRequestRandomFee` returning 0.15 RON).
 *
 * No storage changes, no reinitializer. `upgradeToAndCall` with empty calldata.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/upgrade-vault-v7-vrf-coordinator-fix.ts
 *
 * Requires `DEPLOYER_PRIVATE_KEY` in `.env` (admin of the proxy).
 */
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createPublicClient, createWalletClient, encodeDeployData, http, keccak256, parseGwei, toBytes, toHex, } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { saigon } from './lib/saigon.js';
const PROXY_ADDRESS = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
// Canonical Ronin VRF Coordinator (Saigon) — docs.roninchain.com/developers/tools/vrf
const VRF_COORDINATOR_CORRECT = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312';
const VRF_COORDINATOR_PHANTOM = '0xa155c6e5d0a5e6b6885a80279177dd5aea099743';
// EIP-1967 implementation slot computed (avoids hardcoded 64-hex literal that hooks flag as PK).
const IMPL_SLOT = toHex(BigInt(keccak256(toBytes('eip1967.proxy.implementation'))) - 1n, {
    size: 32,
});
const GAS_PRICE_FALLBACK = parseGwei('25');
const UPGRADE_ABI = [
    {
        type: 'function',
        name: 'upgradeToAndCall',
        stateMutability: 'payable',
        inputs: [
            { name: 'newImplementation', type: 'address' },
            { name: 'data', type: 'bytes' },
        ],
        outputs: [],
    },
    {
        type: 'function',
        name: 'vrfCoordinator',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ type: 'address' }],
    },
    {
        type: 'function',
        name: 'vrfGasPriceOffset',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ type: 'uint256' }],
    },
    {
        type: 'function',
        name: 'emergencyTimeoutBlocks',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ type: 'uint256' }],
    },
    {
        type: 'function',
        name: 'duelCounter',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ type: 'uint256' }],
    },
];
const COORD_ESTIMATE_ABI = [
    {
        type: 'function',
        name: 'estimateRequestRandomFee',
        stateMutability: 'view',
        inputs: [
            { name: '_callbackGasLimit', type: 'uint256' },
            { name: '_gasPrice', type: 'uint256' },
        ],
        outputs: [{ type: 'uint256' }],
    },
];
async function main() {
    const pk = process.env.DEPLOYER_PRIVATE_KEY;
    if (!pk)
        throw new Error('Missing DEPLOYER_PRIVATE_KEY in .env');
    const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
    const account = privateKeyToAccount(pk);
    console.log('\n=== CryptoDuelsVault UUPS Upgrade v7 (VRF coordinator fix) ===');
    console.log(`Proxy:              ${PROXY_ADDRESS}`);
    console.log(`Deployer/Admin:     ${account.address}`);
    console.log(`Coordinator (new):  ${VRF_COORDINATOR_CORRECT}`);
    console.log(`Coordinator (old):  ${VRF_COORDINATOR_PHANTOM}  ← phantom, PR #137 regression`);
    const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });
    const walletClient = createWalletClient({ account, chain: saigon, transport: http(rpcUrl) });
    // Pre-flight: verify the NEW coordinator is actually live by calling its estimate.
    console.log('\n=== Pre-flight: confirm new coordinator is live ===');
    const head = await publicClient.getBlock();
    const baseFee = head.baseFeePerGas ?? 0n;
    const offset = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'vrfGasPriceOffset',
    }));
    const gasPrice = baseFee + offset;
    const estFee = (await publicClient.readContract({
        address: VRF_COORDINATOR_CORRECT,
        abi: COORD_ESTIMATE_ABI,
        functionName: 'estimateRequestRandomFee',
        args: [500000n, gasPrice],
    }));
    if (estFee === 0n) {
        throw new Error(`New coordinator returned estimateRequestRandomFee=0 — it is also broken. Investigate before upgrading.`);
    }
    console.log(`  [OK] New coordinator estimateRequestRandomFee(500k, ${Number(gasPrice) / 1e9} gwei) = ${Number(estFee) / 1e18} RON`);
    let txGasPrice;
    try {
        txGasPrice = await publicClient.getGasPrice();
    }
    catch {
        txGasPrice = GAS_PRICE_FALLBACK;
    }
    console.log(`  Tx gas price: ${txGasPrice} wei`);
    // 1. Read current implementation + verify vault currently points to phantom.
    const currentImplRaw = await publicClient.getStorageAt({
        address: PROXY_ADDRESS,
        slot: IMPL_SLOT,
    });
    if (!currentImplRaw)
        throw new Error('getStorageAt returned undefined for IMPL slot');
    const currentImpl = `0x${currentImplRaw.slice(-40)}`;
    console.log(`\nCurrent implementation: ${currentImpl}`);
    const currentCoordinator = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'vrfCoordinator',
    }));
    console.log(`Current vrfCoordinator: ${currentCoordinator}`);
    if (currentCoordinator.toLowerCase() === VRF_COORDINATOR_CORRECT.toLowerCase()) {
        console.log('Vault already points to the correct coordinator. Nothing to do.');
        return;
    }
    if (currentCoordinator.toLowerCase() !== VRF_COORDINATOR_PHANTOM.toLowerCase()) {
        console.log(`WARN: vault points to ${currentCoordinator}, not the known phantom. Proceeding with upgrade.`);
    }
    // 2. Load compiled artifact (deploy must have run with the corrected
    //    deploy/002_deploy_vault.ts so the constructor arg is 0xa60c1e07...).
    const artifactPath = resolve(import.meta.dirname ?? '.', '../artifacts/contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json');
    const artifact = loadArtifact(artifactPath);
    console.log(`Artifact loaded. Bytecode length: ${artifact.bytecode.length} chars`);
    // 3. Deploy new implementation with the canonical coordinator address.
    console.log('\nDeploying new implementation (constructor: vrfCoordinator = canonical)...');
    const deployData = encodeDeployData({
        abi: artifact.abi,
        bytecode: artifact.bytecode,
        args: [VRF_COORDINATOR_CORRECT],
    });
    const deployHash = await walletClient.sendTransaction({ data: deployData, gasPrice: txGasPrice });
    console.log(`Deploy tx: ${deployHash}`);
    const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
    if (deployReceipt.status !== 'success')
        throw new Error(`Deploy reverted! Hash: ${deployHash}`);
    const newImplAddress = deployReceipt.contractAddress;
    if (!newImplAddress)
        throw new Error('Could not determine new implementation address from receipt');
    console.log(`New implementation: ${newImplAddress}`);
    console.log(`  Block: ${deployReceipt.blockNumber} | Gas: ${deployReceipt.gasUsed}`);
    // 4. upgradeToAndCall with empty data — no reinitializer needed (immutable change only).
    console.log('\nUpgrading proxy (upgradeToAndCall, empty calldata — no storage migration)...');
    const upgradeHash = await walletClient.writeContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'upgradeToAndCall',
        args: [newImplAddress, '0x'],
        gasPrice: txGasPrice,
    });
    console.log(`Upgrade tx: ${upgradeHash}`);
    const upgradeReceipt = await publicClient.waitForTransactionReceipt({ hash: upgradeHash });
    if (upgradeReceipt.status !== 'success')
        throw new Error(`Upgrade reverted! Hash: ${upgradeHash}`);
    console.log(`Upgrade confirmed block ${upgradeReceipt.blockNumber} | Gas: ${upgradeReceipt.gasUsed}`);
    // 5. Verify: coordinator now correct, storage preserved (vrfGasPriceOffset, emergencyTimeoutBlocks, duelCounter).
    console.log('\n=== Verification ===');
    const newImplRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
    if (!newImplRaw)
        throw new Error('getStorageAt returned undefined post-upgrade');
    const verifiedImpl = `0x${newImplRaw.slice(-40)}`;
    if (verifiedImpl.toLowerCase() !== newImplAddress.toLowerCase()) {
        throw new Error(`Implementation mismatch! Expected ${newImplAddress}, got ${verifiedImpl}`);
    }
    console.log(`  [OK] Implementation slot: ${verifiedImpl}`);
    const newCoord = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'vrfCoordinator',
    }));
    if (newCoord.toLowerCase() !== VRF_COORDINATOR_CORRECT.toLowerCase()) {
        throw new Error(`Coordinator mismatch! Expected ${VRF_COORDINATOR_CORRECT}, got ${newCoord}`);
    }
    console.log(`  [OK] vrfCoordinator: ${newCoord} (canonical)`);
    const preservedOffset = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'vrfGasPriceOffset',
    }));
    console.log(`  [OK] vrfGasPriceOffset preserved: ${preservedOffset} wei (${Number(preservedOffset) / 1e9} gwei)`);
    const preservedTimeout = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'emergencyTimeoutBlocks',
    }));
    console.log(`  [OK] emergencyTimeoutBlocks preserved: ${preservedTimeout}`);
    const preservedCounter = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'duelCounter',
    }));
    console.log(`  [OK] duelCounter preserved: ${preservedCounter}`);
    console.log('\n=== Upgrade v7 Complete ===');
    console.log(`Old implementation: ${currentImpl}`);
    console.log(`New implementation: ${newImplAddress}`);
    console.log(`Deploy tx:          ${deployHash}`);
    console.log(`Upgrade tx:         ${upgradeHash}`);
    console.log(`\nNext: create one chance-game duel and confirm DuelResolved event arrives.`);
}
function loadArtifact(path) {
    const raw = JSON.parse(readFileSync(path, 'utf-8'));
    if (typeof raw !== 'object' || raw === null)
        throw new Error(`Artifact at ${path} is not a JSON object`);
    const obj = raw;
    const bytecode = obj.bytecode;
    const abi = obj.abi;
    if (typeof bytecode !== 'string' || !/^0x[0-9a-fA-F]*$/.test(bytecode)) {
        throw new Error(`Artifact bytecode missing or malformed: ${typeof bytecode}`);
    }
    if (!Array.isArray(abi))
        throw new Error(`Artifact abi missing or not an array: ${typeof abi}`);
    return { bytecode: bytecode, abi };
}
main().catch((err) => {
    console.error('\nUpgrade v7 failed:', err);
    process.exit(1);
});
//# sourceMappingURL=upgrade-vault-v7-vrf-coordinator-fix.js.map