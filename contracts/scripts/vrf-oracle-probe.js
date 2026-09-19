/**
 * VRF Oracle Health Probe — standalone script for Saigon testnet.
 *
 * Deploys MinimalVRFConsumer, requests randomness with compliant gasPrice
 * (basefee + 30 gwei offset, minimum 21 gwei), waits up to 30 min for callback.
 *
 * Exit 0 = oracle healthy → proceed with upgrade.
 * Exit 1 = oracle dead → STOP, report to Ronin team.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/vrf-oracle-probe.ts
 *
 * Requires OPERATOR_PRIVATE_KEY in .env.
 */
import 'dotenv/config';
import { createPublicClient, createWalletClient, encodeDeployData, http, parseAbi, parseGwei, } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
const VRF_COORDINATOR = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312';
const CALLBACK_GAS_LIMIT = 500000n;
const TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const POLL_INTERVAL_MS = 5_000; // 5 seconds
const GAS_PRICE_FLOOR = parseGwei('21');
const MINIMAL_VRF_CONSUMER_ABI = [
    {
        type: 'constructor',
        inputs: [{ name: '_coordinator', type: 'address' }],
    },
    {
        type: 'function',
        name: 'request',
        stateMutability: 'payable',
        inputs: [
            { name: 'callbackGasLimit', type: 'uint256' },
            { name: 'gasPrice', type: 'uint256' },
            { name: 'refundAddr', type: 'address' },
        ],
        outputs: [],
    },
    {
        type: 'function',
        name: 'fulfilled',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ type: 'bool' }],
    },
    {
        type: 'function',
        name: 'seed',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ type: 'uint256' }],
    },
    {
        type: 'event',
        name: 'RandomSeedFulfilled',
        inputs: [{ name: 'seed', type: 'uint256', indexed: false }],
    },
];
// Compiled bytecode of MinimalVRFConsumer (must compile contracts first)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { saigon } from './lib/saigon.js';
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
    const pk = process.env.OPERATOR_PRIVATE_KEY;
    if (!pk) {
        console.error('ERROR: Missing OPERATOR_PRIVATE_KEY in .env');
        process.exit(1);
    }
    const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
    const account = privateKeyToAccount(pk);
    console.log('\n=== VRF Oracle Health Probe (Saigon) ===');
    console.log(`Coordinator: ${VRF_COORDINATOR}`);
    console.log(`Deployer:    ${account.address}`);
    console.log(`RPC:         ${rpcUrl}`);
    const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });
    const walletClient = createWalletClient({ account, chain: saigon, transport: http(rpcUrl) });
    // gasPriceToFulfill: max(basefee + vrfGasPriceOffset, 21 gwei floor) — same shape as
    // CryptoDuelsVault.createDuel (gasPriceToFulfill = block.basefee + vrfGasPriceOffset), so the
    // probe measures the gas price the vault actually sends to the coordinator. This value is a
    // CONTRACT ARGUMENT, not the transaction's gas price.
    const VRF_GAS_PRICE_OFFSET_DEFAULT = parseGwei('30'); // matches CryptoDuelsVault default
    const block = await publicClient.getBlock();
    const baseFee = block.baseFeePerGas ?? parseGwei('1');
    const computedGasPrice = baseFee + VRF_GAS_PRICE_OFFSET_DEFAULT;
    const gasPriceToFulfill = computedGasPrice > GAS_PRICE_FLOOR ? computedGasPrice : GAS_PRICE_FLOOR;
    console.log(`\nGas price to fulfill: ${gasPriceToFulfill} wei (${Number(gasPriceToFulfill) / 1e9} gwei)`);
    console.log(`  baseFee: ${baseFee} wei, computed: ${computedGasPrice} wei, floor: ${GAS_PRICE_FLOOR} wei`);
    // Transaction fees are EIP-1559 — never hardcode gasPrice (contracts/AGENTS.md).
    const MIN_PRIORITY_FEE = parseGwei('20');
    const feeData = await publicClient.estimateFeesPerGas();
    const maxPriorityFeePerGas = feeData.maxPriorityFeePerGas > MIN_PRIORITY_FEE
        ? feeData.maxPriorityFeePerGas
        : MIN_PRIORITY_FEE;
    const maxFeePerGas = feeData.maxFeePerGas;
    // Deploy MinimalVRFConsumer — encodeDeployData appends the constructor arg
    // (_coordinator). Sending raw bytecode without it makes viaIR's abi_decode
    // bounds check revert deterministically.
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
    console.log(`Consumer deployed at: ${consumerAddress}`);
    console.log(`  Block: ${deployReceipt.blockNumber} | Gas: ${deployReceipt.gasUsed}`);
    // Request randomness — fee comes from the coordinator itself (same call the
    // worker estimator uses). Hand-rolled formulas miss the service charge and
    // revert with InsufficientFee(). Overpay is refunded to refundAddr.
    const estimatedFee = await publicClient.readContract({
        address: VRF_COORDINATOR,
        abi: parseAbi([
            'function estimateRequestRandomFee(uint256 callbackGasLimit, uint256 gasPrice) view returns (uint256)',
        ]),
        functionName: 'estimateRequestRandomFee',
        args: [CALLBACK_GAS_LIMIT, gasPriceToFulfill],
    });
    const requestFee = (estimatedFee * 110n) / 100n; // +10% buffer
    console.log(`\nRequesting VRF (coordinator estimate: ${estimatedFee} wei, with buffer: ${requestFee} wei / ${Number(requestFee) / 1e18} RON)...`);
    const requestHash = await walletClient.writeContract({
        address: consumerAddress,
        abi: MINIMAL_VRF_CONSUMER_ABI,
        functionName: 'request',
        args: [CALLBACK_GAS_LIMIT, gasPriceToFulfill, account.address],
        value: requestFee,
        maxFeePerGas,
        maxPriorityFeePerGas,
    });
    console.log(`Request tx: ${requestHash}`);
    const requestReceipt = await publicClient.waitForTransactionReceipt({ hash: requestHash });
    if (requestReceipt.status !== 'success') {
        console.error(`STOP — Request reverted! Hash: ${requestHash}`);
        process.exit(1);
    }
    console.log(`Request confirmed in block ${requestReceipt.blockNumber}`);
    // Wait for callback
    console.log(`\nWaiting for VRF callback (timeout: ${TIMEOUT_MS / 1000}s)...`);
    const startTime = Date.now();
    while (Date.now() - startTime < TIMEOUT_MS) {
        const fulfilled = await publicClient.readContract({
            address: consumerAddress,
            abi: MINIMAL_VRF_CONSUMER_ABI,
            functionName: 'fulfilled',
        });
        if (fulfilled) {
            const seed = await publicClient.readContract({
                address: consumerAddress,
                abi: MINIMAL_VRF_CONSUMER_ABI,
                functionName: 'seed',
            });
            const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
            console.log(`\nFULFILLED — seed: ${seed}`);
            console.log(`Callback received in ${elapsed}s`);
            console.log('\n=== Oracle Health: PASS ===');
            process.exit(0);
        }
        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    }
    console.error('\nSTOP — No callback received within 30 minutes');
    console.error('Oracle appears unhealthy. BLOCKING upgrade.');
    process.exit(1);
}
main().catch((err) => {
    console.error('\nProbe failed:', err);
    process.exit(1);
});
//# sourceMappingURL=vrf-oracle-probe.js.map