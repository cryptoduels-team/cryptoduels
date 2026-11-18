/**
 * Permanently disable the operator's ability to create duels (ADR-0036, step 5).
 *
 * This is the last step of the queue-entry cutover and it is irreversible: the
 * vault has no re-enable function. It is safe only after the player-signed path
 * is proven on-chain, which is why it runs after the E2E and not before.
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
 *   npx tsx scripts/disable-operator-duel-creation.ts           # dry run
 *   npx tsx scripts/disable-operator-duel-creation.ts --apply   # execute
 *
 * Requires DEPLOYER_PRIVATE_KEY in env (holder of DEFAULT_ADMIN_ROLE).
 */

import 'dotenv/config';
import { ADDRESSES } from '@cryptoduels/shared/constants/addresses';
import { type Address, createPublicClient, createWalletClient, http, parseGwei } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { saigon } from './lib/saigon.js';

const PROXY_ADDRESS: Address = (process.env.VAULT_PROXY_ADDRESS ??
  ADDRESSES.saigon.vault) as Address;
const MIN_PRIORITY_FEE = parseGwei('20');

const ABI = [
  {
    type: 'function',
    name: 'operatorDuelCreationDisabled',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'bool' }],
  },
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

async function main() {
  const apply = process.argv.includes('--apply');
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
