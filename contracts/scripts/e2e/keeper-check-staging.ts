/**
 * Keeper check against the EXISTING staging vault.
 *
 * Unlike keeper-saigon.ts (which deploys its own stack), this one acts on the
 * vault that the deployed worker and the frontend point at. It creates a real
 * duel through the real VRF coordinator and then runs the worker's own
 * DuelReaper against it until the 10-minute window elapses, asserting the
 * on-chain outcome the product promises: expired, partial refund, bounty paid.
 *
 * RUN
 * ---
 *   cd contracts
 *   set -a && . ./.env && set +a
 *   set -a && . ../.env.integration.saigon.secrets && set +a
 *   VAULT_ADDRESS=0xc4e050bbfc3782b6faf8e541f9f81679dd9e775a \
 *   PLAYER_A_PRIVATE_KEY=$PRIVATE_KEY_PLAYER_A \
 *   PLAYER_B_PRIVATE_KEY=$PRIVATE_KEY_PLAYER_B \
 *   KEEPER_PRIVATE_KEY=$PRIVATE_KEY_OPERATOR \
 *   node --import tsx scripts/e2e/keeper-check-staging.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  type Hex,
  http,
  publicActions,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { DuelReaper } from '../../../apps/worker/src/duels/duel-reaper.js';
import { TIERS } from '../../../packages/shared/src/constants/tiers.js';

const ROOT = join(import.meta.dirname, '..', '..');
const VAULT_ART = JSON.parse(
  readFileSync(
    join(ROOT, 'artifacts', 'contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json'),
    'utf8',
  ),
);

const TIER_CONFIG = TIERS[Number(process.env.DUEL_TIER ?? 0)];
const AMOUNT = TIER_CONFIG.entryAmount;
const DEPOSIT = AMOUNT + 1_000_000n;
const JOIN_VALUE = 1_000_000_000_000_000_000n;
const FEES = { maxFeePerGas: 150_000_000_000n, maxPriorityFeePerGas: 40_000_000_000n };
const RPC = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';

const USDC_ABI = [
  {
    type: 'function',
    name: 'approve',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ type: 'bool' }],
  },
] as const;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`missing env var ${name}`);
  return value;
}

const pub = createPublicClient({ transport: http(RPC) });

interface Wallet {
  readonly account: { readonly address: Address };
  writeContract(args: {
    address: Address;
    abi: readonly unknown[];
    functionName: string;
    args?: readonly unknown[];
    value?: bigint;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
  }): Promise<Hex>;
}

const walletFor = (envName: string): Wallet =>
  createWalletClient({
    account: privateKeyToAccount(requireEnv(envName) as Hex),
    transport: http(RPC),
  }) as unknown as Wallet;

async function write(
  wallet: Wallet,
  address: Address,
  abi: readonly unknown[],
  functionName: string,
  args: readonly unknown[],
  value?: bigint,
) {
  const hash = await wallet.writeContract({ address, abi, functionName, args, value, ...FEES });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`${functionName} reverted (${hash})`);
  return receipt;
}

const readBig = async (
  address: Address,
  fn: string,
  args: readonly unknown[] = [],
): Promise<bigint> =>
  BigInt(
    (await pub.readContract({
      address,
      abi: VAULT_ART.abi,
      functionName: fn,
      args,
    } as never)) as bigint,
  );

function findEvent(logs: readonly { data: Hex; topics: readonly Hex[] }[], name: string) {
  for (const log of logs) {
    try {
      const decoded = decodeEventLog({
        abi: VAULT_ART.abi as never,
        data: log.data,
        topics: log.topics as never,
      });
      if (decoded.eventName === name)
        return decoded.args as unknown as Record<string, bigint | string>;
    } catch {
      // not this ABI
    }
  }
  return null;
}

let failures = 0;
function check(label: string, actual: unknown, expected: unknown): void {
  const ok = String(actual) === String(expected);
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}: ${actual}${ok ? '' : ` (expected ${expected})`}`);
}

async function main(): Promise<void> {
  const vault = requireEnv('VAULT_ADDRESS') as Address;
  const usdc = requireEnv('USDC_ADDRESS') as Address;
  const playerA = walletFor('PLAYER_A_PRIVATE_KEY');
  const playerB = walletFor('PLAYER_B_PRIVATE_KEY');
  const keeper = walletFor('KEEPER_PRIVATE_KEY');

  console.log(`vault ${vault} | tier ${TIER_CONFIG.name} (${AMOUNT} + ${TIER_CONFIG.feeBps} bps)`);
  console.log(
    `A ${playerA.account.address} | B ${playerB.account.address} | keeper ${keeper.account.address}`,
  );

  for (const player of [playerA, playerB]) {
    await write(player, usdc, USDC_ABI, 'approve', [vault, DEPOSIT]);
    await write(player, vault, VAULT_ART.abi, 'deposit', [DEPOSIT]);
  }

  const intent = await write(playerA, vault, VAULT_ART.abi, 'createDuelIntent', [
    0,
    BigInt(TIER_CONFIG.id),
  ]);
  const intentEvent = findEvent(intent.logs, 'DuelIntentCreated');
  if (!intentEvent) throw new Error('DuelIntentCreated missing');
  const join = await write(
    playerB,
    vault,
    VAULT_ART.abi,
    'joinDuel',
    [intentEvent.intentId],
    JOIN_VALUE,
  );
  const duelEvent = findEvent(join.logs, 'DuelCreated');
  if (!duelEvent) throw new Error('DuelCreated missing');
  const duelId = BigInt(duelEvent.duelId as bigint);
  console.log(`duel ${duelId} created against the real coordinator (tx ${join.transactionHash})`);

  const workerDuel = {
    duelId,
    player1: playerA.account.address,
    player2: playerB.account.address,
    gameType: 0,
    createdAt: Date.now(),
    resolvedAt: null,
  };
  const reaped: string[] = [];
  const notified: string[] = [];
  const keeperClient = createWalletClient({
    account: privateKeyToAccount(requireEnv('KEEPER_PRIVATE_KEY') as Hex),
    transport: http(RPC),
  }).extend(publicActions);

  const reaper = new DuelReaper(
    {
      getActiveDuels: () => [workerDuel],
      resolveDuel: () => {},
      cancelDuel: (id: string) => reaped.push(id),
      expireDuel: (id: string) => reaped.push(id),
      getVrfRequestsForDuel: () => [],
      clearVrfRequest: () => {},
    } as never,
    {
      emergencyCancel: async () => ({ status: 'too_early' }),
      announceFallback: async () => ({ status: 'too_early' }),
      executeFallback: async () => ({ status: 'too_early' }),
    } as never,
    { clearDuel: async () => {} } as never,
    { notifyPlayer: (_p: string, message: unknown) => notified.push(String(message)) } as never,
    keeperClient as never,
    {
      reaperIntervalMs: 30_000,
      reaperInstantTimeoutMs: 90_000,
      reaperSkillTimeoutMs: 150_000,
      reaperEmergencyTimeoutBlocks: 300,
      fallbackResolveAfterBlocks: 300,
      vaultAddress: vault,
      duelExpirationBlocks: 300,
    } as never,
  );

  const keeperBefore = await readBig(vault, 'balances', [keeper.account.address]);
  const aBefore = await readBig(vault, 'balances', [playerA.account.address]);
  const bBefore = await readBig(vault, 'balances', [playerB.account.address]);
  const window = await readBig(vault, 'duelExpirationBlocks');
  console.log(`window ${window} blocks — ticking the reaper every 30 s...`);

  const deadline = Date.now() + Number(window) * 2_000 + 240_000;
  while (Date.now() < deadline) {
    await reaper.tick();
    const duel = (await pub.readContract({
      address: vault,
      abi: VAULT_ART.abi,
      functionName: 'duels',
      args: [duelId],
    })) as readonly unknown[];
    const status = Number(duel[5]);
    if (status === 4) break;
    console.log(`  tick at block ${await pub.getBlockNumber()} — status ${status} (1 = ACTIVE)`);
    await new Promise((resolve) => setTimeout(resolve, 30_000));
  }

  const duel = (await pub.readContract({
    address: vault,
    abi: VAULT_ART.abi,
    functionName: 'duels',
    args: [duelId],
  })) as readonly unknown[];
  check('status after the keeper ran (4 = EXPIRED)', Number(duel[5]), 4);
  check('reaper reconciled in-memory state', reaped.length > 0, true);
  check('both players notified', notified.length, 2);

  const aRefund = (await readBig(vault, 'balances', [playerA.account.address])) - aBefore;
  const bRefund = (await readBig(vault, 'balances', [playerB.account.address])) - bBefore;
  const bounty = (await readBig(vault, 'balances', [keeper.account.address])) - keeperBefore;
  check('players refunded the same amount', aRefund, bRefund);
  check('refund is partial (never the full entry)', aRefund < AMOUNT, true);
  check('keeper credited the bounty', bounty > 0n, true);
  check('escrow released', await readBig(vault, 'totalEscrow'), 0n);
  console.log(`\nrefund per player ${aRefund} | bounty ${bounty} | entry ${AMOUNT}`);
  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
  if (failures > 0) process.exitCode = 1;
}

void main().catch((error: unknown) => {
  console.error(`\nFAILED: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
