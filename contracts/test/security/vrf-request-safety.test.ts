import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeEventLog, keccak256, parseGwei, parseUnits, toBytes, zeroHash } from 'viem';
import { DUEL_FIELD, DuelStatus } from '../helpers/constants.js';
import { deployFixture, withActiveDuelFixture, withDepositsFixture } from '../helpers/fixtures.js';

// ─── Skill-game inline fixtures (mirrored from skill-games.test.ts) ──
const CHESS_GAME_TYPE = 10;

async function skillGameFixture() {
  const base = await withDepositsFixture();
  await base.vault.write.setSkillGameType([CHESS_GAME_TYPE, true], {
    account: base.owner.account,
  });
  return base;
}

async function withSkillDuelFixture() {
  const base = await skillGameFixture();
  await base.vault.write.createDuel(
    [base.player1.account.address, base.player2.account.address, CHESS_GAME_TYPE, 1],
    { account: base.operator.account },
  );
  // Read back the duel to expose the vrfRequestHash
  const duel = await base.vault.read.duels([1n]);
  return { ...base, duelId: 1n, duel };
}

/**
 * Security: VRF _requestRandomness revert path and request state.
 *
 * Tests:
 * - createDuel stores vrfRequestHash for chance games.
 * - Mock coordinator accepts any VRF fee (real coordinator enforces payment).
 * - Skill games have zero vrfRequestHash.
 * - rawFulfillRandomSeed reverts with OnlyCoordinatorCanFulfill from outsider.
 * - requestDuelSeed operator-only guard, double-request/fulfill guards, event.
 * - Late VRF callback on cancelled duel is already covered in
 *   vrf-callback-safety.test.ts - we skip that here and focus on request-side.
 */

describe('Security: VRF Request Safety', () => {
  it('createDuel stores vrfRequestHash for chance games', async () => {
    const { vault } = await withActiveDuelFixture();

    const duel = await vault.read.duels([1n]);
    const vrfRequestHash = duel[DUEL_FIELD.vrfRequestHash];

    assert.notEqual(vrfRequestHash, zeroHash, 'vrfRequestHash should be set for chance game duels');

    const mappedDuelId = await vault.read.vrfRequestToDuelId([vrfRequestHash]);
    assert.equal(mappedDuelId, 1n, 'vrfRequestToDuelId should map to duel 1');
  });

  it('mock coordinator accepts any VRF fee - production coordinator would revert on zero msg.value', async () => {
    // NOTE: MockVRFCoordinator does not enforce VRF fee payment.
    // In production, the Ronin VRF coordinator requires msg.value to cover the fee.
    // This test verifies the duel is created correctly despite zero payment on the mock.
    const { vault, operator, player1, player2 } = await withDepositsFixture();

    await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
      account: operator.account,
      value: 0n,
    });

    const duelId = await vault.read.duelCounter();
    const duel = await vault.read.duels([duelId]);
    assert.equal(duel[DUEL_FIELD.status], DuelStatus.ACTIVE, 'Duel should be ACTIVE');
    assert.notEqual(
      duel[DUEL_FIELD.vrfRequestHash],
      zeroHash,
      'vrfRequestHash should still be set',
    );
  });

  it('skill game duel has zero vrfRequestHash (no VRF request)', async () => {
    const { vault, owner, operator, player1, player2 } = await withDepositsFixture();

    // Mark gameType 10 as skill game
    await vault.write.setSkillGameType([10, true], { account: owner.account });

    // Create skill game duel - no VRF needed (lazy)
    await vault.write.createDuel([player1.account.address, player2.account.address, 10, 1], {
      account: operator.account,
      value: 0n,
    });

    const duelId = await vault.read.duelCounter();
    const duel = await vault.read.duels([duelId]);
    assert.equal(
      duel[DUEL_FIELD.vrfRequestHash],
      zeroHash,
      'Skill game should have zero vrfRequestHash',
    );
  });

  // VM-5: passes the post-L2 recalibrated VRF gas formula to the coordinator.
  // The contract sends `block.basefee + vrfGasPriceOffset` as `gasPriceToFulfill`.
  // With basefee pinned to 1 gwei and the default offset of 30 gwei, expected
  // is 31 gwei. Common mutations are distinguishable at this pin:
  //   `+ → *`: 1 * 30 = 30 gwei (vs 31)
  //   `+ → -`: 1 - 30 = revert (uint underflow)
  //   offset zeroed: 1 + 0 = 1 gwei (vs 31)
  // MockVRFCoordinator records `lastGasPriceToFulfill` for assertion (the real
  // coordinator does not expose it). See engram #1543 + sdd/vault-vrf-gas-formula-l2.
  it('passes gasPriceToFulfill = basefee + vrfGasPriceOffset to coordinator (post-L2 formula)', async () => {
    const { vault, vrfCoordinator, testClient, operator, player1, player2 } =
      await withDepositsFixture();

    const PINNED_BASEFEE = parseGwei('1');
    await testClient.setNextBlockBaseFeePerGas({ baseFeePerGas: PINNED_BASEFEE });

    // Read the actual storage offset (set by initialize to 30 gwei default).
    // Reading dynamically rather than hardcoding makes the test resilient to
    // an admin tuning the default in a future migration.
    const offset = (await vault.read.vrfGasPriceOffset()) as bigint;

    await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
      account: operator.account,
      value: parseUnits('0.02', 18),
    });

    const lastGasPrice = await vrfCoordinator.read.lastGasPriceToFulfill();
    const expected = PINNED_BASEFEE + offset;
    assert.equal(
      lastGasPrice,
      expected,
      `Expected gasPriceToFulfill=${expected} (=basefee + offset), got ${lastGasPrice}. ` +
        `Mutation '+ → *' would yield ${PINNED_BASEFEE * offset}; offset zeroed would yield ${PINNED_BASEFEE}.`,
    );
  });

  it('rawFulfillRandomSeed reverts with OnlyCoordinatorCanFulfill from outsider', async () => {
    const { vault, outsider } = await withActiveDuelFixture();

    const duel = await vault.read.duels([1n]);
    const vrfRequestHash = duel[DUEL_FIELD.vrfRequestHash];

    await assert.rejects(
      vault.write.rawFulfillRandomSeed([vrfRequestHash, 42n], {
        account: outsider.account,
      }),
      (err: unknown) => {
        assert.ok(
          (err as Error).message.includes('OnlyCoordinatorCanFulfill'),
          `Expected OnlyCoordinatorCanFulfill, got: ${(err as Error).message}`,
        );
        return true;
      },
      'Only the VRF coordinator can call rawFulfillRandomSeed',
    );
  });

  // ─── requestDuelSeed security tests ──────────────────────────────────

  it('requestDuelSeed works when called by operator', async () => {
    const { vault, owner, operator, player1, player2, publicClient, vrfCoordinator } =
      await withDepositsFixture();

    await vault.write.setSkillGameType([10, true], { account: owner.account });
    await vault.write.createDuel([player1.account.address, player2.account.address, 10, 1], {
      account: operator.account,
    });

    const hash = await vault.write.requestDuelSeed([1n], {
      account: operator.account,
      value: parseUnits('0.02', 18),
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });

    // Verify event emitted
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

    const duel = await vault.read.duels([1n]);
    assert.notEqual(
      duel[DUEL_FIELD.vrfRequestHash],
      zeroHash,
      'vrfRequestHash should be set after requestDuelSeed',
    );

    // Mapping should be populated
    const mappedDuelId = await vault.read.vrfRequestToDuelId([duel[DUEL_FIELD.vrfRequestHash]]);
    assert.equal(mappedDuelId, 1n);
  });

  it('requestDuelSeed reverts for non-operator', async () => {
    const { vault, owner, outsider, operator, player1, player2 } = await withDepositsFixture();

    await vault.write.setSkillGameType([10, true], { account: owner.account });
    await vault.write.createDuel([player1.account.address, player2.account.address, 10, 1], {
      account: operator.account,
    });

    await assert.rejects(
      vault.write.requestDuelSeed([1n], {
        account: outsider.account,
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

  it('requestDuelSeed reverts on double request (DrawSeedAlreadyRequested)', async () => {
    const { vault, owner, operator, player1, player2 } = await withDepositsFixture();

    await vault.write.setSkillGameType([10, true], { account: owner.account });
    await vault.write.createDuel([player1.account.address, player2.account.address, 10, 1], {
      account: operator.account,
    });

    await vault.write.requestDuelSeed([1n], {
      account: operator.account,
      value: parseUnits('0.02', 18),
    });

    await assert.rejects(
      vault.write.requestDuelSeed([1n], {
        account: operator.account,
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

  it('requestDuelSeed reverts when seed already stored (DrawSeedAlreadyStored)', async () => {
    const { vault, owner, operator, player1, player2, vrfCoordinator } = await withDepositsFixture();

    await vault.write.setSkillGameType([10, true], { account: owner.account });
    await vault.write.createDuel([player1.account.address, player2.account.address, 10, 1], {
      account: operator.account,
    });

    await vault.write.requestDuelSeed([1n], {
      account: operator.account,
      value: parseUnits('0.02', 18),
    });

    const duel = await vault.read.duels([1n]);
    await vrfCoordinator.write.fulfillRandomSeed([
      vault.address,
      duel[DUEL_FIELD.vrfRequestHash],
      42n,
    ]);

    // After fulfillment, the seed is stored - another request should fail
    await assert.rejects(
      vault.write.requestDuelSeed([1n], {
        account: operator.account,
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

  it('requestDuelSeed reverts on not skill game (NotSkillGame)', async () => {
    const { vault, operator, player1, player2 } = await withDepositsFixture();

    // gameType 0 (CoinFlip) is NOT a skill game
    await vault.write.createDuel(
      [player1.account.address, player2.account.address, 0, 1],
      { account: operator.account, value: parseUnits('0.02', 18) },
    );

    await assert.rejects(
      vault.write.requestDuelSeed([1n], {
        account: operator.account,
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

  // ─── fulfillExternalSeed security tests (Fix 1) ────────────────────

  it('fulfillExternalSeed reverts on double skill-fulfill (DrawSeedAlreadyStored)', async () => {
    const { vault, vrfCoordinator, operator, owner, player1, player2 } =
      await withDepositsFixture();

    // Mark game type 20 as a skill game
    await vault.write.setSkillGameType([20, true], { account: owner.account });

    // Create a skill-game duel - no VRF request yet
    await vault.write.createDuel(
      [player1.account.address, player2.account.address, 20, 1],
      { account: operator.account },
    );

    // First external seed - succeeds
    await vault.write.fulfillExternalSeed([1n, 42n], { account: operator.account });

    // Second external seed on the same stored skill duel - must fail
    await assert.rejects(
      vault.write.fulfillExternalSeed([1n, 99n], { account: operator.account }),
      (err: unknown) => {
        assert.ok(
          (err as Error).message.includes('DrawSeedAlreadyStored'),
          `Expected DrawSeedAlreadyStored, got: ${(err as Error).message}`,
        );
        return true;
      },
    );
  });

  it('fulfillExternalSeed reverts when VRF request is outstanding (DrawSeedAlreadyRequested)', async () => {
    const { vault, vrfCoordinator, operator, owner, player1, player2, publicClient } =
      await withDepositsFixture();

    // Mark game type 20 as a skill game
    await vault.write.setSkillGameType([20, true], { account: owner.account });

    // Create a skill-game duel
    await vault.write.createDuel(
      [player1.account.address, player2.account.address, 20, 1],
      { account: operator.account },
    );

    // Operator requests VRF seed - creates an outstanding vrfRequestHash
    await vault.write.requestDuelSeed([1n], {
      account: operator.account,
      value: parseUnits('0.02', 18),
    });

    const duel = await vault.read.duels([1n]);
    assert.notEqual(
      duel[DUEL_FIELD.vrfRequestHash],
      zeroHash,
      'vrfRequestHash should be set after requestDuelSeed',
    );

    // External seed attempt while VRF is pending - must fail
    await assert.rejects(
      vault.write.fulfillExternalSeed([1n, 42n], { account: operator.account }),
      (err: unknown) => {
        assert.ok(
          (err as Error).message.includes('DrawSeedAlreadyRequested'),
          `Expected DrawSeedAlreadyRequested, got: ${(err as Error).message}`,
        );
        return true;
      },
    );
  });

  // ─── Late/duplicate VRF callback (Fix 2) ──────────────────────────

  it('duplicate VRF callback on skill duel preserves the first seed', async () => {
    const base = await skillGameFixture();

    // Create a skill-game duel
    await base.vault.write.createDuel(
      [base.player1.account.address, base.player2.account.address, CHESS_GAME_TYPE, 1],
      { account: base.operator.account },
    );

    // Request the VRF seed (lazy request populates vrfRequestHash + mapping)
    await base.vault.write.requestDuelSeed([1n], {
      account: base.operator.account,
      value: parseUnits('0.02', 18),
    });

    const duel = await base.vault.read.duels([1n]);
    const reqHash = duel[DUEL_FIELD.vrfRequestHash];
    assert.notEqual(reqHash, zeroHash, 'VRF hash must be set after requestDuelSeed');

    // First callback - stores seed = 42
    await base.vrfCoordinator.write.fulfillRandomSeed([
      base.vault.address,
      reqHash,
      42n,
    ]);

    let duelAfterFirst = await base.vault.read.duels([1n]);
    assert.equal(duelAfterFirst[8], 42n); // drawSeed = 42
    assert.equal(duelAfterFirst[9], true); // drawSeedStored = true

    // Second callback with a different seed - must be ignored (seed 42 preserved)
    await base.vrfCoordinator.write.fulfillRandomSeed([
      base.vault.address,
      reqHash,
      99n,
    ]);

    const duelAfterSecond = await base.vault.read.duels([1n]);
    assert.equal(duelAfterSecond[8], 42n, 'drawSeed must still be 42 after duplicate callback');
    assert.equal(duelAfterSecond[9], true, 'drawSeedStored must remain true');
  });

  it('requestDuelSeed reverts on non-active duel (DuelNotActive)', async () => {
    const { vault, owner, operator, player1, player2, testClient } = await withDepositsFixture();

    await vault.write.setSkillGameType([10, true], { account: owner.account });
    await vault.write.createDuel([player1.account.address, player2.account.address, 10, 1], {
      account: operator.account,
    });

    // Advance blocks past CANCEL_DELAY (300) so cancel works
    await testClient.mine({ blocks: 301 });
    await vault.write.cancelDuel([1n], {
      account: player1.account,
    });

    await assert.rejects(
      vault.write.requestDuelSeed([1n], {
        account: operator.account,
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
});