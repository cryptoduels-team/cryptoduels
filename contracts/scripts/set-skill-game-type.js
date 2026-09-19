/**
 * Admin tx: setSkillGameType(gameType, true) on Saigon.
 *
 * Idempotent: reads isSkillGameType[GAME_TYPE] first. If already enabled,
 * logs and exits 0 without sending a transaction.
 *
 * Safety checks performed BEFORE tx:
 *   1. deployer holds DEFAULT_ADMIN_ROLE — required by onlyRole guard
 *   2. contract is not paused (setSkillGameType is not pause-gated, but
 *      surface it as a warning so the operator knows the vault state)
 *
 * After tx confirmation:
 *   Re-reads isSkillGameType[GAME_TYPE] and asserts === true. Non-zero exit
 *   if post-tx verification fails.
 *
 * Usage:
 *   cd contracts
 *   npx tsx scripts/set-skill-game-type.ts
 *
 * Requires contracts/.env with:
 *   DEPLOYER_PRIVATE_KEY=0x<64-hex-chars>
 *   SAIGON_RPC_URL=https://saigon-testnet.roninchain.com/rpc  (optional)
 *
 * @security money-path: enables Pong game type for on-chain resolution.
 *   All state changes are verified post-tx. Idempotent re-runs are safe.
 */
import 'dotenv/config';
import { createPublicClient, createWalletClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { saigon } from './lib/saigon.js';
// ---------------------------------------------------------------------------
// Configurable constant — change this to enable a different game type.
// ---------------------------------------------------------------------------
const GAME_TYPE = 4; // Pong skill game type
// ---------------------------------------------------------------------------
// Contract addresses (Saigon testnet)
// ---------------------------------------------------------------------------
const VAULT_ADDRESS = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
// DEFAULT_ADMIN_ROLE is bytes32(0) in OpenZeppelin AccessControl.
const DEFAULT_ADMIN_ROLE = '0x0000000000000000000000000000000000000000000000000000000000000000';
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// ABI — minimal surface: only the functions this script calls.
// ---------------------------------------------------------------------------
const vaultAbi = [
    {
        inputs: [
            { internalType: 'uint8', name: 'gameType', type: 'uint8' },
            { internalType: 'bool', name: 'isSkill', type: 'bool' },
        ],
        name: 'setSkillGameType',
        outputs: [],
        stateMutability: 'nonpayable',
        type: 'function',
    },
    {
        inputs: [{ internalType: 'uint8', name: '', type: 'uint8' }],
        name: 'isSkillGameType',
        outputs: [{ internalType: 'bool', name: '', type: 'bool' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [
            { internalType: 'bytes32', name: 'role', type: 'bytes32' },
            { internalType: 'address', name: 'account', type: 'address' },
        ],
        name: 'hasRole',
        outputs: [{ internalType: 'bool', name: '', type: 'bool' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'paused',
        outputs: [{ internalType: 'bool', name: '', type: 'bool' }],
        stateMutability: 'view',
        type: 'function',
    },
];
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function isValidPrivateKey(value) {
    return /^0x[0-9a-fA-F]{64}$/.test(value);
}
// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
    const rpcUrl = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
    const rawKey = process.env.DEPLOYER_PRIVATE_KEY ?? '';
    if (!isValidPrivateKey(rawKey)) {
        console.error(JSON.stringify({
            action: 'admin:setSkillGameType',
            status: 'error',
            error: 'DEPLOYER_PRIVATE_KEY must be a 0x-prefixed 32-byte hex string',
            timestamp: new Date().toISOString(),
        }));
        process.exit(1);
    }
    const account = privateKeyToAccount(rawKey);
    const publicClient = createPublicClient({
        chain: saigon,
        transport: http(rpcUrl),
    });
    const walletClient = createWalletClient({
        account,
        chain: saigon,
        transport: http(rpcUrl),
    });
    console.log(JSON.stringify({
        action: 'admin:setSkillGameType',
        status: 'starting',
        vault: VAULT_ADDRESS,
        gameType: GAME_TYPE,
        deployer: account.address,
        network: 'saigon',
        timestamp: new Date().toISOString(),
    }));
    // --- Verify connectivity ---
    const blockNumber = await publicClient.getBlockNumber();
    console.log(JSON.stringify({
        action: 'admin:setSkillGameType',
        status: 'connected',
        blockNumber: blockNumber.toString(),
        timestamp: new Date().toISOString(),
    }));
    // --- Idempotency check: read current value BEFORE any tx ---
    // @security pre-tx invariant: skip if already in desired state.
    // Reads use the latest block (viem default). On a lagging RPC the read may be
    // stale and the script would send a duplicate tx — but the post-tx verify
    // re-reads and is the authoritative gate. Note: `blockTag: 'finalized'` is
    // intentionally NOT used here — Ronin's finality semantics differ from
    // Ethereum and Saigon RPCs do not reliably serve that tag.
    const alreadyEnabled = await publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'isSkillGameType',
        args: [GAME_TYPE],
    });
    if (alreadyEnabled) {
        console.log(JSON.stringify({
            action: 'admin:setSkillGameType',
            gameType: GAME_TYPE,
            status: 'already-enabled',
            message: 'isSkillGameType[4] is already true — no tx needed',
            timestamp: new Date().toISOString(),
        }));
        process.exit(0);
    }
    // --- Authorization check: deployer must hold DEFAULT_ADMIN_ROLE ---
    const hasAdminRole = await publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'hasRole',
        args: [DEFAULT_ADMIN_ROLE, account.address],
    });
    if (!hasAdminRole) {
        console.error(JSON.stringify({
            action: 'admin:setSkillGameType',
            status: 'error',
            error: 'Deployer does not hold DEFAULT_ADMIN_ROLE on the vault',
            deployer: account.address,
            vault: VAULT_ADDRESS,
            timestamp: new Date().toISOString(),
        }));
        process.exit(1);
    }
    // --- Pause state check (informational warning) ---
    // setSkillGameType is not pause-gated, but surface vault state to operator.
    const isPaused = await publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'paused',
        args: [],
    });
    if (isPaused) {
        // @security warning — vault paused. setSkillGameType still works (not
        // pause-gated), but this indicates an incident. Operator decides to proceed.
        console.error(JSON.stringify({
            action: 'admin:setSkillGameType',
            status: 'error',
            error: 'Vault is currently paused — resolve incident before enabling game type',
            vault: VAULT_ADDRESS,
            timestamp: new Date().toISOString(),
        }));
        process.exit(1);
    }
    // --- Gas estimation ---
    const feeData = await publicClient.estimateFeesPerGas();
    const maxPriorityFee = feeData.maxPriorityFeePerGas ?? BigInt(20e9); // Ronin floor 20 gwei
    const maxFeePerGas = feeData.maxFeePerGas ?? BigInt(22e9);
    const estimatedCostRon = Number((maxFeePerGas * BigInt(60_000)) / BigInt(1e12)) / 1e6; // rough gas units @ 60k
    console.log(JSON.stringify({
        action: 'admin:setSkillGameType',
        status: 'gas-estimate',
        maxPriorityFee: maxPriorityFee.toString(),
        maxFeePerGas: maxFeePerGas.toString(),
        estimated_cost_RON: estimatedCostRon,
        timestamp: new Date().toISOString(),
    }));
    // --- Send tx ---
    // @security tx: enables Pong (gameType=4) as a skill-resolved game on-chain.
    // Assumes exclusive deployer-key access during this script's lifetime. If
    // another process consumes the nonce concurrently, viem surfaces a nonce
    // collision error and the post-tx verify catches the resulting state mismatch.
    const nonce = await publicClient.getTransactionCount({
        address: account.address,
        blockTag: 'pending',
    });
    console.log(JSON.stringify({
        action: 'admin:setSkillGameType',
        status: 'sending',
        gameType: GAME_TYPE,
        isSkill: true,
        nonce,
        timestamp: new Date().toISOString(),
    }));
    const txHash = await walletClient.writeContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'setSkillGameType',
        args: [GAME_TYPE, true],
        maxPriorityFeePerGas: maxPriorityFee,
        maxFeePerGas: maxFeePerGas,
        nonce,
    });
    console.log(JSON.stringify({
        action: 'admin:setSkillGameType',
        status: 'pending',
        txHash,
        timestamp: new Date().toISOString(),
    }));
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    console.log(JSON.stringify({
        action: 'admin:setSkillGameType',
        status: receipt.status === 'success' ? 'confirmed' : 'reverted',
        txHash,
        blockNumber: receipt.blockNumber.toString(),
        gasUsed: receipt.gasUsed.toString(),
        timestamp: new Date().toISOString(),
    }));
    if (receipt.status !== 'success') {
        console.error(JSON.stringify({
            action: 'admin:setSkillGameType',
            status: 'error',
            error: 'Transaction reverted',
            txHash,
            timestamp: new Date().toISOString(),
        }));
        process.exit(1);
    }
    // --- Post-tx verification: re-read isSkillGameType[GAME_TYPE] ---
    // @security post-tx invariant: verify desired state is live on-chain.
    const enabledPostTx = await publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'isSkillGameType',
        args: [GAME_TYPE],
    });
    if (!enabledPostTx) {
        console.error(JSON.stringify({
            action: 'admin:setSkillGameType',
            status: 'error',
            error: 'Post-tx verification failed: isSkillGameType[4] is still false',
            txHash,
            timestamp: new Date().toISOString(),
        }));
        process.exit(1);
    }
    console.log(JSON.stringify({
        action: 'admin:setSkillGameType',
        gameType: GAME_TYPE,
        status: 'success',
        message: 'isSkillGameType[4] === true — Pong enabled as skill game on-chain',
        txHash,
        timestamp: new Date().toISOString(),
    }));
}
main().catch((err) => {
    console.error(JSON.stringify({
        action: 'admin:setSkillGameType',
        status: 'fatal',
        error: err instanceof Error ? err.message : String(err),
        timestamp: new Date().toISOString(),
    }));
    process.exit(1);
});
//# sourceMappingURL=set-skill-game-type.js.map