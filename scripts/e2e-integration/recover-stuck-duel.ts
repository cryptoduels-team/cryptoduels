/**
 * Recover a player left `inDuel` on-chain by a dropped/late Saigon VRF callback.
 *
 * A duel whose VRF never fulfills stays ACTIVE and keeps both participants
 * `inDuel = true`, which poisons every later E2E run that reuses the fixture
 * addresses (`createDuel` reverts `PlayerInDuel` = 0x6a093810). This tool reads
 * the stuck state, decides the safe recovery (see lib/recover-duel-decision.ts),
 * and — only with `--execute` — sends the operator/admin tx that frees the funds.
 *
 * Usage (via the secrets-loading wrapper, which sets PRIVATE_KEY_OPERATOR +
 * SAIGON_* env in-memory):
 *   node scripts/e2e-integration/recover-stuck-duel.mjs <duelId>            # DRY RUN
 *   node scripts/e2e-integration/recover-stuck-duel.mjs <duelId> --execute  # send tx
 *
 * Defaults to a DRY RUN: it prints the plan and exits without touching funds.
 * `--execute` is required to send the transaction.
 */

import {
  type Address,
  createPublicClient,
  createWalletClient,
  formatUnits,
  type Hex,
  http,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  DUEL_STATUS_LABEL,
  type DuelStatus,
  decideRecoveryAction,
} from './lib/recover-duel-decision';

const SAIGON_RPC_URL = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
// Committed deployment address (not a secret) — overridable via env for forks.
const VAULT = (process.env.SAIGON_VAULT_ADDRESS ??
  '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e') as Address;
const USDC = (process.env.SAIGON_USDC_ADDRESS ??
  '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77') as Address;

const SAIGON_CHAIN = {
  id: 202601,
  name: 'Ronin Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: [SAIGON_RPC_URL] } },
} as const;

const vaultAbi = [
  {
    type: 'function',
    name: 'inDuel',
    stateMutability: 'view',
    inputs: [{ type: 'address' }],
    outputs: [{ type: 'bool' }],
  },
  {
    type: 'function',
    name: 'balances',
    stateMutability: 'view',
    inputs: [{ type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'totalEscrow',
    stateMutability: 'view',
    inputs: [],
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
  {
    type: 'function',
    name: 'forceClearInDuel',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'player', type: 'address' },
      { name: 'expectedDuelId', type: 'uint256' },
    ],
    outputs: [],
  },
] as const;
const erc20Abi = [
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
] as const;

const usdc = (v: bigint) => `${formatUnits(v, 6)} USDC`;

function parseArgs(): { duelId: bigint; execute: boolean } {
  const args = process.argv.slice(2);
  const execute = args.includes('--execute');
  const raw = args.find((a) => !a.startsWith('--'));
  if (!raw || !/^\d+$/.test(raw)) {
    throw new Error('Usage: recover-stuck-duel.mjs <duelId> [--execute]');
  }
  return { duelId: BigInt(raw), execute };
}

async function main(): Promise<void> {
  const { duelId, execute } = parseArgs();
  const pub = createPublicClient({ chain: SAIGON_CHAIN, transport: http(SAIGON_RPC_URL) });

  const read = <N extends string>(functionName: N, args: readonly unknown[] = []) =>
    pub.readContract({
      address: VAULT,
      abi: vaultAbi,
      functionName: functionName as never,
      args: args as never,
    });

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
  const [p1, p2, amount, , , status, createdBlock] = duel;
  if (p1 === '0x0000000000000000000000000000000000000000') {
    throw new Error(`Duel ${duelId} does not exist (player1 is the zero address).`);
  }

  const [inP1, inP2, currentBlock, emergencyTimeoutBlocks, escrowBefore, vaultUsdc] =
    await Promise.all([
      read('inDuel', [p1]) as Promise<boolean>,
      read('inDuel', [p2]) as Promise<boolean>,
      pub.getBlockNumber(),
      read('emergencyTimeoutBlocks') as Promise<bigint>,
      read('totalEscrow') as Promise<bigint>,
      pub.readContract({
        address: USDC,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [VAULT],
      }) as Promise<bigint>,
    ]);

  console.log(`========== Duel #${duelId} ==========`);
  console.log('  player1      :', p1, '| inDuel:', inP1);
  console.log('  player2      :', p2, '| inDuel:', inP2);
  console.log(
    '  amount       :',
    usdc(amount),
    '| status:',
    DUEL_STATUS_LABEL[status as DuelStatus] ?? status,
  );
  console.log(
    '  createdBlock :',
    createdBlock.toString(),
    '| currentBlock:',
    currentBlock.toString(),
  );
  console.log('  totalEscrow  :', usdc(escrowBefore), '| vault USDC:', usdc(vaultUsdc));

  const decideFor = (playerInDuel: boolean) =>
    decideRecoveryAction({
      playerInDuel,
      duelStatus: status as DuelStatus,
      currentBlock,
      createdBlock,
      emergencyTimeoutBlocks,
    });
  const dP1 = decideFor(inP1);
  const dP2 = decideFor(inP2);
  console.log(
    '  decision p1  :',
    dP1.action,
    dP1.waitBlocks ? `(${dP1.waitBlocks} blocks)` : '',
    '—',
    dP1.reason,
  );
  console.log(
    '  decision p2  :',
    dP2.action,
    dP2.waitBlocks ? `(${dP2.waitBlocks} blocks)` : '',
    '—',
    dP2.reason,
  );

  const actions = new Set([dP1.action, dP2.action]);
  if (actions.has('manual')) {
    console.error('\n[recover] MANUAL intervention required — not acting. Investigate above.');
    process.exit(1);
  }
  if (actions.has('wait')) {
    const blocks = dP1.waitBlocks ?? dP2.waitBlocks ?? 0n;
    // Saigon block time is ~2s (CryptoDuelsVault: emergencyTimeoutBlocks 300 = "10 min @ 2s").
    console.log(
      `\n[recover] WAIT — emergencyCancel opens in ~${blocks} blocks (~${Number(blocks) * 2}s @2s/blk). Re-run later.`,
    );
    process.exit(0);
  }
  if (actions.size === 1 && actions.has('noop')) {
    console.log('\n[recover] Nothing to recover — both players are already free.');
    process.exit(0);
  }

  const plan: Array<{
    fn: 'emergencyCancel' | 'forceClearInDuel';
    args: readonly unknown[];
    label: string;
  }> = [];
  if (dP1.action === 'emergency-cancel' || dP2.action === 'emergency-cancel') {
    // emergencyCancel(duelId) refunds BOTH escrows and clears BOTH flags in one tx.
    plan.push({
      fn: 'emergencyCancel',
      args: [duelId],
      label: `emergencyCancel(${duelId}) [OPERATOR_ROLE]`,
    });
  } else {
    if (dP1.action === 'force-clear')
      plan.push({
        fn: 'forceClearInDuel',
        args: [p1, duelId],
        label: `forceClearInDuel(${p1}, ${duelId}) [ADMIN_ROLE]`,
      });
    if (dP2.action === 'force-clear')
      plan.push({
        fn: 'forceClearInDuel',
        args: [p2, duelId],
        label: `forceClearInDuel(${p2}, ${duelId}) [ADMIN_ROLE]`,
      });
  }

  console.log('\n[recover] Plan:');
  for (const step of plan) console.log('  -', step.label);

  if (!execute) {
    console.log('\n[recover] DRY RUN — pass --execute to send the transaction(s).');
    return;
  }

  const operatorPk = process.env.PRIVATE_KEY_OPERATOR as Hex | undefined;
  if (!operatorPk || !/^0x[0-9a-fA-F]{64}$/.test(operatorPk)) {
    throw new Error(
      'PRIVATE_KEY_OPERATOR missing/malformed — run via recover-stuck-duel.mjs so secrets load.',
    );
  }
  // @security Fund-adjacent execution block — reached only with --execute.
  //   The tx is one of emergencyCancel(duelId) [OPERATOR_ROLE] or
  //   forceClearInDuel(player, duelId) [ADMIN_ROLE]; both are role-gated and
  //   status-guarded on-chain, so a wrong-role/wrong-status call reverts rather
  //   than harming funds. The plan came from decideRecoveryAction, which already
  //   mirrors those guards. After mining we assert the full recovery invariant:
  //   (1) both players are no longer inDuel; (2) the vault's USDC balance is
  //   unchanged (escrow→balances is internal accounting — no external transfer);
  //   AND (3) the refund actually CREDITED the right players — emergencyCancel
  //   must raise each balance by the duel `amount`, forceClear must move no
  //   balance. Proving funds did not leave the vault is not enough; we also prove
  //   they landed on the correct players. Any deviation throws.
  const didEmergencyCancel = plan.some((s) => s.fn === 'emergencyCancel');
  const [balP1Before, balP2Before] = await Promise.all([
    read('balances', [p1]) as Promise<bigint>,
    read('balances', [p2]) as Promise<bigint>,
  ]);
  const wallet = createWalletClient({
    account: privateKeyToAccount(operatorPk),
    chain: SAIGON_CHAIN,
    transport: http(SAIGON_RPC_URL),
  });
  for (const step of plan) {
    console.log(`\n[recover] sending ${step.label} ...`);
    const hash = await wallet.writeContract({
      address: VAULT,
      abi: vaultAbi,
      functionName: step.fn,
      args: step.args as never,
    });
    const receipt = await pub.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success')
      throw new Error(`${step.fn} REVERTED (tx ${hash}, block ${receipt.blockNumber}).`);
    console.log('  mined:', hash, '| block', receipt.blockNumber.toString());
  }

  const [inP1After, inP2After, escrowAfter, vaultUsdcAfter, balP1After, balP2After] =
    await Promise.all([
      read('inDuel', [p1]) as Promise<boolean>,
      read('inDuel', [p2]) as Promise<boolean>,
      read('totalEscrow') as Promise<bigint>,
      pub.readContract({
        address: USDC,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [VAULT],
      }) as Promise<bigint>,
      read('balances', [p1]) as Promise<bigint>,
      read('balances', [p2]) as Promise<bigint>,
    ]);
  const expectedDelta = didEmergencyCancel ? amount : 0n;
  console.log('\n[recover] post-recovery:');
  console.log('  inDuel p1:', inP1After, '| inDuel p2:', inP2After);
  console.log('  totalEscrow:', usdc(escrowBefore), '→', usdc(escrowAfter));
  console.log(
    '  vault USDC :',
    usdc(vaultUsdc),
    '→',
    usdc(vaultUsdcAfter),
    '(must be unchanged — escrow→balances is internal accounting)',
  );
  console.log(
    '  balances p1:',
    usdc(balP1Before),
    '→',
    usdc(balP1After),
    `(expected +${usdc(expectedDelta)})`,
  );
  console.log(
    '  balances p2:',
    usdc(balP2Before),
    '→',
    usdc(balP2After),
    `(expected +${usdc(expectedDelta)})`,
  );
  if (inP1After || inP2After)
    throw new Error('Recovery did not clear inDuel for both players — investigate.');
  if (vaultUsdcAfter !== vaultUsdc)
    throw new Error('Vault USDC balance moved during recovery — invariant violation, investigate.');
  if (balP1After - balP1Before !== expectedDelta || balP2After - balP2Before !== expectedDelta) {
    throw new Error(
      `Refund mis-credited: expected +${expectedDelta} to each player, got ` +
        `p1 +${balP1After - balP1Before}, p2 +${balP2After - balP2Before} — fund-safety violation.`,
    );
  }
  console.log(
    '\n[recover] OK — both players freed; refund credited correctly; vault USDC preserved.',
  );
}

main().catch((err) => {
  console.error('[recover] FAILED:', err instanceof Error ? (err.message ?? err) : err);
  process.exit(1);
});
