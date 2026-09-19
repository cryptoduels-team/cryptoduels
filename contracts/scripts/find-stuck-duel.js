/**
 * Diagnose stuck duels on Saigon testnet.
 *
 * Reads duelCounter, iterates recent duels, and prints ACTIVE ones.
 * Also checks inDuel status for involved players.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/find-stuck-duel.ts
 */
import 'dotenv/config';
import { createPublicClient, formatUnits, http } from 'viem';
import { saigon } from './lib/saigon.js';
const VAULT = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const STATUS_LABELS = {
    0: 'NONE',
    1: 'ACTIVE',
    2: 'RESOLVED',
    3: 'CANCELLED',
};
const GAME_TYPE_LABELS = {
    0: 'CoinFlip',
    1: 'Dice',
    2: 'HigherLower',
    3: 'Chess',
};
const abi = [
    {
        inputs: [],
        name: 'duelCounter',
        outputs: [{ name: '', type: 'uint256' }],
        stateMutability: 'view',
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
    {
        inputs: [{ name: 'gameType', type: 'uint8' }],
        name: 'isSkillGameType',
        outputs: [{ name: '', type: 'bool' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'OPERATOR_ROLE',
        outputs: [{ name: '', type: 'bytes32' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [
            { name: 'role', type: 'bytes32' },
            { name: 'account', type: 'address' },
        ],
        name: 'hasRole',
        outputs: [{ name: '', type: 'bool' }],
        stateMutability: 'view',
        type: 'function',
    },
];
async function main() {
    const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
    const client = createPublicClient({
        chain: saigon,
        transport: http(rpcUrl),
    });
    console.log(`\n=== CryptoDuelsVault Stuck Duel Finder ===`);
    console.log(`Vault: ${VAULT}`);
    console.log(`RPC:   ${rpcUrl}\n`);
    // Get current block
    const block = await client.getBlockNumber();
    console.log(`Current block: ${block}\n`);
    // Get duel counter
    const duelCounter = await client.readContract({
        address: VAULT,
        abi,
        functionName: 'duelCounter',
    });
    console.log(`Total duels created: ${duelCounter}\n`);
    if (duelCounter === 0n) {
        console.log('No duels found.');
        return;
    }
    // Check if Chess is a skill game type
    const chessIsSkill = await client.readContract({
        address: VAULT,
        abi,
        functionName: 'isSkillGameType',
        args: [3],
    });
    console.log(`Chess (gameType 3) is skill game: ${chessIsSkill}\n`);
    // Check deployer roles
    const pk = process.env.DEPLOYER_PRIVATE_KEY;
    if (pk) {
        const { privateKeyToAccount } = await import('viem/accounts');
        const deployer = privateKeyToAccount(pk).address;
        const operatorRole = await client.readContract({
            address: VAULT,
            abi,
            functionName: 'OPERATOR_ROLE',
        });
        const deployerHasOperator = await client.readContract({
            address: VAULT,
            abi,
            functionName: 'hasRole',
            args: [operatorRole, deployer],
        });
        console.log(`Deployer ${deployer}`);
        console.log(`  has OPERATOR_ROLE: ${deployerHasOperator}\n`);
    }
    // Iterate ALL duels to find stuck ones
    const start = 1n;
    const playersToCheck = new Set();
    console.log(`--- Scanning ALL duels 1 to ${duelCounter} ---\n`);
    for (let i = start; i <= duelCounter; i++) {
        const duel = await client.readContract({
            address: VAULT,
            abi,
            functionName: 'duels',
            args: [i],
        });
        const [player1, player2, amount, gameType, tier, status, createdBlock, vrfRequestHash] = duel;
        const statusLabel = STATUS_LABELS[status] ?? `UNKNOWN(${status})`;
        const gameLabel = GAME_TYPE_LABELS[gameType] ?? `Unknown(${gameType})`;
        // Print all duels
        console.log(`Duel #${i}:`);
        console.log(`  Player1:    ${player1}`);
        console.log(`  Player2:    ${player2}`);
        console.log(`  Game:       ${gameLabel} (${gameType})`);
        console.log(`  Tier:       ${tier}`);
        console.log(`  Amount:     ${formatUnits(amount, 6)} USDC`);
        console.log(`  Status:     ${statusLabel} (${status})`);
        console.log(`  CreatedBlk: ${createdBlock}`);
        console.log(`  VRF Hash:   ${vrfRequestHash}`);
        if (status === 1) {
            const blocksSinceCreation = block - createdBlock;
            const cancelDelay = 100n;
            const canCancel = blocksSinceCreation > cancelDelay;
            console.log(`  Blocks ago: ${blocksSinceCreation} (cancel delay: ${cancelDelay}, can cancel: ${canCancel})`);
        }
        console.log('');
        if (status === 1) {
            playersToCheck.add(player1);
            playersToCheck.add(player2);
        }
    }
    // Check inDuel for affected players
    if (playersToCheck.size > 0) {
        console.log(`--- inDuel status for ACTIVE duel players ---\n`);
        for (const player of playersToCheck) {
            const stuck = await client.readContract({
                address: VAULT,
                abi,
                functionName: 'inDuel',
                args: [player],
            });
            const balance = await client.readContract({
                address: VAULT,
                abi,
                functionName: 'balances',
                args: [player],
            });
            console.log(`  ${player}: inDuel=${stuck}, balance=${formatUnits(balance, 6)} USDC`);
        }
        console.log('');
    }
    else {
        console.log('No ACTIVE duels found.\n');
    }
}
main().catch((err) => {
    console.error('Error:', err);
    process.exit(1);
});
//# sourceMappingURL=find-stuck-duel.js.map