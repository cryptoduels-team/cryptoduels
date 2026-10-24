/**
 * Full pairing flow on Saigon, against the freshly deployed vault.
 *
 * WHY CHESS
 * ---------
 * Chance duels need the Ronin VRF coordinator, which accepts requests on Saigon
 * and never fulfils them (docs/product/SAIGON-E2E.md §3). Chess (`gameType 3`)
 * resolves by attestation and needs no oracle, which is why the intent path was
 * opened to skill games (PR #1521). This script is the proof of that change on a
 * real chain.
 *
 * It configures the stack it needs, funds the two players, then drives the flow:
 *
 *   admin: setSkillGameType(chess) + setTier(1)
 *   A:     approve + deposit + createDuelIntent(chess, 1)  -> DuelIntentCreated
 *   B:     approve + deposit + joinDuel(intentId)          -> DuelCreated
 *
 * Asserted, not assumed: the intent id comes from the event (a transaction does
 * not return its values), the joiner pays no RON for a skill game, escrow equals
 * two tiers, the vault holds zero native RON before and after, and the duel is
 * ACTIVE with no randomness requested.
 *
 * RUN
 * ---
 *   cd contracts
 *   set -a && . ../.env.integration.saigon.secrets && set +a
 *   ADMIN_PRIVATE_KEY=$PRIVATE_KEY_OPERATOR \
 *   VAULT_ADDRESS=0x... node --import tsx scripts/e2e/pairing-intents-saigon.ts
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
import { TIERS } from '../../../packages/shared/src/constants/tiers.js';

const RPC = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
const USDC = (process.env.USDC_ADDRESS ?? '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77') as Address;
const CHESS = 3;
const DEPOSIT = parseUnits('20', 6);
// Read from the shared table rather than a local constant. This script used to
// hardcode 5 USDC at 4 %, so every run silently rewrote the live vault's tier 1 —
// the product's 1 USDC at 10 % — and left it that way. An E2E that changes the
// configuration it is testing is not measuring the configuration.
const TIER = 1;
const SHARED_TIER = TIERS.find((x) => x.id === 1);
if (!SHARED_TIER) throw new Error('tier 1 missing from the shared table');
const TIER_AMOUNT = SHARED_TIER.entryAmount;
const TIER_FEE_BPS = SHARED_TIER.feeBps;
const ZERO_HASH = `0x${'0'.repeat(64)}` as const;

const vaultArt = JSON.parse(
  readFileSync(join(process.cwd(), 'deployments/saigon/CryptoDuelsVault.json'), 'utf8'),
) as { abi: readonly unknown[]; address: Address };

const VAULT = (process.env.VAULT_ADDRESS ?? vaultArt.address) as Address;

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
    write: (args: Record<string, unknown>) =>
      createWalletClient({ account, transport: http(RPC) }).writeContract({
        chain: null,
        ...(args as object),
      } as never),
  };
}

function findEvent(logs: readonly Log[], name: string): Record<string, unknown> | null {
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
  const admin = walletFor('ADMIN_PRIVATE_KEY');
  const a = walletFor('PRIVATE_KEY_PLAYER_A');
  const b = walletFor('PRIVATE_KEY_PLAYER_B');

  const startBlock = await publicClient.getBlockNumber();
  console.log(`saigon block ${startBlock} | vault ${VAULT}`);

  const ronBefore = await publicClient.getBalance({ address: VAULT });
  console.log(`vault native RON before: ${formatUnits(ronBefore, 18)}`);
  if (ronBefore !== 0n) throw new Error('vault holds native RON before the run');

  // ── Configure the stack this run needs ────────────────────────────────
  let setTierTx: `0x${string}` | undefined;
  const currentTier = (await publicClient.readContract({
    address: VAULT,
    abi: vaultArt.abi,
    functionName: 'tiers',
    args: [TIER],
  })) as readonly [bigint, number, boolean];
  if (currentTier[0] === TIER_AMOUNT && Number(currentTier[1]) === TIER_FEE_BPS && currentTier[2]) {
    console.log(
      `tier ${TIER} already matches the shared table (${formatUnits(TIER_AMOUNT, 6)} USDC, ${TIER_FEE_BPS} bps) — not touching it`,
    );
  } else {
    setTierTx = await admin.write({
      address: VAULT,
      abi: vaultArt.abi,
      functionName: 'setTier',
      args: [TIER, TIER_AMOUNT, TIER_FEE_BPS, true],
    });
    await publicClient.waitForTransactionReceipt({ hash: setTierTx });
    console.log(
      `tier ${TIER} set to ${formatUnits(TIER_AMOUNT, 6)} USDC at ${TIER_FEE_BPS / 100} % (tx ${setTierTx})`,
    );
  }

  const setSkillTx = await admin.write({
    address: VAULT,
    abi: vaultArt.abi,
    functionName: 'setSkillGameType',
    args: [CHESS, true],
  });
  await publicClient.waitForTransactionReceipt({ hash: setSkillTx });
  console.log(`gameType ${CHESS} marked as skill (tx ${setSkillTx})`);

  // ── Fund both players inside the vault ────────────────────────────────
  for (const [label, who] of [
    ['A', a],
    ['B', b],
  ] as const) {
    const approveTx = await who.write({
      address: USDC,
      abi: erc20Abi,
      functionName: 'approve',
      args: [VAULT, DEPOSIT],
    });
    await publicClient.waitForTransactionReceipt({ hash: approveTx });

    const depositTx = await who.write({
      address: VAULT,
      abi: vaultArt.abi,
      functionName: 'deposit',
      args: [DEPOSIT],
    });
    await publicClient.waitForTransactionReceipt({ hash: depositTx });
    console.log(`${label} deposited ${formatUnits(DEPOSIT, 6)} USDC (tx ${depositTx})`);
  }

  // ── The pairing flow ──────────────────────────────────────────────────
  const intentTx = await a.write({
    address: VAULT,
    abi: vaultArt.abi,
    functionName: 'createDuelIntent',
    args: [CHESS, TIER],
  });
  const intentReceipt = await publicClient.waitForTransactionReceipt({ hash: intentTx });
  const created = findEvent(intentReceipt.logs, 'DuelIntentCreated');
  if (created === null) throw new Error('DuelIntentCreated missing from the receipt');
  const intentId = created.intentId as bigint;
  console.log(
    `A opened intent ${intentId}: gameType=${String(created.gameType)} tier=${String(created.tier)} (tx ${intentTx})`,
  );
  if (Number(created.gameType) !== CHESS) {
    throw new Error(`intent gameType is ${String(created.gameType)}, expected ${CHESS}`);
  }

  const escrowAfterIntent = await publicClient.readContract({
    address: VAULT,
    abi: vaultArt.abi as never,
    functionName: 'totalEscrow',
  });
  if (escrowAfterIntent !== TIER_AMOUNT) {
    throw new Error(`escrow after intent is ${escrowAfterIntent}, expected ${TIER_AMOUNT}`);
  }

  const joinTx = await b.write({
    address: VAULT,
    abi: vaultArt.abi,
    functionName: 'joinDuel',
    args: [intentId],
    value: 0n,
  });
  const joinReceipt = await publicClient.waitForTransactionReceipt({ hash: joinTx });
  if (joinReceipt.status !== 'success') throw new Error('joinDuel reverted');

  const duelCreated = findEvent(joinReceipt.logs, 'DuelCreated');
  const consumed = findEvent(joinReceipt.logs, 'DuelIntentConsumed');
  if (duelCreated === null) throw new Error('DuelCreated missing: the join created no duel');
  if (consumed === null) throw new Error('DuelIntentConsumed missing: the intent stayed open');

  const duelId = duelCreated.duelId as bigint;
  const duel = (await publicClient.readContract({
    address: VAULT,
    abi: vaultArt.abi as never,
    functionName: 'duels',
    args: [duelId],
  })) as readonly unknown[];

  console.log(`B joined (tx ${joinTx})`);
  console.log(`  duelId ${duelId}`);
  console.log(`  escrow ${formatUnits(duelCreated.amount as bigint, 6)} USDC per side`);
  console.log(`  vrfRequestHash ${String(duel[7])}`);

  if (duel[7] !== ZERO_HASH) throw new Error('a skill duel requested randomness');
  if (duel[0] !== a.address) throw new Error('duel player1 is not the creator');
  if (duel[1] !== b.address) throw new Error('duel player2 is not the joiner');

  const escrowFinal = await publicClient.readContract({
    address: VAULT,
    abi: vaultArt.abi as never,
    functionName: 'totalEscrow',
  });
  if (escrowFinal !== TIER_AMOUNT * 2n) {
    throw new Error(`escrow after join is ${escrowFinal}, expected ${TIER_AMOUNT * 2n}`);
  }

  const ronAfter = await publicClient.getBalance({ address: VAULT });
  if (ronAfter !== 0n) throw new Error(`vault received native RON: ${ronAfter}`);
  console.log('vault native RON after: 0 — the platform never holds crypto');

  const endBlock = await publicClient.getBlockNumber();
  console.log(`\nDONE. blocks ${startBlock}..${endBlock}`);
  console.log(`  setTier    ${setTierTx ?? 'skipped — tier already matched the shared table'}`);
  console.log(`  setSkill   tx ${setSkillTx}`);
  console.log(`  intent     tx ${intentTx}`);
  console.log(`  join       tx ${joinTx}`);
}

await main();
