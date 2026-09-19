/**
 * Post-upgrade vault configuration verification script.
 *
 * Read-only asserts that all critical config fields are preserved:
 * owner, operator role, USDC, VRF coordinator, gameResolver, tiers, fees,
 * isSkillGameType map. Output: clear PASS/FAIL per field.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/verify-vault-config.ts
 *
 * Requires DEPLOYER_PRIVATE_KEY in .env.
 */
import 'dotenv/config';
import { createPublicClient, http, parseAbi } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { saigon } from './lib/saigon.js';
const PROXY_ADDRESS = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const EXPECTED_VRF = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312';
const EXPECTED_USDC = '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77';
const VAULT_ABI = parseAbi([
    'function owner() view returns (address)',
    'function hasRole(bytes32, address) view returns (bool)',
    'function usdc() view returns (address)',
    'function vrfCoordinator() view returns (address)',
    'function gameResolver() view returns (address)',
    'function feeReceiverRON() view returns (address)',
    'function feeReceiverTreasury() view returns (address)',
    'function feeReceiverOps() view returns (address)',
    'function vrfGasPriceOffset() view returns (uint256)',
    'function emergencyTimeoutBlocks() view returns (uint256)',
    'function duelCounter() view returns (uint256)',
    'function tiers(uint8) view returns (uint256 amount, uint256 feeBps, bool active)',
    'function isSkillGameType(uint8) view returns (bool)',
]);
const OPERATOR_ROLE = '0x9f2df0fed2c77648de5860a4cc508cd0818c85b8b8a1ab4cbebc977e0cea81f4';
async function main() {
    const pk = process.env.DEPLOYER_PRIVATE_KEY;
    if (!pk)
        throw new Error('Missing DEPLOYER_PRIVATE_KEY in .env');
    const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
    const account = privateKeyToAccount(pk);
    console.log('\n=== Vault Configuration Verification ===');
    console.log(`Proxy:     ${PROXY_ADDRESS}`);
    console.log(`Caller:    ${account.address}\n`);
    const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });
    const results = [];
    // Owner
    try {
        const owner = (await publicClient.readContract({
            address: PROXY_ADDRESS,
            abi: VAULT_ABI,
            functionName: 'owner',
        }));
        results.push({
            field: 'owner',
            pass: owner.toLowerCase() === account.address.toLowerCase(),
            detail: owner,
        });
    }
    catch (err) {
        results.push({ field: 'owner', pass: false, detail: `ERROR: ${err.message}` });
    }
    // Operator role
    try {
        const hasRole = await publicClient.readContract({
            address: PROXY_ADDRESS,
            abi: VAULT_ABI,
            functionName: 'hasRole',
            args: [OPERATOR_ROLE, account.address],
        });
        results.push({
            field: 'operatorRole',
            pass: hasRole,
            detail: hasRole ? `granted to ${account.address}` : `NOT granted`,
        });
    }
    catch (err) {
        results.push({
            field: 'operatorRole',
            pass: false,
            detail: `ERROR: ${err.message}`,
        });
    }
    // USDC
    try {
        const usdc = (await publicClient.readContract({
            address: PROXY_ADDRESS,
            abi: VAULT_ABI,
            functionName: 'usdc',
        }));
        results.push({
            field: 'usdc',
            pass: usdc.toLowerCase() === EXPECTED_USDC.toLowerCase(),
            detail: usdc,
        });
    }
    catch (err) {
        results.push({ field: 'usdc', pass: false, detail: `ERROR: ${err.message}` });
    }
    // VRF Coordinator
    try {
        const vrf = (await publicClient.readContract({
            address: PROXY_ADDRESS,
            abi: VAULT_ABI,
            functionName: 'vrfCoordinator',
        }));
        results.push({
            field: 'vrfCoordinator',
            pass: vrf.toLowerCase() === EXPECTED_VRF.toLowerCase(),
            detail: vrf,
        });
    }
    catch (err) {
        results.push({
            field: 'vrfCoordinator',
            pass: false,
            detail: `ERROR: ${err.message}`,
        });
    }
    // Game Resolver
    try {
        const resolver = (await publicClient.readContract({
            address: PROXY_ADDRESS,
            abi: VAULT_ABI,
            functionName: 'gameResolver',
        }));
        results.push({
            field: 'gameResolver',
            pass: resolver !== '0x' + '0'.repeat(40),
            detail: resolver,
        });
    }
    catch (err) {
        results.push({
            field: 'gameResolver',
            pass: false,
            detail: `ERROR: ${err.message}`,
        });
    }
    // Fee receivers
    for (const fn of ['feeReceiverRON', 'feeReceiverTreasury', 'feeReceiverOps']) {
        try {
            const addr = (await publicClient.readContract({
                address: PROXY_ADDRESS,
                abi: VAULT_ABI,
                functionName: fn,
            }));
            results.push({
                field: fn,
                pass: addr !== '0x' + '0'.repeat(40),
                detail: addr,
            });
        }
        catch (err) {
            results.push({ field: fn, pass: false, detail: `ERROR: ${err.message}` });
        }
    }
    // Tiers (1-3)
    for (const tierId of [1, 2, 3]) {
        try {
            const tier = await publicClient.readContract({
                address: PROXY_ADDRESS,
                abi: VAULT_ABI,
                functionName: 'tiers',
                args: [tierId],
            });
            const [amount, feeBps, active] = tier;
            results.push({
                field: `tier[${tierId}]`,
                pass: active && amount > 0n && feeBps > 0n,
                detail: `amount=${amount} feeBps=${feeBps} active=${active}`,
            });
        }
        catch (err) {
            results.push({
                field: `tier[${tierId}]`,
                pass: false,
                detail: `ERROR: ${err.message}`,
            });
        }
    }
    // isSkillGameType (Chess=3, Pong=4 should be true; CoinFlip=0, Dice=1, HigherLower=2 should be false)
    for (const [gameType, expected] of [
        [0, false],
        [1, false],
        [2, false],
        [3, true],
        [4, true],
    ]) {
        try {
            const result = await publicClient.readContract({
                address: PROXY_ADDRESS,
                abi: VAULT_ABI,
                functionName: 'isSkillGameType',
                args: [gameType],
            });
            results.push({
                field: `isSkillGameType(${gameType})`,
                pass: result === expected,
                detail: `${result} (expected ${expected})`,
            });
        }
        catch (err) {
            results.push({
                field: `isSkillGameType(${gameType})`,
                pass: false,
                detail: `ERROR: ${err.message}`,
            });
        }
    }
    // vrfGasPriceOffset and emergencyTimeoutBlocks (non-zero = configured)
    try {
        const offset = (await publicClient.readContract({
            address: PROXY_ADDRESS,
            abi: VAULT_ABI,
            functionName: 'vrfGasPriceOffset',
        }));
        results.push({
            field: 'vrfGasPriceOffset',
            pass: offset > 0n,
            detail: `${offset} wei (${Number(offset) / 1e9} gwei)`,
        });
    }
    catch (err) {
        results.push({
            field: 'vrfGasPriceOffset',
            pass: false,
            detail: `ERROR: ${err.message}`,
        });
    }
    try {
        const timeout = (await publicClient.readContract({
            address: PROXY_ADDRESS,
            abi: VAULT_ABI,
            functionName: 'emergencyTimeoutBlocks',
        }));
        results.push({
            field: 'emergencyTimeoutBlocks',
            pass: timeout > 0n,
            detail: `${timeout}`,
        });
    }
    catch (err) {
        results.push({
            field: 'emergencyTimeoutBlocks',
            pass: false,
            detail: `ERROR: ${err.message}`,
        });
    }
    // Print results
    let allPass = true;
    for (const r of results) {
        const status = r.pass ? 'PASS' : 'FAIL';
        if (!r.pass)
            allPass = false;
        console.log(`  [${status}] ${r.field}: ${r.detail}`);
    }
    console.log(`\n=== ${allPass ? 'ALL CHECKS PASSED' : 'SOME CHECKS FAILED'} ===`);
    process.exit(allPass ? 0 : 1);
}
main().catch((err) => {
    console.error('\nVerification failed:', err);
    process.exit(1);
});
//# sourceMappingURL=verify-vault-config.js.map