/**
 * End-to-end proof that a chance duel resolves fast on Saigon.
 *
 * This exists because "the keeper is running" is not the claim we care about.
 * The claim is: a player opens a chance duel, somebody joins it, and the duel
 * settles with a verifiable on-chain result inside the SLA. Only the real path
 * proves that, so this script drives the real contracts with two real keys and
 * measures wall-clock time and block distance between the queue creation and the
 * `DuelResolved` state.
 *
 * It is deliberately a script and not a test double: a mocked VRF would pass
 * while the production oracle was dead, which is exactly the failure this is
 * meant to catch.
 *
 * Usage:
 *   cd contracts
 *   npx tsx scripts/e2e-chance-duel.ts                 # tier 1, coin flip
 *   npx tsx scripts/e2e-chance-duel.ts --tier 1 --game 0 --timeout 120
 *   npx tsx scripts/e2e-chance-duel.ts --no-fund       # do not top up player 2
 *
 * PRECONDITION (ADR-0036): the vault implementation behind the proxy must
 * expose `enterQueue` and `createDuelFromQueue`. On a vault that still has the
 * intent functions this script fails on the first write with "function not
 * found", which is the honest signal - do not "fix" it by reverting to `joinDuel`.
 *
 * Env: DEPLOYER_PRIVATE_KEY (player 1), E2E_PLAYER2_PRIVATE_KEY (player 2),
 *      optional VAULT_PROXY_ADDRESS, RONIN_RPC_URL, USDC_ADDRESS.
 *
 * Exit codes: 0 resolved inside the SLA, 1 assertion failed, 2 setup refused.
 */

import 'dotenv/config';
import { ADDRESSES } from '@cryptoduels/shared/constants/addresses';
import {
  VAULT_DUEL_CREATED_FRAGMENT,
  VAULT_DUELS_FRAGMENT,
  VAULT_QUEUE_READ_FRAGMENTS,
  VAULT_QUEUE_WRITE_FRAGMENTS,
  VAULT_READ_FRAGMENTS,
} from '@cryptoduels/shared/constants/vault-abi';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  erc20Abi,
  type Hex,
  http,
  type PublicClient,
  parseEventLogs,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { saigon } from './lib/saigon.js';

const SLA_MS = 60_000;
const DEFAULTS = { tier: 1, game: 0, timeout: 120 } as const;

/** DuelStatus enum on the vault: 0 NONE, 1 ACTIVE, 2 RESOLVED, 3 CANCELLED, 4 EXPIRED. */
const STATUS_ACTIVE = 1;
const STATUS_RESOLVED = 2;

const VAULT_ABI = [
  // Shared fragments first; only what the shared module does not cover stays
  // local. A hand-copied ABI desyncs silently, and this file already proved it:
  // the shared copy declared createDuelIntent payable while the deployed vault
  // does not, so every chance duel from the UI reverted.
  ...VAULT_QUEUE_WRITE_FRAGMENTS.filter(
    (f) => f.name === 'enterQueue' || f.name === 'createDuelFromQueue',
  ),
  ...VAULT_QUEUE_READ_FRAGMENTS.filter((f) => f.name === 'queueEntryOf'),
  VAULT_DUELS_FRAGMENT,
  ...VAULT_READ_FRAGMENTS.filter(
    (f) => f.name === 'tiers' || f.name === 'vrfFeeFallback' || f.name === 'balances',
  ),
  // Not in the shared module: this script is the only consumer.
  {
    type: 'function',
    name: 'deposit',
    inputs: [{ name: 'amount', type: 'uint256' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'expireDuel',
    inputs: [{ name: 'duelId', type: 'uint256' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
] as const;

const DUEL_EVENTS = [
  VAULT_DUEL_CREATED_FRAGMENT,
  // Not in the shared module: no other consumer parses this event.
  {
    type: 'event',
    name: 'DuelSeedRequested',
    inputs: [
      { name: 'duelId', type: 'uint256', indexed: true },
      { name: 'requestHash', type: 'bytes32', indexed: false },
    ],
  },
] as const;

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(name);
  if (i === -1) return fallback;
  const raw = process.argv[i + 1];
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0)
    throw new Error(`${name} expects a non-negative integer, got ${raw}`);
  return n;
}

function log(payload: Record<string, unknown>): void {
  console.log(JSON.stringify(payload));
}

function die(message: string, code = 1): never {
  console.error(`FAIL: ${message}`);
  process.exit(code);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Lowest tier the vault actually sells, so a smoke test can never pick an expensive one. */
async function lowestActiveTier(publicClient: PublicClient, vault: Address): Promise<number> {
  for (let t = 0; t <= 19; t += 1) {
    const [, , active] = (await publicClient.readContract({
      address: vault,
      abi: VAULT_ABI,
      functionName: 'tiers',
      args: [t],
    })) as readonly [bigint, number, boolean];
    if (active) return t;
  }
  throw new Error(`no active tier on ${vault}`);
}

interface Duel {
  status: number;
  player1: Address;
  player2: Address;
  createdBlock: bigint;
  drawSeed: bigint;
  drawSeedStored: boolean;
}

async function readDuel(publicClient: PublicClient, vault: Address, duelId: bigint): Promise<Duel> {
  const d = (await publicClient.readContract({
    address: vault,
    abi: VAULT_ABI,
    functionName: 'duels',
    args: [duelId],
  })) as readonly [
    Address,
    Address,
    bigint,
    number,
    number,
    number,
    bigint,
    Hex,
    bigint,
    boolean,
    number,
    number,
  ];
  return {
    player1: d[0],
    player2: d[1],
    status: Number(d[5]),
    createdBlock: d[6],
    drawSeed: d[8],
    drawSeedStored: d[9],
  };
}

async function main(): Promise<void> {
  const tier = arg('--tier', DEFAULTS.tier);
  const gameType = arg('--game', DEFAULTS.game);
  const timeoutSec = arg('--timeout', DEFAULTS.timeout);
  const fund = !process.argv.includes('--no-fund');
  const allowHigher = process.argv.includes('--allow-higher');

  const vault = (process.env.VAULT_PROXY_ADDRESS ?? ADDRESSES.saigon.vault) as Address;
  const usdc = (process.env.USDC_ADDRESS ?? ADDRESSES.saigon.usdc) as Address;
  const funderKey = process.env.DEPLOYER_PRIVATE_KEY as Hex | undefined;
  const pk1 = (process.env.E2E_PLAYER1_PRIVATE_KEY ?? process.env.DEPLOYER_PRIVATE_KEY) as
    | Hex
    | undefined;
  const pk2 = process.env.E2E_PLAYER2_PRIVATE_KEY as Hex | undefined;
  if (!pk1) die('E2E_PLAYER1_PRIVATE_KEY or DEPLOYER_PRIVATE_KEY is required', 2);
  if (!funderKey) die('DEPLOYER_PRIVATE_KEY is required to fund player 2', 2);
  if (!pk2) die('E2E_PLAYER2_PRIVATE_KEY is required (the second player)', 2);

  const rpc = process.env.RONIN_RPC_URL ?? undefined;
  const transport = http(rpc);
  const publicClient = createPublicClient({ chain: saigon, transport });
  const account1 = privateKeyToAccount(pk1);
  const account2 = privateKeyToAccount(pk2);
  if (account1.address === account2.address) die('the two players must be different accounts', 2);

  // Refuse to run anywhere but the testnet: this script moves funds.
  const chainId = await publicClient.getChainId();
  if (chainId !== saigon.id)
    die(`refusing to run on chain ${chainId}, this script is Saigon-only (${saigon.id})`, 2);

  const funder = createWalletClient({
    chain: saigon,
    account: privateKeyToAccount(funderKey),
    transport,
  });
  const wallet1 = createWalletClient({ chain: saigon, account: account1, transport });
  const wallet2 = createWalletClient({ chain: saigon, account: account2, transport });

  const [tierCfg, vrfFee] = await Promise.all([
    publicClient.readContract({
      address: vault,
      abi: VAULT_ABI,
      functionName: 'tiers',
      args: [tier],
    }) as Promise<readonly [bigint, number, boolean]>,
    publicClient.readContract({
      address: vault,
      abi: VAULT_ABI,
      functionName: 'vrfFeeFallback',
    }) as Promise<bigint>,
  ]);
  const [entry, feeBps, tierActive] = tierCfg;
  if (!tierActive) die(`tier ${tier} is not active on ${vault}`, 2);

  // A smoke test moves real currency, so the cheapest tier is the default and
  // anything above it is an explicit decision, not a typo away.
  const cheapest = await lowestActiveTier(publicClient, vault);
  if (tier !== cheapest && !allowHigher) {
    die(
      `tier ${tier} costs ${entry.toString()} base units per player; the cheapest is tier ${cheapest}. ` +
        'Pass --allow-higher to accept the cost.',
      2,
    );
  }

  log({
    action: 'e2e_plan',
    vault,
    usdc,
    tier,
    gameType,
    entry: entry.toString(),
    vrfFee: vrfFee.toString(),
    feeBps,
  });

  // ── Fund player 2 if asked. Testnet currency, explicitly bounded. ──────────
  if (fund) {
    // Both players, so a freshly generated key never fails on gas it never had.
    for (const player of [account1, account2]) {
      const [usdcBal, ronBal] = await Promise.all([
        publicClient.readContract({
          address: usdc,
          abi: erc20Abi,
          functionName: 'balanceOf',
          args: [player.address],
        }) as Promise<bigint>,
        publicClient.getBalance({ address: player.address }),
      ]);
      const needUsdc = entry * 3n;
      const needRon = vrfFee * 3n;
      if (usdcBal < needUsdc) {
        const hash = await funder.writeContract({
          address: usdc,
          abi: erc20Abi,
          functionName: 'transfer',
          args: [player.address, needUsdc - usdcBal],
        });
        await publicClient.waitForTransactionReceipt({ hash });
        log({
          action: 'e2e_funded_usdc',
          to: player.address,
          amount: (needUsdc - usdcBal).toString(),
          txHash: hash,
        });
      }
      if (ronBal < needRon) {
        const hash = await funder.sendTransaction({ to: player.address, value: needRon - ronBal });
        await publicClient.waitForTransactionReceipt({ hash });
        log({
          action: 'e2e_funded_ron',
          to: player.address,
          amount: (needRon - ronBal).toString(),
          txHash: hash,
        });
      }
    }
  }

  // ── Both players need vault balance and an exact USDC approval ─────────────
  for (const [wallet, account] of [
    [wallet1, account1],
    [wallet2, account2],
  ] as const) {
    const balance = (await publicClient.readContract({
      address: vault,
      abi: VAULT_ABI,
      functionName: 'balances',
      args: [account.address],
    })) as bigint;
    if (balance >= entry) continue;
    const allowance = (await publicClient.readContract({
      address: usdc,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [account.address, vault],
    })) as bigint;
    if (allowance < entry) {
      // Exact approval, never unlimited (AGENTS.md invariant).
      const approveHash = await wallet.writeContract({
        address: usdc,
        abi: erc20Abi,
        functionName: 'approve',
        args: [vault, entry],
      });
      await publicClient.waitForTransactionReceipt({ hash: approveHash });
    }
    const depositHash = await wallet.writeContract({
      address: vault,
      abi: VAULT_ABI,
      functionName: 'deposit',
      args: [entry],
    });
    await publicClient.waitForTransactionReceipt({ hash: depositHash });
    log({
      action: 'e2e_deposited',
      player: account.address,
      amount: entry.toString(),
      txHash: depositHash,
    });
  }

  // ── Both players enter the queue (ADR-0036) ────────────────────────────────
  for (const [label, w] of [
    ['player1', wallet1],
    ['player2', wallet2],
  ] as const) {
    const enterHash = await w.writeContract({
      address: vault,
      abi: VAULT_ABI,
      functionName: 'enterQueue',
      args: [gameType, tier],
    });
    const enterReceipt = await publicClient.waitForTransactionReceipt({ hash: enterHash });
    if (enterReceipt.status !== 'success') die(`enterQueue reverted (${label}): ${enterHash}`);
    log({
      action: 'e2e_queue_entered',
      player: w.account.address,
      tier: String(tier),
      gameType: String(gameType),
      txHash: enterHash,
    });
  }

  // ── Player 1 creates the duel from both entries; the clock starts ─────────
  const startedAt = Date.now();
  const createHash = await wallet1.writeContract({
    address: vault,
    abi: VAULT_ABI,
    functionName: 'createDuelFromQueue',
    args: [account1.address, account2.address, gameType, tier],
    value: vrfFee,
  });
  const createReceipt = await publicClient.waitForTransactionReceipt({ hash: createHash });
  if (createReceipt.status !== 'success') die(`createDuelFromQueue reverted: ${createHash}`);

  const parsed = parseEventLogs({ abi: DUEL_EVENTS, logs: createReceipt.logs, strict: false });
  const duelCreated = parsed.find((e) => e.eventName === 'DuelCreated');
  if (!duelCreated) die(`createDuelFromQueue emitted no DuelCreated: ${createHash}`);
  const duelId = (duelCreated.args as { duelId: bigint }).duelId;
  log({
    action: 'e2e_duel_created',
    createHash,
    duelId: duelId.toString(),
    createBlock: createReceipt.blockNumber.toString(),
    elapsedMs: Date.now() - startedAt,
  });

  // The queue's own invariant: creating the duel consumes BOTH entries. If it
  // did not, a player would keep a live stake after being paired and could be
  // matched into a second duel while the first one is running.
  for (const [label, addr] of [
    ['player1', account1.address],
    ['player2', account2.address],
  ] as const) {
    // viem decodes a struct return as a named object, not a tuple array.
    const entry = (await publicClient.readContract({
      address: vault,
      abi: VAULT_ABI,
      functionName: 'queueEntryOf',
      args: [addr],
    })) as { amount: bigint };
    if (entry.amount > 0n) die(`${label} still holds a queue entry after the duel was created`);
    log({ action: 'e2e_entry_consumed', player: addr, amount: entry.amount.toString() });
  }

  // ── Wait for settlement ────────────────────────────────────────────────────
  const deadline = startedAt + timeoutSec * 1000;
  let duel = await readDuel(publicClient, vault, duelId);
  while (duel.status === STATUS_ACTIVE && Date.now() < deadline) {
    await delay(2_000);
    duel = await readDuel(publicClient, vault, duelId);
  }
  const elapsedMs = Date.now() - startedAt;

  if (duel.status !== STATUS_RESOLVED) {
    log({ action: 'e2e_unresolved', duelId: duelId.toString(), status: duel.status, elapsedMs });
    die(`duel ${duelId} did not resolve within ${timeoutSec}s (status ${duel.status})`);
  }

  const resolveBlock = await publicClient.getBlockNumber();
  const evidence = {
    action: 'e2e_chance_duel',
    duelId: duelId.toString(),
    tier,
    gameType,
    createHash,
    createBlock: createReceipt.blockNumber.toString(),
    resolvedByBlock: resolveBlock.toString(),
    blocksToResolve: (resolveBlock - createReceipt.blockNumber).toString(),
    elapsedMs,
    slaMs: SLA_MS,
    withinSla: elapsedMs <= SLA_MS,
    seedStored: duel.drawSeedStored,
    seed: duel.drawSeed.toString(),
  };
  log(evidence);

  if (!evidence.withinSla) die(`resolved in ${elapsedMs}ms, above the ${SLA_MS}ms SLA`);
}

main().catch((err) => {
  die(err instanceof Error ? err.message : String(err), 1);
});
