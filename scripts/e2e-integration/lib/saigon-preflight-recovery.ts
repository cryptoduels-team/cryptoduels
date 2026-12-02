/**
 * Saigon E2E pre-flight on-chain checks: operator-role assertion + self-healing
 * recovery of fixture players left `inDuel` by a dropped/late VRF callback,
 * BEFORE an E2E run starts.
 *
 * A duel whose VRF never fulfilled stays ACTIVE and keeps both participants
 * `inDuel = true`, which poisons the next run (createDuel reverts PlayerInDuel
 * = 0x6a093810). Runs share two fixed fixture addresses, so one slow-VRF run
 * blocks every later run until someone clears it. This wires the manual
 * recovery (PR #480, `recover-stuck-duel`) into globalSetup so unattended runs
 * self-recover. Reuses the unit-tested `decideRecoveryAction` for the policy.
 *
 * @security Calls operator `emergencyCancel(duelId)` — refunds each escrow to
 *   its own player (symmetric, no external transfer). Only fires for duels
 *   ACTIVE past the on-chain emergency timeout (the contract enforces the same
 *   guard). Anything it cannot safely auto-recover (timeout window not open
 *   yet, or a stale flag needing ADMIN_ROLE) throws with a pointer to the
 *   manual tool rather than guessing.
 */

import {
  type Address,
  createWalletClient,
  type Hex,
  http,
  keccak256,
  nonceManager,
  type PublicClient,
  stringToHex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { type DuelStatus, decideRecoveryAction } from './recover-duel-decision';

const hasRoleAbi = [
  {
    type: 'function',
    name: 'hasRole',
    stateMutability: 'view',
    inputs: [
      { name: 'role', type: 'bytes32' },
      { name: 'account', type: 'address' },
    ],
    outputs: [{ type: 'bool' }],
  },
] as const;

/**
 * Pre-flight: assert the operator address holds OPERATOR_ROLE on the Vault.
 * Catches the "wrong pk" class early — otherwise every createDuel would revert
 * and tests burn minutes on phantom VRF errors. OPERATOR_ROLE = keccak256("OPERATOR_ROLE").
 */
export async function assertOperatorRole(
  publicClient: PublicClient,
  vault: Address,
  operatorAddress: Address,
): Promise<void> {
  const hasRole = (await publicClient.readContract({
    address: vault,
    abi: hasRoleAbi,
    functionName: 'hasRole',
    args: [keccak256(stringToHex('OPERATOR_ROLE')), operatorAddress],
  })) as boolean;
  if (!hasRole) {
    throw new Error(
      `PRIVATE_KEY_OPERATOR (${operatorAddress}) does NOT hold OPERATOR_ROLE on Vault ${vault}. ` +
        'Either the operator pk is wrong, or grant the role via DEFAULT_ADMIN_ROLE before running tests.',
    );
  }
}

export interface FixtureDuelState {
  readonly address: Address;
  readonly inDuel: boolean;
  readonly lastActiveDuelId: bigint;
}

/**
 * The unique duel ids that need inspection/recovery: one entry per ACTIVE-flag
 * player, deduped (two players in the same duel → one id) and excluding id 0
 * (a set flag with no tracked duel is an anomaly the operator can't clear).
 */
export function planStuckDuelIds(players: readonly FixtureDuelState[]): bigint[] {
  const ids = new Set<string>();
  for (const p of players) {
    if (p.inDuel && p.lastActiveDuelId > 0n) ids.add(p.lastActiveDuelId.toString());
  }
  return [...ids].map((s) => BigInt(s));
}

const recoveryAbi = [
  {
    type: 'function',
    name: 'inDuel',
    stateMutability: 'view',
    inputs: [{ type: 'address' }],
    outputs: [{ type: 'bool' }],
  },
  {
    type: 'function',
    name: 'queueEntryOf',
    stateMutability: 'view',
    inputs: [{ type: 'address' }],
    outputs: [
      { name: 'amount', type: 'uint256' },
      { name: 'expiresAt', type: 'uint64' },
      { name: 'tier', type: 'uint8' },
      { name: 'gameType', type: 'uint8' },
    ],
  },
  {
    type: 'function',
    name: 'leaveQueue',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: [],
  },
  {
    type: 'function',
    name: 'lastActiveDuelId',
    stateMutability: 'view',
    inputs: [{ type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'emergencyTimeoutBlocks',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'duels',
    stateMutability: 'view',
    inputs: [{ type: 'uint256' }],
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
  },
  {
    type: 'function',
    name: 'emergencyCancel',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'duelId', type: 'uint256' }],
    outputs: [],
  },
] as const;

export interface RecoverStuckFixturesDeps {
  readonly publicClient: PublicClient;
  readonly operatorPk: Hex;
  readonly chainId: number;
  readonly rpcUrl: string;
  readonly vault: Address;
  readonly playerAddresses: readonly Address[];
  readonly log?: (msg: string) => void;
}

/**
 * Detects fixture players left `inDuel` and recovers the recoverable ones via
 * operator `emergencyCancel`. Throws (loud, actionable) if a stuck duel cannot
 * be auto-recovered — never proceeds with a poisoned chain silently.
 */
export async function recoverStuckFixtures(deps: RecoverStuckFixturesDeps): Promise<void> {
  const { publicClient, vault, playerAddresses } = deps;
  const log = deps.log ?? (() => {});
  // `as never`: viem's `readContract` overloads can't infer the return type from
  // a runtime `functionName` string, so the generics are widened here and each
  // call site casts the result to the concrete type. Same pattern as the #480
  // recover-stuck-duel executor. The ABI (`recoveryAbi`) is the type anchor.
  const read = (functionName: string, args: readonly unknown[] = []) =>
    publicClient.readContract({
      address: vault,
      abi: recoveryAbi,
      functionName: functionName as never,
      args: args as never,
    });

  const states: FixtureDuelState[] = await Promise.all(
    playerAddresses.map(async (address) => ({
      address,
      inDuel: (await read('inDuel', [address])) as boolean,
      lastActiveDuelId: (await read('lastActiveDuelId', [address])) as bigint,
    })),
  );

  const stuckDuelIds = planStuckDuelIds(states);
  if (stuckDuelIds.length === 0) {
    log('no stuck fixtures — chain is clean');
    return;
  }
  log(`stuck fixtures detected — recovering duel(s): ${stuckDuelIds.join(', ')}`);

  const [currentBlock, emergencyTimeoutBlocks] = await Promise.all([
    publicClient.getBlockNumber(),
    read('emergencyTimeoutBlocks') as Promise<bigint>,
  ]);
  // Build the operator wallet only when there is actually something to recover.
  const chain = {
    id: deps.chainId,
    name: 'Ronin Saigon Testnet',
    nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
    rpcUrls: { default: { http: [deps.rpcUrl] } },
  } as const;
  // nonceManager: matches duel-actions.saigon.ts — back-to-back emergencyCancel
  // txs on a load-balanced RPC are otherwise exposed to stale-nonce flakes.
  const account = privateKeyToAccount(deps.operatorPk, { nonceManager });
  const operatorWallet = createWalletClient({ account, chain, transport: http(deps.rpcUrl) });

  for (const duelId of stuckDuelIds) {
    const duel = (await read('duels', [duelId])) as readonly [
      Address,
      Address,
      bigint,
      number,
      number,
      number,
      bigint,
      Hex,
    ];
    const [p1, p2, , , , status, createdBlock] = duel;
    // Re-read BOTH participants' flags fresh: a late VRF callback may have
    // resolved the duel between the initial scan and now (clears both atomically).
    // Checking only p1 would miss a desync where p2 is the stuck one (e.g. a
    // prior partial forceClearInDuel) — the duel is freed only when both clear.
    const [p1Stuck, p2Stuck] = await Promise.all([
      read('inDuel', [p1]) as Promise<boolean>,
      read('inDuel', [p2]) as Promise<boolean>,
    ]);
    const stillStuck = p1Stuck || p2Stuck;
    const decision = decideRecoveryAction({
      playerInDuel: stillStuck,
      duelStatus: status as DuelStatus,
      currentBlock,
      createdBlock,
      emergencyTimeoutBlocks,
    });

    if (decision.action === 'noop') {
      log(`duel ${duelId} resolved/freed since scan — nothing to do`);
      continue;
    }
    if (decision.action !== 'emergency-cancel') {
      throw new Error(
        `Cannot auto-recover stuck duel ${duelId} (${decision.action}): ${decision.reason} ` +
          `Run \`node scripts/e2e-integration/recover-stuck-duel.mjs ${duelId} --execute\` (or wait), then re-run.`,
      );
    }

    log(`emergencyCancel(${duelId}) [operator] ...`);
    const hash = await operatorWallet.writeContract({
      account,
      chain,
      address: vault,
      abi: recoveryAbi,
      functionName: 'emergencyCancel',
      args: [duelId],
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') {
      throw new Error(
        `emergencyCancel(${duelId}) reverted (tx ${hash}, block ${receipt.blockNumber}).`,
      );
    }
    log(`  duel ${duelId} cancelled + refunded`);
  }

  // Verify the chain is now clean — never start specs against stuck fixtures.
  const stillStuck = await Promise.all(
    playerAddresses.map((address) => read('inDuel', [address]) as Promise<boolean>),
  );
  const offenders = playerAddresses.filter((_, i) => stillStuck[i]);
  if (offenders.length > 0) {
    throw new Error(`Players still inDuel after recovery: ${offenders.join(', ')} — investigate.`);
  }
  log('recovery complete — all fixtures freed');
}




/** Deps for the KG-5 queue sweep: each player signs their OWN leaveQueue. */
export interface RecoverStuckQueueEntriesDeps {
  readonly publicClient: PublicClient;
  readonly playerPks: readonly Hex[];
  readonly chainId: number;
  readonly rpcUrl: string;
  readonly vault: Address;
  readonly log?: (msg: string) => void;
}

/**
 * KG-5 preflight (saldo residual de cola): a live queue entry left by a prior
 * UI run contaminates every later balance-window spec — enterQueue escrows the
 * tier amount OUT of balances[player] (CryptoDuelsVaultQueue.sol:106) and the
 * expired-entry release credits it back INSIDE the next spec's window (v18
 * evidence: loser delta 0n, W2 +1M of phantom return flow). The preflight
 * therefore leaves the queue EMPTY like it leaves the duel flags free:
 * settle/remove any live entry before the run starts. leaveQueue acts on
 * _queue[msg.sender] — EACH player signs their own exit — and settles live
 * AND expired entries (VaultQueue.sol:125-131). NoQueueEntry (0xf91a8a88)
 * means a concurrent release got there first — the goal is met.
 */
export async function recoverStuckQueueEntries(deps: RecoverStuckQueueEntriesDeps): Promise<void> {
  const { publicClient, playerPks, chainId, rpcUrl, vault, log } = deps;
  for (const pk of playerPks) {
    const account = privateKeyToAccount(pk, { nonceManager });
    const client = createWalletClient({
      account,
      chain: {
        id: chainId,
        name: 'saigon',
        nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
        rpcUrls: { default: { http: [rpcUrl] } },
      },
      transport: http(rpcUrl),
    });
    const entry = (await publicClient.readContract({
      address: vault,
      abi: recoveryAbi,
      functionName: 'queueEntryOf' as never,
      args: [account.address] as never,
    } as never)) as readonly [bigint, bigint, number, number];
    if (entry[1] === 0n) continue;
    log?.(`live queue entry @${account.address} (tier ${entry[2]}, game ${entry[3]}) — leaving`);
    try {
      const hash = await client.writeContract({
        address: vault,
        abi: recoveryAbi,
        functionName: 'leaveQueue' as never,
        args: [] as never,
      } as never);
      await publicClient.waitForTransactionReceipt({ hash });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('NoQueueEntry') || msg.includes('0xf91a8a88')) continue;
      throw err;
    }
  }
}
