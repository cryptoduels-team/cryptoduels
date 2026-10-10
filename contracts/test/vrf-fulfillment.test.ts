import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { WalletClient } from '@nomicfoundation/hardhat-viem/types';
import { network } from 'hardhat';
import {
  decodeEventLog,
  encodeEventTopics,
  encodeFunctionData,
  getAddress,
  parseUnits,
} from 'viem';
import { Artifact_CryptoDuelsVault } from '../generated/artifacts/CryptoDuelsVault.js';

import { Artifact_MockERC20 } from '../generated/artifacts/MockERC20.js';
import { Artifact_TestnetVRFCoordinator } from '../generated/artifacts/TestnetVRFCoordinator.js';
import { DUEL_FIELD as D, DuelStatus, TIER_1 } from './helpers/constants.js';
import {
  type BoundContract,
  bindContract,
  withActiveDuelFixture,
  withDepositsFixture,
} from './helpers/fixtures.js';

// `D` se mantiene como alias local para no romper los 30+ usos `D.player1`,
// `D.status`, etc. en este archivo. Apunta al `DUEL_FIELD` exportado en helpers
// — fuente única de verdad para todos los tests.

// ABI fragment for initialize (needed for TestnetVRFCoordinator fixture)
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

/**
 * Fixture that deploys TestnetVRFCoordinator instead of MockVRFCoordinator.
 * This tests the deferred fulfillment flow used on Saigon testnet.
 */
async function deployWithTestnetVRFFixture() {
  const { viem } = await network.create();
  const publicClient = await viem.getPublicClient();
  const testClient = await viem.getTestClient();

  const [owner, operator, player1, player2, feeRON, feeTreasury, feeOps, outsider] =
    await viem.getWalletClients();

  const usdcDeployed = await viem.deployContract('MockERC20', ['USDC', 'USDC', 6]);
  const usdc = bindContract({
    abi: Artifact_MockERC20.abi,
    address: usdcDeployed.address,
    client: { public: publicClient, wallet: owner },
  }) as unknown as BoundContract;

  // Deploy TestnetVRFCoordinator (owner = deployer = owner wallet by default)
  const testnetVRFDeployed = await viem.deployContract('TestnetVRFCoordinator');
  const testnetVRF = bindContract({
    abi: Artifact_TestnetVRFCoordinator.abi,
    address: testnetVRFDeployed.address,
    client: { public: publicClient, wallet: owner },
  }) as unknown as BoundContract;

  const resolver = await viem.deployContract('GameResolver');

  const vaultImpl = await viem.deployContract('CryptoDuelsVault', [testnetVRFDeployed.address]);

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

  // Mint & approve
  const MINT_AMOUNT = parseUnits('1000', 6);
  await usdc.write.mint([player1.account.address, MINT_AMOUNT]);
  await usdc.write.mint([player2.account.address, MINT_AMOUNT]);
  const MAX_APPROVE = parseUnits('1000000', 6);
  await usdc.write.approve([vault.address, MAX_APPROVE], { account: player1.account });
  await usdc.write.approve([vault.address, MAX_APPROVE], { account: player2.account });

  // Configure tier 1
  await vault.write.setTier([1, parseUnits('5', 6), 400, true], {
    account: owner.account,
  });

  // Deposit for both players
  const depositAmount = parseUnits('100', 6);
  await vault.write.deposit([depositAmount], { account: player1.account });
  await vault.write.deposit([depositAmount], { account: player2.account });

  return {
    vault,
    usdc,
    testnetVRF,
    resolver,
    publicClient,
    testClient,
    viem,
    owner,
    operator,
    player1,
    player2,
    feeRON,
    feeTreasury,
    feeOps,
    outsider,
    depositAmount,
  };
}

/** Helper: create a duel and return the duel struct + duelId */
async function createAndGetDuel(
  vault: any,
  operator: WalletClient,
  p1Addr: `0x${string}`,
  p2Addr: `0x${string}`,
  gameType = 0,
  tierId = 1,
) {
  await vault.write.createDuel([p1Addr, p2Addr, gameType, tierId], {
    account: operator.account,
    value: parseUnits('0.02', 18),
  });
  const counter = await vault.read.duelCounter();
  const duel = await vault.read.duels([counter]);
  return { duelId: counter, duel };
}

// ═══════════════════════════════════════════════════════════════════════════
// VRF Fulfillment Tests
// ═══════════════════════════════════════════════════════════════════════════

describe('VRF Fulfillment', () => {
  // ─── V.1–V.7: VRF Basic Flow ────────────────────────────────────────

  describe('VRF basic flow', () => {
    it('V.1 — createDuel emits DuelCreated with correct args', async () => {
      const { vault, operator, player1, player2, publicClient } = await withDepositsFixture();

      const hash = await vault.write.createDuel(
        [player1.account.address, player2.account.address, 0, 1],
        { account: operator.account, value: parseUnits('0.02', 18) },
      );
      const receipt = await publicClient.waitForTransactionReceipt({ hash });

      const event = receipt.logs
        .map((log) => {
          try {
            return decodeEventLog({ abi: vault.abi, data: log.data, topics: log.topics });
          } catch {
            return null;
          }
        })
        .find((e) => e?.eventName === 'DuelCreated');

      assert.ok(event, 'DuelCreated event not found');
      assert.equal(event.eventName, 'DuelCreated');
      // Narrow the discriminated union by event name. After this guard, viem's
      // typed ABI gives us the concrete args shape for DuelCreated.
      if (event.eventName !== 'DuelCreated') throw new Error('unreachable');
      const { args } = event;
      assert.equal(getAddress(args.player1), getAddress(player1.account.address));
      assert.equal(getAddress(args.player2), getAddress(player2.account.address));
      assert.equal(args.gameType, 0);
      assert.equal(args.tier, 1);
      assert.equal(args.amount, TIER_1.amount);
    });

    it('V.2 — createDuel stores vrfRequestHash in duel struct', async () => {
      const { vault, operator, player1, player2 } = await withDepositsFixture();

      await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      });

      const duel = await vault.read.duels([1n]);
      const reqHash = duel[D.vrfRequestHash];
      // reqHash should be non-zero for a chance game
      assert.notEqual(
        reqHash,
        '0x0000000000000000000000000000000000000000000000000000000000000000',
      );
    });

    it('V.3 — createDuel maps vrfRequestHash → duelId in vrfRequestToDuelId', async () => {
      const { vault, operator, player1, player2 } = await withDepositsFixture();

      await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      });

      const duel = await vault.read.duels([1n]);
      const reqHash = duel[D.vrfRequestHash];
      const mappedDuelId = await vault.read.vrfRequestToDuelId([reqHash]);
      assert.equal(mappedDuelId, 1n);
    });

    it('V.4 — VRF callback resolves duel: status ACTIVE → RESOLVED', async () => {
      const { vault, vrfCoordinator } = await withActiveDuelFixture();

      const duel = await vault.read.duels([1n]);
      assert.equal(duel[D.status], DuelStatus.ACTIVE);

      await vrfCoordinator.write.fulfillRandomSeed([vault.address, duel[D.vrfRequestHash], 0n]);

      const duelAfter = await vault.read.duels([1n]);
      assert.equal(duelAfter[D.status], DuelStatus.RESOLVED);
    });

    it('V.5 — VRF callback sets inDuel[player1]=false and inDuel[player2]=false', async () => {
      const { vault, vrfCoordinator, player1, player2 } = await withActiveDuelFixture();

      // Before resolution, both are inDuel
      assert.equal(await vault.read.inDuel([player1.account.address]), true);
      assert.equal(await vault.read.inDuel([player2.account.address]), true);

      const duel = await vault.read.duels([1n]);
      await vrfCoordinator.write.fulfillRandomSeed([vault.address, duel[D.vrfRequestHash], 0n]);

      assert.equal(await vault.read.inDuel([player1.account.address]), false);
      assert.equal(await vault.read.inDuel([player2.account.address]), false);
    });

    it('V.6 — VRF callback distributes prize to winner, deducts from escrow', async () => {
      const { vault, vrfCoordinator, player1 } = await withActiveDuelFixture();

      const p1Before = await vault.read.balances([player1.account.address]);
      const escrowBefore = await vault.read.totalEscrow();
      assert.equal(escrowBefore, TIER_1.amount * 2n);

      const duel = await vault.read.duels([1n]);
      // seed=0 → even → player1 wins (CoinFlip)
      await vrfCoordinator.write.fulfillRandomSeed([vault.address, duel[D.vrfRequestHash], 0n]);

      const p1After = await vault.read.balances([player1.account.address]);
      const escrowAfter = await vault.read.totalEscrow();

      // Prize = pot - fee = 10 USDC - 0.40 USDC = 9.60 USDC
      const expectedPrize = parseUnits('9.6', 6);
      assert.equal(p1After - p1Before, expectedPrize);
      assert.equal(escrowAfter, 0n);
    });

    it('V.7 — VRF callback emits DuelResolved with winner, seed, prize, fee', async () => {
      const { vault, vrfCoordinator, player1, publicClient } = await withActiveDuelFixture();

      const duel = await vault.read.duels([1n]);
      const hash = await vrfCoordinator.write.fulfillRandomSeed([
        vault.address,
        duel[D.vrfRequestHash],
        0n,
      ]);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });

      const event = receipt.logs
        .map((log) => {
          try {
            return decodeEventLog({ abi: vault.abi, data: log.data, topics: log.topics });
          } catch {
            return null;
          }
        })
        .find((e) => e?.eventName === 'DuelResolved');

      assert.ok(event, 'DuelResolved event not found');
      assert.equal(event.eventName, 'DuelResolved');
      if (event.eventName !== 'DuelResolved') throw new Error('unreachable');
      const { args } = event;
      assert.equal(getAddress(args.winner), getAddress(player1.account.address));
      assert.equal(args.seed, 0n);
      assert.equal(args.gameType, 0);
      // pot=10 USDC, fee=0.40, prize=9.60
      assert.equal(args.prize, parseUnits('9.6', 6));
      assert.equal(args.fee, parseUnits('0.4', 6));
    });
  });

  // ─── V.8–V.10: Consecutive Duels ───────────────────────────────────

  describe('consecutive duels (production bug regression)', () => {
    it('V.8 — two duels created and resolved sequentially — both resolve correctly', async () => {
      const { vault, vrfCoordinator, operator, player1, player2 } = await withDepositsFixture();

      // Duel 1
      const { duel: d1 } = await createAndGetDuel(
        vault,
        operator,
        player1.account.address,
        player2.account.address,
      );
      await vrfCoordinator.write.fulfillRandomSeed([vault.address, d1[D.vrfRequestHash], 0n]);
      const d1After = await vault.read.duels([1n]);
      assert.equal(d1After[D.status], DuelStatus.RESOLVED);

      // Duel 2 — same players
      const { duel: d2 } = await createAndGetDuel(
        vault,
        operator,
        player1.account.address,
        player2.account.address,
      );
      await vrfCoordinator.write.fulfillRandomSeed([vault.address, d2[D.vrfRequestHash], 1n]);
      const d2After = await vault.read.duels([2n]);
      assert.equal(d2After[D.status], DuelStatus.RESOLVED);
    });

    it('V.9 — three duels in rapid succession — all three resolve', async () => {
      const { vault, vrfCoordinator, operator, player1, player2 } = await withDepositsFixture();

      for (let i = 0; i < 3; i++) {
        const { duel } = await createAndGetDuel(
          vault,
          operator,
          player1.account.address,
          player2.account.address,
        );
        await vrfCoordinator.write.fulfillRandomSeed([
          vault.address,
          duel[D.vrfRequestHash],
          BigInt(i),
        ]);
      }

      for (let i = 1; i <= 3; i++) {
        const duel = await vault.read.duels([BigInt(i)]);
        assert.equal(duel[D.status], DuelStatus.RESOLVED, `Duel ${i} should be RESOLVED`);
      }
    });

    it('V.10 — after duel resolves, same players can create a new duel immediately', async () => {
      const { vault, vrfCoordinator, operator, player1, player2 } = await withDepositsFixture();

      // Create and resolve first duel
      const { duel: d1 } = await createAndGetDuel(
        vault,
        operator,
        player1.account.address,
        player2.account.address,
      );
      await vrfCoordinator.write.fulfillRandomSeed([vault.address, d1[D.vrfRequestHash], 0n]);

      // Verify players are no longer inDuel
      assert.equal(await vault.read.inDuel([player1.account.address]), false);
      assert.equal(await vault.read.inDuel([player2.account.address]), false);

      // Create a second duel — should NOT revert
      const { duel: d2, duelId } = await createAndGetDuel(
        vault,
        operator,
        player1.account.address,
        player2.account.address,
      );
      assert.equal(duelId, 2n);
      assert.equal(d2[D.status], DuelStatus.ACTIVE);
    });
  });

  // ─── V.11–V.16: TestnetVRFCoordinator Deferred Flow ────────────────

  describe('TestnetVRFCoordinator deferred flow', () => {
    it('V.11 — requestRandomSeed queues a pending request (pendingCount increases)', async () => {
      const { vault, testnetVRF, operator, player1, player2 } = await deployWithTestnetVRFFixture();

      assert.equal(await testnetVRF.read.pendingCount(), 0n);

      await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      });

      assert.equal(await testnetVRF.read.pendingCount(), 1n);
    });

    it('V.12 — fulfillPending drains all pending requests (pendingCount goes to 0)', async () => {
      const { vault, testnetVRF, operator, player1, player2, owner } =
        await deployWithTestnetVRFFixture();

      await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      });
      assert.equal(await testnetVRF.read.pendingCount(), 1n);

      await testnetVRF.write.fulfillPending({ account: owner.account });

      assert.equal(await testnetVRF.read.pendingCount(), 0n);
    });

    it('V.13 — fulfillPending calls rawFulfillRandomSeed on the vault → duel resolved', async () => {
      const { vault, testnetVRF, operator, player1, player2, owner } =
        await deployWithTestnetVRFFixture();

      await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      });

      const duelBefore = await vault.read.duels([1n]);
      assert.equal(duelBefore[D.status], DuelStatus.ACTIVE);

      await testnetVRF.write.fulfillPending({ account: owner.account });

      const duelAfter = await vault.read.duels([1n]);
      assert.equal(duelAfter[D.status], DuelStatus.RESOLVED);

      // Players should be freed
      assert.equal(await vault.read.inDuel([player1.account.address]), false);
      assert.equal(await vault.read.inDuel([player2.account.address]), false);
    });

    it('V.14 — fulfillPending with no pending requests → succeeds (no-op, zero events)', async () => {
      const { testnetVRF, owner, publicClient } = await deployWithTestnetVRFFixture();

      // Should not revert and emit nothing
      const hash = await testnetVRF.write.fulfillPending({ account: owner.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.logs.length, 0);
      assert.equal(await testnetVRF.read.pendingCount(), 0n);
    });

    it('V.15 — two createDuels → two pending → one fulfillPending drains both', async () => {
      const { vault, testnetVRF, usdc, operator, player1, player2, owner } =
        await deployWithTestnetVRFFixture();

      // Need a third and fourth player for the second duel (p1/p2 will be inDuel)
      const wallets = await (await network.create()).viem.getWalletClients();
      const player3 = wallets[7]; // outsider slot

      // Fund player3
      await usdc.write.mint([player3.account.address, parseUnits('1000', 6)]);
      await usdc.write.approve([vault.address, parseUnits('1000000', 6)], {
        account: player3.account,
      });
      await vault.write.deposit([parseUnits('100', 6)], { account: player3.account });

      // Duel 1: p1 vs p2
      await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      });

      // Duel 2: p1 can't play (inDuel), use p2 can't either. Use p3 vs ... we need another.
      // Actually p1 and p2 are inDuel. We need 2 new players.
      // Let's use the fee wallets as extra players for this test.
      const extra1 = wallets[4]; // feeRON
      const extra2 = wallets[5]; // feeTreasury
      await usdc.write.mint([extra1.account.address, parseUnits('1000', 6)]);
      await usdc.write.mint([extra2.account.address, parseUnits('1000', 6)]);
      await usdc.write.approve([vault.address, parseUnits('1000000', 6)], {
        account: extra1.account,
      });
      await usdc.write.approve([vault.address, parseUnits('1000000', 6)], {
        account: extra2.account,
      });
      await vault.write.deposit([parseUnits('100', 6)], { account: extra1.account });
      await vault.write.deposit([parseUnits('100', 6)], { account: extra2.account });

      // Duel 2: extra1 vs extra2
      await vault.write.createDuel([extra1.account.address, extra2.account.address, 0, 1], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      });

      assert.equal(await testnetVRF.read.pendingCount(), 2n);

      // Single fulfillPending drains both
      await testnetVRF.write.fulfillPending({ account: owner.account });

      assert.equal(await testnetVRF.read.pendingCount(), 0n);

      const d1 = await vault.read.duels([1n]);
      const d2 = await vault.read.duels([2n]);
      assert.equal(d1[D.status], DuelStatus.RESOLVED);
      assert.equal(d2[D.status], DuelStatus.RESOLVED);
    });

    it('V.16 — fulfillPending from non-owner reverts with OnlyOwner', async () => {
      const { vault, testnetVRF, operator, player1, player2, outsider } =
        await deployWithTestnetVRFFixture();

      await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      });

      await assert.rejects(
        testnetVRF.write.fulfillPending({ account: outsider.account }),
        (err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          assert.ok(message.includes('OnlyOwner'), `Expected OnlyOwner, got: ${message}`);
          return true;
        },
      );
    });
  });

  // ─── TP.1–TP.4: Poisoned Queue Regression (live Saigon failure mode) ──

  // A single failing consumer callback must never block fulfillment of the
  // healthy requests in the queue. Live failure mode (2026-10-10): the vault's
  // immutable coordinator pointed to a different coordinator than the one
  // holding the pending requests → `OnlyCoordinatorCanFulfill` →
  // `CallbackFailed` reverted the WHOLE batch → every instant duel hung until
  // the reaper refunded it.
  describe('poisoned queue regression', () => {
    it('TP.1 — one poisoned request must NOT block a live duel in fulfillPending', async () => {
      const { vault, testnetVRF, operator, player1, player2, owner, publicClient, viem } =
        await deployWithTestnetVRFFixture();

      // Live request (index 0): real duel through the vault.
      await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      });

      // Poisoned request (index 1): consumer whose callback always reverts.
      const reverting = await viem.deployContract('MockRevertingConsumer');
      await testnetVRF.write.requestRandomSeed([0n, 0n, reverting.address, owner.account.address], {
        account: owner.account,
      });
      assert.equal(await testnetVRF.read.pendingCount(), 2n);

      // Must NOT revert: live request fulfills, poisoned request is dropped.
      const hash = await testnetVRF.write.fulfillPending({ account: owner.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');

      assert.equal((await vault.read.duels([1n]))[D.status], DuelStatus.RESOLVED);
      assert.equal(await testnetVRF.read.pendingCount(), 0n);

      // RandomnessFailed emitted for the dropped poisoned request.
      const failed = receipt.logs
        .map((log) => {
          try {
            return decodeEventLog({
              abi: Artifact_TestnetVRFCoordinator.abi,
              data: log.data,
              topics: log.topics,
            });
          } catch {
            return null;
          }
        })
        .find((e) => e?.eventName === 'RandomnessFailed');
      assert.ok(failed, 'RandomnessFailed event not found');
    });

    it('TP.2 — fulfillRequest(index) fulfills a single live request', async () => {
      const { vault, testnetVRF, operator, player1, player2, owner } =
        await deployWithTestnetVRFFixture();

      await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      });

      await testnetVRF.write.fulfillRequest([0n], { account: owner.account });

      assert.equal((await vault.read.duels([1n]))[D.status], DuelStatus.RESOLVED);
      assert.equal(await testnetVRF.read.pendingCount(), 0n);
    });

    it('TP.3 — fulfillRequest on a poisoned request drops it without reverting', async () => {
      const { testnetVRF, owner, publicClient, viem } = await deployWithTestnetVRFFixture();

      const reverting = await viem.deployContract('MockRevertingConsumer');
      await testnetVRF.write.requestRandomSeed([0n, 0n, reverting.address, owner.account.address], {
        account: owner.account,
      });

      const hash = await testnetVRF.write.fulfillRequest([0n], { account: owner.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      assert.equal(await testnetVRF.read.pendingCount(), 0n);
    });

    it('TP.8 — fulfillRequest swap-and-pop: remaining indices shift (documented instability)', async () => {
      const { testnetVRF, owner, viem } = await deployWithTestnetVRFFixture();

      // Queue two requests with distinct reqHashes.
      const reverting = await viem.deployContract('MockRevertingConsumer');
      await testnetVRF.write.requestRandomSeed([0n, 0n, reverting.address, owner.account.address], {
        account: owner.account,
      });
      await testnetVRF.write.requestRandomSeed([0n, 0n, reverting.address, owner.account.address], {
        account: owner.account,
      });
      const first = await testnetVRF.read.pendingRequests([0n]);
      const second = await testnetVRF.read.pendingRequests([1n]);

      // Fulfill the first position → the LAST entry swaps into index 0.
      await testnetVRF.write.fulfillRequest([0n], { account: owner.account });

      const after = await testnetVRF.read.pendingRequests([0n]);
      assert.equal(after[3], second[3]); // reqHash of the original LAST entry
      assert.notEqual(after[3], first[3]);
      assert.equal(await testnetVRF.read.pendingCount(), 1n);
    });

    it('TP.6 — fulfillRequest(index >= length) reverts with IndexOutOfBounds', async () => {
      const { testnetVRF, owner, viem } = await deployWithTestnetVRFFixture();

      const reverting = await viem.deployContract('MockRevertingConsumer');
      await testnetVRF.write.requestRandomSeed([0n, 0n, reverting.address, owner.account.address], {
        account: owner.account,
      });

      await assert.rejects(
        testnetVRF.write.fulfillRequest([1n], { account: owner.account }),
        (err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          assert.ok(
            message.includes('IndexOutOfBounds'),
            `Expected IndexOutOfBounds, got: ${message}`,
          );
          return true;
        },
      );
    });

    it('TP.7 — exactly MAX_BATCH pending: a single fulfillPending drains all', async () => {
      const { testnetVRF, owner, viem } = await deployWithTestnetVRFFixture();

      const reverting = await viem.deployContract('MockRevertingConsumer');
      for (let i = 0; i < 50; i++) {
        await testnetVRF.write.requestRandomSeed(
          [0n, 0n, reverting.address, owner.account.address],
          { account: owner.account },
        );
      }
      assert.equal(await testnetVRF.read.pendingCount(), 50n);

      await testnetVRF.write.fulfillPending({ account: owner.account });
      assert.equal(await testnetVRF.read.pendingCount(), 0n);
    });

    it('TP.5 — stuck refund: RefundStuck emitted, batch continues, sweep recovers the dust', async () => {
      const { vault, testnetVRF, operator, player1, player2, owner, outsider, publicClient, viem } =
        await deployWithTestnetVRFFixture();

      // Live duel (healthy request) + a request whose refundAddr rejects value.
      await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      });
      const rejecting = await viem.deployContract('RejectingRefundAddr');
      const FEE = parseUnits('0.01', 18);
      await testnetVRF.write.requestRandomSeed([0n, 0n, rejecting.address, rejecting.address], {
        account: owner.account,
        value: FEE,
      });
      assert.equal(await testnetVRF.read.pendingCount(), 2n);

      // Batch must NOT revert: stuck refund dropped with event, duel resolves.
      const hash = await testnetVRF.write.fulfillPending({ account: owner.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      assert.equal((await vault.read.duels([1n]))[D.status], DuelStatus.RESOLVED);
      assert.equal(await testnetVRF.read.pendingCount(), 0n);

      // RefundStuck carries reqHash + refundAddr + fee.
      const stuck = receipt.logs
        .map((log) => {
          try {
            return decodeEventLog({
              abi: Artifact_TestnetVRFCoordinator.abi,
              data: log.data,
              topics: log.topics,
            });
          } catch {
            return null;
          }
        })
        .find((e) => e?.eventName === 'RefundStuck');
      assert.ok(stuck, 'RefundStuck event not found');
      if (stuck.eventName !== 'RefundStuck') throw new Error('unreachable');
      assert.equal(getAddress(stuck.args.refundAddr), getAddress(rejecting.address));
      assert.equal(stuck.args.fee, FEE);

      // Owner sweeps exactly the stuck amount; non-owner cannot.
      await assert.rejects(
        testnetVRF.write.sweepStuckRefunds([owner.account.address], {
          account: outsider.account,
        }),
        (err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          assert.ok(message.includes('OnlyOwner'));
          return true;
        },
      );
      const sweepHash = await testnetVRF.write.sweepStuckRefunds([owner.account.address], {
        account: owner.account,
      });
      const sweepReceipt = await publicClient.waitForTransactionReceipt({ hash: sweepHash });
      assert.equal(await testnetVRF.read.totalStuckRefunds(), 0n);
      assert.equal(await publicClient.getBalance({ address: testnetVRF.address }), 0n);
      const swept = sweepReceipt.logs
        .map((log) => {
          try {
            return decodeEventLog({
              abi: Artifact_TestnetVRFCoordinator.abi,
              data: log.data,
              topics: log.topics,
            });
          } catch {
            return null;
          }
        })
        .find((e) => e?.eventName === 'StuckRefundsSwept');
      assert.ok(swept, 'StuckRefundsSwept event not found');
      if (swept.eventName !== 'StuckRefundsSwept') throw new Error('unreachable');
      assert.equal(swept.args.amount, FEE);
    });

    it('TP.4 — batch cap bounds gas: fulfillPending processes MAX_BATCH per call, caller repeats', async () => {
      const { vault, testnetVRF, operator, player1, player2, owner, viem, publicClient } =
        await deployWithTestnetVRFFixture();

      // Fill the queue beyond the cap with cheap poisoned requests.
      const reverting = await viem.deployContract('MockRevertingConsumer');
      for (let i = 0; i < 51; i++) {
        await testnetVRF.write.requestRandomSeed(
          [0n, 0n, reverting.address, owner.account.address],
          { account: owner.account },
        );
      }
      // Live request lands LAST, beyond the cap.
      await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      });
      assert.equal(await testnetVRF.read.pendingCount(), 52n);

      // First call: bounded, no revert, drops exactly MAX_BATCH poisoned.
      const capHash = await testnetVRF.write.fulfillPending({ account: owner.account });
      const capReceipt = await publicClient.waitForTransactionReceipt({ hash: capHash });
      const failedEvents = capReceipt.logs.filter(
        (log) =>
          log.topics[0] ===
          encodeEventTopics({
            abi: Artifact_TestnetVRFCoordinator.abi,
            eventName: 'RandomnessFailed',
          })[0],
      );
      // Newest-first: the batch fulfills the LIVE duel (last queued) + 49 poisons.
      assert.equal(failedEvents.length, 49, 'expected 49 RandomnessFailed events');
      assert.equal((await vault.read.duels([1n]))[D.status], DuelStatus.RESOLVED);
      assert.equal(await testnetVRF.read.pendingCount(), 2n); // 52 - 50 (the 2 oldest poisons)

      // Caller repeats until drained: the last poisoned request is dropped.
      await testnetVRF.write.fulfillPending({ account: owner.account });
      assert.equal(await testnetVRF.read.pendingCount(), 0n);
    });

    it('TP.9 — gas-burning consumer: dropped without reverting the batch, live duel resolves', async () => {
      const { vault, testnetVRF, operator, player1, player2, owner, publicClient, viem } =
        await deployWithTestnetVRFFixture();

      // Queue a gas-burning request (it lands first in the queue).
      const burning = await viem.deployContract('GasBurningConsumer');
      await testnetVRF.write.requestRandomSeed(
        [500_000n, 0n, burning.address, owner.account.address],
        { account: owner.account },
      );

      // Queue a live duel (lands last → served first, newest-first drain).
      await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      });
      assert.equal(await testnetVRF.read.pendingCount(), 2n);

      // fulfillPending must NOT revert: the burning request is dropped,
      // the live duel resolves, and the drain tx succeeds.
      const hash = await testnetVRF.write.fulfillPending({ account: owner.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(
        receipt.status,
        'success',
        'fulfillPending must not revert with a burning consumer',
      );

      // The live duel resolved.
      assert.equal((await vault.read.duels([1n]))[D.status], DuelStatus.RESOLVED);
      // Queue is fully drained.
      assert.equal(await testnetVRF.read.pendingCount(), 0n);
      // RandomnessFailed emitted for the burning consumer.
      const failed = receipt.logs
        .map((log) => {
          try {
            return decodeEventLog({
              abi: Artifact_TestnetVRFCoordinator.abi,
              data: log.data,
              topics: log.topics,
            });
          } catch {
            return null;
          }
        })
        .find((e) => e?.eventName === 'RandomnessFailed');
      assert.ok(failed, 'RandomnessFailed event not found for burning consumer');
      if (failed.eventName !== 'RandomnessFailed') throw new Error('unreachable');
      assert.equal(getAddress(failed.args.consumer), getAddress(burning.address));
    });
  });

  // ─── V.17–V.19: VRF Edge Cases ─────────────────────────────────────

  describe('VRF edge cases', () => {
    it('V.17 — late VRF callback on already-cancelled duel → no-op', async () => {
      const { vault, vrfCoordinator, player1, player2, testClient } = await withActiveDuelFixture();

      const duel = await vault.read.duels([1n]);
      const reqHash = duel[D.vrfRequestHash];

      // Cancel via the operator emergency valve (instant duels are no longer
      // player-cancellable — they always settle via VRF or fallback).
      const { operator } = await withActiveDuelFixture();
      await testClient.mine({ blocks: 301 });
      await vault.write.emergencyCancel([1n], { account: operator.account });
      assert.equal((await vault.read.duels([1n]))[D.status], DuelStatus.CANCELLED);

      // Late VRF callback — should NOT revert, should be silent no-op
      await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 42n]);

      // Status remains CANCELLED
      const duelAfter = await vault.read.duels([1n]);
      assert.equal(duelAfter[D.status], DuelStatus.CANCELLED);

      // Balances unchanged (both got their 5 USDC back from cancel)
      assert.equal(await vault.read.balances([player1.account.address]), parseUnits('100', 6));
      assert.equal(await vault.read.balances([player2.account.address]), parseUnits('100', 6));
    });

    it('V.18 — late VRF callback on already-resolved duel → no-op', async () => {
      const { vault, vrfCoordinator, player1, player2 } = await withActiveDuelFixture();

      const duel = await vault.read.duels([1n]);
      const reqHash = duel[D.vrfRequestHash];

      // Resolve normally
      await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 0n]);
      assert.equal((await vault.read.duels([1n]))[D.status], DuelStatus.RESOLVED);

      const p1BalAfterResolve = await vault.read.balances([player1.account.address]);
      const p2BalAfterResolve = await vault.read.balances([player2.account.address]);

      // Second VRF callback (late/duplicate) — should be no-op
      await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 99n]);

      // Balances unchanged
      assert.equal(await vault.read.balances([player1.account.address]), p1BalAfterResolve);
      assert.equal(await vault.read.balances([player2.account.address]), p2BalAfterResolve);

      // Status still RESOLVED
      assert.equal((await vault.read.duels([1n]))[D.status], DuelStatus.RESOLVED);
    });

    it('V.19 — cancelDuel after VRF request but before fulfillment → duel cancelled, VRF callback is no-op', async () => {
      const { vault, vrfCoordinator, player1, player2, testClient } = await withActiveDuelFixture();

      const duel = await vault.read.duels([1n]);
      const reqHash = duel[D.vrfRequestHash];

      // Duel is ACTIVE with a pending VRF request
      assert.equal(duel[D.status], DuelStatus.ACTIVE);

      // Cancel via the operator emergency valve.
      const { operator } = await withActiveDuelFixture();
      await testClient.mine({ blocks: 301 });
      await vault.write.emergencyCancel([1n], { account: operator.account });
      assert.equal((await vault.read.duels([1n]))[D.status], DuelStatus.CANCELLED);

      // VRF arrives late — should not change anything
      await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 0n]);

      assert.equal((await vault.read.duels([1n]))[D.status], DuelStatus.CANCELLED);
      assert.equal(await vault.read.inDuel([player1.account.address]), false);
      assert.equal(await vault.read.inDuel([player2.account.address]), false);
    });
  });

  // ─── V.20–V.23: Fee Distribution ───────────────────────────────────

  describe('fee distribution', () => {
    it('V.20 — fee = (2 * amount * feeBps) / 10000 — verify exact math', async () => {
      const { vault, vrfCoordinator, feeRON, feeTreasury, feeOps } = await withActiveDuelFixture();

      const duel = await vault.read.duels([1n]);
      await vrfCoordinator.write.fulfillRandomSeed([vault.address, duel[D.vrfRequestHash], 0n]);

      // Tier 1: amount=5 USDC, feeBps=400
      // pot = 2 * 5_000_000 = 10_000_000
      // fee = (10_000_000 * 400) / 10_000 = 400_000
      const totalFees =
        (await vault.read.accumulatedFees([feeRON.account.address])) +
        (await vault.read.accumulatedFees([feeTreasury.account.address])) +
        (await vault.read.accumulatedFees([feeOps.account.address]));

      const expectedFee = (TIER_1.amount * 2n * BigInt(TIER_1.feeBps)) / 10_000n;
      assert.equal(totalFees, expectedFee);
      assert.equal(totalFees, 400_000n); // 0.40 USDC
    });

    it('V.21 — winner receives (2 * amount - fee)', async () => {
      const { vault, vrfCoordinator, player1 } = await withActiveDuelFixture();

      const balBefore = await vault.read.balances([player1.account.address]);
      const duel = await vault.read.duels([1n]);

      // seed=0 → player1 wins
      await vrfCoordinator.write.fulfillRandomSeed([vault.address, duel[D.vrfRequestHash], 0n]);

      const balAfter = await vault.read.balances([player1.account.address]);
      const prize = balAfter - balBefore;

      const pot = TIER_1.amount * 2n;
      const fee = (pot * BigInt(TIER_1.feeBps)) / 10_000n;
      const expectedPrize = pot - fee;

      assert.equal(prize, expectedPrize);
      assert.equal(prize, parseUnits('9.6', 6));
    });

    it('V.22 — accumulatedFees increases by fee amount', async () => {
      const { vault, vrfCoordinator, feeRON, feeTreasury, feeOps } = await withActiveDuelFixture();

      // Before: all zero
      assert.equal(await vault.read.accumulatedFees([feeRON.account.address]), 0n);
      assert.equal(await vault.read.accumulatedFees([feeTreasury.account.address]), 0n);
      assert.equal(await vault.read.accumulatedFees([feeOps.account.address]), 0n);

      const duel = await vault.read.duels([1n]);
      await vrfCoordinator.write.fulfillRandomSeed([vault.address, duel[D.vrfRequestHash], 0n]);

      // 20/20/60 split: fee=400000, RON=80000, Treasury=80000, Ops=240000
      assert.equal(await vault.read.accumulatedFees([feeRON.account.address]), 80_000n);
      assert.equal(await vault.read.accumulatedFees([feeTreasury.account.address]), 80_000n);
      assert.equal(await vault.read.accumulatedFees([feeOps.account.address]), 240_000n);
    });

    it('V.23 — totalEscrow decreases by (2 * amount) after resolution', async () => {
      const { vault, vrfCoordinator } = await withActiveDuelFixture();

      const escrowBefore = await vault.read.totalEscrow();
      assert.equal(escrowBefore, TIER_1.amount * 2n);

      const duel = await vault.read.duels([1n]);
      await vrfCoordinator.write.fulfillRandomSeed([vault.address, duel[D.vrfRequestHash], 0n]);

      const escrowAfter = await vault.read.totalEscrow();
      assert.equal(escrowAfter, 0n);
      assert.equal(escrowBefore - escrowAfter, TIER_1.amount * 2n);
    });
  });

  // ─── V.24: Balance Invariant ────────────────────────────────────────

  describe('balance invariant', () => {
    it('V.24 — sum(balances) + totalEscrow + accumulatedFees == USDC.balanceOf(vault)', async () => {
      const { vault, usdc, vrfCoordinator, player1, player2, feeRON, feeTreasury, feeOps } =
        await withActiveDuelFixture();

      // Check invariant BEFORE resolution (funds in escrow)
      {
        const p1Bal = await vault.read.balances([player1.account.address]);
        const p2Bal = await vault.read.balances([player2.account.address]);
        const escrow = await vault.read.totalEscrow();
        const fRON = await vault.read.accumulatedFees([feeRON.account.address]);
        const fTreasury = await vault.read.accumulatedFees([feeTreasury.account.address]);
        const fOps = await vault.read.accumulatedFees([feeOps.account.address]);
        const vaultUSDC = await usdc.read.balanceOf([vault.address]);

        const sumInternal = p1Bal + p2Bal + escrow + fRON + fTreasury + fOps;
        assert.equal(sumInternal, vaultUSDC, 'Invariant violated BEFORE resolution');
      }

      // Resolve
      const duel = await vault.read.duels([1n]);
      await vrfCoordinator.write.fulfillRandomSeed([vault.address, duel[D.vrfRequestHash], 0n]);

      // Check invariant AFTER resolution (funds redistributed)
      {
        const p1Bal = await vault.read.balances([player1.account.address]);
        const p2Bal = await vault.read.balances([player2.account.address]);
        const escrow = await vault.read.totalEscrow();
        const fRON = await vault.read.accumulatedFees([feeRON.account.address]);
        const fTreasury = await vault.read.accumulatedFees([feeTreasury.account.address]);
        const fOps = await vault.read.accumulatedFees([feeOps.account.address]);
        const vaultUSDC = await usdc.read.balanceOf([vault.address]);

        const sumInternal = p1Bal + p2Bal + escrow + fRON + fTreasury + fOps;
        assert.equal(sumInternal, vaultUSDC, 'Invariant violated AFTER resolution');
      }
    });
  });
});
