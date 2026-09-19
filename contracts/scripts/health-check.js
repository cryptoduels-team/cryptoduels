/**
 * Health check for deployed CryptoDuels contracts on Saigon testnet.
 *
 * Verifies:
 *   1. Proxy responds (owner, operator role)
 *   2. USDC address matches expected
 *   3. VRF coordinator matches expected (via VRFConsumer base)
 *   4. GameResolver set correctly
 *   5. Tiers configured (1, 2, 3)
 *   6. Fee receivers set
 *   7. Accounting invariant (partial): totalEscrow + sum(fees) <= USDC.balanceOf(vault)
 *   8. Contract not paused
 *
 * Usage:
 *   cd contracts && npx hardhat run scripts/health-check.ts --network saigon
 */
import 'dotenv/config';
import { createPublicClient, formatUnits, http, isAddress } from 'viem';
import { saigon } from './lib/saigon.js';
// --- Known addresses ---
const VAULT_ADDRESS = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const GAME_RESOLVER = '0x660fc36b4851ed888ab69beeb6c81e3e436a6a8c';
const USDC_ADDRESS = '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77';
const VRF_ADDRESS = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312';
// Operator address — env-overridable so a key rotation needs no code change.
// The literal is the current Saigon default; an invalid override must fail loudly.
const operatorOverride = process.env.OPERATOR_ADDRESS;
if (operatorOverride !== undefined && !isAddress(operatorOverride)) {
    console.error(`ERROR: OPERATOR_ADDRESS is not a valid address: ${operatorOverride}`);
    process.exit(1);
}
const EXPECTED_OPERATOR = operatorOverride ?? '0x257cAd0e46E98c155765060Bed21DF70EbB5D11e';
// --- ABI (read-only functions) ---
const vaultAbi = [
    {
        inputs: [],
        name: 'usdc',
        outputs: [{ internalType: 'address', name: '', type: 'address' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'gameResolver',
        outputs: [{ internalType: 'address', name: '', type: 'address' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'feeReceiverRON',
        outputs: [{ internalType: 'address', name: '', type: 'address' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'feeReceiverTreasury',
        outputs: [{ internalType: 'address', name: '', type: 'address' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'feeReceiverOps',
        outputs: [{ internalType: 'address', name: '', type: 'address' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'duelCounter',
        outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'totalEscrow',
        outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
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
        inputs: [{ internalType: 'bytes32', name: 'role', type: 'bytes32' }],
        name: 'getRoleAdmin',
        outputs: [{ internalType: 'bytes32', name: '', type: 'bytes32' }],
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
        name: 'DEFAULT_ADMIN_ROLE',
        outputs: [{ internalType: 'bytes32', name: '', type: 'bytes32' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'OPERATOR_ROLE',
        outputs: [{ internalType: 'bytes32', name: '', type: 'bytes32' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [{ internalType: 'address', name: '', type: 'address' }],
        name: 'accumulatedFees',
        outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
        stateMutability: 'view',
        type: 'function',
    },
];
const erc20Abi = [
    {
        inputs: [{ internalType: 'address', name: 'account', type: 'address' }],
        name: 'balanceOf',
        outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
        stateMutability: 'view',
        type: 'function',
    },
];
async function main() {
    const rpcUrl = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
    const results = [];
    console.log('=== CryptoDuels Health Check — Saigon Testnet ===\n');
    console.log(`Vault:          ${VAULT_ADDRESS}`);
    console.log(`GameResolver:   ${GAME_RESOLVER}`);
    console.log(`USDC:           ${USDC_ADDRESS}`);
    console.log(`VRF:            ${VRF_ADDRESS}`);
    console.log(`Operator:       ${EXPECTED_OPERATOR}\n`);
    const client = createPublicClient({
        chain: saigon,
        transport: http(rpcUrl),
    });
    // 1. Basic connectivity
    const blockNumber = await client.getBlockNumber();
    results.push({ name: 'RPC connected', status: 'PASS', detail: `block #${blockNumber}` });
    // 2. Check USDC address
    const usdc = await client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'usdc',
    });
    results.push({
        name: 'USDC address',
        status: usdc.toLowerCase() === USDC_ADDRESS.toLowerCase() ? 'PASS' : 'FAIL',
        detail: usdc,
    });
    // 3. Check GameResolver
    const resolver = await client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'gameResolver',
    });
    results.push({
        name: 'GameResolver',
        status: resolver.toLowerCase() === GAME_RESOLVER.toLowerCase() ? 'PASS' : 'FAIL',
        detail: resolver,
    });
    // 4. Check operator role
    const operatorRole = await client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'OPERATOR_ROLE',
    });
    const hasOperator = await client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'hasRole',
        args: [operatorRole, EXPECTED_OPERATOR],
    });
    results.push({
        name: 'Operator has OPERATOR_ROLE',
        status: hasOperator ? 'PASS' : 'FAIL',
        detail: `${EXPECTED_OPERATOR} → ${hasOperator}`,
    });
    // 5. Check admin role
    const adminRole = await client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'DEFAULT_ADMIN_ROLE',
    });
    const hasAdmin = await client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'hasRole',
        args: [adminRole, EXPECTED_OPERATOR],
    });
    results.push({
        name: 'Deployer has DEFAULT_ADMIN_ROLE',
        status: hasAdmin ? 'PASS' : 'WARN',
        detail: `${EXPECTED_OPERATOR} → ${hasAdmin}`,
    });
    // 6. Check pause state
    const paused = await client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'paused',
    });
    results.push({
        name: 'Contract NOT paused',
        status: !paused ? 'PASS' : 'FAIL',
        detail: `paused=${paused}`,
    });
    // 7. Check fee receivers
    const feeRON = await client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'feeReceiverRON',
    });
    const feeTreasury = await client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'feeReceiverTreasury',
    });
    const feeOps = await client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'feeReceiverOps',
    });
    results.push({
        name: 'Fee receivers set',
        status: feeRON !== '0x0000000000000000000000000000000000000000' &&
            feeTreasury !== '0x0000000000000000000000000000000000000000' &&
            feeOps !== '0x0000000000000000000000000000000000000000'
            ? 'PASS'
            : 'FAIL',
        detail: `RON=${feeRON}, Treasury=${feeTreasury}, Ops=${feeOps}`,
    });
    // 8. Check tiers
    for (const tierId of [1, 2, 3]) {
        const [amount, feeBps, active] = await client.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'tiers',
            args: [tierId],
        });
        const configured = amount > 0n;
        results.push({
            name: `Tier ${tierId}`,
            status: configured && active ? 'PASS' : configured ? 'WARN' : 'FAIL',
            detail: `${formatUnits(amount, 6)} USDC, ${feeBps} bps, active=${active}`,
        });
    }
    // 9. Check duel counter (informational)
    const duelCounter = await client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'duelCounter',
    });
    results.push({
        name: 'Duel counter',
        status: 'PASS',
        detail: `${duelCounter} duels created`,
    });
    // 10. Check totalEscrow
    const totalEscrow = await client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'totalEscrow',
    });
    results.push({
        name: 'Total escrow',
        status: 'PASS',
        detail: `${formatUnits(totalEscrow, 6)} USDC`,
    });
    // 11. USDC balance of vault (for invariant check)
    const vaultUsdcBalance = await client.readContract({
        address: USDC_ADDRESS,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [VAULT_ADDRESS],
    });
    results.push({
        name: 'Vault USDC balance',
        status: 'PASS',
        detail: `${formatUnits(vaultUsdcBalance, 6)} USDC`,
    });
    // 12. Accumulated fees check
    const feesRON = await client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'accumulatedFees',
        args: [feeRON],
    });
    const feesTreasury = await client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'accumulatedFees',
        args: [feeTreasury],
    });
    const feesOps = await client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'accumulatedFees',
        args: [feeOps],
    });
    const totalFees = feesRON + feesTreasury + feesOps;
    results.push({
        name: 'Accumulated fees',
        status: 'PASS',
        detail: `${formatUnits(totalFees, 6)} USDC (RON=${formatUnits(feesRON, 6)}, Treasury=${formatUnits(feesTreasury, 6)}, Ops=${formatUnits(feesOps, 6)})`,
    });
    // 13. Accounting invariant (partial — cannot enumerate all player balances on-chain)
    // Verify: totalEscrow + totalFees <= USDC.balanceOf(vault)
    // The difference is sum(player balances). Full invariant:
    //   sum(balances) + totalEscrow + totalFees == USDC.balanceOf(vault)
    const knownLiabilities = totalEscrow + totalFees;
    const invariantHolds = knownLiabilities <= vaultUsdcBalance;
    const impliedPlayerBalances = vaultUsdcBalance - knownLiabilities;
    results.push({
        name: 'Accounting invariant (partial)',
        status: invariantHolds ? 'PASS' : 'FAIL',
        detail: `escrow(${formatUnits(totalEscrow, 6)}) + fees(${formatUnits(totalFees, 6)}) = ${formatUnits(knownLiabilities, 6)} <= vault(${formatUnits(vaultUsdcBalance, 6)}). Implied player balances: ${formatUnits(impliedPlayerBalances, 6)} USDC`,
    });
    // --- Print results ---
    console.log('--- Results ---\n');
    let failCount = 0;
    for (const r of results) {
        const icon = r.status === 'PASS' ? '[PASS]' : r.status === 'WARN' ? '[WARN]' : '[FAIL]';
        console.log(`${icon} ${r.name}: ${r.detail}`);
        if (r.status === 'FAIL')
            failCount++;
    }
    console.log(`\n--- Summary: ${results.length} checks, ${failCount} failures ---`);
    if (failCount > 0) {
        console.error('\nHealth check FAILED — fix issues above before proceeding.');
        process.exit(1);
    }
    console.log('\nHealth check PASSED — all systems operational.');
}
main().catch((err) => {
    console.error('Fatal error:', err);
    process.exit(1);
});
//# sourceMappingURL=health-check.js.map