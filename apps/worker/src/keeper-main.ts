/**
 * Standalone orphan-duel keeper.
 *
 * The same sweep the worker runs, as its own process with its own key.
 *
 * Why a second process exists at all: the keeper inside the worker covers duels
 * the worker never saw *while it was up*. It cannot cover "the worker has been down
 * for a day", because the keeper is the worker. This one is not. It watches the
 * same vault from outside, so a worker outage stops being a way for a player's
 * money to sit unattended.
 *
 * Why its own key and not the operator's: `expireDuel` is permissionless — anyone
 * may call it and collect the bounty. A separate key means this process never
 * competes with the worker for a nonce, which removes the whole class of bug where
 * two transactions share a nonce and one is dropped in silence. The bounty pays for
 * the gas, so the account only needs a small float.
 *
 * What it deliberately does not do: no WebSocket, no matchmaking, no in-memory duel
 * state. It reads the chain, decides, and writes. That is the entire job, and every
 * dependency it does not have is a dependency that cannot fail at 3 a.m.
 *
 * Usage:
 *   set KEEPER_PRIVATE_KEY=0x...
 *   set VAULT_ADDRESS=0x...
 *   set RONIN_RPC_URL=https://...
 *   node --import tsx apps/worker/src/keeper-main.ts
 */

import {
  createPublicClient,
  createWalletClient,
  defineChain,
  formatUnits,
  http,
  isAddress,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { OrphanDuelKeeper } from './duels/orphan-duel-keeper.js';
import type { WorkerDuel } from './duels/state.js';
import { logger } from './logger.js';
import { vaultAbi } from './operator/abi.js';
import { verifyChainId } from './operator/clients.js';

const CHAIN_ID = Number(process.env.CHAIN_ID ?? 202601);

const ronin = defineChain({
  id: CHAIN_ID,
  name: CHAIN_ID === 202601 ? 'Saigon' : 'Ronin',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: {
    default: { http: [process.env.RONIN_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc'] },
  },
});

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required — refusing to start a keeper that cannot act`);
  }
  return value;
}

async function main(): Promise<void> {
  const pk = required('KEEPER_PRIVATE_KEY');
  if (!/^0x[0-9a-fA-F]{64}$/i.test(pk)) {
    throw new Error('KEEPER_PRIVATE_KEY must be 0x followed by 64 hex characters');
  }
  const vaultAddress = required('VAULT_ADDRESS');
  // Fail at boot like the key check does: a malformed vault address is a
  // config error, not a runtime surprise.
  if (!isAddress(vaultAddress)) {
    throw new Error('VAULT_ADDRESS must be a valid hex address');
  }

  const account = privateKeyToAccount(pk as `0x${string}`);
  const transport = http(process.env.RONIN_RPC_URL ?? undefined, {
    // A hung RPC must fail, not leave the sweep waiting forever.
    timeout: 20_000,
    retryCount: 2,
  });

  const publicClient = createPublicClient({ chain: ronin, transport });
  // Fail fast on chain mismatch — the worker's rule for every fund-adjacent
  // surface (operator/clients.verifyChainId). viem's `chain` object is a static
  // declaration: it does NOT validate what the RPC actually serves.
  await verifyChainId(publicClient, CHAIN_ID);
  const walletClient = createWalletClient({ account, chain: ronin, transport });

  const read = publicClient.readContract.bind(publicClient);
  const write = walletClient.writeContract.bind(walletClient);
  const wait = publicClient.waitForTransactionReceipt.bind(publicClient);

  logger.info('keeper:starting', {
    address: account.address,
    vault: vaultAddress,
    chainId: CHAIN_ID,
    // Never the key, only the derived address: this line is in log retention.
  });

  // A keeper with no gas can read all it likes and expire nothing. Say so at boot
  // rather than discovering it on the first duel that needed rescuing.
  const balance = await publicClient.getBalance({ address: account.address });
  if (balance === 0n) {
    logger.error('keeper:no_gas', {
      address: account.address,
      note: 'This account needs RON to send expireDuel. It will read but never act.',
    });
  } else {
    logger.info('keeper:gas', { ron: formatUnits(balance, 18) });
  }

  const keeper = new OrphanDuelKeeper({
    // Typed adapters over the bound methods — no `as never`: viem's
    // PublicClient already satisfies the Pick surface, and binding keeps the
    // ABI typechecking live on the one call path that moves refunds.
    publicClient: {
      readContract: read,
      getBlockNumber: publicClient.getBlockNumber.bind(publicClient),
    },
    // No in-memory state: this process has none by design, so nothing is skipped.
    duelState: { hasDuel: () => false },
    // No Redis either. A single keeper needs no lock, and if a second is ever
    // started the contract arbitrates: the loser's expireDuel reverts with
    // DuelNotActive, which the keeper already treats as a benign race.
    redis: null,
    expire: async (duel: WorkerDuel) => {
      const hash = await write({
        address: vaultAddress,
        abi: vaultAbi,
        functionName: 'expireDuel',
        args: [duel.duelId],
      });
      // Waiting for the receipt is not politeness: without it the next read still
      // sees ACTIVE and the next cycle sends a second expireDuel for the same
      // duel — duplicate gas and a race for one bounty.
      await wait({ hash, timeout: 30_000 });
      logger.info('keeper:expired', { duelId: duel.duelId.toString(), tx: hash });
      return true;
    },
    config: {
      vaultAddress,
      orphanKeeperIntervalMs: Number(process.env.ORPHAN_KEEPER_INTERVAL_MS ?? 60_000),
      orphanKeeperScanWindow: Number(process.env.ORPHAN_KEEPER_SCAN_WINDOW ?? 25),
      duelExpirationBlocks: Number(process.env.DUEL_EXPIRATION_BLOCKS ?? 0) || undefined,
      // There is no server in this process: the timer is the only thing keeping
      // Node alive. Without this the container starts and exits silently.
      unrefTimer: false,
    },
  });

  keeper.start();

  // Railway sends SIGTERM on deploy and on scale-down. Finishing the current duel
  // before exiting means no half-sent transaction and no false "it crashed" alarm.
  const shutdown = (signal: string): void => {
    logger.info('keeper:shutdown', { signal });
    keeper.stop();
    process.exit(0);
  };
  // process.once: a second signal (Railway retries, or a manual kill) must not
  // re-enter shutdown while the first one is still draining.
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  logger.info('keeper:ready', {
    intervalMs: Number(process.env.ORPHAN_KEEPER_INTERVAL_MS ?? 60_000),
    scanWindow: Number(process.env.ORPHAN_KEEPER_SCAN_WINDOW ?? 25),
  });
}

main().catch((err: unknown) => {
  logger.error('keeper:fatal', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
