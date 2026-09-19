/**
 * Recover stuck duels on Saigon post-V6 upgrade.
 * Operator calls emergencyCancel for duelIds passed via CLEAR_DUEL_IDS env var.
 * Deployer key holds OPERATOR_ROLE on Saigon.
 *
 * The duels() ABI mirrors struct Duel in CryptoDuelsVault.sol (8 fields).
 * Verified 2026-08-28: player1, player2, amount, gameType, tier, status,
 * createdBlock, vrfRequestHash — all present and correctly typed.
 */
import 'dotenv/config';
import { createPublicClient, createWalletClient, http, parseGwei, } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { saigon } from './lib/saigon.js';
const PROXY = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const ABI = [
    {
        type: 'function',
        name: 'emergencyCancel',
        stateMutability: 'nonpayable',
        inputs: [{ name: 'duelId', type: 'uint256' }],
        outputs: [],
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
        name: 'duels',
        stateMutability: 'view',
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
    {
        type: 'function',
        name: 'inDuel',
        stateMutability: 'view',
        inputs: [{ type: 'address' }],
        outputs: [{ type: 'bool' }],
    },
];
async function main() {
    const pk = process.env.DEPLOYER_PRIVATE_KEY;
    if (!pk)
        throw new Error('Missing DEPLOYER_PRIVATE_KEY');
    const account = privateKeyToAccount(pk);
    const duelIdsRaw = process.env.CLEAR_DUEL_IDS ?? '';
    const duelIds = duelIdsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map(BigInt);
    if (duelIds.length === 0)
        throw new Error('CLEAR_DUEL_IDS env var required (e.g. "81,82")');
    const publicClient = createPublicClient({ chain: saigon, transport: http() });
    const walletClient = createWalletClient({ account, chain: saigon, transport: http() });
    // EIP-1559 transaction fees — never hardcode gasPrice (contracts/AGENTS.md).
    const feeData = await publicClient.estimateFeesPerGas();
    const minPriorityFee = parseGwei('20');
    const maxPriorityFeePerGas = feeData.maxPriorityFeePerGas > minPriorityFee
        ? feeData.maxPriorityFeePerGas
        : minPriorityFee;
    const timeout = (await publicClient.readContract({
        address: PROXY,
        abi: ABI,
        functionName: 'emergencyTimeoutBlocks',
    }));
    const currentBlock = await publicClient.getBlockNumber();
    console.log(`Saigon block: ${currentBlock} | emergencyTimeoutBlocks: ${timeout} | operator: ${account.address}`);
    for (const duelId of duelIds) {
        const duel = (await publicClient.readContract({
            address: PROXY,
            abi: ABI,
            functionName: 'duels',
            args: [duelId],
        }));
        const [p1, p2, , , , status, createdBlock] = duel;
        const elapsed = currentBlock - createdBlock;
        console.log(`\nDuel #${duelId}: status=${status} createdBlock=${createdBlock} elapsed=${elapsed} blocks`);
        if (status !== 1) {
            console.log('  skip — status != ACTIVE');
            continue;
        }
        if (elapsed < timeout) {
            console.log(`  skip — elapsed ${elapsed} < timeout ${timeout}`);
            continue;
        }
        const tx = await walletClient.writeContract({
            address: PROXY,
            abi: ABI,
            functionName: 'emergencyCancel',
            args: [duelId],
            maxFeePerGas: feeData.maxFeePerGas,
            maxPriorityFeePerGas,
        });
        console.log(`  tx: ${tx}`);
        const rcpt = await publicClient.waitForTransactionReceipt({ hash: tx });
        if (rcpt.status !== 'success')
            throw new Error(`emergencyCancel(${duelId}) reverted! ${tx}`);
        const p1Stuck = (await publicClient.readContract({
            address: PROXY,
            abi: ABI,
            functionName: 'inDuel',
            args: [p1],
        }));
        const p2Stuck = (await publicClient.readContract({
            address: PROXY,
            abi: ABI,
            functionName: 'inDuel',
            args: [p2],
        }));
        console.log(`  [OK] cancelled. inDuel[${p1.slice(0, 10)}]=${p1Stuck} inDuel[${p2.slice(0, 10)}]=${p2Stuck}`);
    }
    console.log('\nRecovery complete.');
}
main().catch((e) => {
    console.error('Recovery failed:', e);
    process.exit(1);
});
//# sourceMappingURL=recover-stuck-duels-saigon.js.map