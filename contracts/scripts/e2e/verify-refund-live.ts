/**
 * Live verification of the expiry refund on Saigon (checklist A21).
 *
 * Proves, against the deployed staging vault, that a duel left untouched past
 * its expiration window refunds each player the documented 85 % of a 1 USDC
 * entry and pays the 0.10 USDC bounty to whoever expires it.
 *
 * Why it flips a flag: the Saigon VRF coordinator does not deliver callbacks,
 * so a chance duel cannot be created (`createDuel` reverts VRFRequestFailed).
 * The script therefore marks gameType 5 as a skill game for the duration of the
 * run and ALWAYS restores the previous value in a finally block, printing the
 * final state so a failed run is visible rather than silent.
 *
 * RUN (from contracts/, secrets by env var only):
 *   set -a && . ./.env && . /y/tmp/players.env && set +a
 *   node --import tsx scripts/e2e/verify-refund-live.ts
 */
import {
  type Address,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  defineChain,
  formatUnits,
  http,
  parseAbi,
  parseUnits,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const VAULT: Address = '0xc36fb6069f7104447553415d73b25eb9ffde3cac';
const USDC: Address = '0x067fbff8990c58ab90bae3c97241c5d736053f77';
const EXPLORER = 'https://explorer.saigon.roninchain.com/tx/';
const SKILL_GAME_TYPE = 5;
const TIER_ID = 1;

const VAULT_ABI = parseAbi([
  'function setSkillGameType(uint8 gameType, bool isSkill)',
  'function isSkillGameType(uint8 gameType) view returns (bool)',
  'function createDuel(address p1, address p2, uint8 gameType, uint8 tierId) payable',
  'function expireDuel(uint256 duelId)',
  'function balances(address player) view returns (uint256)',
  'function totalEscrow() view returns (uint256)',
  'function duelExpirationBlocks() view returns (uint256)',
  'function expirationBounty() view returns (uint256)',
  'function tiers(uint8 tierId) view returns (uint256 amount, uint256 feeBps, bool active)',
  'event DuelCreated(uint256 indexed duelId, address indexed player1, address indexed player2, uint8 gameType, uint8 tier, uint256 amount)',
]);
const ERC20_ABI = parseAbi(['function balanceOf(address) view returns (uint256)']);

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** Saigon RPC keeps no pending pool for us: always send with a fresh nonce. */
async function send(
  pub: ReturnType<typeof createPublicClient>,
  wallet: ReturnType<typeof createWalletClient>,
  call: Record<string, unknown>,
): Promise<`0x${string}`> {
  const account = wallet.account!;
  const typed = wallet as { writeContract: (args: unknown) => Promise<`0x${string}`> };
  // Saigon's RPC can report a stale "latest" nonce while a previous
  // transaction is still pending. Ask for the pending nonce and, if the node
  // still rejects it, wait for it to catch up and retry instead of failing the
  // whole verification run.
  let lastError: unknown;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const nonce = await pub.getTransactionCount({ address: account.address, blockTag: 'pending' });
    try {
      return await typed.writeContract({ ...call, nonce });
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      if (!/nonce/i.test(message)) throw error;
      console.log(
        `  nonce ${nonce} rejected, waiting for the node to catch up (attempt ${attempt + 1}/6)`,
      );
      await new Promise((resolve) => setTimeout(resolve, 4000));
    }
  }
  throw lastError;
}

async function main(): Promise<void> {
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
  // A third, unrelated account must be able to expire: that is the liveness
  // guarantee. Generated fresh so no human key is involved.
  const keeperKey = generatePrivateKey();
  const keeper = privateKeyToAccount(keeperKey);
  const keeperWallet = createWalletClient({ chain, account: keeper, transport: http(rpc) });

  console.log('=== expiry-refund live verification (Saigon) ===');
  console.log('vault            ', VAULT);
  console.log('player A         ', playerA.address);
  console.log('player B         ', playerB.address);
  console.log('keeper (fresh)   ', keeper.address);

  const [expirationBlocks, bounty, tier, skillBefore] = await Promise.all([
    pub.readContract({ address: VAULT, abi: VAULT_ABI, functionName: 'duelExpirationBlocks' }),
    pub.readContract({ address: VAULT, abi: VAULT_ABI, functionName: 'expirationBounty' }),
    pub.readContract({ address: VAULT, abi: VAULT_ABI, functionName: 'tiers', args: [TIER_ID] }),
    pub.readContract({
      address: VAULT,
      abi: VAULT_ABI,
      functionName: 'isSkillGameType',
      args: [SKILL_GAME_TYPE],
    }),
  ]);
  const [tierAmount, tierFeeBps] = tier;

  console.log('expirationBlocks ', expirationBlocks.toString(), '(≈ 10 min at 2 s/block)');
  console.log('bounty           ', formatUnits(bounty, 6), 'USDC');
  console.log(
    'tier-1 entry     ',
    formatUnits(tierAmount, 6),
    'USDC, fee',
    tierFeeBps.toString(),
    'bps',
  );
  console.log('gameType 5 skill ', skillBefore, '(will be forced true, then restored)');

  // Fund the keeper with gas money only: it must be able to act as a stranger.
  const fundHash = await adminWallet.sendTransaction({
    to: keeper.address,
    value: parseUnits('0.1', 18),
  });
  console.log('\nkeeper gas tx    ', EXPLORER + fundHash);

  let flagFlipped = false;
  let defeat = 0;
  try {
    const flipHash = await send(pub, adminWallet, {
      address: VAULT,
      abi: VAULT_ABI,
      functionName: 'setSkillGameType',
      args: [SKILL_GAME_TYPE, true],
    });
    flagFlipped = true;
    console.log('flag on tx       ', EXPLORER + flipHash);
    await pub.waitForTransactionReceipt({ hash: flipHash });

    const aBefore = await pub.readContract({
      address: VAULT,
      abi: VAULT_ABI,
      functionName: 'balances',
      args: [playerA.address],
    });
    const bBefore = await pub.readContract({
      address: VAULT,
      abi: VAULT_ABI,
      functionName: 'balances',
      args: [playerB.address],
    });
    const kBefore = await pub.readContract({
      address: VAULT,
      abi: VAULT_ABI,
      functionName: 'balances',
      args: [keeper.address],
    });
    const escrowBefore = await pub.readContract({
      address: VAULT,
      abi: VAULT_ABI,
      functionName: 'totalEscrow',
    });

    if (aBefore < tierAmount || bBefore < tierAmount) {
      throw new Error(
        `players must hold at least ${tierAmount} in the vault; A=${aBefore} B=${bBefore}`,
      );
    }

    const createHash = await send(pub, adminWallet, {
      address: VAULT,
      abi: VAULT_ABI,
      functionName: 'createDuel',
      args: [playerA.address, playerB.address, SKILL_GAME_TYPE, TIER_ID],
      value: 0n,
    });
    console.log('createDuel tx    ', EXPLORER + createHash);
    const createReceipt = await pub.waitForTransactionReceipt({ hash: createHash });

    // The duel id MUST come from the event, never from an assumption: expiring
    // the wrong id would touch someone else's duel.
    let duelId: bigint | undefined;
    for (const log of createReceipt.logs) {
      if (log.address.toLowerCase() !== VAULT.toLowerCase()) continue;
      try {
        const decoded = decodeEventLog({ abi: VAULT_ABI, data: log.data, topics: log.topics });
        if (decoded.eventName === 'DuelCreated') {
          duelId = (decoded.args as { duelId: bigint }).duelId;
          break;
        }
      } catch {
        // not one of ours — keep scanning
      }
    }
    if (duelId === undefined) throw new Error('DuelCreated event not found in the receipt');
    console.log('duel id          ', duelId.toString(), '(read from DuelCreated)');

    const createdBlock = createReceipt.blockNumber;
    const target = createdBlock + expirationBlocks + 10n;
    console.log(
      `\nwaiting for expiry: block ${createdBlock} → ${target} (+10 buffer), ~${Math.round(
        (Number(target - (await pub.getBlockNumber())) * 2) / 60,
      )} min`,
    );
    for (;;) {
      const current = await pub.getBlockNumber();
      if (current >= target) break;
      if (Number(target - current) % 50 === 0) {
        console.log(
          `  block ${current} / ${target} (${((Number(current - createdBlock) / Number(expirationBlocks)) * 100).toFixed(0)} %)`,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 15000));
    }

    const expireHash = await send(pub, keeperWallet, {
      address: VAULT,
      abi: VAULT_ABI,
      functionName: 'expireDuel',
      args: [duelId],
    });
    console.log('expireDuel tx    ', EXPLORER + expireHash);
    await pub.waitForTransactionReceipt({ hash: expireHash });

    const aAfter = await pub.readContract({
      address: VAULT,
      abi: VAULT_ABI,
      functionName: 'balances',
      args: [playerA.address],
    });
    const bAfter = await pub.readContract({
      address: VAULT,
      abi: VAULT_ABI,
      functionName: 'balances',
      args: [playerB.address],
    });
    const kAfter = await pub.readContract({
      address: VAULT,
      abi: VAULT_ABI,
      functionName: 'balances',
      args: [keeper.address],
    });
    const escrowAfter = await pub.readContract({
      address: VAULT,
      abi: VAULT_ABI,
      functionName: 'totalEscrow',
    });

    const pot = tierAmount * 2n;
    const expectedFee = (pot * tierFeeBps) / 10_000n;
    const maxBounty = (pot - expectedFee) / 2n;
    const expectedBounty = bounty > maxBounty ? maxBounty : bounty;
    const expectedEach = (pot - expectedFee - expectedBounty) / 2n;
    const expectedKeeper =
      expectedBounty + (pot - expectedFee - expectedBounty - expectedEach * 2n);

    const gotA = aAfter - aBefore;
    const gotB = bAfter - bBefore;
    const gotKeeper = kAfter - kBefore;

    const pctBps = (gotA * 10_000n) / tierAmount;

    console.log('\n── measured ───────────────────────────────────────────────');
    console.log(
      'player A refund  ',
      formatUnits(gotA, 6),
      'USDC  (expected',
      formatUnits(expectedEach, 6) + ')',
    );
    console.log(
      'player B refund  ',
      formatUnits(gotB, 6),
      'USDC  (expected',
      formatUnits(expectedEach, 6) + ')',
    );
    console.log(
      'keeper credit    ',
      formatUnits(gotKeeper, 6),
      'USDC  (expected',
      formatUnits(expectedKeeper, 6) + ')',
    );
    console.log('refund % of entry', Number(pctBps) / 100, '%');
    console.log(
      'escrow delta     ',
      (escrowBefore - escrowAfter).toString(),
      '(pot',
      pot.toString() + ')',
    );

    const failures: string[] = [];
    if (gotA !== expectedEach) failures.push(`player A refund ${gotA} != ${expectedEach}`);
    if (gotB !== expectedEach) failures.push(`player B refund ${gotB} != ${expectedEach}`);
    if (gotKeeper !== expectedKeeper) failures.push(`keeper ${gotKeeper} != ${expectedKeeper}`);
    if (pctBps !== 8_500n) failures.push(`refund ${pctBps} bps != 8500 bps (85 %)`);
    if (escrowBefore - escrowAfter !== pot) failures.push('escrow delta != pot');
    defeat = failures.length;
    console.log(
      failures.length === 0
        ? '\nPASS — the documented 85 % refund is what the chain pays.'
        : `\nFAIL:\n  ${failures.join('\n  ')}`,
    );
  } finally {
    if (flagFlipped) {
      const revertHash = await send(pub, adminWallet, {
        address: VAULT,
        abi: VAULT_ABI,
        functionName: 'setSkillGameType',
        args: [SKILL_GAME_TYPE, skillBefore],
      });
      await pub.waitForTransactionReceipt({ hash: revertHash });
      const skillAfter = await pub.readContract({
        address: VAULT,
        abi: VAULT_ABI,
        functionName: 'isSkillGameType',
        args: [SKILL_GAME_TYPE],
      });
      console.log(
        '\nflag restored to ',
        skillAfter,
        `(was ${skillBefore})  ${EXPLORER}${revertHash}`,
      );
      if (skillAfter !== skillBefore) {
        console.log(
          'WARNING: the skill flag did NOT return to its original value — revert it manually.',
        );
        defeat = defeat || 1;
      }
    }
  }

  if (defeat !== 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error('\nERROR:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
