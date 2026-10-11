import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PublicClient, TestClient, WalletClient } from '@nomicfoundation/hardhat-viem/types';
import { network } from 'hardhat';
import { decodeEventLog, encodeFunctionData, getAddress, parseUnits } from 'viem';
import { Artifact_CryptoDuelsVault } from '../generated/artifacts/CryptoDuelsVault.js';

import { Artifact_MockERC20 } from '../generated/artifacts/MockERC20.js';
import { Artifact_MockVRFCoordinator } from '../generated/artifacts/MockVRFCoordinator.js';
import { DUEL_FIELD as D, DuelStatus } from './helpers/constants.js';

// --- Production tier (NOT constants.ts drift: 5 USDC / 400bps)
const TIER_PROD = { id: 1, amount: 1_000_000n, feeBps: 500 };

const INITIALIZE_ABI = [
  {
    type: 'function',
    name: 'initialize',
    inputs: [
      { name: '_owner', type: 'address' },
      { name: '_operator', type: 'address' },
      { name: '_feeRON', type: 'address' },
      { name: '_feeTreasury', type: 'address' },
      { name: '_feeOps', type: 'address' },
      { name: '_gameResolver', type: 'address' },
      { name: '_usdc', type: 'address' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
] as const;

import { type BoundContract, bindContract } from './helpers/fixtures.js';

// ===========================================================================
// Helpers
// ===========================================================================

async function deployStack(): Promise<{
  vault: any;
  usdc: any;
  vrfCoordinator: any;
  publicClient: PublicClient;
  testClient: TestClient;
  owner: WalletClient;
  operator: WalletClient;
  player1: WalletClient;
  player2: WalletClient;
  feeRON: WalletClient;
  feeTreasury: WalletClient;
  feeOps: WalletClient;
  outsider: WalletClient;
}> {
  const { viem } = await network.create();
  const publicClient = await viem.getPublicClient();
  const testClient = await viem.getTestClient();
  const [owner, operator, player1, player2, feeRON, feeTreasury, feeOps, outsider] =
    await viem.getWalletClients();

  // Deploy mock USDC (6 decimals)
  const usdcDeployed = await viem.deployContract('MockERC20', ['USDC', 'USDC', 6]);
  const usdc = bindContract({
    abi: Artifact_MockERC20.abi,
    address: usdcDeployed.address,
    client: { public: publicClient, wallet: owner },
  }) as unknown as BoundContract;

  // Deploy mock VRF coordinator
  const vrfDeployed = await viem.deployContract('MockVRFCoordinator');
  const vrfCoordinator = bindContract({
    abi: Artifact_MockVRFCoordinator.abi,
    address: vrfDeployed.address,
    client: { public: publicClient, wallet: owner },
  }) as unknown as BoundContract;

  // Deploy GameResolver + Vault impl + proxy
  const resolver = await viem.deployContract('GameResolver');
  const vaultImpl = await viem.deployContract('CryptoDuelsVault', [vrfDeployed.address]);

  const initData = encodeFunctionData({
    abi: INITIALIZE_ABI,
    functionName: 'initialize',
    args: [
      owner.account.address,
      operator.account.address,
      feeRON.account.address,
      feeTreasury.account.address,
      feeOps.account.address,
      resolver.address,
      usdc.address,
    ],
  });

  const proxy = await viem.deployContract('TestProxy', [vaultImpl.address, initData]);
  const vault = bindContract({
    abi: Artifact_CryptoDuelsVault.abi,
    address: proxy.address,
    client: { public: publicClient, wallet: owner },
  }) as unknown as BoundContract;

  return {
    vault,
    usdc,
    vrfCoordinator,
    publicClient,
    testClient,
    owner,
    operator,
    player1,
    player2,
    feeRON,
    feeTreasury,
    feeOps,
    outsider,
  };
}

/** Setup: mint + approve + set production tier (1 USDC, 500 bps). */
async function setupPlayers(vault: any, usdc: any, p1: WalletClient, p2: WalletClient) {
  const MINT = parseUnits('1000', 6);
  await usdc.write.mint([p1.account.address, MINT]);
  await usdc.write.mint([p2.account.address, MINT]);
  const MAX_APPROVE = parseUnits('1000000', 6);
  await usdc.write.approve([vault.address, MAX_APPROVE], { account: p1.account });
  await usdc.write.approve([vault.address, MAX_APPROVE], { account: p2.account });

  // Production tier: 1 USDC, 500 bps
  const wallets = await (await network.create()).viem.getWalletClients();
  await vault.write.setTier([TIER_PROD.id, TIER_PROD.amount, TIER_PROD.feeBps, true], {
    account: wallets[0].account,
  });
}

/** Decoded event shape from viem's decodeEventLog discriminated union. */
interface DecodedEvent {
  eventName: string;
  args?: Record<string, unknown>;
}

/** Find a decoded event from tx logs. */
function findEvent(
  logs: readonly { data: string; topics: string[] }[],
  eventName: string,
  abi: readonly {
    anonymous?: boolean;
    inputs?: readonly { indexed?: boolean; name: string; type: string }[];
    name?: string;
    type: string;
  }[],
): { eventName: string; args: Record<string, unknown> } | null {
  for (const log of logs) {
    try {
      const decoded = decodeEventLog({
        abi,
        data: log.data as `0x${string}`,
        topics: log.topics as [`0x${string}`, ...`0x${string}`[]],
      }) as DecodedEvent;
      if (decoded.eventName === eventName) {
        const args = decoded.args ?? {};
        return { eventName: decoded.eventName, args };
      }
    } catch {
      /* skip */
    }
  }
  return null;
}

/** Assert: sum(balances) + escrow + fees == USDC.balanceOf(vault). */
async function assertInvariant(
  vault: any,
  usdc: any,
  p1Addr: string,
  p2Addr: string,
  feeRonAddr: string,
  feeTreasuryAddr: string,
  feeOpsAddr: string,
) {
  const p1Bal = await vault.read.balances([p1Addr]);
  const p2Bal = await vault.read.balances([p2Addr]);
  const escrow = await vault.read.totalEscrow();
  const fRon = await vault.read.accumulatedFees([feeRonAddr]);
  const fTreasury = await vault.read.accumulatedFees([feeTreasuryAddr]);
  const fOps = await vault.read.accumulatedFees([feeOpsAddr]);
  const vaultUsdc = await usdc.read.balanceOf([vault.address]);
  assert.equal(
    p1Bal + p2Bal + escrow + fRon + fTreasury + fOps,
    vaultUsdc,
    'ACCOUNTING INVARIANT VIOLATED',
  );
}

/** Create a duel (CoinFlip, tier prod) and return the tx hash. */
async function createDuel(vault: any, operator: WalletClient, p1Addr: string, p2Addr: string) {
  return await vault.write.createDuel([p1Addr, p2Addr, 0, TIER_PROD.id], {
    account: operator.account,
    value: parseUnits('0.02', 18),
  });
}

// ===========================================================================
// E2E.1 -- Full duel cycle + second consecutive duel
// ===========================================================================

describe('E2E -- Full duel lifecycle (production tier: 1 USDC, 500 bps)', () => {
  it('E2E.1 -- complete on-chain duel cycle + second consecutive duel', async () => {
    // -- Phase 0: Deploy stack --
    const {
      vault,
      usdc,
      vrfCoordinator,
      publicClient,
      operator,
      player1,
      player2,
      feeRON,
      feeTreasury,
      feeOps,
    } = await deployStack();
    const p1Addr = player1.account.address;
    const p2Addr = player2.account.address;

    // -- Phase 1: mint + approve + set production tier --
    await setupPlayers(vault, usdc, player1, player2);

    // -- Phase 2: deposit 100 USDC to both players --
    const depositAmount = parseUnits('100', 6);
    await vault.write.deposit([depositAmount], { account: p1Addr });
    await vault.write.deposit([depositAmount], { account: p2Addr });

    // -- Phase 3: invariant pre (sum balances + escrow + fees == vault USDC) --
    {
      const p1Bal = await vault.read.balances([p1Addr]);
      const p2Bal = await vault.read.balances([p2Addr]);
      const escrow = await vault.read.totalEscrow();
      const vaultUsdc = await usdc.read.balanceOf([vault.address]);
      assert.equal(p1Bal + p2Bal + escrow, vaultUsdc, 'invariant pre deposit failed');
    }

    // -- Phase 4: create first duel (CoinFlip, tier prod) --
    const d1Hash = await createDuel(vault, operator, p1Addr, p2Addr);
    const createReceipt = await publicClient.waitForTransactionReceipt({ hash: d1Hash });

    assert.equal(await vault.read.duelCounter(), 1n);
    assert.equal(await vault.read.inDuel([p1Addr]), true);
    assert.equal(await vault.read.inDuel([p2Addr]), true);

    const d1 = await vault.read.duels([1n]);
    assert.equal(d1[D.amount], TIER_PROD.amount);
    assert.equal(d1[D.status], DuelStatus.ACTIVE);
    assert.notEqual(
      d1[D.vrfRequestHash],
      '0x0000000000000000000000000000000000000000000000000000000000000000',
    );
    assert.equal(await vault.read.totalEscrow(), TIER_PROD.amount * 2n);
    // Escrowed: balance = deposit - amount
    assert.equal(await vault.read.balances([p1Addr]), 99_000_000n);
    assert.equal(await vault.read.balances([p2Addr]), 99_000_000n);

    // DuelCreated event
    const duelCreated = findEvent(
      createReceipt.logs as { data: string; topics: string[] }[],
      'DuelCreated',
      vault.abi,
    );
    assert.ok(duelCreated, 'DuelCreated event not found');
    assert.equal(duelCreated.eventName, 'DuelCreated');
    assert.equal(duelCreated.args.duelId, 1n);
    assert.equal(getAddress(String(duelCreated.args.player1)), getAddress(p1Addr));
    assert.equal(getAddress(String(duelCreated.args.player2)), getAddress(p2Addr));
    assert.equal(duelCreated.args.gameType, 0);
    assert.equal(duelCreated.args.tier, TIER_PROD.id);
    assert.equal(duelCreated.args.amount, TIER_PROD.amount);

    // -- Phase 5: VRF fulfillRandomSeed(seed=0) -> player1 wins --
    await vrfCoordinator.write.fulfillRandomSeed([vault.address, d1[D.vrfRequestHash], 0n]);

    // -- Phase 6: post-resolution --
    const d1After = await vault.read.duels([1n]);
    assert.equal(d1After[D.status], DuelStatus.RESOLVED);
    assert.equal(await vault.read.inDuel([p1Addr]), false);
    assert.equal(await vault.read.inDuel([p2Addr]), false);
    assert.equal(await vault.read.totalEscrow(), 0n);

    // p1 = 99M deposit + 1.9M prize = 100.9M  |  p2 = 99M deposit (no prize)
    assert.equal(await vault.read.balances([p1Addr]), 100_900_000n);
    assert.equal(await vault.read.balances([p2Addr]), 99_000_000n);

    // fees: 20/20/60 split of fee 100_000
    assert.equal(await vault.read.accumulatedFees([feeRON.account.address]), 20_000n);
    assert.equal(await vault.read.accumulatedFees([feeTreasury.account.address]), 20_000n);
    assert.equal(await vault.read.accumulatedFees([feeOps.account.address]), 60_000n);

    // VRF map cleared
    assert.equal(await vault.read.vrfRequestToDuelId([d1[D.vrfRequestHash]]), 0n);

    // -- Phase 7: second duel (same players, same vault, no redeploy) --
    const d2Hash = await createDuel(vault, operator, p1Addr, p2Addr);
    const _d2Receipt = await publicClient.waitForTransactionReceipt({ hash: d2Hash });
    assert.equal(await vault.read.duelCounter(), 2n);
    const d2 = await vault.read.duels([2n]);
    assert.equal(d2[D.status], DuelStatus.ACTIVE);
    assert.equal(await vault.read.inDuel([p1Addr]), true);
    assert.equal(await vault.read.inDuel([p2Addr]), true);
    assert.equal(await vault.read.totalEscrow(), TIER_PROD.amount * 2n);

    // seed=256 -> P2 wins: holder = (256 >> 8) % 2 = 1
    const d2FulfillHash = await vrfCoordinator.write.fulfillRandomSeed([
      vault.address,
      d2[D.vrfRequestHash],
      256n,
    ]);
    const d2FulfillReceipt = await publicClient.waitForTransactionReceipt({
      hash: d2FulfillHash,
    });

    // -- Phase 8: second duel resolved -- player2 wins --
    const d2After = await vault.read.duels([2n]);
    assert.equal(d2After[D.status], DuelStatus.RESOLVED);
    assert.equal(await vault.read.inDuel([p1Addr]), false);
    assert.equal(await vault.read.inDuel([p2Addr]), false);
    assert.equal(await vault.read.totalEscrow(), 0n);

    // p1 = 99.9M deposit (99M remaining after 2nd escrow + 900k leftover from 1.9M prize)
    // p2 = 98M deposit + 1.9M prize = 99.9M
    // Both end up equal after two duels
    assert.equal(await vault.read.balances([p1Addr]), 99_900_000n);
    assert.equal(await vault.read.balances([p2Addr]), 99_900_000n);

    // accumulatedFees: 2 duels * fees
    assert.equal(await vault.read.accumulatedFees([feeOps.account.address]), 120_000n);
    assert.equal(await vault.read.accumulatedFees([feeRON.account.address]), 40_000n);
    assert.equal(await vault.read.accumulatedFees([feeTreasury.account.address]), 40_000n);

    // DuelResolved event from second duel
    const duelResolved = findEvent(d2FulfillReceipt.logs, 'DuelResolved', vault.abi);
    assert.ok(duelResolved, 'DuelResolved event not found');
    assert.equal(duelResolved.eventName, 'DuelResolved');
    assert.equal(getAddress(String(duelResolved.args.winner)), getAddress(p2Addr));
    assert.equal(duelResolved.args.seed, 256n);
    assert.equal(duelResolved.args.prize, 1_900_000n);
    assert.equal(duelResolved.args.fee, 100_000n);

    // -- Phase 9: invariant post second resolution --
    await assertInvariant(
      vault,
      usdc,
      p1Addr,
      p2Addr,
      feeRON.account.address,
      feeTreasury.account.address,
      feeOps.account.address,
    );
  });
});

// ===========================================================================
// E2E.2 -- cancelDuel returns full escrow to both players
// ===========================================================================

describe('E2E -- fallback resolution for instant duels', () => {
  // Single duel fallback: deposit 100 USDC, create instant duel, resolve via fallback -> winner gets pot-fee
  it('E2E.2 -- announceFallback + executeFallback settle instant duel (winner gets pot-fee)', async () => {
    const {
      vault,
      usdc,
      vrfCoordinator: _vrfCoordinator,
      publicClient,
      testClient,
      operator,
      player1,
      player2,
      feeRON,
      feeTreasury,
      feeOps,
    } = await deployStack();
    const p1Addr = player1.account.address;
    const p2Addr = player2.account.address;

    await setupPlayers(vault, usdc, player1, player2);

    // Deposit 100 USDC each
    const depositAmount = parseUnits('100', 6);
    await vault.write.deposit([depositAmount], { account: p1Addr });
    await vault.write.deposit([depositAmount], { account: p2Addr });

    // Create duel (CoinFlip, tier prod)
    await createDuel(vault, operator, p1Addr, p2Addr);

    const d1 = await vault.read.duels([1n]);
    assert.notEqual(
      d1[D.vrfRequestHash],
      '0x0000000000000000000000000000000000000000000000000000000000000000',
    );
    assert.equal(d1[D.status], DuelStatus.ACTIVE);
    assert.equal(await vault.read.inDuel([p1Addr]), true);
    assert.equal(await vault.read.inDuel([p2Addr]), true);
    assert.equal(await vault.read.totalEscrow(), TIER_PROD.amount * 2n);

    // Mine past FALLBACK_MIN_AGE (300 blocks)
    await testClient.mine({ blocks: 301 });

    // Two-step fallback: announce then execute
    const announceHash = await vault.write.announceFallback([1n], { account: operator.account });
    const announceReceipt = await publicClient.waitForTransactionReceipt({ hash: announceHash });
    const revealAt = BigInt(announceReceipt.blockNumber) + 50n;
    await testClient.mine({ blocks: Number(revealAt - BigInt(announceReceipt.blockNumber)) + 2 });
    const resolveHash = await vault.write.executeFallback([1n], { account: operator.account });
    const resolveReceipt = await publicClient.waitForTransactionReceipt({ hash: resolveHash });

    const d1Resolve = await vault.read.duels([1n]);
    assert.equal(d1Resolve[D.status], DuelStatus.RESOLVED);
    assert.equal(await vault.read.inDuel([p1Addr]), false);
    assert.equal(await vault.read.inDuel([p2Addr]), false);

    // Escrow emptied
    assert.equal(await vault.read.totalEscrow(), 0n);

    // After fallback: one player got pot-fee, other got nothing extra.
    // Total balances = 2 * depositAmount - fee (total conserved minus fee).
    const pot = TIER_PROD.amount * 2n;
    const expectedFee = (pot * BigInt(TIER_PROD.feeBps)) / 10_000n;
    const p1Bal = await vault.read.balances([p1Addr]);
    const p2Bal = await vault.read.balances([p2Addr]);
    const expectedTotalBalances = 2n * depositAmount - expectedFee;
    assert.equal(p1Bal + p2Bal, expectedTotalBalances);
    // Exactly one player got the prize (the other stayed at depositAmount - tier.amount).
    const tierAmount = TIER_PROD.amount;
    const expectedPrize = pot - expectedFee;
    const expectedWinnerBal = depositAmount - tierAmount + expectedPrize;
    assert.ok(
      p1Bal === expectedWinnerBal || p2Bal === expectedWinnerBal,
      'winner got the full prize (pot - fee)',
    );

    // The invariant holds.
    await assertInvariant(
      vault,
      usdc,
      p1Addr,
      p2Addr,
      feeRON.account.address,
      feeTreasury.account.address,
      feeOps.account.address,
    );

    // DuelResolved event
    const resolvedEvent = findEvent(
      resolveReceipt.logs as { data: string; topics: string[] }[],
      'DuelResolved',
      vault.abi,
    );
    assert.ok(resolvedEvent, 'DuelResolved event not found');
    assert.equal(resolvedEvent.eventName, 'DuelResolved');

    // DuelResolvedByFallback event
    const fallbackEvent = findEvent(
      resolveReceipt.logs as { data: string; topics: string[] }[],
      'DuelResolvedByFallback',
      vault.abi,
    );
    assert.ok(fallbackEvent, 'DuelResolvedByFallback event not found');
    assert.equal(fallbackEvent.eventName, 'DuelResolvedByFallback');
  });
});
