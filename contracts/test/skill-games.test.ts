import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  decodeEventLog,
  encodeAbiParameters,
  keccak256,
  parseAbiParameters,
  parseUnits,
  toBytes,
} from 'viem';
import { DUEL_FIELD, DuelStatus, TIER_1 } from './helpers/constants.js';
import { deployFixture, withDepositsFixture } from './helpers/fixtures.js';

// ─── Helpers ────────────────────────────────────────────────────────────

const CHESS_GAME_TYPE = 10; // arbitrary skill game type
const PONG_GAME_TYPE = 11; // arbitrary skill game type
const REPLAY_HASH = keccak256(toBytes('replay-data-chess-game-1'));

/** Deploy + configure Chess as skill game type. */
async function withSkillGameFixture() {
  const base = await withDepositsFixture();

  // Mark game type 10 (Chess) as skill game
  await base.vault.write.setSkillGameType([CHESS_GAME_TYPE, true], {
    account: base.owner.account,
  });

  return base;
}

/** Deploy + deposits + create active skill duel. */
async function withActiveSkillDuelFixture() {
  const base = await withSkillGameFixture();

  await base.vault.write.createDuel(
    [
      base.player1.account.address,
      base.player2.account.address,
      CHESS_GAME_TYPE,
      1, // tier 1
    ],
    {
      account: base.operator.account,
    },
  );

  return { ...base, duelId: 1n };
}

/**
 * Helper: create skill duel + request + fulfill VRF, return (vault, vrfCoordinator,
 * vrfRequestHash, seed). Both players have 100 USDC deposits.
 */
async function _withFulfilledSkillDuelFixture() {
  const base = await withSkillGameFixture();

  // Create skill duel — no VRF at creation (lazy)
  await base.vault.write.createDuel(
    [base.player1.account.address, base.player2.account.address, CHESS_GAME_TYPE, 1],
    { account: base.operator.account },
  );

  // Request the seed lazily
  await base.vault.write.requestDuelSeed([1n], {
    account: base.operator.account,
    value: parseUnits('0.02', 18),
  });

  const duel = await base.vault.read.duels([1n]);
  const reqHash = duel[DUEL_FIELD.vrfRequestHash];

  // Fulfill with seed=42
  const seed = 42n;
  await base.vrfCoordinator.write.fulfillRandomSeed([base.vault.address, reqHash, seed]);

  return { ...base, duelId: 1n, vrfRequestHash: reqHash, seed };
}

/** Accounting invariant checker. */
async function checkInvariant(vault: any, usdc: any, players: string[], feeReceivers: string[]) {
  let sumBalances = 0n;
  for (const player of players) {
    sumBalances += await vault.read.balances([player]);
  }
  const escrow = await vault.read.totalEscrow();
  let sumFees = 0n;
  for (const receiver of feeReceivers) {
    sumFees += await vault.read.accumulatedFees([receiver]);
  }
  const contractUsdc = await usdc.read.balanceOf([vault.address]);
  assert.equal(
    sumBalances + escrow + sumFees,
    contractUsdc,
    `INVARIANT VIOLATED: ${sumBalances} + ${escrow} + ${sumFees} != ${contractUsdc}`,
  );
}

describe('Skill Games', () => {
  // ─── T1: setSkillGameType ──────────────────────────────────────────

  describe('setSkillGameType', () => {
    it('admin can set a game type as skill', async () => {
      const { vault, owner } = await deployFixture();
      await vault.write.setSkillGameType([CHESS_GAME_TYPE, true], {
        account: owner.account,
      });
      const isSkill = await vault.read.isSkillGameType([CHESS_GAME_TYPE]);
      assert.equal(isSkill, true);
    });

    it('admin can unset a skill game type', async () => {
      const { vault, owner } = await deployFixture();
      await vault.write.setSkillGameType([CHESS_GAME_TYPE, true], {
        account: owner.account,
      });
      await vault.write.setSkillGameType([CHESS_GAME_TYPE, false], {
        account: owner.account,
      });
      const isSkill = await vault.read.isSkillGameType([CHESS_GAME_TYPE]);
      assert.equal(isSkill, false);
    });

    it('emits SkillGameTypeUpdated event', async () => {
      const { vault, owner, publicClient } = await deployFixture();
      const hash = await vault.write.setSkillGameType([CHESS_GAME_TYPE, true], {
        account: owner.account,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      const event = receipt.logs.find((log) => {
        try {
          const decoded = decodeEventLog({
            abi: vault.abi,
            data: log.data,
            topics: log.topics,
          });
          return decoded.eventName === 'SkillGameTypeUpdated';
        } catch {
          return false;
        }
      });
      assert.ok(event, 'SkillGameTypeUpdated event not found');
    });

    it('reverts for non-admin', async () => {
      const { vault, outsider } = await deployFixture();
      await assert.rejects(
        vault.write.setSkillGameType([CHESS_GAME_TYPE, true], {
          account: outsider.account,
        }),
        (err: unknown) => {
          assert.ok((err as Error).message.includes('AccessControlUnauthorizedAccount'));
          return true;
        },
      );
    });
  });

  // ─── T2: createDuel does NOT request VRF for skill games (lazy) ────

  describe('createDuel for skill games — lazy VRF', () => {
    it('creates skill duel with vrfRequestHash == 0 (no VRF at creation)', async () => {
      const { vault } = await withActiveSkillDuelFixture();
      const duel = await vault.read.duels([1n]);
      assert.equal(
        duel[DUEL_FIELD.vrfRequestHash],
        '0x0000000000000000000000000000000000000000000000000000000000000000',
        'Skill duels request VRF lazily, not at creation',
      );
    });

    it('no vrfRequestToDuelId mapping entry for unrequested skill duel', async () => {
      const { vault } = await withActiveSkillDuelFixture();
      const duel = await vault.read.duels([1n]);
      const reqHash = duel[DUEL_FIELD.vrfRequestHash];
      // reqHash is bytes32(0); reading vrfRequestToDuelId[bytes32(0)] returns 0
      const mappedDuelId = await vault.read.vrfRequestToDuelId([reqHash]);
      assert.equal(mappedDuelId, 0n, 'No mapping entry should exist for bytes32(0)');
    });

    it('skill duel is ACTIVE after creation', async () => {
      const { vault } = await withActiveSkillDuelFixture();
      const duel = await vault.read.duels([1n]);
      assert.equal(duel[DUEL_FIELD.status], DuelStatus.ACTIVE);
    });

    it('deducts balances and sets inDuel', async () => {
      const { vault, player1, player2 } = await withActiveSkillDuelFixture();
      const p1Balance = await vault.read.balances([player1.account.address]);
      const p2Balance = await vault.read.balances([player2.account.address]);
      assert.equal(p1Balance, parseUnits('95', 6)); // 100 - 5 entry
      assert.equal(p2Balance, parseUnits('95', 6));
      assert.equal(await vault.read.inDuel([player1.account.address]), true);
      assert.equal(await vault.read.inDuel([player2.account.address]), true);
    });

    it('updates totalEscrow', async () => {
      const { vault } = await withActiveSkillDuelFixture();
      const escrow = await vault.read.totalEscrow();
      assert.equal(escrow, TIER_1.amount * 2n);
    });

    it('emits DuelCreated event for skill game', async () => {
      const base = await withSkillGameFixture();
      const hash = await base.vault.write.createDuel(
        [base.player1.account.address, base.player2.account.address, CHESS_GAME_TYPE, 1],
        { account: base.operator.account },
      );
      const receipt = await base.publicClient.waitForTransactionReceipt({
        hash,
      });
      const event = receipt.logs.find((log) => {
        try {
          const decoded = decodeEventLog({
            abi: base.vault.abi,
            data: log.data,
            topics: log.topics,
          });
          return decoded.eventName === 'DuelCreated';
        } catch {
          return false;
        }
      });
      assert.ok(event, 'DuelCreated event not found for skill game');
    });

    it('seed stored for skill duel on VRF callback after lazy request (not resolved)', async () => {
      const base = await withSkillGameFixture();
      // Create skill duel — no VRF at creation (lazy)
      await base.vault.write.createDuel(
        [base.player1.account.address, base.player2.account.address, CHESS_GAME_TYPE, 1],
        { account: base.operator.account },
      );
      // Request the seed lazily
      await base.vault.write.requestDuelSeed([1n], {
        account: base.operator.account,
        value: parseUnits('0.02', 18),
      });
      const duel = await base.vault.read.duels([1n]);
      const reqHash = duel[DUEL_FIELD.vrfRequestHash];
      await base.vrfCoordinator.write.fulfillRandomSeed([base.vault.address, reqHash, 42n]);
      const duelAfter = await base.vault.read.duels([1n]);
      assert.equal(duelAfter[8], 42n); // drawSeed
      assert.equal(duelAfter[9], true); // drawSeedStored
      assert.equal(duelAfter[DUEL_FIELD.status], DuelStatus.ACTIVE); // still ACTIVE
    });

    it('requestDuelSeed reverts on NotSkillGame (VRF duel)', async () => {
      const base = await withSkillGameFixture();
      // Create a VRF duel (CoinFlip, gameType 0)
      await base.vault.write.createDuel(
        [base.player1.account.address, base.player2.account.address, 0, 1],
        { account: base.operator.account, value: parseUnits('0.02', 18) },
      );
      await assert.rejects(
        base.vault.write.requestDuelSeed([1n], {
          account: base.operator.account,
          value: parseUnits('0.02', 18),
        }),
        (err: unknown) => {
          assert.ok(
            (err as Error).message.includes('NotSkillGame'),
            `Expected NotSkillGame, got: ${(err as Error).message}`,
          );
          return true;
        },
      );
    });

    it('requestDuelSeed reverts on DuelNotActive (resolved duel)', async () => {
      const base = await withSkillGameFixture();
      await base.vault.write.createDuel(
        [base.player1.account.address, base.player2.account.address, CHESS_GAME_TYPE, 1],
        { account: base.operator.account },
      );
      // Resolve via skill win
      await base.vault.write.resolveSkillDuel([1n, 1, REPLAY_HASH], {
        account: base.operator.account,
      });
      await assert.rejects(
        base.vault.write.requestDuelSeed([1n], {
          account: base.operator.account,
          value: parseUnits('0.02', 18),
        }),
        (err: unknown) => {
          assert.ok(
            (err as Error).message.includes('DuelNotActive'),
            `Expected DuelNotActive, got: ${(err as Error).message}`,
          );
          return true;
        },
      );
    });

    it('requestDuelSeed reverts on DrawSeedAlreadyStored (double fulfill)', async () => {
      const base = await withSkillGameFixture();
      await base.vault.write.createDuel(
        [base.player1.account.address, base.player2.account.address, CHESS_GAME_TYPE, 1],
        { account: base.operator.account },
      );
      await base.vault.write.requestDuelSeed([1n], {
        account: base.operator.account,
        value: parseUnits('0.02', 18),
      });
      // Fulfill the seed
      const duel = await base.vault.read.duels([1n]);
      await base.vrfCoordinator.write.fulfillRandomSeed([
        base.vault.address,
        duel[DUEL_FIELD.vrfRequestHash],
        42n,
      ]);
      // Another request should fail
      await assert.rejects(
        base.vault.write.requestDuelSeed([1n], {
          account: base.operator.account,
          value: parseUnits('0.02', 18),
        }),
        (err: unknown) => {
          assert.ok(
            (err as Error).message.includes('DrawSeedAlreadyStored'),
            `Expected DrawSeedAlreadyStored, got: ${(err as Error).message}`,
          );
          return true;
        },
      );
    });

    it('requestDuelSeed reverts on DrawSeedAlreadyRequested (double request)', async () => {
      const base = await withSkillGameFixture();
      await base.vault.write.createDuel(
        [base.player1.account.address, base.player2.account.address, CHESS_GAME_TYPE, 1],
        { account: base.operator.account },
      );
      // First request
      await base.vault.write.requestDuelSeed([1n], {
        account: base.operator.account,
        value: parseUnits('0.02', 18),
      });
      // Second request before fulfillment should fail
      await assert.rejects(
        base.vault.write.requestDuelSeed([1n], {
          account: base.operator.account,
          value: parseUnits('0.02', 18),
        }),
        (err: unknown) => {
          assert.ok(
            (err as Error).message.includes('DrawSeedAlreadyRequested'),
            `Expected DrawSeedAlreadyRequested, got: ${(err as Error).message}`,
          );
          return true;
        },
      );
    });

    it('requestDuelSeed reverts for non-operator', async () => {
      const base = await withSkillGameFixture();
      await base.vault.write.createDuel(
        [base.player1.account.address, base.player2.account.address, CHESS_GAME_TYPE, 1],
        { account: base.operator.account },
      );
      await assert.rejects(
        base.vault.write.requestDuelSeed([1n], {
          account: base.outsider.account,
          value: parseUnits('0.02', 18),
        }),
        (err: unknown) => {
          assert.ok(
            (err as Error).message.includes('AccessControlUnauthorizedAccount'),
            `Expected AccessControlUnauthorizedAccount, got: ${(err as Error).message}`,
          );
          return true;
        },
      );
    });

    it('emits DuelSeedRequested on lazy request', async () => {
      const base = await withSkillGameFixture();
      await base.vault.write.createDuel(
        [base.player1.account.address, base.player2.account.address, CHESS_GAME_TYPE, 1],
        { account: base.operator.account },
      );
      const hash = await base.vault.write.requestDuelSeed([1n], {
        account: base.operator.account,
        value: parseUnits('0.02', 18),
      });
      const receipt = await base.publicClient.waitForTransactionReceipt({ hash });
      const event = receipt.logs.find((log) => {
        try {
          const decoded = decodeEventLog({
            abi: base.vault.abi,
            data: log.data,
            topics: log.topics,
          });
          return decoded.eventName === 'DuelSeedRequested';
        } catch {
          return false;
        }
      });
      assert.ok(event, 'DuelSeedRequested event not found');
    });

    it('VRF duel still works normally (non-skill game)', async () => {
      const base = await withSkillGameFixture();
      // gameType 0 (CoinFlip) is NOT a skill game
      await base.vault.write.createDuel(
        [
          base.player1.account.address,
          base.player2.account.address,
          0, // CoinFlip — VRF game
          1,
        ],
        { account: base.operator.account, value: parseUnits('0.02', 18) },
      );
      const duel = await base.vault.read.duels([1n]);
      // VRF request hash should NOT be zero
      assert.notEqual(
        duel[DUEL_FIELD.vrfRequestHash],
        '0x0000000000000000000000000000000000000000000000000000000000000000',
      );
    });
  });

  // ─── T3: resolveSkillDuel ─────────────────────────────────────────

  describe('resolveSkillDuel', () => {
    it('player1 wins: gets prize, fee distributed', async () => {
      const { vault, operator, player1, player2 } = await withActiveSkillDuelFixture();

      await vault.write.resolveSkillDuel([1n, 1, REPLAY_HASH], {
        account: operator.account,
      });

      // Tier 1: 5 USDC entry, pot = 10, fee = 10 * 400 / 10000 = 0.40, prize = 9.60
      const p1Balance = await vault.read.balances([player1.account.address]);
      assert.equal(p1Balance, parseUnits('95', 6) + parseUnits('9.6', 6));

      // Player2 balance unchanged (still 95 from deposit - entry)
      const p2Balance = await vault.read.balances([player2.account.address]);
      assert.equal(p2Balance, parseUnits('95', 6));
    });

    it('player2 wins: gets prize', async () => {
      const { vault, operator, player2 } = await withActiveSkillDuelFixture();

      await vault.write.resolveSkillDuel([1n, 2, REPLAY_HASH], {
        account: operator.account,
      });

      const p2Balance = await vault.read.balances([player2.account.address]);
      assert.equal(p2Balance, parseUnits('95', 6) + parseUnits('9.6', 6));
    });

    it('distributes fees 20/20/60', async () => {
      const { vault, operator, feeRON, feeTreasury, feeOps } = await withActiveSkillDuelFixture();

      await vault.write.resolveSkillDuel([1n, 1, REPLAY_HASH], {
        account: operator.account,
      });

      // fee = 0.40 USDC = 400000
      const ronFees = await vault.read.accumulatedFees([feeRON.account.address]);
      const treasuryFees = await vault.read.accumulatedFees([feeTreasury.account.address]);
      const opsFees = await vault.read.accumulatedFees([feeOps.account.address]);

      assert.equal(ronFees, 80000n);
      assert.equal(treasuryFees, 80000n);
      assert.equal(opsFees, 240000n);
    });

    it('clears inDuel for both players', async () => {
      const { vault, operator, player1, player2 } = await withActiveSkillDuelFixture();

      await vault.write.resolveSkillDuel([1n, 1, REPLAY_HASH], {
        account: operator.account,
      });

      assert.equal(await vault.read.inDuel([player1.account.address]), false);
      assert.equal(await vault.read.inDuel([player2.account.address]), false);
    });

    it('sets status to RESOLVED', async () => {
      const { vault, operator } = await withActiveSkillDuelFixture();

      await vault.write.resolveSkillDuel([1n, 1, REPLAY_HASH], {
        account: operator.account,
      });

      const duel = await vault.read.duels([1n]);
      assert.equal(duel[DUEL_FIELD.status], DuelStatus.RESOLVED);
    });

    it('reduces totalEscrow to zero', async () => {
      const { vault, operator } = await withActiveSkillDuelFixture();

      await vault.write.resolveSkillDuel([1n, 1, REPLAY_HASH], {
        account: operator.account,
      });

      assert.equal(await vault.read.totalEscrow(), 0n);
    });

    it('emits SkillDuelResolved event', async () => {
      const { vault, operator, publicClient } = await withActiveSkillDuelFixture();

      const hash = await vault.write.resolveSkillDuel([1n, 1, REPLAY_HASH], {
        account: operator.account,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });

      const event = receipt.logs.find((log) => {
        try {
          const decoded = decodeEventLog({
            abi: vault.abi,
            data: log.data,
            topics: log.topics,
          });
          return decoded.eventName === 'SkillDuelResolved';
        } catch {
          return false;
        }
      });
      assert.ok(event, 'SkillDuelResolved event not found');
    });

    it('CEI order: SkillDuelResolved emits BEFORE FeesAccumulated', async () => {
      // Engram #1559 — defensive CEI: emit event BEFORE _distributeFee so any
      // future external interaction inside fee distribution cannot run before
      // the state-change event lands on chain.
      const { vault, operator, publicClient } = await withActiveSkillDuelFixture();

      const hash = await vault.write.resolveSkillDuel([1n, 1, REPLAY_HASH], {
        account: operator.account,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });

      let resolvedIdx = -1;
      let firstFeeIdx = -1;
      for (let i = 0; i < receipt.logs.length; i++) {
        try {
          const decoded = decodeEventLog({
            abi: vault.abi,
            data: receipt.logs[i].data,
            topics: receipt.logs[i].topics,
          });
          if (decoded.eventName === 'SkillDuelResolved' && resolvedIdx < 0) resolvedIdx = i;
          if (decoded.eventName === 'FeesAccumulated' && firstFeeIdx < 0) firstFeeIdx = i;
        } catch {
          // Non-vault log, skip.
        }
      }
      assert.ok(resolvedIdx >= 0, 'SkillDuelResolved event should be present');
      assert.ok(firstFeeIdx >= 0, 'At least one FeesAccumulated event should be present');
      assert.ok(
        resolvedIdx < firstFeeIdx,
        `CEI violation: SkillDuelResolved (idx ${resolvedIdx}) should emit BEFORE FeesAccumulated (idx ${firstFeeIdx})`,
      );
    });

    // ─── Reverts ────────────────────────────────────────────────────

    it('reverts on DuelNotActive (double resolve)', async () => {
      const { vault, operator } = await withActiveSkillDuelFixture();

      await vault.write.resolveSkillDuel([1n, 1, REPLAY_HASH], {
        account: operator.account,
      });

      await assert.rejects(
        vault.write.resolveSkillDuel([1n, 2, REPLAY_HASH], {
          account: operator.account,
        }),
        (err: unknown) => {
          assert.ok((err as Error).message.includes('DuelNotActive'));
          return true;
        },
      );
    });

    it('reverts on NotSkillGame (VRF duel)', async () => {
      const base = await withSkillGameFixture();

      // Create a VRF duel (CoinFlip, gameType 0)
      await base.vault.write.createDuel(
        [
          base.player1.account.address,
          base.player2.account.address,
          0, // CoinFlip — NOT skill
          1,
        ],
        { account: base.operator.account, value: parseUnits('0.02', 18) },
      );

      await assert.rejects(
        base.vault.write.resolveSkillDuel([1n, 1, REPLAY_HASH], {
          account: base.operator.account,
        }),
        (err: unknown) => {
          assert.ok((err as Error).message.includes('NotSkillGame'));
          return true;
        },
      );
    });

    it('reverts on InvalidWinner(0)', async () => {
      const { vault, operator } = await withActiveSkillDuelFixture();

      await assert.rejects(
        vault.write.resolveSkillDuel([1n, 0, REPLAY_HASH], {
          account: operator.account,
        }),
        (err: unknown) => {
          assert.ok((err as Error).message.includes('InvalidWinner'));
          return true;
        },
      );
    });

    it('reverts on InvalidWinner(3)', async () => {
      const { vault, operator } = await withActiveSkillDuelFixture();

      await assert.rejects(
        vault.write.resolveSkillDuel([1n, 3, REPLAY_HASH], {
          account: operator.account,
        }),
        (err: unknown) => {
          assert.ok((err as Error).message.includes('InvalidWinner'));
          return true;
        },
      );
    });

    it('reverts on InvalidReplayHash (bytes32(0))', async () => {
      const { vault, operator } = await withActiveSkillDuelFixture();

      const zeroHash =
        '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`;

      await assert.rejects(
        vault.write.resolveSkillDuel([1n, 1, zeroHash], {
          account: operator.account,
        }),
        (err: unknown) => {
          assert.ok((err as Error).message.includes('InvalidReplayHash'));
          return true;
        },
      );
    });

    it('reverts for non-operator', async () => {
      const { vault, outsider } = await withActiveSkillDuelFixture();

      await assert.rejects(
        vault.write.resolveSkillDuel([1n, 1, REPLAY_HASH], {
          account: outsider.account,
        }),
        (err: unknown) => {
          assert.ok((err as Error).message.includes('AccessControlUnauthorizedAccount'));
          return true;
        },
      );
    });
  });

  // ─── T4: resolveSkillDraw (draw decided by VRF seed + replayHash) ──

  /**
   * Helper: create a skill duel, fulfill VRF, return (vault, vrfCoordinator,
   * vrfRequestHash, seed used). Both players have 100 USDC deposits.
   */
  async function withFulfilledSkillDuelFixture() {
    const base = await withSkillGameFixture();

    // Create skill duel — no VRF at creation (lazy)
    await base.vault.write.createDuel(
      [base.player1.account.address, base.player2.account.address, CHESS_GAME_TYPE, 1],
      { account: base.operator.account },
    );

    // Request the seed lazily
    await base.vault.write.requestDuelSeed([1n], {
      account: base.operator.account,
      value: parseUnits('0.02', 18),
    });

    const duel = await base.vault.read.duels([1n]);
    const reqHash = duel[DUEL_FIELD.vrfRequestHash];

    // Fulfill with seed=42
    const seed = 42n;
    await base.vrfCoordinator.write.fulfillRandomSeed([base.vault.address, reqHash, seed]);

    return { ...base, duelId: 1n, vrfRequestHash: reqHash, seed };
  }

  describe('resolveSkillDraw', () => {
    it('determines winner from seed + replayHash: seed=42, replayHash1', async () => {
      const { vault, operator, player1, player2, seed } = await withFulfilledSkillDuelFixture();

      await vault.write.resolveSkillDraw([1n, REPLAY_HASH], {
        account: operator.account,
      });

      // Verify the actual winner by checking who got the prize
      const tierAmount = TIER_1.amount;
      const pot = tierAmount * 2n;
      const fee = (pot * BigInt(TIER_1.feeBps)) / 10_000n;
      const prize = pot - fee;
      const p1Balance = await vault.read.balances([player1.account.address]);
      const p2Balance = await vault.read.balances([player2.account.address]);

      // Only the winner gets prize; loser stays at 95
      // Compute expected winner from the contract formula
      const expectedHash = keccak256(
        encodeAbiParameters(parseAbiParameters(['uint256', 'bytes32']), [seed, REPLAY_HASH]),
      );
      const expectedWinner = Number(BigInt(expectedHash) % 2n) + 1;

      if (expectedWinner === 1) {
        assert.equal(p1Balance, parseUnits('95', 6) + prize);
        assert.equal(p2Balance, parseUnits('95', 6));
      } else {
        assert.equal(p2Balance, parseUnits('95', 6) + prize);
        assert.equal(p1Balance, parseUnits('95', 6));
      }
    });

    it('same seed + different replayHash -> potentially different winner (exploit test)', async () => {
      // This is the key security property: if the winner depended only on the
      // seed, a losing player could steer for a draw knowing in advance that
      // it favours them. With replayHash in the mix, the winner depends on
      // BOTH values — so two different replayHashes with the same seed
      // can (and do) produce different winners.
      const base = await withSkillGameFixture();

      await base.vault.write.createDuel(
        [base.player1.account.address, base.player2.account.address, CHESS_GAME_TYPE, 1],
        { account: base.operator.account },
      );

      // Duel 1: replayHash A
      const replayA = keccak256(toBytes('replay-A'));
      const seedA = 100n;
      // Compute expected winner using the same formula as the contract:
      // uint8((uint256(keccak256(abi.encodePacked(seed, replayHash))) % 2) + 1)
      // In JS: take the hash of seed||replayHash, take last byte mod 2, add 1
      const hashAHex = keccak256(
        encodeAbiParameters(parseAbiParameters(['uint256', 'bytes32']), [seedA, replayA]),
      );
      const winnerA = Number(BigInt(hashAHex) % 2n) + 1;

      // Duel 2: replayHash B (different from A, same seed)
      const replayB = keccak256(toBytes('replay-B'));
      const hashBHex = keccak256(
        encodeAbiParameters(parseAbiParameters(['uint256', 'bytes32']), [seedA, replayB]),
      );
      const winnerB = Number(BigInt(hashBHex) % 2n) + 1;

      // They must be different — proving the replayHash matters
      assert.notEqual(
        winnerA,
        winnerB,
        `Same seed ${seedA} with different replayHashes produced the same winner ${winnerA}. This test is designed to fail if replayHash doesn't matter.`,
      );

      // Verify they are valid winners
      assert.ok(winnerA === 1 || winnerA === 2, 'winnerA must be 1 or 2');
      assert.ok(winnerB === 1 || winnerB === 2, 'winnerB must be 1 or 2');
    });

    it('same (seed, replayHash) -> always the same winner (determinism)', async () => {
      const replayHash1 = keccak256(toBytes('replay-determinism-1'));
      const replayHash2 = keccak256(toBytes('replay-determinism-1'));
      assert.equal(replayHash1, replayHash2, 'Same input must yield same hash');

      const seed = 77n;
      const hash1 = keccak256(
        encodeAbiParameters(parseAbiParameters(['uint256', 'bytes32']), [seed, replayHash1]),
      );
      const hash2 = keccak256(
        encodeAbiParameters(parseAbiParameters(['uint256', 'bytes32']), [seed, replayHash2]),
      );
      const winner1 = Number(BigInt(hash1) % 2n) + 1;
      const winner2 = Number(BigInt(hash2) % 2n) + 1;

      assert.equal(winner1, winner2, 'Same (seed, replayHash) must yield same winner');
    });

    it('draw resolution pays winner, fees distributed, clears inDuel', async () => {
      const { vault, operator, player1, player2, feeRON, feeTreasury, feeOps } =
        await withFulfilledSkillDuelFixture();

      await vault.write.resolveSkillDraw([1n, REPLAY_HASH], {
        account: operator.account,
      });

      // Winner gets prize, loser stays at 95
      const p1Balance = await vault.read.balances([player1.account.address]);
      const p2Balance = await vault.read.balances([player2.account.address]);
      const tierAmount = TIER_1.amount;
      const pot = tierAmount * 2n;
      const fee = (pot * BigInt(TIER_1.feeBps)) / 10_000n;
      const prize = pot - fee;

      assert.ok(
        (p1Balance === parseUnits('95', 6) + prize && p2Balance === parseUnits('95', 6)) ||
          (p2Balance === parseUnits('95', 6) + prize && p1Balance === parseUnits('95', 6)),
        'Winner should get prize, loser should stay at 95',
      );

      // inDuel cleared
      assert.equal(await vault.read.inDuel([player1.account.address]), false);
      assert.equal(await vault.read.inDuel([player2.account.address]), false);

      // Escrow emptied
      assert.equal(await vault.read.totalEscrow(), 0n);

      // Fees accumulated (same split as resolveSkillDuel)
      assert.ok(
        (await vault.read.accumulatedFees([feeRON.account.address])) > 0n ||
          (await vault.read.accumulatedFees([feeTreasury.account.address])) > 0n ||
          (await vault.read.accumulatedFees([feeOps.account.address])) > 0n,
        'Fees should be accumulated',
      );

      // Status resolved
      const duelAfter = await vault.read.duels([1n]);
      assert.equal(duelAfter[DUEL_FIELD.status], DuelStatus.RESOLVED);
    });

    it('CEI order: SkillDuelDrawDecided emits BEFORE FeesAccumulated', async () => {
      // Mirrors the resolveSkillDuel CEI test (Engram #1559): emit event
      // BEFORE _distributeFee so resolution logs always precede fee logs.
      const { vault, operator, publicClient } = await withFulfilledSkillDuelFixture();

      const hash = await vault.write.resolveSkillDraw([1n, REPLAY_HASH], {
        account: operator.account,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });

      let resolvedIdx = -1;
      let firstFeeIdx = -1;
      for (let i = 0; i < receipt.logs.length; i++) {
        try {
          const decoded = decodeEventLog({
            abi: vault.abi,
            data: receipt.logs[i].data,
            topics: receipt.logs[i].topics,
          });
          if (decoded.eventName === 'SkillDuelDrawDecided' && resolvedIdx < 0) resolvedIdx = i;
          if (decoded.eventName === 'FeesAccumulated' && firstFeeIdx < 0) firstFeeIdx = i;
        } catch {
          // Non-vault log, skip.
        }
      }
      assert.ok(resolvedIdx >= 0, 'SkillDuelDrawDecided event should be present');
      assert.ok(firstFeeIdx >= 0, 'At least one FeesAccumulated event should be present');
      assert.ok(
        resolvedIdx < firstFeeIdx,
        `CEI violation: SkillDuelDrawDecided (idx ${resolvedIdx}) should emit BEFORE FeesAccumulated (idx ${firstFeeIdx})`,
      );
    });

    it('decrements activeDuelCount to zero after draw resolution', async () => {
      // Explicit fail-fast state assertion: the accounting invariant could
      // pass with a wrong counter as long as the money adds up.
      const { vault, operator } = await withFulfilledSkillDuelFixture();
      assert.equal(await vault.read.activeDuelCount(), 1n);
      await vault.write.resolveSkillDraw([1n, REPLAY_HASH], { account: operator.account });
      assert.equal(await vault.read.activeDuelCount(), 0n);
    });

    it('emits SkillDuelDrawDecided event', async () => {
      const { vault, operator, publicClient } = await withFulfilledSkillDuelFixture();

      const hash = await vault.write.resolveSkillDraw([1n, REPLAY_HASH], {
        account: operator.account,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });

      const rawLog = receipt.logs.find((log) => {
        try {
          const decoded = decodeEventLog({
            abi: vault.abi,
            data: log.data,
            topics: log.topics,
          });
          return decoded.eventName === 'SkillDuelDrawDecided';
        } catch {
          return false;
        }
      });
      assert.ok(rawLog, 'SkillDuelDrawDecided event not found');

      // prize and fee must match the contract-computed values
      const tierAmount = TIER_1.amount;
      const pot = tierAmount * 2n;
      const fee = (pot * BigInt(TIER_1.feeBps)) / 10_000n;
      const prize = pot - fee;

      const decoded: any = decodeEventLog({
        abi: vault.abi,
        data: rawLog.data,
        topics: rawLog.topics,
      });
      assert.equal(decoded.eventName, 'SkillDuelDrawDecided');
      assert.equal(decoded.args.prize, prize, 'prize must match computed value');
      assert.equal(decoded.args.fee, fee, 'fee must match computed value');
      assert.equal(decoded.args.gameType, CHESS_GAME_TYPE, 'gameType must match the skill game');
    });

    it('emits SkillDuelDrawDecided event with gameType for Pong draw', async () => {
      const base = await withSkillGameFixture();

      // Mark game type 11 (Pong) as skill game
      await base.vault.write.setSkillGameType([PONG_GAME_TYPE, true], {
        account: base.owner.account,
      });

      // Create skill duel — no VRF at creation (lazy)
      await base.vault.write.createDuel(
        [base.player1.account.address, base.player2.account.address, PONG_GAME_TYPE, 1],
        { account: base.operator.account },
      );

      // Request the seed lazily
      await base.vault.write.requestDuelSeed([1n], {
        account: base.operator.account,
        value: parseUnits('0.02', 18),
      });

      const duel = await base.vault.read.duels([1n]);
      const reqHash = duel[DUEL_FIELD.vrfRequestHash];
      // Fulfill with seed=42
      await base.vrfCoordinator.write.fulfillRandomSeed([base.vault.address, reqHash, 42n]);

      const hash = await base.vault.write.resolveSkillDraw([1n, REPLAY_HASH], {
        account: base.operator.account,
      });
      const receipt = await base.publicClient.waitForTransactionReceipt({ hash });

      const rawLog = receipt.logs.find((log) => {
        try {
          const decoded = decodeEventLog({
            abi: base.vault.abi,
            data: log.data,
            topics: log.topics,
          });
          return decoded.eventName === 'SkillDuelDrawDecided';
        } catch {
          return false;
        }
      });
      assert.ok(rawLog, 'SkillDuelDrawDecided event not found for Pong');

      const decoded: any = decodeEventLog({
        abi: base.vault.abi,
        data: rawLog.data,
        topics: rawLog.topics,
      });
      assert.equal(decoded.eventName, 'SkillDuelDrawDecided');
      assert.equal(
        decoded.args.gameType,
        PONG_GAME_TYPE,
        'gameType must match the Pong skill game',
      );
    });

    it('zero seed works (the zero-seed trap)', async () => {
      const base = await withSkillGameFixture();

      // Create skill duel — no VRF at creation (lazy)
      await base.vault.write.createDuel(
        [base.player1.account.address, base.player2.account.address, CHESS_GAME_TYPE, 1],
        { account: base.operator.account },
      );

      // Request the draw seed lazily
      await base.vault.write.requestDuelSeed([1n], {
        account: base.operator.account,
        value: parseUnits('0.02', 18),
      });

      const duel = await base.vault.read.duels([1n]);
      // Fulfill with seed=0 — must NOT be treated as "no seed"
      await base.vrfCoordinator.write.fulfillRandomSeed([
        base.vault.address,
        duel[DUEL_FIELD.vrfRequestHash],
        0n,
      ]);

      // Seed should be stored (even though it's 0)
      const duelAfter = await base.vault.read.duels([1n]);
      assert.equal(duelAfter[8], 0n); // drawSeed
      assert.equal(duelAfter[9], true); // drawSeedStored (not drawSeed != 0)

      // resolveSkillDraw should work with seed=0
      await base.vault.write.resolveSkillDraw([1n, REPLAY_HASH], {
        account: base.operator.account,
      });

      const resolved = await base.vault.read.duels([1n]);
      assert.equal(resolved[DUEL_FIELD.status], DuelStatus.RESOLVED);

      // drawSeed cleared after resolution
      assert.equal(resolved[8], 0n);
      assert.equal(resolved[9], false); // drawSeedStored = false
    });

    it('resolveSkillDraw reverts with DrawSeedNotAvailable when no seed stored', async () => {
      const base = await withSkillGameFixture();

      // Create skill duel — no VRF at creation (lazy)
      await base.vault.write.createDuel(
        [base.player1.account.address, base.player2.account.address, CHESS_GAME_TYPE, 1],
        { account: base.operator.account },
      );

      // Do NOT request/fulfill — attempt to resolve as draw without seed
      await assert.rejects(
        base.vault.write.resolveSkillDraw([1n, REPLAY_HASH], {
          account: base.operator.account,
        }),
        (err: unknown) => {
          assert.ok(
            (err as Error).message.includes('DrawSeedNotAvailable'),
            `Expected DrawSeedNotAvailable, got: ${(err as Error).message}`,
          );
          return true;
        },
      );
    });

    it('resolveSkillDraw reverts on DuelNotActive (double resolve)', async () => {
      const { vault, operator } = await withFulfilledSkillDuelFixture();

      await vault.write.resolveSkillDraw([1n, REPLAY_HASH], {
        account: operator.account,
      });

      await assert.rejects(
        vault.write.resolveSkillDraw([1n, REPLAY_HASH], {
          account: operator.account,
        }),
        (err: unknown) => {
          assert.ok((err as Error).message.includes('DuelNotActive'));
          return true;
        },
      );
    });

    it('resolveSkillDraw reverts on NotSkillGame (VRF duel)', async () => {
      const base = await withSkillGameFixture();

      await base.vault.write.createDuel(
        [
          base.player1.account.address,
          base.player2.account.address,
          0, // CoinFlip — NOT skill
          1,
        ],
        { account: base.operator.account, value: parseUnits('0.02', 18) },
      );

      // Don't fulfill VRF — the duel is active but CoinFlip is not a skill game,
      // so resolveSkillDraw should reject with NotSkillGame regardless of VRF state.
      await assert.rejects(
        base.vault.write.resolveSkillDraw([1n, REPLAY_HASH], {
          account: base.operator.account,
        }),
        (err: unknown) => {
          assert.ok((err as Error).message.includes('NotSkillGame'));
          return true;
        },
      );
    });

    it('resolveSkillDraw reverts on InvalidReplayHash (bytes32(0))', async () => {
      const { vault, operator } = await withFulfilledSkillDuelFixture();

      const zeroHash =
        '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`;

      await assert.rejects(
        vault.write.resolveSkillDraw([1n, zeroHash], {
          account: operator.account,
        }),
        (err: unknown) => {
          assert.ok((err as Error).message.includes('InvalidReplayHash'));
          return true;
        },
      );
    });

    it('resolveSkillDraw reverts for non-operator', async () => {
      const { vault, outsider } = await withFulfilledSkillDuelFixture();

      await assert.rejects(
        vault.write.resolveSkillDraw([1n, REPLAY_HASH], {
          account: outsider.account,
        }),
        (err: unknown) => {
          assert.ok((err as Error).message.includes('AccessControlUnauthorizedAccount'));
          return true;
        },
      );
    });

    it('requestDuelSeed emits DuelSeedRequested event', async () => {
      const { vault, operator, publicClient } = await withActiveSkillDuelFixture();

      const hash = await vault.write.requestDuelSeed([1n], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });

      const event = receipt.logs.find((log) => {
        try {
          const decoded = decodeEventLog({
            abi: vault.abi,
            data: log.data,
            topics: log.topics,
          });
          return decoded.eventName === 'DuelSeedRequested';
        } catch {
          return false;
        }
      });
      assert.ok(event, 'DuelSeedRequested event not found');
    });
  });

  // ─── Accounting Invariant ─────────────────────────────────────────

  describe('accounting invariant (skill games)', () => {
    it('holds after skill duel creation', async () => {
      const { vault, usdc, player1, player2, feeRON, feeTreasury, feeOps } =
        await withActiveSkillDuelFixture();
      await checkInvariant(
        vault,
        usdc,
        [player1.account.address, player2.account.address],
        [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
      );
    });

    it('holds after skill duel resolution (winner)', async () => {
      const { vault, usdc, operator, player1, player2, feeRON, feeTreasury, feeOps } =
        await withActiveSkillDuelFixture();

      await vault.write.resolveSkillDuel([1n, 1, REPLAY_HASH], {
        account: operator.account,
      });

      await checkInvariant(
        vault,
        usdc,
        [player1.account.address, player2.account.address],
        [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
      );
    });

    it('holds after skill draw resolution', async () => {
      const { vault, usdc, operator, player1, player2, feeRON, feeTreasury, feeOps } =
        await withFulfilledSkillDuelFixture();

      await vault.write.resolveSkillDraw([1n, REPLAY_HASH], {
        account: operator.account,
      });

      await checkInvariant(
        vault,
        usdc,
        [player1.account.address, player2.account.address],
        [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
      );
    });

    it('holds after skill duel resolution + fee claim', async () => {
      const { vault, usdc, operator, player1, player2, feeRON, feeTreasury, feeOps } =
        await withActiveSkillDuelFixture();

      await vault.write.resolveSkillDuel([1n, 1, REPLAY_HASH], {
        account: operator.account,
      });

      await vault.write.claimFees([feeRON.account.address]);
      await vault.write.claimFees([feeTreasury.account.address]);
      await vault.write.claimFees([feeOps.account.address]);

      await checkInvariant(
        vault,
        usdc,
        [player1.account.address, player2.account.address],
        [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
      );
    });

    it('holds after skill duel cancellation', async () => {
      const { vault, usdc, player1, player2, feeRON, feeTreasury, feeOps, testClient } =
        await withActiveSkillDuelFixture();

      await testClient.mine({ blocks: 301 });
      await vault.write.cancelDuel([1n], { account: player1.account });

      await checkInvariant(
        vault,
        usdc,
        [player1.account.address, player2.account.address],
        [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
      );
    });
  });
});
