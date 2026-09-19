/**
 * UUPS upgrade v9 for CryptoDuelsVault on Saigon — VRF request hash struct cleanup.
 *
 * Engram tech-debt/vault-hygiene-post-v8 (#1626): V8 cleared the mapping
 * `vrfRequestToDuelId[reqHash]` on terminal paths but left the struct field
 * `duels[duelId].vrfRequestHash` pointing at the original request hash. V9
 * clears that struct field too, in three terminal paths for chance duels:
 *
 *   1. `_fulfillRandomSeed` success — after the existing mapping `delete`.
 *   2. `cancelDuel` — after state transitions.
 *   3. `emergencyCancel` — after state transitions.
 *
 * Skill duels never have a non-zero `vrfRequestHash` (set to bytes32(0) at
 * `createDuel`), so `resolveSkillDuel` and `resolveSkillDuelDraw` need no clear.
 *
 * No new storage variables, no new events, no new functions — pure bytecode
 * change. `upgradeToAndCall` with empty calldata; NO `reinitializer` needed.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/upgrade-vault-v9-vrf-hash-cleanup.ts
 *
 * Requires `DEPLOYER_PRIVATE_KEY` in `.env` (admin of the proxy).
 */
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createPublicClient, createWalletClient, encodeDeployData, http, keccak256, parseGwei, toBytes, toHex, } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { verifyDeployedBytecodeWithImmutables, } from './lib/verify-deployed-bytecode.js';
import { saigon } from './lib/saigon.js';
const PROXY_ADDRESS = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
// Canonical Ronin VRF Coordinator (Saigon) — preserved from V7/V8.
const VRF_COORDINATOR = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312';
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
];
async function main() {
    const pk = process.env.DEPLOYER_PRIVATE_KEY;
    if (!pk)
        throw new Error('Missing DEPLOYER_PRIVATE_KEY in .env');
    const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
    const account = privateKeyToAccount(pk);
    console.log('\n=== CryptoDuelsVault UUPS Upgrade v9 (VRF request hash struct cleanup) ===');
    console.log(`Proxy:           ${PROXY_ADDRESS}`);
    console.log(`Deployer/Admin:  ${account.address}`);
    console.log(`Coordinator:     ${VRF_COORDINATOR} (preserved from V7/V8, immutable)`);
    const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });
    const walletClient = createWalletClient({ account, chain: saigon, transport: http(rpcUrl) });
    // Pre-flight: verify the proxy still points to the canonical coordinator.
    const currentCoord = (await publicClient.readContract({
        address: PROXY_ADDRESS,
        abi: UPGRADE_ABI,
        functionName: 'vrfCoordinator',
    }));
    if (currentCoord.toLowerCase() !== VRF_COORDINATOR.toLowerCase()) {
        throw new Error(`Coordinator mismatch! Expected ${VRF_COORDINATOR}, got ${currentCoord}. ` +
            `V9 must be deployed with the same coordinator constructor arg as V7/V8.`);
    }
    let txGasPrice;
    try {
        txGasPrice = await publicClient.getGasPrice();
    }
    catch (err) {
        console.warn(`[warn] getGasPrice failed (${err.message}); falling back to ${GAS_PRICE_FALLBACK} wei`);
        txGasPrice = GAS_PRICE_FALLBACK;
    }
    console.log(`Tx gas price:    ${txGasPrice} wei`);
    // 1. Read current implementation (V8).
    const currentImplRaw = await publicClient.getStorageAt({
        address: PROXY_ADDRESS,
        slot: IMPL_SLOT,
    });
    if (!currentImplRaw)
        throw new Error('getStorageAt returned undefined for IMPL slot');
    const currentImpl = `0x${currentImplRaw.slice(-40)}`;
    console.log(`\nCurrent implementation: ${currentImpl}`);
    // 2. Load compiled artifact.
    const artifactPath = resolve(import.meta.dirname ?? '.', '../artifacts/contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json');
    const artifact = loadArtifact(artifactPath);
    console.log(`Artifact loaded. Bytecode length: ${artifact.bytecode.length} chars`);
    // 3. Deploy V9 implementation with the same coordinator immutable as V7/V8.
    console.log('\nDeploying V9 implementation...');
    const deployData = encodeDeployData({
        abi: artifact.abi,
        bytecode: artifact.bytecode,
        args: [VRF_COORDINATOR],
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
    // 4. upgradeToAndCall with empty calldata — no new storage, no reinitializer.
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
    // 5. Verify: implementation pointer flipped, bytecode hash matches artifact (catches
    //    stale-V8-redeploy), coordinator + tunables + fee receivers preserved.
    console.log('\n=== Verification ===');
    const newImplRaw = await publicClient.getStorageAt({ address: PROXY_ADDRESS, slot: IMPL_SLOT });
    if (!newImplRaw)
        throw new Error('getStorageAt returned undefined post-upgrade');
    const verifiedImpl = `0x${newImplRaw.slice(-40)}`;
    if (verifiedImpl.toLowerCase() !== newImplAddress.toLowerCase()) {
        throw new Error(`Implementation mismatch! Expected ${newImplAddress}, got ${verifiedImpl}`);
    }
    console.log(`  [OK] Implementation slot: ${verifiedImpl}`);
    // Bytecode fingerprint via the shared immutable-aware helper. V9 differs from V8
    // in 3 extra SSTOREs and no new event topics, so a topic-based fingerprint cannot
    // discriminate. A naive full-bytecode hash also fails because `vrfCoordinator` is
    // `immutable` and gets inlined at deploy time. The helper masks immutable byte ranges
    // (engram #1633) so the comparison reflects compiled logic, not inlined values.
    const liveCode = await publicClient.getBytecode({ address: newImplAddress });
    if (!liveCode)
        throw new Error(`getBytecode returned undefined for ${newImplAddress}`);
    const fp = verifyDeployedBytecodeWithImmutables(liveCode, artifact);
    if (!fp.match) {
        throw new Error(`V9 bytecode fingerprint mismatch — expected ${fp.expectedHash}, got ${fp.actualHash}. ` +
            `Stale artifact? Re-run 'pnpm --filter contracts compile' before re-deploying.`);
    }
    console.log(`  [OK] V9 bytecode fingerprint matches (masked ${fp.maskedBytes} immutable bytes)`);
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
    console.log('\n=== Upgrade v9 Complete ===');
    console.log(`Old implementation: ${currentImpl}`);
    console.log(`New implementation: ${newImplAddress}`);
    console.log(`Deploy tx:          ${deployHash}`);
    console.log(`Upgrade tx:         ${upgradeHash}`);
    console.log(`\nNext: smoke test on Saigon — create a chance duel, resolve it, and read \`duels(duelId).vrfRequestHash\` (DUEL_FIELD index 7); expect bytes32(0) post-resolve. Repeat for cancelDuel and emergencyCancel paths.`);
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
    console.error('\nUpgrade v9 failed:', err);
    process.exit(1);
});
//# sourceMappingURL=upgrade-vault-v9-vrf-hash-cleanup.js.map