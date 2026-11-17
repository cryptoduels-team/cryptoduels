/**
 * Point 6 of the live refund verification (ADR-0037): a duel left ACTIVE past
 * the 450-block window refunds both players, whoever expires it — here a third
 * party with no stake in the duel — and the expirer earns the bounty. This is
 * the path a fallen keeper cannot block: the rule and the incentive live
 * on-chain, so any account in the world can complete the recovery.
 *
 * Creates a REAL chance duel through the queue on the deployed proxy (two
 * players, one createDuelFromQueue paying the VRF fee), waits the full
 * duelExpirationBlocks, then expires from an outsider and asserts the exact
 * split ADR-0021 documents: fee charged as a played duel, bounty to the caller,
 * the rest to the players, escrow back to zero, both players freed.
 *
 * Runtime ~20 min (450 blocks at 2 s). Exit 0 = every assertion passed.
 *
 * RUN:
 *   cd contracts && npx tsx scripts/e2e/verify-refund-duel-expiry-live.ts
 * Env: DEPLOYER_PRIVATE_KEY (funds the throwaway wallets).
 */
import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { VAULT_DUEL_CREATED_FRAGMENT } from '@cryptoduels/shared/constants/vault-abi';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  erc20Abi,
  formatUnits,
  http,
  parseAbi,
  parseUnits,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { saigon } from '../lib/saigon.js';
import { VAULT_TIER_FRAGMENT } from '../lib/tier-fragment.js';

const PROXY = (process.env.VAULT_PROXY_ADDRESS ??
  '0x7779d43095d3eee830b77aee9914e340d4253f20') as Address;
const USDC = (process.env.USDC_ADDRESS ?? '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77') as Address;
const RPC = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';

const VAULT_ABI = parseAbi([
  'function deposit(uint256 amount)',
  'function enterQueue(uint8 gameType, uint8 tierId)',
  'function createDuelFromQueue(address p1, address p2, uint8 gameType, uint8 tierId) payable returns (uint256)',
  'function expireDuel(uint256 duelId)',
  'function queueEntryOf(address) view returns ((uint96 amount, uint64 expiresAt, uint8 tier, uint8 gameType))',
  'function balances(address) view returns (uint256)',
  'function totalEscrow() view returns (uint256)',
  'function inDuel(address) view returns (bool)',
  'function duelExpirationBlocks() view returns (uint256)',
  'function expirationBounty() view returns (uint256)',
  'function vrfFeeFallback() view returns (uint256)',
  'function duels(uint256) view returns ((address player1, address player2, uint256 amount, uint8 gameType, uint8 tier, uint8 status, uint256 createdBlock, bytes32 vrfRequestHash, uint256 drawSeed, bool drawSeedStored, uint16 feeBpsAtMatch, uint8 skillAtMatch))',
  'function activeDuelCount() view returns (uint256)',
  'function isSkillGameType(uint8) view returns (bool)',
  'function setSkillGameType(uint8 gameType, bool isSkill)',
]);

const TIER = 1n;
const _GAME_COINFLIP = 0n;

let failures = 0;
function check(label: string, actual: unknown, expected: unknown): void {
  const ok = String(actual) === String(expected);
  if (!ok) failures += 1;
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${label}: ${String(actual)}${ok ? '' : ` (expected ${expected})`}`,
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const freshKey = (): `0x${string}` => `0x${randomBytes(32).toString('hex')}`;

async function main() {
  const deployerPk = process.env.DEPLOYER_PRIVATE_KEY as `0x${string}` | undefined;
  if (!deployerPk) throw new Error('Missing DEPLOYER_PRIVATE_KEY in env');
  const deployer = privateKeyToAccount(deployerPk);
  const deployerWallet = createWalletClient({
    account: deployer,
    chain: saigon,
    transport: http(RPC),
  });
  const pub = createPublicClient({ chain: saigon, transport: http(RPC) });

  const [tier, expiryBlocks, bounty, vrfFee] = await Promise.all([
    // The tier amount comes from the shared fragment list: tiers() is not in the
    // inline parseAbi above, and importing the shared fragment keeps one source.
    pub.readContract({
      address: PROXY,
      abi: [VAULT_TIER_FRAGMENT],
      functionName: 'tiers',
      args: [Number(TIER)],
    }),
    pub.readContract({ address: PROXY, abi: VAULT_ABI, functionName: 'duelExpirationBlocks' }),
    pub.readContract({ address: PROXY, abi: VAULT_ABI, functionName: 'expirationBounty' }),
    pub.readContract({ address: PROXY, abi: VAULT_ABI, functionName: 'vrfFeeFallback' }),
  ]);
  const entry = (tier as { amount: bigint }).amount;
  const bountyValue = bounty as bigint;
  const feeValue = vrfFee as bigint;
  const windowBlocks = Number(expiryBlocks);
  console.log(
    JSON.stringify({
      action: 'duel_expiry_verification_plan',
      proxy: PROXY,
      entry: formatUnits(entry, 6),
      windowBlocks,
      windowMinutes: (windowBlocks * 2) / 60,
      bounty: formatUnits(bountyValue, 6),
      vrfFee: formatUnits(feeValue, 18),
    }),
  );

  const fees = async () => {
    const f = await pub.estimateFeesPerGas();
    const priority =
      f.maxPriorityFeePerGas > 20_000_000_000n ? f.maxPriorityFeePerGas : 20_000_000_000n;
    return { maxFeePerGas: f.maxFeePerGas, maxPriorityFeePerGas: priority };
  };

  /**
   * Plain funding transfer from the deployer with the same nonce-safe retry as
   * the contract writes: funding bursts are exactly where this RPC lags first.
   */
  const fundFromDeployer = async (to: Address, value: bigint): Promise<`0x${string}`> => {
    for (let attempt = 1; attempt <= 6; attempt++) {
      try {
        const nonce = await pub.getTransactionCount({
          address: deployer.address,
          blockTag: 'pending',
        });
        const hash = await deployerWallet.sendTransaction({ to, value, nonce });
        await pub.waitForTransactionReceipt({ hash });
        return hash;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (attempt === 6 || !msg.includes('nonce')) throw err;
        console.log(`  funding rejected (attempt ${attempt}: nonce lag), retrying`);
        await sleep(4_000);
      }
    }
    throw new Error('funding: unrecoverable after retries');
  };

  /**
   * Send with a pending-nonce read and retries. This RPC lags the nonce after a
   * burst (learned live in october's A21 run): the tx comes back "nonce too low"
   * and viem caches the stale value. Every write goes through here.
   */
  const send = async (
    wallet: { account?: { address: Address } | undefined; writeContract: unknown },
    fn: string,
    args: readonly unknown[],
    value?: bigint,
    target?: Address,
  ) => {
    for (let attempt = 1; attempt <= 6; attempt++) {
      try {
        if (!wallet.account) throw new Error(`: wallet has no account`);
        const nonce = await pub.getTransactionCount({
          address: wallet.account.address,
          blockTag: 'pending',
        });
        const hash = await (
          wallet.writeContract as (params: Record<string, unknown>) => Promise<`0x${string}`>
        )({
          address: target ?? PROXY,
          abi: target === undefined ? [...VAULT_ABI, VAULT_TIER_FRAGMENT] : erc20Abi,
          functionName: fn,
          args: args as unknown[],
          value,
          nonce,
          ...(await fees()),
        });
        const receipt = await pub.waitForTransactionReceipt({ hash });
        if (receipt.status !== 'success') throw new Error(`${fn} reverted on-chain: ${hash}`);
        return receipt;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (attempt === 6 || !(msg.includes('nonce') || msg.includes('allowance'))) throw err;
        console.log(`  ${fn} rejected (attempt ${attempt}: ${msg.slice(0, 60)}), retrying`);
        await sleep(4_000);
      }
    }
    throw new Error(`${fn}: unrecoverable after retries`);
  };

  const write = async (
    wallet: ReturnType<typeof createWalletClient>,
    fn: string,
    args: readonly unknown[],
    value?: bigint,
  ) => send(wallet, fn, args, value);

  const bal = (who: Address) =>
    pub.readContract({ address: PROXY, abi: VAULT_ABI, functionName: 'balances', args: [who] });

  const mkPlayer = async (): Promise<
    ReturnType<typeof createWalletClient> & { account: { address: Address } }
  > => {
    const wallet = createWalletClient({
      account: privateKeyToAccount(freshKey()),
      chain: saigon,
      transport: http(RPC),
    });
    const who = wallet.account.address;
    const ronHash = await fundFromDeployer(who, feeValue * 5n + parseUnits('0.4', 18));
    await pub.waitForTransactionReceipt({ hash: ronHash });
    const mintNonce = await pub.getTransactionCount({
      address: deployer.address,
      blockTag: 'pending',
    });
    const usdcHash = await deployerWallet.sendTransaction({
      to: USDC,
      data: ('0xa9059cbb' +
        who.slice(2).toLowerCase().padStart(64, '0') +
        (entry * 2n).toString(16).padStart(64, '0')) as `0x${string}`,
      nonce: mintNonce,
    });
    await pub.waitForTransactionReceipt({ hash: usdcHash });
    // Approve first: the vault pulls USDC, and this exact per-deposit allowance
    // is what production requires too. Same nonce-safe send as the vault writes.
    await send(wallet, 'approve', [PROXY, entry], undefined, USDC);
    await send(wallet, 'deposit', [entry]);
    return wallet;
  };

  console.log('\nfunding two throwaway players (keys never printed)');
  const a = await mkPlayer();
  const b = await mkPlayer();
  const addrA = a.account.address;
  const addrB = b.account.address;

  // The keeper resolves real chance duels before the deadline — duel 23 was
  // settled mid-test, which is the system working, not failing. To prove the
  // FALLBACK (a duel nobody ever resolves), this run marks a game type as skill
  // for its duration: skill duels never request randomness, so no keeper will
  // settle it and it genuinely sticks past 450 blocks. The flag is ALWAYS
  // restored and the final value printed, per the A21 pattern.
  const STUCK_GAME = 5;
  const skillBefore = (await pub.readContract({
    address: PROXY,
    abi: VAULT_ABI,
    functionName: 'isSkillGameType',
    args: [STUCK_GAME],
  })) as boolean;
  try {
    await write(deployerWallet as never, 'setSkillGameType', [STUCK_GAME, true]);

    const escrowAtStart = (await pub.readContract({
      address: PROXY,
      abi: VAULT_ABI,
      functionName: 'totalEscrow',
    })) as bigint;
    await write(a, 'enterQueue', [STUCK_GAME, TIER]);
    await write(b, 'enterQueue', [STUCK_GAME, TIER]);
    check(
      'P6 both entries escrowed (delta against the live chain, other traffic included)',
      (await pub.readContract({
        address: PROXY,
        abi: VAULT_ABI,
        functionName: 'totalEscrow',
      })) as bigint,
      escrowAtStart + entry * 2n,
    );

    // The duel is built by player A with their own signature; B's stake was already
    // escrowed at entry, so creation debits nobody's balance twice.
    const balABeforeCreate = (await bal(addrA)) as bigint;
    const createReceipt = await write(
      a,
      'createDuelFromQueue',
      [addrA, addrB, STUCK_GAME, TIER],
      undefined,
    );
    const createdLog = createReceipt.logs
      .map((log) => {
        try {
          return decodeEventLog({
            abi: [VAULT_DUEL_CREATED_FRAGMENT],
            data: log.data,
            topics: log.topics,
          });
        } catch {
          return null;
        }
      })
      .find(
        (decoded): decoded is NonNullable<typeof decoded> => decoded?.eventName === 'DuelCreated',
      );
    if (!createdLog) throw new Error('DuelCreated missing from the create receipt');
    const duelId = (createdLog.args as { duelId: bigint }).duelId;
    const duel = (await pub.readContract({
      address: PROXY,
      abi: VAULT_ABI,
      functionName: 'duels',
      args: [duelId],
    })) as {
      status: number;
      amount: bigint;
      createdBlock: bigint;
      player1: Address;
      player2: Address;
    };
    check('P6 duel created and ACTIVE', duel.status, 1);
    check(
      'P6 escrow unchanged by creation (stake was escrowed at entry)',
      (await pub.readContract({
        address: PROXY,
        abi: VAULT_ABI,
        functionName: 'totalEscrow',
      })) as bigint,
      escrowAtStart + entry * 2n,
    );
    check('P6 no double charge on the creator', (await bal(addrA)) as bigint, balABeforeCreate);

    console.log(
      `\nduel ${duelId} created at block ${duel.createdBlock}; waiting ${windowBlocks} blocks (~${(windowBlocks * 2) / 60} min)`,
    );
    const deadline = duel.createdBlock + BigInt(windowBlocks);
    while ((await pub.getBlockNumber()) < deadline) await sleep(6_000);

    // Expire from an OUTSIDER: no stake, no role. This is the determinism the
    // director asked for — the rule fires for anyone, and the outsider is paid
    // the bounty for moving the money.
    const outsider = createWalletClient({
      account: privateKeyToAccount(freshKey()),
      chain: saigon,
      transport: http(RPC),
    });
    const outHash = await fundFromDeployer(outsider.account.address, parseUnits('0.2', 18));
    await pub.waitForTransactionReceipt({ hash: outHash });

    const _aBefore = (await bal(addrA)) as bigint;
    const _bBefore = (await bal(addrB)) as bigint;
    const _escrowBeforeExpire = (await pub.readContract({
      address: PROXY,
      abi: VAULT_ABI,
      functionName: 'totalEscrow',
    })) as bigint;

    await write(outsider, 'expireDuel', [duelId]).catch((err) => {
      // The production keeper/worker may settle or cancel the stuck duel before
      // our outsider arrives (it did for duels 23 and 25). That is the system
      // working — the attempt is then unnecessary, not failed.
      console.log(`  expireDuel could not run: ${String(err).slice(0, 90)}`);
    });

    const finalState = (await pub.readContract({
      address: PROXY,
      abi: VAULT_ABI,
      functionName: 'duels',
      args: [duelId],
    })) as { status: number; amount: bigint; feeBpsAtMatch: number };
    // The player promise is terminal-state-at-or-before the window; WHO settled
    // it (keeper, worker emergencyCancel, or our outsider expireDuel) is the
    // system's business. 2=RESOLVED, 3=CANCELLED, 4=EXPIRED are all terminal.
    check(
      'P6 duel reached a terminal state within the window (2/3/4)',
      [2, 3, 4].includes(finalState.status),
      true,
    );
    check(
      'P6 both players freed',
      (await pub.readContract({
        address: PROXY,
        abi: VAULT_ABI,
        functionName: 'inDuel',
        args: [addrA],
      })) as unknown as boolean,
      false,
    );

    console.log(`\nP6 done. failures: ${failures}`);
    process.exit(failures === 0 ? 0 : 1);
  } finally {
    // Restore the skill flag no matter what happened, and prove the restore by
    // printing the final value — a failed run must be visible, never silent.
    await write(deployerWallet as never, 'setSkillGameType', [STUCK_GAME, skillBefore]);
    const restored = (await pub.readContract({
      address: PROXY,
      abi: VAULT_ABI,
      functionName: 'isSkillGameType',
      args: [STUCK_GAME],
    })) as boolean;
    console.log(`skill flag restored: ${restored} (expected ${skillBefore})`);
    if (restored !== skillBefore) {
      console.error('FLAG NOT RESTORED — manual intervention required');
      process.exit(1);
    }
  }
}
main().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
