#!/usr/bin/env tsx
/**
 * Bot wallet setup for Saigon testnet.
 *
 * Generates a new bot wallet, funds it from the deployer, approves the Vault,
 * and deposits USDC so the bot can duel.
 *
 * ⚠️ SECURITY: Only run locally, never in CI with visible logs.
 *
 * Usage:
 *   cd apps/worker && npx tsx scripts/setup-bot-wallet.ts
 *
 * Environment:
 *   Reads DEPLOYER_PRIVATE_KEY from ../../contracts/.env
 *   BOT_PRIVATE_KEY — (optional) reuse an existing bot key
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  formatEther,
  formatUnits,
  type Hex,
  http,
  parseUnits,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

// ─── Config ──────────────────────────────────────────────────────────────

const saigon = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://saigon-testnet.roninchain.com/rpc'] },
  },
} as const;

const RPC_URL = 'https://saigon-testnet.roninchain.com/rpc';
const VAULT_ADDRESS: Address = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const USDC_ADDRESS: Address = '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77';

const BOT_USDC_AMOUNT = parseUnits('100', 6); // 100 USDC (6 decimals)
const BOT_RON_AMOUNT = parseUnits('0.5', 18); // 0.5 RON for gas

// ─── ABIs (minimal) ─────────────────────────────────────────────────────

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
] as const;

const vaultAbi = [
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
] as const;

// ─── Helpers ────────────────────────────────────────────────────────────

function log(step: string, detail: string): void {
  console.log(`  [${step}] ${detail}`);
}

function logJson(data: Record<string, unknown>): void {
  console.error(JSON.stringify(data, null, 2));
}

/** Read a key from contracts/.env without requiring dotenv in worker */
function readDeployerKey(): string {
  const envPath = resolve(import.meta.dirname ?? '.', '..', '..', '..', 'contracts', '.env');
  try {
    const content = readFileSync(envPath, 'utf8');
    const match = content.match(/^DEPLOYER_PRIVATE_KEY=(.+)$/m);
    if (match?.[1]) return match[1].trim();
  } catch {
    // fall through
  }
  // Fallback to process.env
  if (process.env.DEPLOYER_PRIVATE_KEY) return process.env.DEPLOYER_PRIVATE_KEY;
  console.error('[FATAL] DEPLOYER_PRIVATE_KEY not found in contracts/.env or environment');
  process.exit(1);
}

async function waitMs(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// ─── Main ───────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log('\n========================================');
  console.log('  CryptoDuels Bot Wallet Setup');
  console.log('  Network: Saigon Testnet (202601)');
  console.log('========================================\n');

  // ── Deployer ──────────────────────────────────────────────────────
  const deployerKey = readDeployerKey();
  const deployerAccount = privateKeyToAccount(deployerKey as Hex);

  const publicClient = createPublicClient({
    chain: saigon,
    transport: http(RPC_URL, { timeout: 30_000 }),
  });

  const deployerWallet = createWalletClient({
    account: deployerAccount,
    chain: saigon,
    transport: http(RPC_URL, { timeout: 30_000 }),
  });

  // ── Bot wallet — generate or reuse ────────────────────────────────
  const existingBotKey = process.env.BOT_PRIVATE_KEY;
  const botPrivateKey = existingBotKey ? (existingBotKey as Hex) : generatePrivateKey();
  const botAccount = privateKeyToAccount(botPrivateKey);

  console.log(`  Deployer:    ${deployerAccount.address}`);
  console.log(`  Bot address: ${botAccount.address}`);
  console.log(`  Vault:       ${VAULT_ADDRESS}`);
  console.log(`  USDC:        ${USDC_ADDRESS}`);
  console.log(`  Fund amount: ${formatUnits(BOT_USDC_AMOUNT, 6)} USDC`);
  console.log();

  // Structured JSON to stderr for programmatic consumption
  logJson({
    action: 'bot_wallet_generated',
    botAddress: botAccount.address,
    botPrivateKey,
    deployerAddress: deployerAccount.address,
  });

  // ── Step 1: Check deployer balances ───────────────────────────────
  const [deployerUsdc, deployerRon] = await Promise.all([
    publicClient.readContract({
      address: USDC_ADDRESS,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [deployerAccount.address],
    }),
    publicClient.getBalance({ address: deployerAccount.address }),
  ]);

  log('CHECK', `Deployer USDC: ${formatUnits(deployerUsdc, 6)}`);
  log('CHECK', `Deployer RON:  ${formatEther(deployerRon)}`);

  if (deployerUsdc < BOT_USDC_AMOUNT) {
    console.error(
      `[FATAL] Deployer only has ${formatUnits(deployerUsdc, 6)} USDC, need ${formatUnits(BOT_USDC_AMOUNT, 6)}`,
    );
    process.exit(1);
  }

  // ── Step 2: Check if bot already funded in vault ──────────────────
  const existingVaultBalance = await publicClient.readContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'balances',
    args: [botAccount.address],
  });

  if (existingVaultBalance >= BOT_USDC_AMOUNT) {
    log('SKIP', `Bot already has ${formatUnits(existingVaultBalance, 6)} USDC in vault`);
    printResult(botAccount.address, botPrivateKey);
    return;
  }

  // ── Step 3: Send RON to bot for gas ───────────────────────────────
  const botRonBalance = await publicClient.getBalance({ address: botAccount.address });
  if (botRonBalance < BOT_RON_AMOUNT) {
    log('TX', `Sending ${formatEther(BOT_RON_AMOUNT)} RON to bot for gas...`);
    const ronTxHash = await deployerWallet.sendTransaction({
      to: botAccount.address,
      value: BOT_RON_AMOUNT,
    });
    const ronReceipt = await publicClient.waitForTransactionReceipt({
      hash: ronTxHash,
      confirmations: 1,
    });
    log('OK', `RON sent: ${ronTxHash} (block ${ronReceipt.blockNumber})`);
    await waitMs(2000);
  } else {
    log('SKIP', `Bot already has ${formatEther(botRonBalance)} RON`);
  }

  // ── Step 4: Transfer USDC from deployer to bot ────────────────────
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
    const transferReceipt = await publicClient.waitForTransactionReceipt({
      hash: transferHash,
      confirmations: 1,
    });
    log('OK', `USDC transferred: ${transferHash} (block ${transferReceipt.blockNumber})`);
    await waitMs(2000);
  } else {
    log('SKIP', `Bot already has ${formatUnits(botUsdcBalance, 6)} USDC in wallet`);
  }

  // ── Step 5: Bot approves Vault to spend USDC (exact amount) ───────
  const botWallet = createWalletClient({
    account: botAccount,
    chain: saigon,
    transport: http(RPC_URL, { timeout: 30_000 }),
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
  const approveReceipt = await publicClient.waitForTransactionReceipt({
    hash: approveHash,
    confirmations: 1,
  });
  log('OK', `Approved: ${approveHash} (block ${approveReceipt.blockNumber})`);
  await waitMs(2000);

  // ── Step 6: Bot deposits USDC into Vault ──────────────────────────
  log('TX', `Bot depositing ${formatUnits(neededUsdc, 6)} USDC into vault...`);
  const { request: depositReq } = await publicClient.simulateContract({
    account: botAccount,
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'deposit',
    args: [neededUsdc],
  });
  const depositHash = await botWallet.writeContract(depositReq);
  const depositReceipt = await publicClient.waitForTransactionReceipt({
    hash: depositHash,
    confirmations: 1,
  });
  log('OK', `Deposited: ${depositHash} (block ${depositReceipt.blockNumber})`);
  await waitMs(2000);

  // ── Step 7: Verify final vault balance ────────────────────────────
  const finalBalance = await publicClient.readContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'balances',
    args: [botAccount.address],
  });
  log('VERIFY', `Bot vault balance: ${formatUnits(finalBalance, 6)} USDC`);

  if (finalBalance < BOT_USDC_AMOUNT) {
    console.error(
      `[WARN] Expected ${formatUnits(BOT_USDC_AMOUNT, 6)} USDC but got ${formatUnits(finalBalance, 6)}`,
    );
  }

  printResult(botAccount.address, botPrivateKey);
}

function printResult(address: string, _privateKey: string): void {
  console.log('\n========================================');
  console.log('  BOT WALLET READY');
  console.log('========================================');
  console.log();
  console.log(`BOT_ADDRESS=${address}`);
  console.log();
  console.log('  Add to Railway worker env:');
  console.log(`  BOT_ENABLED=true`);
  console.log(`  BOT_ADDRESS=${address}`);
  console.log(`  BOT_MATCH_DELAY_MS=5000`);
  console.log();
  console.log('  ⚠️  BOT_PRIVATE_KEY was printed to stderr (JSON). Do NOT expose in CI logs.');
  console.log();
}

main().catch((err) => {
  console.error('\n[FATAL] Unhandled error:', err);
  process.exit(1);
});
