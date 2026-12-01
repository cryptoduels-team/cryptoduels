/**
 * Permanently disable the operator's ability to create duels (ADR-0036, step 5).
 *
 * This is the last step of the queue-entry cutover and it is irreversible: the
 * vault has no re-enable function. It is safe only after the player-signed path
 * is proven on-chain, which is why it runs after the E2E and not before.
 *
 * Two gates stand between you and the irreversible call:
 *   [1] the queue surface answers on the proxy (`isReadyFor`), and
 *   [2] the queue flow was actually USED on this deployment: a real `QueueEntered`
 *       in the last ~5.5 h (10 000 blocks @ 2 s). Gate [1] alone proves only that
 *       the function exists — gate [2] proves a real wallet escrowed into the
 *       queue here. `DuelCreated` cannot serve as that proof: the operator path
 *       emits the same event, so a log cannot say which creator ran.
 *   If the e2e ran outside the window, `--i-verified-e2e` carries the operator's
 *   explicit confirmation; without either gate the script refuses to `--apply`.
 *
 * What it closes: `createDuel` debits `balances[p1]` and `balances[p2]`
 * directly. With the queue in place the stake is already escrowed at entry, so
 * an operator-created duel would charge both players a second time. The worker
 * no longer calls it, but "we do not call it" is a habit; a revert is a proof.
 *
 * It does not touch `createDuelFromQueue`, which is permissionless and is now
 * the only way to create a duel.
 *
 * Usage:
 *   cd contracts
 *   npx tsx scripts/disable-operator-duel-creation.ts                    # dry run
 *   npx tsx scripts/disable-operator-duel-creation.ts --apply             # execute
 *   npx tsx scripts/disable-operator-duel-creation.ts --apply --i-verified-e2e
 *       # execute when you verified the queue flow manually but the e2e ran
 *       # outside the evidence window
 *
 * Requires DEPLOYER_PRIVATE_KEY in env (holder of DEFAULT_ADMIN_ROLE).
 */

import 'dotenv/config';
import { ADDRESSES } from '@cryptoduels/shared/constants/addresses';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  http,
  type PublicClient,
  parseGwei,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { saigon } from './lib/saigon.js';

const PROXY_ADDRESS: Address = (process.env.VAULT_PROXY_ADDRESS ??
  ADDRESSES.saigon.vault) as Address;
const MIN_PRIORITY_FEE = parseGwei('20');
/** ~5.5 h of 2 s blocks — the e2e runs just before this script. */
const QUEUE_EVIDENCE_WINDOW_BLOCKS = 10_000n;
/** Saigon getLogs caps at 200 blocks per request — walk the window in chunks. */
const GET_LOGS_CHUNK = 200n;

const QUEUE_ENTERED_EVENT = {
  type: 'event' as const,
  name: 'QueueEntered',
  inputs: [
    { name: 'player', type: 'address', indexed: true },
    { name: 'gameType', type: 'uint8', indexed: true },
    { name: 'tierId', type: 'uint8', indexed: true },
    { name: 'amount', type: 'uint96', indexed: false },
    { name: 'expiresAt', type: 'uint64', indexed: false },
  ],
};

const ABI = [
  {
    type: 'function',
    name: 'isOperatorDuelCreationDisabled',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'bool' }],
  },
  {
    type: 'function',
    name: 'disableOperatorDuelCreation',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: [],
  },
  // Proves the player path exists before the operator path is closed.
  {
    type: 'function',
    name: 'isReadyFor',
    stateMutability: 'view',
    inputs: [
      { name: 'player', type: 'address' },
      { name: 'tierId', type: 'uint8' },
      { name: 'gameType', type: 'uint8' },
    ],
    outputs: [{ type: 'bool' }],
  },
] as const;

/** Block number of the newest QueueEntered on the proxy within `windowBlocks`, or null. */
async function findRecentQueueEntered(
  publicClient: PublicClient,
  address: Address,
  windowBlocks: bigint,
): Promise<bigint | null> {
  const latest = await publicClient.getBlockNumber();
  const floor = latest > windowBlocks ? latest - windowBlocks : 0n;
  for (let to = latest; to >= floor; ) {
    const from = to - GET_LOGS_CHUNK + 1n < floor ? floor : to - GET_LOGS_CHUNK + 1n;
    const logs = await publicClient.getLogs({
      address,
      event: QUEUE_ENTERED_EVENT,
      fromBlock: from,
      toBlock: to,
    });
    if (logs.length > 0) return logs[0].blockNumber;
    if (from <= floor) break;
    to = from - 1n;
  }
  return null;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const verifiedE2e = process.argv.includes('--i-verified-e2e');
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
  const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });

  console.log('\n=== Disable operator duel creation (ADR-0036, step 5) ===');
  console.log(`Proxy: ${PROXY_ADDRESS}`);
  console.log(`Mode:  ${apply ? 'APPLY' : 'DRY RUN'}`);

  // Gate: refuse to close the operator path if the player path is not on-chain.
  // Otherwise the irreversible call would leave no way to start a duel at all.
  try {
    await publicClient.readContract({
      address: PROXY_ADDRESS,
      abi: ABI,
      functionName: 'isReadyFor',
      args: ['0x0000000000000000000000000000000000000001', 1, 0],
    });
  } catch (err) {
    throw new Error(
      `REFUSING: isReadyFor does not answer on the proxy, so the queue surface is not live. ` +
        `Disabling the operator now would leave no way to create a duel. ` +
        `Cause: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  console.log('[1] queue surface is live (isReadyFor answers)');

  // Gate 2: the queue flow was actually USED on this deployment. The proof is a
  // real QueueEntered on THIS proxy, not a placeholder address answering a call.
  const queueBlock = await findRecentQueueEntered(
    publicClient,
    PROXY_ADDRESS,
    QUEUE_EVIDENCE_WINDOW_BLOCKS,
  );
  if (queueBlock !== null) {
    console.log(`[2] queue flow is live here (QueueEntered at block ${queueBlock})`);
  } else if (verifiedE2e) {
    console.log(
      '[2] no QueueEntered in the evidence window — proceeding on the explicit --i-verified-e2e flag',
    );
  } else {
    throw new Error(
      `REFUSING: no QueueEntered on ${PROXY_ADDRESS} in the last ${QUEUE_EVIDENCE_WINDOW_BLOCKS} blocks. ` +
        'isReadyFor proves only that the queue functions exist on the proxy, not that a real ' +
        'wallet ever entered the queue here. Disabling the operator path now would be irreversible ' +
        'with no proven way to create a duel. Run the e2e first (scripts/e2e/duel-saigon.ts), or ' +
        'pass --i-verified-e2e if you verified the queue flow manually outside the window.',
    );
  }

  const already = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: ABI,
    functionName: 'isOperatorDuelCreationDisabled',
  })) as boolean;
  if (already) {
    console.log('[SKIP] already disabled — nothing to do.');
    return;
  }
  console.log('[2] operator duel creation is currently ENABLED');

  if (!apply) {
    console.log('\nDRY RUN — nothing signed. Re-run with --apply to execute.');
    console.log('NOTE: this is permanent. The vault has no re-enable function, by design.');
    return;
  }

  if (!pk) throw new Error('Missing DEPLOYER_PRIVATE_KEY in env');
  const account = privateKeyToAccount(pk as `0x${string}`);
  const walletClient = createWalletClient({ account, chain: saigon, transport: http(rpcUrl) });
  const feeData = await publicClient.estimateFeesPerGas();
  const maxPriorityFeePerGas =
    feeData.maxPriorityFeePerGas > MIN_PRIORITY_FEE
      ? feeData.maxPriorityFeePerGas
      : MIN_PRIORITY_FEE;

  const hash = await walletClient.writeContract({
    address: PROXY_ADDRESS,
    abi: ABI,
    functionName: 'disableOperatorDuelCreation',
    maxFeePerGas: feeData.maxFeePerGas,
    maxPriorityFeePerGas,
  });
  console.log(`[3] tx: ${hash}`);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`reverted: ${hash}`);

  const nowDisabled = (await publicClient.readContract({
    address: PROXY_ADDRESS,
    abi: ABI,
    functionName: 'isOperatorDuelCreationDisabled',
  })) as boolean;
  if (!nowDisabled) throw new Error('tx succeeded but the switch still reads false');
  console.log('[4] verified on-chain: isOperatorDuelCreationDisabled() == true');
  console.log('\n=== DONE — the operator can no longer create duels ===');
  console.log(`  tx: ${hash}`);
}

main().catch((err) => {
  console.error('\nFAILED:', err);
  process.exit(1);
});
