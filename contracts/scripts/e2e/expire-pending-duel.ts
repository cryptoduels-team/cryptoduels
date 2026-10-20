/**
 * Finishes the A21 verification for a duel that is already ACTIVE on Saigon.
 *
 * The main script (`verify-refund-live.ts`) creates the duel but its event
 * decoding used a truncated DuelCreated signature; the duel was created and the
 * skill flag correctly restored, so this companion waits for expiry and
 * performs the permissionless refund with a fresh account, measuring balances.
 *
 * RUN (from contracts/):
 *   set -a && . ./.env && . /y/tmp/players.env && set +a
 *   node --import tsx scripts/e2e/expire-pending-duel.ts <duelId> <createdBlock>
 */
import {
  type Address,
  createPublicClient,
  createWalletClient,
  defineChain,
  formatUnits,
  http,
  parseAbi,
  parseUnits,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const VAULT: Address = '0xc36fb6069f7104447553415d73b25eb9ffde3cac';
const EXPLORER = 'https://explorer.saigon.roninchain.com/tx/';

const ABI = parseAbi([
  'function expireDuel(uint256 duelId)',
  'function balances(address player) view returns (uint256)',
  'function totalEscrow() view returns (uint256)',
  'function duelExpirationBlocks() view returns (uint256)',
  'function expirationBounty() view returns (uint256)',
  'function tiers(uint8 tierId) view returns (uint256 amount, uint256 feeBps, bool active)',
]);

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

async function main(): Promise<void> {
  const duelId = BigInt(process.argv[2]);
  const createdBlock = BigInt(process.argv[3]);

  const rpc = requireEnv('SAIGON_RPC_URL');
  const chain = defineChain({
    id: 202601,
    name: 'saigon',
    nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
  });
  const pub = createPublicClient({ chain, transport: http(rpc) });
  const admin = privateKeyToAccount(requireEnv('DEPLOYER_PRIVATE_KEY') as `0x${string}`);
  const adminWallet = createWalletClient({ chain, account: admin, transport: http(rpc) });
  const playerA = privateKeyToAccount(requireEnv('PLAYER_A_PK') as `0x${string}`);
  const playerB = privateKeyToAccount(requireEnv('PLAYER_B_PK') as `0x${string}`);
  const keeper = privateKeyToAccount(generatePrivateKey());
  const keeperWallet = createWalletClient({ chain, account: keeper, transport: http(rpc) });

  async function send(
    wallet: ReturnType<typeof createWalletClient>,
    call: Record<string, unknown>,
  ) {
    const typed = wallet as { writeContract: (args: unknown) => Promise<`0x${string}`> };
    let lastError: unknown;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const nonce = await pub.getTransactionCount({
        address: wallet.account!.address,
        blockTag: 'pending',
      });
      try {
        return await typed.writeContract({ ...call, nonce });
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : String(error);
        if (!/nonce/i.test(message)) throw error;
        await new Promise((r) => setTimeout(r, 4000));
      }
    }
    throw lastError;
  }

  const [expirationBlocks, bounty, tier] = await Promise.all([
    pub.readContract({ address: VAULT, abi: ABI, functionName: 'duelExpirationBlocks' }),
    pub.readContract({ address: VAULT, abi: ABI, functionName: 'expirationBounty' }),
    pub.readContract({ address: VAULT, abi: ABI, functionName: 'tiers', args: [1] }),
  ]);
  const [tierAmount, tierFeeBps] = tier;

  console.log('=== finishing A21: expire duel', duelId.toString(), '===');
  console.log('created block', createdBlock.toString(), '| window', expirationBlocks.toString());
  console.log('keeper', keeper.address);

  const gasHash = await adminWallet.sendTransaction({
    to: keeper.address,
    value: parseUnits('0.1', 18),
  });
  console.log('keeper gas tx', EXPLORER + gasHash);

  const target = createdBlock + expirationBlocks + 10n;
  for (;;) {
    const current = await pub.getBlockNumber();
    if (current >= target) break;
    console.log(`  block ${current} / ${target} (${target - current} to go)`);
    await new Promise((r) => setTimeout(r, 20000));
  }

  const aBefore = await pub.readContract({
    address: VAULT,
    abi: ABI,
    functionName: 'balances',
    args: [playerA.address],
  });
  const bBefore = await pub.readContract({
    address: VAULT,
    abi: ABI,
    functionName: 'balances',
    args: [playerB.address],
  });
  const kBefore = await pub.readContract({
    address: VAULT,
    abi: ABI,
    functionName: 'balances',
    args: [keeper.address],
  });
  const escrowBefore = await pub.readContract({
    address: VAULT,
    abi: ABI,
    functionName: 'totalEscrow',
  });

  const expireHash = await send(keeperWallet, {
    address: VAULT,
    abi: ABI,
    functionName: 'expireDuel',
    args: [duelId],
  });
  console.log('expireDuel tx', EXPLORER + expireHash);
  await pub.waitForTransactionReceipt({ hash: expireHash });

  const aAfter = await pub.readContract({
    address: VAULT,
    abi: ABI,
    functionName: 'balances',
    args: [playerA.address],
  });
  const bAfter = await pub.readContract({
    address: VAULT,
    abi: ABI,
    functionName: 'balances',
    args: [playerB.address],
  });
  const kAfter = await pub.readContract({
    address: VAULT,
    abi: ABI,
    functionName: 'balances',
    args: [keeper.address],
  });
  const escrowAfter = await pub.readContract({
    address: VAULT,
    abi: ABI,
    functionName: 'totalEscrow',
  });

  const pot = tierAmount * 2n;
  const fee = (pot * tierFeeBps) / 10_000n;
  const maxBounty = (pot - fee) / 2n;
  const expectedBounty = bounty > maxBounty ? maxBounty : bounty;
  const refundable = pot - fee - expectedBounty;
  const expectedEach = refundable / 2n;
  const expectedKeeper = expectedBounty + (refundable - expectedEach * 2n);

  const gotA = aAfter - aBefore;
  const gotB = bAfter - bBefore;
  const gotKeeper = kAfter - kBefore;
  const pctBps = (gotA * 10_000n) / tierAmount;

  console.log('\n── measured ────────────────────────────────');
  console.log(
    `player A refund   ${formatUnits(gotA, 6)} USDC (expected ${formatUnits(expectedEach, 6)})`,
  );
  console.log(
    `player B refund   ${formatUnits(gotB, 6)} USDC (expected ${formatUnits(expectedEach, 6)})`,
  );
  console.log(
    `keeper credit     ${formatUnits(gotKeeper, 6)} USDC (expected ${formatUnits(expectedKeeper, 6)})`,
  );
  console.log(`refund % of entry ${Number(pctBps) / 100} %`);
  console.log(
    `escrow delta      ${(escrowBefore - escrowAfter).toString()} (pot ${pot.toString()})`,
  );

  const failures: string[] = [];
  if (gotA !== expectedEach) failures.push(`A ${gotA} != ${expectedEach}`);
  if (gotB !== expectedEach) failures.push(`B ${gotB} != ${expectedEach}`);
  if (gotKeeper !== expectedKeeper) failures.push(`keeper ${gotKeeper} != ${expectedKeeper}`);
  if (pctBps !== 8_500n) failures.push(`${pctBps} bps != 8500`);
  if (escrowBefore - escrowAfter !== pot) failures.push('escrow delta != pot');

  if (failures.length === 0) {
    console.log('\nPASS — the chain pays the documented 85 % refund at tier 1.');
  } else {
    console.log(`\nFAIL:\n  ${failures.join('\n  ')}`);
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error('\nERROR:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
