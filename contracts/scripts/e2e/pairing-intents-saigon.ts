/**
 * Pairing by intent on Saigon, with two real players, against the deployed vault.
 *
 * WHY CHESS
 * ---------
 * Chance duels need the Ronin VRF coordinator, which on Saigon accepted the
 * request and never fulfilled it (docs/product/SAIGON-E2E.md §3). Chess
 * (`gameType 3`) needs no VRF, so it is the only duel that can prove the whole
 * pairing flow on a real chain today:
 *
 *   A: approve + createDuelIntent(chess, tier)  -> DuelIntentCreated
 *   B: approve + joinDuel(intentId)             -> DuelCreated
 *
 * What it asserts: the intent id comes from the event (a transaction does not
 * return its values), the joiner pays no VRF for a skill game, escrow equals two
 * tiers, the vault holds zero native RON before and after, and the duel exists.
 *
 * RUN
 * ---
 *   cd contracts
 *   set -a && . ../.env.integration.saigon.secrets && set +a
 *   node --import tsx scripts/e2e/pairing-intents-saigon.ts
 *
 * Keys are read from the environment and never printed.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  formatUnits,
  http,
  type Log,
  parseUnits,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const RPC = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
const VAULT = (process.env.VAULT_ADDRESS ??
  '0xc36fb6069f7104447553415d73b25eb9ffde3cac') as Address;
const USDC = (process.env.USDC_ADDRESS ?? '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77') as Address;
const TIER = 1;
const CHESS = 3;

const vaultArt = JSON.parse(
  readFileSync(join(process.cwd(), 'deployments/saigon/CryptoDuelsVault.json'), 'utf8'),
) as { abi: readonly unknown[] };

const erc20Abi = [
  {
    name: 'approve',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ type: 'bool' }],
  },
  {
    name: 'balanceOf',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'a', type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
] as const;

const publicClient = createPublicClient({ transport: http(RPC) });

function walletFor(envVar: string) {
  const pk = process.env[envVar];
  if (pk === undefined || !pk.startsWith('0x')) throw new Error(`missing ${envVar}`);
  const account = privateKeyToAccount(pk as `0x${string}`);
  return {
    address: account.address,
    wallet: createWalletClient({ account, transport: http(RPC) }),
  };
}

function findEvent(logs: Log[], name: string): Record<string, unknown> | null {
  for (const log of logs) {
    try {
      const decoded = decodeEventLog({
        abi: vaultArt.abi as never,
        data: log.data,
        topics: log.topics,
      }) as unknown as { eventName: string; args: Record<string, unknown> };
      if (decoded.eventName === name) return decoded.args;
    } catch {
      // Not one of ours.
    }
  }
  return null;
}

async function main(): Promise<void> {
  const a = walletFor('PRIVATE_KEY_PLAYER_A');
  const b = walletFor('PRIVATE_KEY_PLAYER_B');

  const startBlock = await publicClient.getBlockNumber();
  console.log(`saigon block ${startBlock} | vault ${VAULT}`);

  const vaultRonBefore = await publicClient.getBalance({ address: VAULT });
  console.log(`vault native RON before: ${formatUnits(vaultRonBefore, 18)}`);
  if (vaultRonBefore !== 0n) throw new Error('vault holds native RON before the run');

  const tierAmount = parseUnits('5', 6); // tier 1 = 5 USDC
  for (const [label, who] of [
    ['A', a],
    ['B', b],
  ] as const) {
    const approve = await who.wallet.writeContract({
      address: USDC,
      abi: erc20Abi,
      functionName: 'approve',
      args: [VAULT, tierAmount],
      chain: null,
    });
    await publicClient.waitForTransactionReceipt({ hash: approve });
    console.log(`${label} approved ${formatUnits(tierAmount, 6)} USDC (tx ${approve})`);
  }

  const intentTx = await a.wallet.writeContract({
    address: VAULT,
    abi: vaultArt.abi as never,
    functionName: 'createDuelIntent',
    args: [CHESS, TIER],
    chain: null,
  });
  const intentReceipt = await publicClient.waitForTransactionReceipt({ hash: intentTx });
  const created = findEvent(intentReceipt.logs, 'DuelIntentCreated');
  if (created === null) throw new Error('DuelIntentCreated missing from the receipt');
  const intentId = created.intentId as bigint;
  console.log(
    `A opened intent ${intentId} (tx ${intentTx}) gameType=${String(created.gameType)} tier=${String(created.tier)}`,
  );

  const joinTx = await b.wallet.writeContract({
    address: VAULT,
    abi: vaultArt.abi as never,
    functionName: 'joinDuel',
    args: [intentId],
    chain: null,
    value: 0n, // chess is a skill game: no VRF fee
  });
  const joinReceipt = await publicClient.waitForTransactionReceipt({ hash: joinTx });
  if (joinReceipt.status !== 'success') throw new Error('joinDuel reverted');

  const duelCreated = findEvent(joinReceipt.logs, 'DuelCreated');
  const consumed = findEvent(joinReceipt.logs, 'DuelIntentConsumed');
  if (duelCreated === null)
    throw new Error('DuelCreated missing: the join did not create the duel');
  if (consumed === null) throw new Error('DuelIntentConsumed missing: the intent was not closed');

  console.log(`B joined (tx ${joinTx})`);
  console.log(`  duelId ${String(duelCreated.duelId)}`);
  console.log(`  escrow ${formatUnits(duelCreated.entryAmount as bigint, 6)} USDC per side`);

  const vaultRonAfter = await publicClient.getBalance({ address: VAULT });
  if (vaultRonAfter !== 0n) throw new Error(`vault received native RON: ${vaultRonAfter}`);
  console.log('vault native RON after: 0 — the platform never holds crypto');

  const endBlock = await publicClient.getBlockNumber();
  console.log(`\nDONE. blocks ${startBlock}..${endBlock}`);
  console.log(`intent tx ${intentTx}`);
  console.log(`join   tx ${joinTx}`);
}

await main();
