/**
 * Configure tiers and post-deploy settings for mainnet.
 *
 * This script is the mainnet post-deploy configuration step. It must only be
 * run AFTER the Sky Mavis allowlist is confirmed (deployer address must be
 * whitelisted on Ronin mainnet before first deploy). Contact Sky Mavis through
 * official channels (Discord / partner program) and provide:
 *   - Deployer EOA address
 *   - Contract description (CryptoDuelsVault, GameResolver)
 *   - Audit report
 *
 * Usage:
 *   cd contracts && npx hardhat run scripts/post-deploy/allowlist-mainnet.ts \
 *     --network ronin
 *
 * Requires .env:
 *   DEPLOYER_PRIVATE_KEY  — deployer EOA private key
 *   RONIN_RPC_URL         — Ronin mainnet RPC
 */
import 'dotenv/config';
import { createPublicClient, createWalletClient, formatUnits, http, parseUnits, } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ronin } from '../lib/ronin.js';
function parsePrivateKey(raw) {
    if (!/^0x[0-9a-fA-F]{64}$/.test(raw)) {
        throw new Error('DEPLOYER_PRIVATE_KEY must be a 0x-prefixed 32-byte hex');
    }
    return raw;
}
// --- Vault ABI (only setTier + tiers needed) ---
const vaultAbi = [
    {
        inputs: [
            { internalType: 'uint8', name: 'tierId', type: 'uint8' },
            { internalType: 'uint256', name: 'amount', type: 'uint256' },
            { internalType: 'uint16', name: 'feeBps', type: 'uint16' },
            { internalType: 'bool', name: 'active', type: 'bool' },
        ],
        name: 'setTier',
        outputs: [],
        stateMutability: 'nonpayable',
        type: 'function',
    },
    {
        inputs: [{ internalType: 'uint8', name: '', type: 'uint8' }],
        name: 'tiers',
        outputs: [
            { internalType: 'uint256', name: 'amount', type: 'uint256' },
            { internalType: 'uint16', name: 'feeBps', type: 'uint16' },
            { internalType: 'bool', name: 'active', type: 'bool' },
        ],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'DEFAULT_ADMIN_ROLE',
        outputs: [{ internalType: 'bytes32', name: '', type: 'bytes32' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [
            { internalType: 'bytes32', name: '', type: 'bytes32' },
            { internalType: 'address', name: '', type: 'address' },
        ],
        name: 'hasRole',
        outputs: [{ internalType: 'bool', name: '', type: 'bool' }],
        stateMutability: 'view',
        type: 'function',
    },
];
// Mainnet tier configuration — production-safe values.
// Adjust based on the game's economy design before running on mainnet.
const TIERS = [
    { tierId: 1, amountUsdc: '1', feeBps: 500 }, // 1 USDC, 5% fee
    { tierId: 2, amountUsdc: '5', feeBps: 400 }, // 5 USDC, 4% fee
    { tierId: 3, amountUsdc: '25', feeBps: 300 }, // 25 USDC, 3% fee
];
// --- Mainnet contract address placeholder ---
// This address must be set from the actual deployment artifact after deploy.
const VAULT_ADDRESS = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
async function main() {
    const rawKey = process.env.DEPLOYER_PRIVATE_KEY;
    if (!rawKey) {
        console.error('ERROR: DEPLOYER_PRIVATE_KEY not set in .env');
        process.exit(1);
    }
    const privateKey = parsePrivateKey(rawKey);
    const rpcUrl = process.env.RONIN_RPC_URL;
    if (!rpcUrl) {
        console.error('ERROR: RONIN_RPC_URL not set in .env');
        process.exit(1);
    }
    const account = privateKeyToAccount(privateKey);
    console.log(`\nDeployer: ${account.address}`);
    console.log(`Vault:    ${VAULT_ADDRESS}`);
    console.log(`Network:  Ronin mainnet (2020)\n`);
    // --- Pre-flight: verify allowlist ---
    const publicClient = createPublicClient({ chain: ronin, transport: http(rpcUrl) });
    const walletClient = createWalletClient({ account, chain: ronin, transport: http(rpcUrl) });
    const blockNumber = await publicClient.getBlockNumber();
    console.log(`Connected — block #${blockNumber}\n`);
    // Verify deployer has DEFAULT_ADMIN_ROLE on the vault.
    // If using Gnosis Safe as owner, this script must be run from the Safe.
    const defaultAdminRole = await publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'DEFAULT_ADMIN_ROLE',
    });
    const hasAdminRole = await publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'hasRole',
        args: [defaultAdminRole, account.address],
    });
    if (!hasAdminRole) {
        console.error('ERROR: Deployer does not have DEFAULT_ADMIN_ROLE on the vault. ' +
            'Ensure the deployer (or Gnosis Safe) is whitelisted on Ronin mainnet ' +
            'and holds the admin role before running this script.');
        console.error('Contact Sky Mavis for allowlist confirmation if not yet done.');
        process.exit(1);
    }
    console.log('✓ Deployer has DEFAULT_ADMIN_ROLE — ready to configure tiers.\n');
    // --- Configure each tier ---
    for (const tier of TIERS) {
        const amount = parseUnits(tier.amountUsdc, 6);
        console.log(`Configuring tier ${tier.tierId}: ${tier.amountUsdc} USDC, ${tier.feeBps} bps (${tier.feeBps / 100}% fee), active=true`);
        const hash = await walletClient.writeContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'setTier',
            args: [tier.tierId, amount, tier.feeBps, true],
        });
        console.log(`  tx: ${hash}`);
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        console.log(`  status: ${receipt.status} (block #${receipt.blockNumber})\n`);
        if (receipt.status !== 'success') {
            console.error(`  FAILED — tier ${tier.tierId} was not configured.`);
            process.exit(1);
        }
    }
    // --- Verification ---
    console.log('--- Verification ---\n');
    for (const tier of TIERS) {
        const [amount, feeBps, active] = await publicClient.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'tiers',
            args: [tier.tierId],
        });
        const expected = parseUnits(tier.amountUsdc, 6);
        const ok = amount === expected && feeBps === tier.feeBps && active === true;
        console.log(`Tier ${tier.tierId}: ${formatUnits(amount, 6)} USDC, ${feeBps} bps, active=${active} ${ok ? '✓' : '✗ MISMATCH'}`);
        if (!ok) {
            console.error(`  Expected: ${tier.amountUsdc} USDC, ${tier.feeBps} bps, active=true`);
            process.exit(1);
        }
    }
    console.log('\nAll tiers configured successfully on Ronin mainnet.');
}
main().catch((err) => {
    console.error('Fatal error:', err);
    process.exit(1);
});
//# sourceMappingURL=allowlist-mainnet.js.map