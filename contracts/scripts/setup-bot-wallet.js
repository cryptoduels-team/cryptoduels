/**
 * Bot wallet setup for Saigon testnet.
 *
 * Generates (or reuses) a testnet-only bot wallet, transfers USDC from
 * the deployer, approves the Vault, and deposits USDC so the bot can duel.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/setup-bot-wallet.ts
 *
 * Environment:
 *   DEPLOYER_PRIVATE_KEY — deployer wallet with USDC balance
 *   BOT_PRIVATE_KEY      — (optional) reuse an existing bot key
 */
import 'dotenv/config';
import { createPublicClient, createWalletClient, formatUnits, http, parseUnits, } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { saigon } from './lib/saigon.js';
// ─── Config ──────────────────────────────────────────────────────────────
const VAULT_ADDRESS = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const USDC_ADDRESS = '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77';
/** Amount of USDC to fund the bot — enough for multiple duels across tiers */
const BOT_USDC_AMOUNT = parseUnits('500', 6); // 500 USDC
/** Amount of RON to send for gas (bot needs gas for approve + deposit tx) */
const BOT_RON_AMOUNT = parseUnits('0.5', 18); // 0.5 RON
// ─── ABIs ────────────────────────────────────────────────────────────────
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
            { name: 'to', type: 'address' },
            { name: 'amount', type: 'uint256' },
        ],
        name: 'transfer',
        outputs: [{ name: '', type: 'bool' }],
        stateMutability: 'nonpayable',
        type: 'function',
    },
];
const vaultDepositAbi = [
    {
        inputs: [{ name: 'amount', type: 'uint256' }],
        name: 'deposit',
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
];
// ─── Helpers ─────────────────────────────────────────────────────────────
async function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}
function log(step, detail) {
    console.log(`  [${step}] ${detail}`);
}
// ─── Main ────────────────────────────────────────────────────────────────
async function main() {
    console.log('\n========================================');
    console.log('  CryptoDuels Bot Wallet Setup');
    console.log('  Network: Saigon Testnet (202601)');
    console.log('========================================\n');
    // ─── Deployer setup ────────────────────────────────────────────────
    const deployerKey = process.env.DEPLOYER_PRIVATE_KEY;
    if (!deployerKey) {
        console.error('[FATAL] DEPLOYER_PRIVATE_KEY not found in .env');
        process.exit(1);
    }
    const deployerAccount = privateKeyToAccount(deployerKey);
    const rpcUrl = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
    const publicClient = createPublicClient({
        chain: saigon,
        transport: http(rpcUrl),
    });
    const deployerWallet = createWalletClient({
        account: deployerAccount,
        chain: saigon,
        transport: http(rpcUrl),
    });
    // ─── Bot wallet ────────────────────────────────────────────────────
    const existingBotKey = process.env.BOT_PRIVATE_KEY;
    const botPrivateKey = existingBotKey ? existingBotKey : generatePrivateKey();
    const botAccount = privateKeyToAccount(botPrivateKey);
    console.log(`  Deployer:    ${deployerAccount.address}`);
    console.log(`  Bot address: ${botAccount.address}`);
    console.log(`  Bot key:     ${botPrivateKey}`);
    console.log(`  Vault:       ${VAULT_ADDRESS}`);
    console.log(`  USDC:        ${USDC_ADDRESS}`);
    console.log(`  Fund amount: ${formatUnits(BOT_USDC_AMOUNT, 6)} USDC`);
    console.log();
    // ─── Step 1: Check deployer USDC balance ───────────────────────────
    const deployerUsdc = await publicClient.readContract({
        address: USDC_ADDRESS,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [deployerAccount.address],
    });
    log('CHECK', `Deployer USDC: ${formatUnits(deployerUsdc, 6)}`);
    if (deployerUsdc < BOT_USDC_AMOUNT) {
        console.error(`[FATAL] Deployer only has ${formatUnits(deployerUsdc, 6)} USDC, need ${formatUnits(BOT_USDC_AMOUNT, 6)}`);
        process.exit(1);
    }
    // ─── Step 2: Check if bot already has vault balance ────────────────
    const existingVaultBalance = await publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: vaultDepositAbi,
        functionName: 'balances',
        args: [botAccount.address],
    });
    if (existingVaultBalance >= BOT_USDC_AMOUNT) {
        log('SKIP', `Bot already has ${formatUnits(existingVaultBalance, 6)} USDC in vault`);
        printResult(botAccount.address, botPrivateKey);
        return;
    }
    // ─── Step 3: Send RON to bot for gas ───────────────────────────────
    const botRonBalance = await publicClient.getBalance({ address: botAccount.address });
    if (botRonBalance < BOT_RON_AMOUNT) {
        log('TX', `Sending ${formatUnits(BOT_RON_AMOUNT, 18)} RON to bot for gas...`);
        const ronTxHash = await deployerWallet.sendTransaction({
            to: botAccount.address,
            value: BOT_RON_AMOUNT,
        });
        await publicClient.waitForTransactionReceipt({ hash: ronTxHash, confirmations: 1 });
        log('OK', `RON sent: ${ronTxHash}`);
        await sleep(2000);
    }
    else {
        log('SKIP', `Bot already has ${formatUnits(botRonBalance, 18)} RON`);
    }
    // ─── Step 4: Transfer USDC from deployer to bot ────────────────────
    const botUsdcBalance = await publicClient.readContract({
        address: USDC_ADDRESS,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [botAccount.address],
    });
    const neededUsdc = BOT_USDC_AMOUNT - existingVaultBalance;
    if (botUsdcBalance < neededUsdc) {
        const transferAmount = neededUsdc - botUsdcBalance;
        log('TX', `Transferring ${formatUnits(transferAmount, 6)} USDC to bot...`);
        const { request: transferReq } = await publicClient.simulateContract({
            account: deployerAccount,
            address: USDC_ADDRESS,
            abi: erc20Abi,
            functionName: 'transfer',
            args: [botAccount.address, transferAmount],
        });
        const transferHash = await deployerWallet.writeContract(transferReq);
        await publicClient.waitForTransactionReceipt({ hash: transferHash, confirmations: 1 });
        log('OK', `USDC transferred: ${transferHash}`);
        await sleep(2000);
    }
    else {
        log('SKIP', `Bot already has ${formatUnits(botUsdcBalance, 6)} USDC in wallet`);
    }
    // ─── Step 5: Bot approves Vault to spend USDC ─────────────────────
    const botWallet = createWalletClient({
        account: botAccount,
        chain: saigon,
        transport: http(rpcUrl),
    });
    log('TX', `Bot approving ${formatUnits(neededUsdc, 6)} USDC to vault...`);
    const { request: approveReq } = await publicClient.simulateContract({
        account: botAccount,
        address: USDC_ADDRESS,
        abi: erc20Abi,
        functionName: 'approve',
        args: [VAULT_ADDRESS, neededUsdc],
    });
    const approveHash = await botWallet.writeContract(approveReq);
    await publicClient.waitForTransactionReceipt({ hash: approveHash, confirmations: 1 });
    log('OK', `Approved: ${approveHash}`);
    await sleep(2000);
    // ─── Step 6: Bot deposits USDC into Vault ─────────────────────────
    log('TX', `Bot depositing ${formatUnits(neededUsdc, 6)} USDC into vault...`);
    const { request: depositReq } = await publicClient.simulateContract({
        account: botAccount,
        address: VAULT_ADDRESS,
        abi: vaultDepositAbi,
        functionName: 'deposit',
        args: [neededUsdc],
    });
    const depositHash = await botWallet.writeContract(depositReq);
    await publicClient.waitForTransactionReceipt({ hash: depositHash, confirmations: 1 });
    log('OK', `Deposited: ${depositHash}`);
    await sleep(2000);
    // ─── Step 7: Verify final vault balance ────────────────────────────
    const finalBalance = await publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: vaultDepositAbi,
        functionName: 'balances',
        args: [botAccount.address],
    });
    log('VERIFY', `Bot vault balance: ${formatUnits(finalBalance, 6)} USDC`);
    printResult(botAccount.address, botPrivateKey);
}
function printResult(address, privateKey) {
    console.log('\n========================================');
    console.log('  BOT WALLET READY');
    console.log('========================================');
    console.log();
    console.log('  Add these to your worker .env (Railway):');
    console.log();
    console.log(`  BOT_ENABLED=true`);
    console.log(`  BOT_PRIVATE_KEY=${privateKey}`);
    console.log(`  BOT_ADDRESS=${address}`);
    console.log(`  BOT_MATCH_DELAY_MS=5000`);
    console.log();
}
main().catch((err) => {
    console.error('\n[FATAL] Unhandled error:', err);
    process.exit(1);
});
//# sourceMappingURL=setup-bot-wallet.js.map