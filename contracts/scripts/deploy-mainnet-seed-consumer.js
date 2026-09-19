/**
 * Deploy MinimalVRFConsumer on Ronin MAINNET (chain 2020).
 *
 * One-time ops script: deploys the seed source for the pool-based courier.
 * The consumer emits RandomSeedFulfilled(uint256 seed) events that the
 * courier watches to fill its seed pool.
 *
 * Reuses the encodeDeployData-CON-args pattern from vrf-oracle-probe.ts
 * (lesson: without constructor arg, viaIR abi_decode reverts).
 *
 * Usage:
 *   cd contracts && npx tsx scripts/deploy-mainnet-seed-consumer.ts
 *
 * Requires: DEPLOYER_PRIVATE_KEY + MAINNET_RPC_URL in .env.
 */
import 'dotenv/config';
import { createPublicClient, createWalletClient, encodeDeployData, http, parseGwei, } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const roninMainnet = {
    id: 2020,
    name: 'Ronin Mainnet',
    nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
    rpcUrls: { default: { http: ['https://api.roninchain.com/rpc'] } },
};
const VRF_COORDINATOR = '0x16a62a921e7fec5bf867ff5c805b662db757b778';
const MIN_PRIORITY_FEE = parseGwei('20'); // EIP-1559 floor per contracts/AGENTS.md
const MINIMAL_VRF_CONSUMER_ABI = [
    {
        type: 'constructor',
        inputs: [{ name: '_coordinator', type: 'address' }],
    },
    {
        type: 'event',
        name: 'RandomSeedFulfilled',
        inputs: [{ name: 'seed', type: 'uint256', indexed: false }],
    },
];
function loadConsumerBytecode() {
    const artifactPath = resolve(import.meta.dirname ?? '.', '../artifacts/contracts/test/MinimalVRFConsumer.sol/MinimalVRFConsumer.json');
    const raw = JSON.parse(readFileSync(artifactPath, 'utf-8'));
    const obj = raw;
    const bytecode = obj.bytecode;
    if (typeof bytecode !== 'string' || !/^0x[0-9a-fA-F]*$/.test(bytecode)) {
        throw new Error(`MinimalVRFConsumer bytecode missing or malformed: ${typeof bytecode}`);
    }
    return bytecode;
}
async function main() {
    const pk = process.env.DEPLOYER_PRIVATE_KEY;
    if (!pk) {
        console.error('ERROR: Missing DEPLOYER_PRIVATE_KEY in .env');
        process.exit(1);
    }
    const rpcUrl = process.env.MAINNET_RPC_URL || 'https://api.roninchain.com/rpc';
    const account = privateKeyToAccount(pk);
    console.log('\n=== Deploy MinimalVRFConsumer (Ronin Mainnet) ===');
    console.log(`Coordinator: ${VRF_COORDINATOR}`);
    console.log(`Deployer:    ${account.address}`);
    console.log(`RPC:         ${rpcUrl}`);
    const publicClient = createPublicClient({ chain: roninMainnet, transport: http(rpcUrl) });
    const walletClient = createWalletClient({ account, chain: roninMainnet, transport: http(rpcUrl) });
    // EIP-1559 gas estimation — NEVER hardcode gasPrice (contracts/AGENTS.md).
    const feeData = await publicClient.estimateFeesPerGas();
    const maxPriorityFeePerGas = feeData.maxPriorityFeePerGas > MIN_PRIORITY_FEE
        ? feeData.maxPriorityFeePerGas
        : MIN_PRIORITY_FEE;
    const maxFeePerGas = feeData.maxFeePerGas;
    console.log(`\nEIP-1559 gas: maxFeePerGas=${maxFeePerGas} wei, maxPriorityFeePerGas=${maxPriorityFeePerGas} wei`);
    // Deploy MinimalVRFConsumer — encodeDeployData with constructor arg
    // (lesson from probe: without args, viaIR abi_decode reverts)
    console.log('\nDeploying MinimalVRFConsumer...');
    const bytecode = loadConsumerBytecode();
    const deployData = encodeDeployData({
        abi: MINIMAL_VRF_CONSUMER_ABI,
        bytecode,
        args: [VRF_COORDINATOR],
    });
    const deployHash = await walletClient.sendTransaction({
        data: deployData,
        maxFeePerGas,
        maxPriorityFeePerGas,
    });
    console.log(`Deploy tx: ${deployHash}`);
    const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
    if (deployReceipt.status !== 'success') {
        console.error(`STOP — Deploy reverted! Hash: ${deployHash}`);
        process.exit(1);
    }
    const consumerAddress = deployReceipt.contractAddress;
    if (!consumerAddress) {
        console.error('STOP — Could not determine deployed address');
        process.exit(1);
    }
    console.log(`\nConsumer deployed at: ${consumerAddress}`);
    console.log(`  Block: ${deployReceipt.blockNumber} | Gas: ${deployReceipt.gasUsed}`);
    console.log(`\nSet MAINNET_VRF_CONSUMER_ADDRESS=${consumerAddress} in worker .env`);
}
main().catch((err) => {
    console.error('\nDeploy failed:', err);
    process.exit(1);
});
//# sourceMappingURL=deploy-mainnet-seed-consumer.js.map