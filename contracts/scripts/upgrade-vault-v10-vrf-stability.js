/**
 * UUPS upgrade v10 for CryptoDuelsVault on Saigon — VRF fulfillment stability.
 *
 * Aligns deployed vault with current repo source: 4-param VRF request API
 * with compliant gasPriceToFulfill (>= 21 gwei), CEI hygiene, hash cleanup.
 *
 * Script modeled on upgrade-vault-v9-vrf-hash-cleanup.ts:126-308 pattern:
 *   1. Pre-flight: verify coordinator 0xa60c1e07..., read IMPL_SLOT
 *   2. activeDuelCount==0 gate — REVERT if any active duels
 *   3. storage:check via contracts/scripts/storage-layout/cli.ts
 *   4. Deploy new impl with encodeDeployData([VRF_COORDINATOR])
 *   5. upgradeToAndCall(newImpl, '0x')
 *   6. Post-verify: implementation slot, coordinator, bytecode fingerprint
 *
 * Usage:
 *   cd contracts && npx tsx scripts/upgrade-vault-v10-vrf-stability.ts
 *
 * Requires DEPLOYER_PRIVATE_KEY in .env (admin of the proxy).
 */
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createPublicClient, createWalletClient, encodeDeployData, http, keccak256, parseGwei, toBytes, toHex, } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { verifyDeployedBytecodeWithImmutables, } from './lib/verify-deployed-bytecode.js';
import { saigon } from './lib/saigon.js';
const PROXY_ADDRESS = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const VRF_COORDINATOR = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312';
const IMPL_SLOT = toHex(BigInt(keccak256(toBytes('eip1967.proxy.implementation'))) - 1n, {
    size: 32,
});
const MIN_PRIORITY_FEE = parseGwei('20'); // EIP-1559 floor per contracts/AGENTS.md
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
    {
        type: 'function',
        name: 'feeReceiverRON',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ type: 'address' }],
    },
    {
        type: 'function',
        name: 'feeReceiverTreasury',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ type: 'address' }],
    },
    {
        type: 'function',
        name: 'feeReceiverOps',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ type: 'address' }],
    },
    {
        type: 'function',
        name: 'activeDuelCount',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ type: 'uint256' }],
    },
];
async function main() {
    const pk = process.env.DEPLOYER_PRIVATE_KEY;
    if (!pk)
        throw new Error('Missing DEPLOYER_PRIVATE_KEY in .env');
    const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
    const account = privateKeyToAccount(pk);
    console.log('\n=== CryptoDuelsVault UUPS Upgrade v10 (VRF fulfillment stability) ===');
    console.log(`Proxy:           ${PROXY_ADDRESS}`);
    console.log(`Deployer/Admin:  ${account.address}`);
    console.log(`Coordinator:     ${VRF_COORDINATOR} (preserved from V7/V8/V9)`);
    const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });
    const walletClient = createWalletClient({ account, chain: saigon, transport: http(rpcUrl) });
    // Pre-flight: verify coordinator matches canonical address.
    const currentCoord = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'vrfCoordinator',
    }));
    if (currentCoord.toLowerCase() !== VRF_COORDINATOR.toLowerCase()) {
        throw new Error(`Coordinator mismatch! Expected ${VRF_COORDINATOR}, got ${currentCoord}.`);
    }
    console.log(`  [OK] vrfCoordinator pre-flight: ${currentCoord}`);
    // Read current implementation.
    const currentImplRaw = await publicClient.getStorageAt({
        address: PROXY_ADDRESS,
        slot: IMPL_SLOT,
    });
    if (!currentImplRaw)
        throw new Error('getStorageAt returned undefined for IMPL slot');
    const currentImpl = `0x${currentImplRaw.slice(-40)}`;
    console.log(`  [OK] Current implementation: ${currentImpl}`);
    // Gate: activeDuelCount must be 0 — upgrade blocked if any active duels.
    const activeDuelCount = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'activeDuelCount',
    }));
    if (activeDuelCount > 0n) {
        throw new Error(`REVERT — activeDuelCount is ${activeDuelCount} (must be 0 for upgrade). Wait for duels to resolve or cancel.`);
    }
    console.log(`  [OK] activeDuelCount: ${activeDuelCount} (gate passed)`);
    // Storage layout check — run the existing storage-layout CLI tool.
    // Fail-loud: a failing layout check means the upgrade MUST NOT proceed.
    console.log('\nRunning storage layout check...');
    const { execSync } = await import('node:child_process');
    execSync('npx tsx scripts/storage-layout/cli.ts', {
        cwd: resolve(import.meta.dirname ?? '.', '..'),
        stdio: 'inherit',
    });
    console.log('  [OK] Storage layout check passed');
    // EIP-1559 gas estimation — NEVER hardcode gasPrice (contracts/AGENTS.md).
    const feeData = await publicClient.estimateFeesPerGas();
    const maxPriorityFeePerGas = feeData.maxPriorityFeePerGas > MIN_PRIORITY_FEE
        ? feeData.maxPriorityFeePerGas
        : MIN_PRIORITY_FEE;
    const maxFeePerGas = feeData.maxFeePerGas;
    console.log(`EIP-1559 gas:   maxFeePerGas=${maxFeePerGas} wei, maxPriorityFeePerGas=${maxPriorityFeePerGas} wei`);
    // Load compiled artifact.
    const artifactPath = resolve(import.meta.dirname ?? '.', '../artifacts/contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json');
    const artifact = loadArtifact(artifactPath);
    console.log(`Artifact loaded. Bytecode length: ${artifact.bytecode.length} chars`);
    // Deploy V10 implementation with the same coordinator immutable.
    console.log('\nDeploying V10 implementation...');
    const deployData = encodeDeployData({
        abi: artifact.abi,
        bytecode: artifact.bytecode,
        args: [VRF_COORDINATOR],
    });
    const deployHash = await walletClient.sendTransaction({
        data: deployData,
        maxFeePerGas,
        maxPriorityFeePerGas,
    });
    console.log(`Deploy tx: ${deployHash}`);
    const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
    if (deployReceipt.status !== 'success')
        throw new Error(`Deploy reverted! Hash: ${deployHash}`);
    const newImplAddress = deployReceipt.contractAddress;
    if (!newImplAddress)
        throw new Error('Could not determine new implementation address from receipt');
    console.log(`New implementation: ${newImplAddress}`);
    console.log(`  Block: ${deployReceipt.blockNumber} | Gas: ${deployReceipt.gasUsed}`);
    // upgradeToAndCall with empty calldata — no reinitializer needed.
    console.log('\nUpgrading proxy (upgradeToAndCall, empty calldata)...');
    let upgradeHash;
    try {
        upgradeHash = await walletClient.writeContract({
            address: PROXY_ADDRESS,
            abi: UPGRADE_ABI,
            functionName: 'upgradeToAndCall',
            args: [newImplAddress, '0x'],
            maxFeePerGas,
            maxPriorityFeePerGas,
        });
        console.log(`Upgrade tx: ${upgradeHash}`);
        const upgradeReceipt = await publicClient.waitForTransactionReceipt({ hash: upgradeHash });
        if (upgradeReceipt.status !== 'success')
            throw new Error(`Upgrade reverted! Hash: ${upgradeHash}`);
        console.log(`Upgrade confirmed block ${upgradeReceipt.blockNumber} | Gas: ${upgradeReceipt.gasUsed}`);
    }
    catch (upgradeErr) {
        // Impl contract is now orphaned on-chain — log its address for manual cleanup before rethrowing.
        console.error(`ORPHANED IMPL: ${newImplAddress} deployed but proxy upgrade failed. ` +
            `Deploy tx: ${deployHash}. Manual cleanup may be needed.`);
        throw upgradeErr;
    }
    // Post-verify: implementation pointer, bytecode fingerprint, preserved storage.
    console.log('\n=== Post-Upgrade Verification ===');
    const newImplRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
    if (!newImplRaw)
        throw new Error('getStorageAt returned undefined post-upgrade');
    const verifiedImpl = `0x${newImplRaw.slice(-40)}`;
    if (verifiedImpl.toLowerCase() !== newImplAddress.toLowerCase()) {
        throw new Error(`Implementation mismatch! Expected ${newImplAddress}, got ${verifiedImpl}`);
    }
    console.log(`  [OK] Implementation slot: ${verifiedImpl}`);
    // Bytecode fingerprint via immutable-aware helper.
    const liveCode = await publicClient.getBytecode({ address: newImplAddress });
    if (!liveCode)
        throw new Error(`getBytecode returned undefined for ${newImplAddress}`);
    const fp = verifyDeployedBytecodeWithImmutables(liveCode, artifact);
    if (!fp.match) {
        throw new Error(`V10 bytecode fingerprint mismatch — expected ${fp.expectedHash}, got ${fp.actualHash}. ` +
            `Stale artifact? Re-run 'pnpm --filter contracts compile' before re-deploying.`);
    }
    console.log(`  [OK] V10 bytecode fingerprint matches (masked ${fp.maskedBytes} immutable bytes)`);
    // Verify preserved storage fields.
    const postCoord = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'vrfCoordinator',
    }));
    if (postCoord.toLowerCase() !== VRF_COORDINATOR.toLowerCase()) {
        throw new Error(`Coordinator mismatch post-upgrade! Expected ${VRF_COORDINATOR}, got ${postCoord}`);
    }
    console.log(`  [OK] vrfCoordinator preserved: ${postCoord}`);
    const offset = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'vrfGasPriceOffset',
    }));
    console.log(`  [OK] vrfGasPriceOffset preserved: ${offset} wei (${Number(offset) / 1e9} gwei)`);
    const timeout = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'emergencyTimeoutBlocks',
    }));
    console.log(`  [OK] emergencyTimeoutBlocks preserved: ${timeout}`);
    const counter = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'duelCounter',
    }));
    console.log(`  [OK] duelCounter preserved: ${counter}`);
    const feeRON = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'feeReceiverRON',
    }));
    const feeTreasury = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'feeReceiverTreasury',
    }));
    const feeOps = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'feeReceiverOps',
    }));
    const ZERO = '0x0000000000000000000000000000000000000000';
    if (feeRON === ZERO || feeTreasury === ZERO || feeOps === ZERO) {
        throw new Error(`Fee receivers corrupted post-upgrade — RON=${feeRON} Treasury=${feeTreasury} Ops=${feeOps}.`);
    }
    console.log(`  [OK] feeReceiverRON preserved: ${feeRON}`);
    console.log(`  [OK] feeReceiverTreasury preserved: ${feeTreasury}`);
    console.log(`  [OK] feeReceiverOps preserved: ${feeOps}`);
    console.log('\n=== Upgrade v10 Complete ===');
    console.log(`Old implementation: ${currentImpl}`);
    console.log(`New implementation: ${newImplAddress}`);
    console.log(`Deploy tx:          ${deployHash}`);
    console.log(`Upgrade tx:         ${upgradeHash}`);
    console.log(`\nNext: run verify-vault-config.ts to confirm full configuration, then E2E smoke test.`);
}
function loadArtifact(path) {
    const raw = JSON.parse(readFileSync(path, 'utf-8'));
    if (typeof raw !== 'object' || raw === null)
        throw new Error(`Artifact at ${path} is not a JSON object`);
    const obj = raw;
    const bytecode = obj.bytecode;
    const deployedBytecode = obj.deployedBytecode;
    const abi = obj.abi;
    if (typeof bytecode !== 'string' || !/^0x[0-9a-fA-F]*$/.test(bytecode)) {
        throw new Error(`Artifact bytecode missing or malformed: ${typeof bytecode}`);
    }
    if (typeof deployedBytecode !== 'string' || !/^0x[0-9a-fA-F]*$/.test(deployedBytecode)) {
        throw new Error(`Artifact deployedBytecode missing or malformed: ${typeof deployedBytecode}`);
    }
    if (!Array.isArray(abi))
        throw new Error(`Artifact abi missing or not an array: ${typeof abi}`);
    const immutableReferences = (obj.immutableReferences ?? {});
    return { bytecode: bytecode, abi, deployedBytecode, immutableReferences };
}
main().catch((err) => {
    console.error('\nUpgrade v10 failed:', err);
    process.exit(1);
});
//# sourceMappingURL=upgrade-vault-v10-vrf-stability.js.map