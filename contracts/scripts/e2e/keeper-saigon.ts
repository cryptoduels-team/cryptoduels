/**
 * Keeper validation against real Saigon.
 *
 * WHAT THIS PROVES
 * ----------------
 * The worker's `DuelReaper` — the real class, not a copy — refunds a duel that
 * the Ronin VRF never resolved, without any human action, and the transaction
 * pays for itself: the caller receives the on-chain bounty.
 *
 * The duel is created through the real coordinator (1 RON, same as the harness),
 * and the reaper ticks against Saigon until the 10-minute window elapses. The
 * only things faked are the adapters the worker normally fills at boot (duel
 * state, matchmaking, sessions), because booting the whole worker would need
 * Redis, WS clients and matchmaking for a test that is about the keeper.
 *
 * RUN
 * ---
 *   cd contracts
 *   set -a && . ./.env && set +a
 *   set -a && . ../.env.integration.saigon.secrets && set +a
 *   PLAYER_A_PRIVATE_KEY=$PRIVATE_KEY_PLAYER_A \
 *   PLAYER_B_PRIVATE_KEY=$PRIVATE_KEY_PLAYER_B \
 *   KEEPER_PRIVATE_KEY=$PRIVATE_KEY_OPERATOR \
 *   node --import tsx scripts/e2e/keeper-saigon.ts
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
  encodeAbiParameters,
  encodeFunctionData,
  type Hex,
  http,
  publicActions,
  walletActions,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { DuelReaper } from '../../../apps/worker/src/duels/duel-reaper.js';
import { TIERS } from '../../../packages/shared/src/constants/tiers.js';
import {
  assertDeployableBytecode,
  assertDeployableEnvironment,
} from '../../rocketh/deploy-guard.js';

const ROOT = join(import.meta.dirname, '..', '..');
const readArtifact = (path: string) =>
  JSON.parse(readFileSync(join(ROOT, 'artifacts', path), 'utf8'));
const VAULT_ART = readArtifact('contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json');
const RESOLVER_ART = readArtifact('contracts/GameResolver.sol/GameResolver.json');
const PROXY_ART = JSON.parse(
  readFileSync(join(ROOT, '..', 'node_modules/@rocketh/proxy/artifacts/ERC1967Proxy.json'), 'utf8'),
);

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
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'owner', type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
] as const;

const TIER_CONFIG = TIERS[0]; // Nano: 1 USDC a 500 bps — la tabla canonica
const TIER = BigInt(TIER_CONFIG.id);
const AMOUNT = TIER_CONFIG.entryAmount;
const DEPOSIT = AMOUNT + 1_000_000n;
const JOIN_VALUE = 1_000_000_000_000_000_000n; // 1 RON — see SAIGON-E2E.md
const FEES = { maxFeePerGas: 150_000_000_000n, maxPriorityFeePerGas: 40_000_000_000n };

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`missing env var ${name} (see the RUN block in this file)`);
  return value;
}

const RPC = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';

interface ScriptWallet {
  readonly account: { readonly address: Address };
  sendTransaction(args: {
    data: Hex;
    gas: bigint;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
  }): Promise<Hex>;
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

const pub = createPublicClient({ transport: http(RPC) });

let failures = 0;
function check(label: string, actual: unknown, expected: unknown): void {
  const ok = String(actual) === String(expected);
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}: ${actual}${ok ? '' : ` (expected ${expected})`}`);
}

function walletFor(envName: string): ScriptWallet {
  return createWalletClient({
    account: privateKeyToAccount(requireEnv(envName) as Hex),
    transport: http(RPC),
  }) as unknown as ScriptWallet;
}

async function readBig(
  address: Address,
  abi: readonly unknown[],
  functionName: string,
  args: readonly unknown[] = [],
): Promise<bigint> {
  const result = await pub.readContract({
    address,
    abi: abi as never,
    functionName: functionName as never,
    args: args as never,
  });
  return BigInt(result as bigint);
}

async function deployContract(wallet: ScriptWallet, label: string, bytecode: Hex, gas: bigint) {
  const hash = await wallet.sendTransaction({ data: bytecode, gas, ...FEES });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  const address = receipt.contractAddress;
  if (!address) throw new Error(`${label}: no address in receipt ${hash}`);
  const code = (await pub.getCode({ address })) ?? '0x';
  console.log(
    `\n${label}\n  tx ${hash}\n  status ${receipt.status} | code ${(code.length - 2) / 2} bytes`,
  );
  if (receipt.status !== 'success' || code === '0x') throw new Error(`${label}: no code`);
  return address;
}

async function write(
  wallet: ScriptWallet,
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

function findEvent(
  logs: readonly { data: Hex; topics: readonly Hex[] }[],
  abi: readonly unknown[],
  name: string,
) {
  for (const log of logs) {
    try {
      const decoded = decodeEventLog({
        abi: abi as never,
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

async function main(): Promise<void> {
  assertDeployableEnvironment({ network: { chain: { id: await pub.getChainId() } } });
  assertDeployableBytecode(VAULT_ART.deployedBytecode, 'CryptoDuelsVault');

  const deployer = walletFor('DEPLOYER_PRIVATE_KEY');
  const playerA = walletFor('PLAYER_A_PRIVATE_KEY');
  const playerB = walletFor('PLAYER_B_PRIVATE_KEY');
  const keeper = walletFor('KEEPER_PRIVATE_KEY');
  const usdc = requireEnv('USDC_ADDRESS') as Address;

  console.log(`deployer ${deployer.account.address}`);
  console.log(`player A ${playerA.account.address}`);
  console.log(`player B ${playerB.account.address}`);
  console.log(`keeper   ${keeper.account.address}`);

  const resolver = await deployContract(
    deployer,
    'GameResolver',
    RESOLVER_ART.bytecode as Hex,
    1_000_000n,
  );
  const implementation = await deployContract(
    deployer,
    'CryptoDuelsVault implementation',
    `${VAULT_ART.bytecode}${encodeAbiParameters([{ type: 'address' }], [requireEnv('VRF_ADDRESS') as Address]).slice(2)}` as Hex,
    9_000_000n,
  );
  const initData = encodeFunctionData({
    abi: VAULT_ART.abi,
    functionName: 'initialize',
    args: [
      deployer.account.address,
      requireEnv('OPERATOR_ADDRESS') as Address,
      requireEnv('FEE_RON_ADDRESS') as Address,
      requireEnv('FEE_TREASURY_ADDRESS') as Address,
      requireEnv('FEE_OPS_ADDRESS') as Address,
      resolver,
      usdc,
    ],
  });
  const vault = await deployContract(
    deployer,
    'CryptoDuelsVault proxy (initialized, REAL coordinator)',
    `${PROXY_ART.bytecode}${encodeAbiParameters(
      [{ type: 'address' }, { type: 'bytes' }],
      [implementation, initData],
    ).slice(2)}` as Hex,
    3_000_000n,
  );
  for (const t of TIERS) {
    await write(deployer, vault, VAULT_ART.abi, 'setTier', [
      BigInt(t.id),
      t.entryAmount,
      t.feeBps,
      true,
    ]);
  }

  for (const player of [playerA, playerB]) {
    await write(player, usdc, USDC_ABI, 'approve', [vault, DEPOSIT]);
    await write(player, vault, VAULT_ART.abi, 'deposit', [DEPOSIT]);
  }

  const intentReceipt = await write(playerA, vault, VAULT_ART.abi, 'createDuelIntent', [0, TIER]);
  const intent = findEvent(intentReceipt.logs, VAULT_ART.abi, 'DuelIntentCreated');
  if (!intent) throw new Error('DuelIntentCreated missing');
  const joinReceipt = await write(
    playerB,
    vault,
    VAULT_ART.abi,
    'joinDuel',
    [intent.intentId],
    JOIN_VALUE,
  );
  const duelCreated = findEvent(joinReceipt.logs, VAULT_ART.abi, 'DuelCreated');
  if (!duelCreated) throw new Error('DuelCreated missing');
  const duelId = BigInt(duelCreated.duelId as bigint);
  console.log(
    `\nduel ${duelId} created against the REAL coordinator (tx ${joinReceipt.transactionHash})`,
  );

  // ── The real DuelReaper, wired the way the worker wires it at boot ──────
  const workerDuel = {
    duelId,
    player1: playerA.account.address,
    player2: playerB.account.address,
    gameType: 0,
    createdAt: Date.now(), // the 10-minute window is measured in BLOCKS, not ms
    resolvedAt: null,
  };
  const reaped: string[] = [];
  const notified: string[] = [];
  // A wallet client extended with the public actions: the reaper needs
  // writeContract, readContract and getBlockNumber from the same object.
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
    { notifyPlayer: (_a: string, message: unknown) => notified.push(String(message)) } as never,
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

  const keeperRonBefore = await pub.getBalance({ address: keeper.account.address });
  const aBefore = await readBig(vault, VAULT_ART.abi, 'balances', [playerA.account.address]);
  const bBefore = await readBig(vault, VAULT_ART.abi, 'balances', [playerB.account.address]);

  const window = await readBig(vault, VAULT_ART.abi, 'duelExpirationBlocks');
  console.log(
    `\nwindow: ${window} blocks. Ticking the reaper every 30 s until the refund lands...`,
  );

  const deadline = Date.now() + Number(window) * 2_000 + 180_000;
  while (Date.now() < deadline) {
    await reaper.tick();
    const duel = await pub.readContract({
      address: vault,
      abi: VAULT_ART.abi,
      functionName: 'duels',
      args: [duelId],
    });
    const duelStatus = Number((duel as readonly unknown[])[5]);
    if (duelStatus === 4) break;
    console.log(
      `  tick at block ${await pub.getBlockNumber()} — duel status ${duelStatus} (1 = ACTIVE)`,
    );
    await new Promise((resolve) => setTimeout(resolve, 30_000));
  }

  const duel = await pub.readContract({
    address: vault,
    abi: VAULT_ART.abi,
    functionName: 'duels',
    args: [duelId],
  });
  const finalStatus = Number((duel as readonly unknown[])[5]);
  check('duel status after the keeper ran (4 = EXPIRED)', finalStatus, 4);
  check('reaper reconciled its in-memory state', reaped.length > 0, true);
  check('both players were notified', notified.length, 2);

  const aAfter = await readBig(vault, VAULT_ART.abi, 'balances', [playerA.account.address]);
  const bAfter = await readBig(vault, VAULT_ART.abi, 'balances', [playerB.account.address]);
  const aRefund = aAfter - aBefore;
  const bRefund = bAfter - bBefore;
  check(
    'player A refund is partial but >= 90 % of the entry',
    aRefund >= (AMOUNT * 9_000n) / 10_000n,
    true,
  );
  check('both players got the same refund', aRefund, bRefund);

  const keeperCredit = await readBig(vault, VAULT_ART.abi, 'balances', [keeper.account.address]);
  check('keeper was credited the on-chain bounty', keeperCredit > 0n, true);
  const keeperRonAfter = await pub.getBalance({ address: keeper.account.address });
  console.log(
    `\nkeeper: paid ${keeperRonBefore - keeperRonAfter} wei of RON gas, earned ${keeperCredit} USDC-units of bounty`,
  );
  check('escrow released', await readBig(vault, VAULT_ART.abi, 'totalEscrow'), 0n);
  check('vault still holds no RON', await pub.getBalance({ address: vault }), 0n);

  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
  console.log(`vault ${vault}`);
  if (failures > 0) process.exitCode = 1;
}

void main().catch((error: unknown) => {
  console.error(`\nFAILED: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
