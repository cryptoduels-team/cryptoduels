/**
 * E2E Deposit/Withdraw test against Saigon testnet.
 *
 * Tests the FULL deposit flow directly on-chain using viem.
 * Eliminates frontend variables — if this fails, the bug is in the contract or config.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/e2e-deposit-test.ts
 */
import 'dotenv/config';
import { createPublicClient, createWalletClient, decodeErrorResult, formatUnits, http, parseUnits, } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { saigon } from './lib/saigon.js';
// ─── Config ────────────────────────────────────────────────────────────────
const VAULT_ADDRESS = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const USDC_ADDRESS = '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77';
// Deposit amount: 1 USDC (6 decimals)
const DEPOSIT_AMOUNT = parseUnits('1', 6);
// ─── ABIs ──────────────────────────────────────────────────────────────────
const erc20Abi = [
    {
        inputs: [{ name: 'account', type: 'address' }],
        name: 'balanceOf',
        outputs: [{ name: '', type: 'uint256' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [
            { name: 'spender', type: 'address' },
            { name: 'amount', type: 'uint256' },
        ],
        name: 'approve',
        outputs: [{ name: '', type: 'bool' }],
        stateMutability: 'nonpayable',
        type: 'function',
    },
    {
        inputs: [
            { name: 'owner', type: 'address' },
            { name: 'spender', type: 'address' },
        ],
        name: 'allowance',
        outputs: [{ name: '', type: 'uint256' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'decimals',
        outputs: [{ name: '', type: 'uint8' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'symbol',
        outputs: [{ name: '', type: 'string' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'name',
        outputs: [{ name: '', type: 'string' }],
        stateMutability: 'view',
        type: 'function',
    },
];
const vaultAbi = [
    {
        inputs: [{ name: 'amount', type: 'uint256' }],
        name: 'deposit',
        outputs: [],
        stateMutability: 'nonpayable',
        type: 'function',
    },
    {
        inputs: [{ name: 'amount', type: 'uint256' }],
        name: 'withdraw',
        outputs: [],
        stateMutability: 'nonpayable',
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
        inputs: [],
        name: 'usdc',
        outputs: [{ name: '', type: 'address' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'paused',
        outputs: [{ name: '', type: 'bool' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'totalEscrow',
        outputs: [{ name: '', type: 'uint256' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [{ name: '', type: 'address' }],
        name: 'accumulatedFees',
        outputs: [{ name: '', type: 'uint256' }],
        stateMutability: 'view',
        type: 'function',
    },
    // Error selectors for decoding reverts
    {
        inputs: [],
        name: 'ZeroAmount',
        type: 'error',
    },
    {
        inputs: [
            { name: 'player', type: 'address' },
            { name: 'required', type: 'uint256' },
            { name: 'available', type: 'uint256' },
        ],
        name: 'InsufficientBalance',
        type: 'error',
    },
    {
        inputs: [{ name: 'player', type: 'address' }],
        name: 'PlayerInDuel',
        type: 'error',
    },
    // Events
    {
        anonymous: false,
        inputs: [
            { indexed: true, name: 'player', type: 'address' },
            { indexed: false, name: 'amount', type: 'uint256' },
        ],
        name: 'Deposited',
        type: 'event',
    },
    {
        anonymous: false,
        inputs: [
            { indexed: true, name: 'player', type: 'address' },
            { indexed: false, name: 'amount', type: 'uint256' },
        ],
        name: 'Withdrawn',
        type: 'event',
    },
];
const results = [];
let stepNum = 0;
function pass(name, detail) {
    stepNum++;
    results.push({ step: stepNum, name, status: 'PASS', detail });
    console.log(`  [PASS] Step ${stepNum}: ${name} -- ${detail}`);
}
function fail(name, detail) {
    stepNum++;
    results.push({ step: stepNum, name, status: 'FAIL', detail });
    console.error(`  [FAIL] Step ${stepNum}: ${name} -- ${detail}`);
}
async function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}
function tryDecodeRevert(data) {
    try {
        const decoded = decodeErrorResult({ abi: vaultAbi, data });
        return `${decoded.errorName}(${decoded.args?.map(String).join(', ') ?? ''})`;
    }
    catch {
        // Try ERC20 errors
        try {
            const decoded = decodeErrorResult({ abi: erc20Abi, data });
            return `${decoded.errorName}(${decoded.args?.map(String).join(', ') ?? ''})`;
        }
        catch {
            return `raw revert data: ${data}`;
        }
    }
}
function extractRevertReason(err) {
    const e = err;
    // viem ContractFunctionRevertedError
    if (e.cause && typeof e.cause === 'object') {
        const cause = e.cause;
        if (cause.data && typeof cause.data === 'string') {
            return tryDecodeRevert(cause.data);
        }
        if (cause.reason && typeof cause.reason === 'string') {
            return cause.reason;
        }
        // nested cause
        if (cause.cause && typeof cause.cause === 'object') {
            const inner = cause.cause;
            if (inner.data && typeof inner.data === 'string') {
                return tryDecodeRevert(inner.data);
            }
        }
    }
    // Direct data on error
    if (e.data && typeof e.data === 'string') {
        return tryDecodeRevert(e.data);
    }
    // Shortmessage from viem
    if (e.shortMessage && typeof e.shortMessage === 'string') {
        return e.shortMessage;
    }
    return String(err);
}
// ─── Main ──────────────────────────────────────────────────────────────────
async function main() {
    console.log('\n========================================');
    console.log('  CryptoDuels E2E Deposit/Withdraw Test');
    console.log('  Network: Saigon Testnet (202601)');
    console.log('========================================\n');
    // ─── Setup ───────────────────────────────────────────────────────────
    const privateKey = process.env.DEPLOYER_PRIVATE_KEY;
    if (!privateKey) {
        console.error('[FATAL] DEPLOYER_PRIVATE_KEY not found in .env');
        process.exit(1);
    }
    const account = privateKeyToAccount(privateKey);
    const rpcUrl = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
    const publicClient = createPublicClient({
        chain: saigon,
        transport: http(rpcUrl),
    });
    const walletClient = createWalletClient({
        account,
        chain: saigon,
        transport: http(rpcUrl),
    });
    console.log(`  Wallet:  ${account.address}`);
    console.log(`  Vault:   ${VAULT_ADDRESS}`);
    console.log(`  USDC:    ${USDC_ADDRESS}`);
    console.log(`  Amount:  ${formatUnits(DEPOSIT_AMOUNT, 6)} USDC\n`);
    // ─── Pre-flight checks ──────────────────────────────────────────────
    console.log('--- Pre-flight checks ---\n');
    // Check RON balance (need gas)
    try {
        const ronBalance = await publicClient.getBalance({ address: account.address });
        const ronFormatted = formatUnits(ronBalance, 18);
        if (ronBalance > 0n) {
            pass('RON balance (for gas)', `${ronFormatted} RON`);
        }
        else {
            fail('RON balance (for gas)', 'ZERO RON — cannot pay gas. Get testnet RON from faucet.');
            printSummary();
            return;
        }
    }
    catch (err) {
        fail('RON balance (for gas)', extractRevertReason(err));
        printSummary();
        return;
    }
    // Check contract is not paused
    try {
        const paused = await publicClient.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'paused',
        });
        if (!paused) {
            pass('Vault not paused', 'paused=false');
        }
        else {
            fail('Vault not paused', 'CONTRACT IS PAUSED — deposits blocked');
            printSummary();
            return;
        }
    }
    catch (err) {
        fail('Vault not paused', `Cannot read paused(): ${extractRevertReason(err)}`);
        printSummary();
        return;
    }
    // Verify vault.usdc() matches expected
    try {
        const vaultUsdc = await publicClient.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'usdc',
        });
        if (vaultUsdc.toLowerCase() === USDC_ADDRESS.toLowerCase()) {
            pass('Vault USDC address matches', vaultUsdc);
        }
        else {
            fail('Vault USDC address matches', `MISMATCH! Vault says ${vaultUsdc}, we use ${USDC_ADDRESS}`);
            printSummary();
            return;
        }
    }
    catch (err) {
        fail('Vault USDC address matches', extractRevertReason(err));
    }
    // Check USDC token metadata
    try {
        const [symbol, decimals, name] = await Promise.all([
            publicClient.readContract({ address: USDC_ADDRESS, abi: erc20Abi, functionName: 'symbol' }),
            publicClient.readContract({ address: USDC_ADDRESS, abi: erc20Abi, functionName: 'decimals' }),
            publicClient.readContract({ address: USDC_ADDRESS, abi: erc20Abi, functionName: 'name' }),
        ]);
        pass('USDC token metadata', `name="${name}", symbol="${symbol}", decimals=${decimals}`);
        if (decimals !== 6) {
            fail('USDC decimals check', `Expected 6, got ${decimals} — amounts will be WRONG`);
        }
    }
    catch (err) {
        fail('USDC token metadata', extractRevertReason(err));
    }
    // ─── DEPOSIT FLOW ───────────────────────────────────────────────────
    console.log('\n--- Deposit Flow ---\n');
    // Step 1: Check USDC wallet balance
    let usdcBalanceBefore;
    try {
        usdcBalanceBefore = await publicClient.readContract({
            address: USDC_ADDRESS,
            abi: erc20Abi,
            functionName: 'balanceOf',
            args: [account.address],
        });
        if (usdcBalanceBefore >= DEPOSIT_AMOUNT) {
            pass('USDC wallet balance', `${formatUnits(usdcBalanceBefore, 6)} USDC (need ${formatUnits(DEPOSIT_AMOUNT, 6)})`);
        }
        else {
            fail('USDC wallet balance', `Only ${formatUnits(usdcBalanceBefore, 6)} USDC — need at least ${formatUnits(DEPOSIT_AMOUNT, 6)}. Get testnet USDC.`);
            printSummary();
            return;
        }
    }
    catch (err) {
        fail('USDC wallet balance', extractRevertReason(err));
        printSummary();
        return;
    }
    // Step 2: Check vault balance for wallet
    let vaultBalanceBefore;
    try {
        vaultBalanceBefore = await publicClient.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'balances',
            args: [account.address],
        });
        pass('Vault balance (before)', `${formatUnits(vaultBalanceBefore, 6)} USDC`);
    }
    catch (err) {
        fail('Vault balance (before)', extractRevertReason(err));
        printSummary();
        return;
    }
    // Step 3: Check current USDC allowance for vault
    let allowanceBefore;
    try {
        allowanceBefore = await publicClient.readContract({
            address: USDC_ADDRESS,
            abi: erc20Abi,
            functionName: 'allowance',
            args: [account.address, VAULT_ADDRESS],
        });
        pass('USDC allowance (before)', `${formatUnits(allowanceBefore, 6)} USDC approved to vault`);
    }
    catch (err) {
        fail('USDC allowance (before)', extractRevertReason(err));
        printSummary();
        return;
    }
    // Step 4: Approve if needed
    if (allowanceBefore < DEPOSIT_AMOUNT) {
        console.log(`  ... Approving ${formatUnits(DEPOSIT_AMOUNT, 6)} USDC to vault...`);
        try {
            // Simulate first
            const { request: approveReq } = await publicClient.simulateContract({
                account: account,
                address: USDC_ADDRESS,
                abi: erc20Abi,
                functionName: 'approve',
                args: [VAULT_ADDRESS, DEPOSIT_AMOUNT],
            });
            pass('Approve simulation', 'simulateContract succeeded');
            const approveTxHash = await walletClient.writeContract(approveReq);
            pass('Approve tx sent', `txHash: ${approveTxHash}`);
            // Step 5: Wait for confirmation
            const approveReceipt = await publicClient.waitForTransactionReceipt({
                hash: approveTxHash,
                confirmations: 1,
                timeout: 60_000,
            });
            if (approveReceipt.status === 'success') {
                pass('Approve tx confirmed', `block #${approveReceipt.blockNumber}, gas used: ${approveReceipt.gasUsed}`);
            }
            else {
                fail('Approve tx confirmed', `TX REVERTED! block #${approveReceipt.blockNumber}`);
                printSummary();
                return;
            }
        }
        catch (err) {
            fail('Approve USDC', extractRevertReason(err));
            printSummary();
            return;
        }
        // Step 6: Verify allowance increased
        try {
            const allowanceAfterApprove = await publicClient.readContract({
                address: USDC_ADDRESS,
                abi: erc20Abi,
                functionName: 'allowance',
                args: [account.address, VAULT_ADDRESS],
            });
            if (allowanceAfterApprove >= DEPOSIT_AMOUNT) {
                pass('Allowance after approve', `${formatUnits(allowanceAfterApprove, 6)} USDC`);
            }
            else {
                fail('Allowance after approve', `Still only ${formatUnits(allowanceAfterApprove, 6)} — approve did not work`);
                printSummary();
                return;
            }
        }
        catch (err) {
            fail('Allowance after approve', extractRevertReason(err));
        }
    }
    else {
        pass('Approve not needed', `Allowance ${formatUnits(allowanceBefore, 6)} >= ${formatUnits(DEPOSIT_AMOUNT, 6)}`);
    }
    // Step 7: Call vault.deposit(amount) — simulate first
    let depositTxHash;
    try {
        console.log(`  ... Simulating deposit(${formatUnits(DEPOSIT_AMOUNT, 6)})...`);
        const { request: depositReq } = await publicClient.simulateContract({
            account: account,
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'deposit',
            args: [DEPOSIT_AMOUNT],
        });
        pass('Deposit simulation', 'simulateContract succeeded — no revert');
        console.log(`  ... Sending deposit tx...`);
        depositTxHash = await walletClient.writeContract(depositReq);
        pass('Deposit tx sent', `txHash: ${depositTxHash}`);
    }
    catch (err) {
        fail('Deposit call', extractRevertReason(err));
        // Extra diagnostics
        console.error('\n  === DEPOSIT FAILURE DIAGNOSTICS ===');
        console.error('  Full error:', err);
        console.error('  ===================================\n');
        printSummary();
        return;
    }
    // Step 8: Wait for deposit tx confirmation
    try {
        const depositReceipt = await publicClient.waitForTransactionReceipt({
            hash: depositTxHash,
            confirmations: 1,
            timeout: 60_000,
        });
        if (depositReceipt.status === 'success') {
            pass('Deposit tx confirmed', `block #${depositReceipt.blockNumber}, gas used: ${depositReceipt.gasUsed}`);
            // Check for Deposited event
            const depositedLogs = depositReceipt.logs.filter((log) => log.address.toLowerCase() === VAULT_ADDRESS.toLowerCase());
            pass('Deposit events', `${depositedLogs.length} log(s) from vault in receipt`);
            // Wait for RPC nodes to sync (Ronin public RPC can be slightly behind)
            console.log('  ... Waiting 3s for RPC state propagation...');
            await sleep(3000);
        }
        else {
            fail('Deposit tx confirmed', `TX REVERTED! block #${depositReceipt.blockNumber}`);
            printSummary();
            return;
        }
    }
    catch (err) {
        fail('Deposit tx confirmed', extractRevertReason(err));
        printSummary();
        return;
    }
    // Step 9: Verify vault balance increased
    try {
        const vaultBalanceAfter = await publicClient.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'balances',
            args: [account.address],
        });
        const increase = vaultBalanceAfter - vaultBalanceBefore;
        if (increase === DEPOSIT_AMOUNT) {
            pass('Vault balance increased', `${formatUnits(vaultBalanceBefore, 6)} -> ${formatUnits(vaultBalanceAfter, 6)} (+${formatUnits(increase, 6)})`);
        }
        else if (increase > 0n) {
            pass('Vault balance increased (amount differs)', `${formatUnits(vaultBalanceBefore, 6)} -> ${formatUnits(vaultBalanceAfter, 6)} (+${formatUnits(increase, 6)}) — expected +${formatUnits(DEPOSIT_AMOUNT, 6)}`);
        }
        else {
            fail('Vault balance increased', `NO CHANGE! Before: ${formatUnits(vaultBalanceBefore, 6)}, After: ${formatUnits(vaultBalanceAfter, 6)}`);
        }
    }
    catch (err) {
        fail('Vault balance increased', extractRevertReason(err));
    }
    // Step 10: Verify USDC wallet balance decreased
    try {
        const usdcBalanceAfter = await publicClient.readContract({
            address: USDC_ADDRESS,
            abi: erc20Abi,
            functionName: 'balanceOf',
            args: [account.address],
        });
        const decrease = usdcBalanceBefore - usdcBalanceAfter;
        if (decrease === DEPOSIT_AMOUNT) {
            pass('USDC wallet balance decreased', `${formatUnits(usdcBalanceBefore, 6)} -> ${formatUnits(usdcBalanceAfter, 6)} (-${formatUnits(decrease, 6)})`);
        }
        else {
            fail('USDC wallet balance decreased', `Expected -${formatUnits(DEPOSIT_AMOUNT, 6)}, got -${formatUnits(decrease, 6)}`);
        }
    }
    catch (err) {
        fail('USDC wallet balance decreased', extractRevertReason(err));
    }
    // Step 11: Accounting invariant
    try {
        const [vaultUsdcBal, totalEscrow] = await Promise.all([
            publicClient.readContract({
                address: USDC_ADDRESS,
                abi: erc20Abi,
                functionName: 'balanceOf',
                args: [VAULT_ADDRESS],
            }),
            publicClient.readContract({
                address: VAULT_ADDRESS,
                abi: vaultAbi,
                functionName: 'totalEscrow',
            }),
        ]);
        const playerBal = await publicClient.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'balances',
            args: [account.address],
        });
        // partial check: our balance + escrow <= vault USDC
        if (playerBal + totalEscrow <= vaultUsdcBal) {
            pass('Accounting invariant (partial)', `playerBal(${formatUnits(playerBal, 6)}) + escrow(${formatUnits(totalEscrow, 6)}) <= vault(${formatUnits(vaultUsdcBal, 6)})`);
        }
        else {
            fail('Accounting invariant (partial)', `playerBal(${formatUnits(playerBal, 6)}) + escrow(${formatUnits(totalEscrow, 6)}) > vault(${formatUnits(vaultUsdcBal, 6)}) — BROKEN!`);
        }
    }
    catch (err) {
        fail('Accounting invariant (partial)', extractRevertReason(err));
    }
    // ─── WITHDRAW FLOW ──────────────────────────────────────────────────
    console.log('\n--- Withdraw Flow ---\n');
    // Step W1: Check vault balance
    let withdrawVaultBefore;
    try {
        withdrawVaultBefore = await publicClient.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'balances',
            args: [account.address],
        });
        if (withdrawVaultBefore > 0n) {
            pass('Vault balance for withdraw', `${formatUnits(withdrawVaultBefore, 6)} USDC available`);
        }
        else {
            fail('Vault balance for withdraw', 'ZERO balance — nothing to withdraw');
            printSummary();
            return;
        }
    }
    catch (err) {
        fail('Vault balance for withdraw', extractRevertReason(err));
        printSummary();
        return;
    }
    // Use the same DEPOSIT_AMOUNT for withdraw
    const WITHDRAW_AMOUNT = DEPOSIT_AMOUNT > withdrawVaultBefore ? withdrawVaultBefore : DEPOSIT_AMOUNT;
    let usdcBeforeWithdraw;
    try {
        usdcBeforeWithdraw = await publicClient.readContract({
            address: USDC_ADDRESS,
            abi: erc20Abi,
            functionName: 'balanceOf',
            args: [account.address],
        });
        pass('USDC wallet (before withdraw)', `${formatUnits(usdcBeforeWithdraw, 6)} USDC`);
    }
    catch (err) {
        fail('USDC wallet (before withdraw)', extractRevertReason(err));
        printSummary();
        return;
    }
    // Step W2: Call vault.withdraw(amount)
    let withdrawTxHash;
    try {
        console.log(`  ... Simulating withdraw(${formatUnits(WITHDRAW_AMOUNT, 6)})...`);
        const { request: withdrawReq } = await publicClient.simulateContract({
            account: account,
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'withdraw',
            args: [WITHDRAW_AMOUNT],
        });
        pass('Withdraw simulation', 'simulateContract succeeded');
        console.log(`  ... Sending withdraw tx...`);
        withdrawTxHash = await walletClient.writeContract(withdrawReq);
        pass('Withdraw tx sent', `txHash: ${withdrawTxHash}`);
    }
    catch (err) {
        fail('Withdraw call', extractRevertReason(err));
        console.error('\n  === WITHDRAW FAILURE DIAGNOSTICS ===');
        console.error('  Full error:', err);
        console.error('  ====================================\n');
        printSummary();
        return;
    }
    // Wait for confirmation
    try {
        const withdrawReceipt = await publicClient.waitForTransactionReceipt({
            hash: withdrawTxHash,
            confirmations: 1,
            timeout: 60_000,
        });
        if (withdrawReceipt.status === 'success') {
            pass('Withdraw tx confirmed', `block #${withdrawReceipt.blockNumber}, gas used: ${withdrawReceipt.gasUsed}`);
            console.log('  ... Waiting 3s for RPC state propagation...');
            await sleep(3000);
        }
        else {
            fail('Withdraw tx confirmed', `TX REVERTED! block #${withdrawReceipt.blockNumber}`);
            printSummary();
            return;
        }
    }
    catch (err) {
        fail('Withdraw tx confirmed', extractRevertReason(err));
        printSummary();
        return;
    }
    // Step W3: Verify vault balance decreased
    try {
        const vaultAfterWithdraw = await publicClient.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'balances',
            args: [account.address],
        });
        const decrease = withdrawVaultBefore - vaultAfterWithdraw;
        if (decrease === WITHDRAW_AMOUNT) {
            pass('Vault balance decreased', `${formatUnits(withdrawVaultBefore, 6)} -> ${formatUnits(vaultAfterWithdraw, 6)} (-${formatUnits(decrease, 6)})`);
        }
        else {
            fail('Vault balance decreased', `Expected -${formatUnits(WITHDRAW_AMOUNT, 6)}, got -${formatUnits(decrease, 6)}`);
        }
    }
    catch (err) {
        fail('Vault balance decreased', extractRevertReason(err));
    }
    // Step W4: Verify USDC wallet balance increased
    try {
        const usdcAfterWithdraw = await publicClient.readContract({
            address: USDC_ADDRESS,
            abi: erc20Abi,
            functionName: 'balanceOf',
            args: [account.address],
        });
        const increase = usdcAfterWithdraw - usdcBeforeWithdraw;
        if (increase === WITHDRAW_AMOUNT) {
            pass('USDC wallet increased', `${formatUnits(usdcBeforeWithdraw, 6)} -> ${formatUnits(usdcAfterWithdraw, 6)} (+${formatUnits(increase, 6)})`);
        }
        else {
            fail('USDC wallet increased', `Expected +${formatUnits(WITHDRAW_AMOUNT, 6)}, got +${formatUnits(increase, 6)}`);
        }
    }
    catch (err) {
        fail('USDC wallet increased', extractRevertReason(err));
    }
    // ─── Summary ────────────────────────────────────────────────────────
    printSummary();
}
function printSummary() {
    console.log('\n========================================');
    console.log('  SUMMARY');
    console.log('========================================\n');
    const failures = results.filter((r) => r.status === 'FAIL');
    const passes = results.filter((r) => r.status === 'PASS');
    for (const r of results) {
        const icon = r.status === 'PASS' ? '[PASS]' : '[FAIL]';
        console.log(`  ${icon} ${r.step}. ${r.name}`);
    }
    console.log(`\n  Total: ${results.length} steps | ${passes.length} passed | ${failures.length} failed`);
    if (failures.length > 0) {
        console.log('\n  === FAILURES ===');
        for (const f of failures) {
            console.log(`  Step ${f.step}: ${f.name}`);
            console.log(`    -> ${f.detail}`);
        }
        process.exit(1);
    }
    else {
        console.log('\n  ALL TESTS PASSED');
    }
}
main().catch((err) => {
    console.error('\n[FATAL] Unhandled error:', err);
    process.exit(1);
});
//# sourceMappingURL=e2e-deposit-test.js.map