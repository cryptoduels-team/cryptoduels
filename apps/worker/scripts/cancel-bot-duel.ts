#!/usr/bin/env tsx
/**
 * Manual recovery script: find and cancel the bot's stuck on-chain duel.
 *
 * Usage:
 *   cd apps/worker
 *   npx tsx scripts/cancel-bot-duel.ts
 *
 * Required env vars (from .env or exported):
 *   BOT_PRIVATE_KEY  — bot wallet private key (0x-prefixed)
 *   BOT_ADDRESS      — bot wallet address (0x-prefixed, for verification)
 *   VAULT_ADDRESS    — CryptoDuelsVault proxy address
 *   RONIN_RPC_URL    — Saigon or mainnet HTTP RPC endpoint
 *   CHAIN_ID         — 202601 (Saigon) or 2020 (mainnet), default: 202601
 *
 * What it does:
 *   1. Reads inDuel(botAddress) — if false, nothing to do
 *   2. Scans duels from duelCounter down to find the ACTIVE one involving bot
 *   3. Checks CANCEL_DELAY (2000 blocks ~5min on Ronin L2 @ ~150ms)
 *   4. Calls cancelDuel(duelId) signed by the bot's wallet
 *   5. Waits for confirmation and logs result
 */

import 'dotenv/config';
import { type Chain, createPublicClient, createWalletClient, formatEther, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

// ── Minimal Vault ABI (only what this script needs) ──────────────────

const vaultAbi = [
  {
    inputs: [{ name: 'duelId', type: 'uint256' }],
    name: 'cancelDuel',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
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
] as const;

/** Duel tuple field indices */
const F = { PLAYER1: 0, PLAYER2: 1, STATUS: 5, CREATED_BLOCK: 6 } as const;
const STATUS_ACTIVE = 1;
const CANCEL_DELAY = 2000n;

// ── Chain definitions ────────────────────────────────────────────────

const saigon: Chain = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
  testnet: true,
};

const ronin: Chain = {
  id: 2020,
  name: 'Ronin',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://api.roninchain.com/rpc'] } },
};

// ── Helpers ──────────────────────────────────────────────────────────

function log(action: string, details: Record<string, unknown> = {}): void {
  console.error(
    JSON.stringify({
      action,
      timestamp: new Date().toISOString(),
      ...details,
    }),
  );
}

function fatal(action: string, details: Record<string, unknown> = {}): never {
  console.error(
    JSON.stringify({
      action,
      level: 'error',
      timestamp: new Date().toISOString(),
      ...details,
    }),
  );
  process.exit(1);
}

function requireEnv(name: string): string {
  const val = process.env[name];
  if (!val) fatal('missing_env', { variable: name });
  return val;
}

// ── Main ─────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const botPrivateKey = requireEnv('BOT_PRIVATE_KEY') as `0x${string}`;
  const expectedBotAddress = requireEnv('BOT_ADDRESS').toLowerCase() as `0x${string}`;
  const vaultAddress = requireEnv('VAULT_ADDRESS') as `0x${string}`;
  const rpcUrl = requireEnv('RONIN_RPC_URL');
  const chainId = Number(process.env.CHAIN_ID ?? '202601');

  // Derive address from private key and verify it matches BOT_ADDRESS
  const account = privateKeyToAccount(botPrivateKey);
  if (account.address.toLowerCase() !== expectedBotAddress) {
    fatal('address_mismatch', {
      derived: account.address.toLowerCase(),
      expected: expectedBotAddress,
      note: 'BOT_PRIVATE_KEY does not match BOT_ADDRESS',
    });
  }

  const chain = chainId === 2020 ? ronin : saigon;

  log('script:start', {
    botAddress: account.address,
    vaultAddress,
    chainId,
    rpcUrl: rpcUrl.replace(/apikey=\w+/, 'apikey=***'),
  });

  const publicClient = createPublicClient({
    chain,
    transport: http(rpcUrl, { timeout: 15_000 }),
  });

  const walletClient = createWalletClient({
    chain,
    account,
    transport: http(rpcUrl, { timeout: 15_000 }),
  });

  // Step 1: Check inDuel
  const botInDuel = await publicClient.readContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'inDuel',
    args: [account.address],
  });

  if (!botInDuel) {
    log('script:not_stuck', {
      botAddress: account.address,
      inDuel: false,
      note: 'Bot is NOT stuck in a duel. Nothing to do.',
    });
    return;
  }

  log('script:bot_stuck', { botAddress: account.address, inDuel: true });

  // Step 2: Check RON balance for gas
  const ronBalance = await publicClient.getBalance({ address: account.address });
  log('script:ron_balance', {
    botAddress: account.address,
    ronBalance: formatEther(ronBalance),
  });
  if (ronBalance < 1_000_000_000_000_000n) {
    fatal('insufficient_gas', {
      ronBalance: formatEther(ronBalance),
      note: 'Bot needs at least 0.001 RON for gas. Send RON to the bot address.',
    });
  }

  // Step 3: Scan duels to find the stuck one
  const duelCounter = await publicClient.readContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'duelCounter',
  });

  log('script:duel_counter', { duelCounter: duelCounter.toString() });

  if (duelCounter === 0n) {
    fatal('no_duels', { note: 'duelCounter is 0 — no duels ever created' });
  }

  const scanCount = duelCounter < 50n ? Number(duelCounter) : 50;
  let stuckDuelId: bigint | null = null;
  let stuckCreatedBlock = 0n;

  for (let i = 0; i < scanCount; i++) {
    const duelId = duelCounter - BigInt(i);
    if (duelId <= 0n) break;

    const duel = await publicClient.readContract({
      address: vaultAddress,
      abi: vaultAbi,
      functionName: 'duels',
      args: [duelId],
    });

    const tuple = duel as readonly unknown[];
    const p1 = (tuple[F.PLAYER1] as string).toLowerCase();
    const p2 = (tuple[F.PLAYER2] as string).toLowerCase();
    const status = Number(tuple[F.STATUS]);

    if ((p1 === expectedBotAddress || p2 === expectedBotAddress) && status === STATUS_ACTIVE) {
      stuckDuelId = duelId;
      stuckCreatedBlock = tuple[F.CREATED_BLOCK] as bigint;
      log('script:found_stuck_duel', {
        duelId: duelId.toString(),
        player1: p1,
        player2: p2,
        createdBlock: stuckCreatedBlock.toString(),
      });
      break;
    }
  }

  if (stuckDuelId === null) {
    fatal('no_active_duel_found', {
      scanned: scanCount,
      note: 'inDuel=true but no ACTIVE duel found involving bot. Try increasing scan range.',
    });
  }

  // Step 4: Check CANCEL_DELAY
  const currentBlock = await publicClient.getBlockNumber();
  const requiredBlock = stuckCreatedBlock + CANCEL_DELAY;

  log('script:cancel_delay_check', {
    currentBlock: currentBlock.toString(),
    requiredBlock: requiredBlock.toString(),
    duelCreatedBlock: stuckCreatedBlock.toString(),
  });

  if (currentBlock <= requiredBlock) {
    const remaining = requiredBlock - currentBlock + 1n;
    fatal('cancel_too_early', {
      blocksRemaining: remaining.toString(),
      estimatedSeconds: (Number(remaining) * 3).toString(),
      note: 'CANCEL_DELAY not yet passed. Wait and re-run.',
    });
  }

  // @security Cancels stuck bot duel on-chain. Returns escrowed USDC to both players.
  // Simulation validates before sending. Manual operator recovery tool.

  // Step 5: Simulate + Send cancelDuel
  log('script:simulating', { duelId: stuckDuelId.toString() });

  const { request } = await publicClient.simulateContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'cancelDuel',
    args: [stuckDuelId],
    account,
  });

  log('script:simulation_ok', { duelId: stuckDuelId.toString() });

  const txHash = await walletClient.writeContract(request);

  log('script:tx_sent', {
    duelId: stuckDuelId.toString(),
    txHash,
  });

  // Step 6: Wait for confirmation
  log('script:waiting_confirmation', { txHash });

  const receipt = await publicClient.waitForTransactionReceipt({
    hash: txHash,
    timeout: 60_000,
  });

  if (receipt.status === 'success') {
    log('script:success', {
      duelId: stuckDuelId.toString(),
      txHash,
      blockNumber: receipt.blockNumber.toString(),
      gasUsed: receipt.gasUsed.toString(),
      note: 'Duel cancelled successfully. Bot inDuel is now false.',
    });
  } else {
    fatal('tx_reverted', {
      duelId: stuckDuelId.toString(),
      txHash,
      note: 'Transaction reverted on-chain. Check explorer.',
    });
  }

  // Step 7: Verify inDuel is now false
  const inDuelAfter = await publicClient.readContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'inDuel',
    args: [account.address],
  });

  log('script:verification', {
    botAddress: account.address,
    inDuelBefore: true,
    inDuelAfter,
    success: !inDuelAfter,
  });

  if (inDuelAfter) {
    fatal('still_stuck', {
      note: 'inDuel is STILL true after cancel. This should not happen. Investigate on-chain.',
    });
  }

  log('script:done', { note: 'Recovery complete. Restart the worker for the bot to resume.' });
}

main().catch((err) => {
  fatal('unhandled_error', {
    error: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined,
  });
});
