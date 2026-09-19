/**
 * Cancel a stuck ACTIVE duel on Saigon testnet.
 *
 * The deployer is player1 of the stuck duel, so they can call cancelDuel directly.
 * CANCEL_DELAY of 100 blocks must have passed since duel creation.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/cancel-stuck-duel.ts
 */
import 'dotenv/config';
import { createPublicClient, createWalletClient, formatUnits, http, } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { saigon } from './lib/saigon.js';
const VAULT = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
// Duel to cancel — update this if needed
const DUEL_ID = 31n;
const abi = [
    {
        inputs: [{ name: 'duelId', type: 'uint256' }],
        name: 'cancelDuel',
        outputs: [],
        stateMutability: 'nonpayable',
        type: 'function',
    },
    {
        inputs: [{ name: '', type: 'uint256' }],
        name: 'duels',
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
        stateMutability: 'view',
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
        inputs: [{ name: '', type: 'address' }],
        name: 'balances',
        outputs: [{ name: '', type: 'uint256' }],
        stateMutability: 'view',
        type: 'function',
    },
];
async function main() {
    const pk = process.env.DEPLOYER_PRIVATE_KEY;
    if (!pk)
        throw new Error('Missing DEPLOYER_PRIVATE_KEY in .env');
    const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
    const account = privateKeyToAccount(pk);
    const publicClient = createPublicClient({
        chain: saigon,
        transport: http(rpcUrl),
    });
    const walletClient = createWalletClient({
        account,
        chain: saigon,
        transport: http(rpcUrl),
    });
    console.log(`\n=== Cancel Stuck Duel #${DUEL_ID} ===`);
    console.log(`Vault:    ${VAULT}`);
    console.log(`Caller:   ${account.address}`);
    // 1. Verify duel is still ACTIVE
    const duel = await publicClient.readContract({
        address: VAULT,
        abi,
        functionName: 'duels',
        args: [DUEL_ID],
    });
    const [player1, player2, amount, _gameType, _tier, status, createdBlock] = duel;
    console.log(`\nDuel #${DUEL_ID} status: ${status} (1=ACTIVE)`);
    console.log(`  Player1: ${player1}`);
    console.log(`  Player2: ${player2}`);
    console.log(`  Amount:  ${formatUnits(amount, 6)} USDC`);
    if (status !== 1) {
        console.log(`\nDuel is NOT active (status=${status}). Nothing to cancel.`);
        return;
    }
    // 2. Verify caller is a participant
    if (account.address.toLowerCase() !== player1.toLowerCase() &&
        account.address.toLowerCase() !== player2.toLowerCase()) {
        throw new Error(`Caller ${account.address} is not a participant of duel #${DUEL_ID}. ` +
            `Players: ${player1}, ${player2}`);
    }
    // 3. Verify CANCEL_DELAY has passed
    const currentBlock = await publicClient.getBlockNumber();
    const blocksSince = currentBlock - createdBlock;
    console.log(`\nBlocks since creation: ${blocksSince} (need > 100)`);
    if (blocksSince <= 100n) {
        throw new Error(`CANCEL_DELAY not met. Current block: ${currentBlock}, ` +
            `created: ${createdBlock}, need: ${createdBlock + 100n}`);
    }
    // 4. Check inDuel before
    const p1InDuelBefore = await publicClient.readContract({
        address: VAULT,
        abi,
        functionName: 'inDuel',
        args: [player1],
    });
    const p2InDuelBefore = await publicClient.readContract({
        address: VAULT,
        abi,
        functionName: 'inDuel',
        args: [player2],
    });
    console.log(`\nBefore cancel:`);
    console.log(`  ${player1} inDuel: ${p1InDuelBefore}`);
    console.log(`  ${player2} inDuel: ${p2InDuelBefore}`);
    // 5. Send cancelDuel transaction
    console.log(`\nSending cancelDuel(${DUEL_ID})...`);
    const hash = await walletClient.writeContract({
        address: VAULT,
        abi,
        functionName: 'cancelDuel',
        args: [DUEL_ID],
    });
    console.log(`Tx hash: ${hash}`);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') {
        throw new Error(`Transaction reverted! Hash: ${hash}`);
    }
    console.log(`\nTransaction confirmed in block ${receipt.blockNumber}`);
    console.log(`Gas used: ${receipt.gasUsed}`);
    // 6. Verify post-cancel state
    const duelAfter = await publicClient.readContract({
        address: VAULT,
        abi,
        functionName: 'duels',
        args: [DUEL_ID],
    });
    const p1InDuelAfter = await publicClient.readContract({
        address: VAULT,
        abi,
        functionName: 'inDuel',
        args: [player1],
    });
    const p2InDuelAfter = await publicClient.readContract({
        address: VAULT,
        abi,
        functionName: 'inDuel',
        args: [player2],
    });
    const p1Balance = await publicClient.readContract({
        address: VAULT,
        abi,
        functionName: 'balances',
        args: [player1],
    });
    const p2Balance = await publicClient.readContract({
        address: VAULT,
        abi,
        functionName: 'balances',
        args: [player2],
    });
    console.log(`\nAfter cancel:`);
    console.log(`  Duel #${DUEL_ID} status: ${duelAfter[5]} (3=CANCELLED)`);
    console.log(`  ${player1} inDuel: ${p1InDuelAfter}, balance: ${formatUnits(p1Balance, 6)} USDC`);
    console.log(`  ${player2} inDuel: ${p2InDuelAfter}, balance: ${formatUnits(p2Balance, 6)} USDC`);
    if (duelAfter[5] === 3 && !p1InDuelAfter && !p2InDuelAfter) {
        console.log(`\n=== SUCCESS: Duel #${DUEL_ID} cancelled. Both players unlocked. ===`);
    }
    else {
        console.log(`\n=== WARNING: Unexpected post-cancel state. Check manually. ===`);
    }
}
main().catch((err) => {
    console.error('\nCancel failed:', err);
    process.exit(1);
});
//# sourceMappingURL=cancel-stuck-duel.js.map