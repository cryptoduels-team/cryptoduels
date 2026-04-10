/**
 * Standalone script to verify on-chain state and test a real deposit on Saigon.
 * Usage: node scripts/verify-deposit.mjs
 *
 * Reads DEPLOYER_PRIVATE_KEY from contracts/.env
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createPublicClient,
  createWalletClient,
  erc20Abi,
  formatUnits,
  http,
  parseUnits,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load .env manually (no dotenv dependency needed here)
const envPath = resolve(__dirname, '../contracts/.env');
const envContent = readFileSync(envPath, 'utf-8');
const envVars = Object.fromEntries(
  envContent
    .split('\n')
    .filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => {
      const idx = l.indexOf('=');
      return [l.slice(0, idx).trim(), l.slice(idx + 1).trim()];
    }),
);

const DEPLOYER_KEY = envVars.DEPLOYER_PRIVATE_KEY;
if (!DEPLOYER_KEY) {
  console.error('ERROR: DEPLOYER_PRIVATE_KEY not found in contracts/.env');
  process.exit(1);
}

// Config
const RPC_URL = 'https://saigon-testnet.roninchain.com/rpc';
const VAULT_ADDRESS = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const USDC_ADDRESS = '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77';
const CHAIN_ID = 202601;
const USDC_DECIMALS = 6;

// Minimal vault ABI
const vaultAbi = [
  {
    inputs: [{ internalType: 'address', name: '', type: 'address' }],
    name: 'balances',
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
    inputs: [],
    name: 'usdc',
    outputs: [{ internalType: 'address', name: '', type: 'address' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'uint256', name: 'amount', type: 'uint256' }],
    name: 'deposit',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
];

// Saigon chain definition
const saigon = {
  id: CHAIN_ID,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
};

const account = privateKeyToAccount(
  DEPLOYER_KEY.startsWith('0x') ? DEPLOYER_KEY : `0x${DEPLOYER_KEY}`,
);

const publicClient = createPublicClient({
  chain: saigon,
  transport: http(RPC_URL),
});

const walletClient = createWalletClient({
  account,
  chain: saigon,
  transport: http(RPC_URL),
});

console.log('=== CryptoDuels Deposit Verification ===');
console.log(`Wallet: ${account.address}`);
console.log(`Vault:  ${VAULT_ADDRESS}`);
console.log(`USDC:   ${USDC_ADDRESS}`);
console.log(`Chain:  ${CHAIN_ID} (Saigon)`);
console.log('');

// ============ STEP 1: Read on-chain state ============
console.log('--- STEP 1: On-chain state ---');

try {
  // Vault balance for the wallet
  const vaultBalance = await publicClient.readContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'balances',
    args: [account.address],
  });
  console.log(`Vault balance (deployer): ${formatUnits(vaultBalance, USDC_DECIMALS)} USDC`);

  // Check another wallet too
  const targetWallet = '0x257cAd0e46E98c155765060Bed21DF70EbB5D11e';
  const targetVaultBalance = await publicClient.readContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'balances',
    args: [targetWallet],
  });
  console.log(
    `Vault balance (${targetWallet}): ${formatUnits(targetVaultBalance, USDC_DECIMALS)} USDC`,
  );

  // USDC wallet balance
  const usdcBalance = await publicClient.readContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [account.address],
  });
  console.log(`USDC wallet balance: ${formatUnits(usdcBalance, USDC_DECIMALS)} USDC`);

  // Current allowance
  const allowance = await publicClient.readContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'allowance',
    args: [account.address, VAULT_ADDRESS],
  });
  console.log(`USDC allowance to vault: ${formatUnits(allowance, USDC_DECIMALS)} USDC`);

  // Is contract paused?
  let isPaused = false;
  try {
    isPaused = await publicClient.readContract({
      address: VAULT_ADDRESS,
      abi: vaultAbi,
      functionName: 'paused',
    });
  } catch {
    console.log(`Paused: (function not found — contract may not be Pausable)`);
  }
  if (typeof isPaused === 'boolean') {
    console.log(`Paused: ${isPaused}`);
  }

  // Vault's stored USDC address
  try {
    const vaultUsdc = await publicClient.readContract({
      address: VAULT_ADDRESS,
      abi: vaultAbi,
      functionName: 'usdc',
    });
    console.log(`Vault USDC address: ${vaultUsdc}`);
    if (vaultUsdc.toLowerCase() !== USDC_ADDRESS.toLowerCase()) {
      console.error(`!!! MISMATCH: Vault USDC (${vaultUsdc}) != expected (${USDC_ADDRESS})`);
    } else {
      console.log(`  ✓ Matches expected USDC address`);
    }
  } catch {
    console.log('Vault USDC: (could not read — function may have different name)');
  }

  // RON balance for gas
  const ronBalance = await publicClient.getBalance({ address: account.address });
  console.log(`RON balance: ${formatUnits(ronBalance, 18)} RON`);
  console.log('');

  // ============ STEP 2: Execute approve + deposit ============
  if (usdcBalance === 0n) {
    console.log('--- STEP 2: SKIPPED (no USDC balance to deposit) ---');
    console.log('Need testnet USDC. The on-chain read worked fine.');
  } else {
    const depositAmount = parseUnits('10', USDC_DECIMALS);
    if (usdcBalance < depositAmount) {
      console.log(
        `--- STEP 2: SKIPPED (only ${formatUnits(usdcBalance, USDC_DECIMALS)} USDC, need 10) ---`,
      );
    } else {
      console.log('--- STEP 2: Executing approve + deposit (10 USDC) ---');

      // Approve
      console.log('Sending approve tx...');
      const approveTx = await walletClient.writeContract({
        address: USDC_ADDRESS,
        abi: erc20Abi,
        functionName: 'approve',
        args: [VAULT_ADDRESS, depositAmount],
      });
      console.log(`Approve tx: ${approveTx}`);

      const approveReceipt = await publicClient.waitForTransactionReceipt({ hash: approveTx });
      console.log(`Approve status: ${approveReceipt.status}`);

      // Verify allowance changed
      const newAllowance = await publicClient.readContract({
        address: USDC_ADDRESS,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [account.address, VAULT_ADDRESS],
      });
      console.log(`New allowance: ${formatUnits(newAllowance, USDC_DECIMALS)} USDC`);

      // Deposit
      console.log('Sending deposit tx...');
      const depositTx = await walletClient.writeContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'deposit',
        args: [depositAmount],
      });
      console.log(`Deposit tx: ${depositTx}`);

      const depositReceipt = await publicClient.waitForTransactionReceipt({ hash: depositTx });
      console.log(`Deposit status: ${depositReceipt.status}`);

      // Verify vault balance changed
      const newVaultBalance = await publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'balances',
        args: [account.address],
      });
      console.log(`New vault balance: ${formatUnits(newVaultBalance, USDC_DECIMALS)} USDC`);
      console.log(
        `  (was ${formatUnits(vaultBalance, USDC_DECIMALS)}, now ${formatUnits(newVaultBalance, USDC_DECIMALS)})`,
      );
    }
  }
} catch (err) {
  console.error('ERROR:', err.message || err);
  if (err.cause) console.error('Cause:', err.cause);
}

console.log('');
console.log('=== Verification complete ===');
