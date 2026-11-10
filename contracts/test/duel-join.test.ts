/**
 * Tests for ADR-0022 slice 2b: joinDuel — the second player joins an open
 * duel intent, pays the VRF fee in RON, and the duel is created without the
 * operator.
 *
 * Covers: happy path (chance + skill), VRF fee check, creator join
 * protection, expiry, cancellation, double-join, insufficient balance,
 * pause, third-party, accounting invariant, unique duel IDs.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeEventLog, parseUnits, toHex } from 'viem';
import { Artifact_CryptoDuelsVault } from '../generated/artifacts/CryptoDuelsVault.js';
import { DUEL_FIELD, DuelStatus, GameType, INTENT_FIELD, TIER_1 } from './helpers/constants.js';
import { deployFixture, withDepositsFixture } from './helpers/fixtures.js';

/** Extract intentId from a DuelIntentCreated event in the tx receipt. */
function getIntentId(receipt: Awaited<ReturnType<any['waitForTransactionReceipt']>>): bigint {
  const events = receipt.logs
    .map((l: any) => {
      try {
        return decodeEventLog({
          data: l.data,
          topics: l.topics,
          abi: Artifact_CryptoDuelsVault.abi,
        });
      } catch {
        return null;
      }
    })
    .filter(
      (e: any): e is NonNullable<typeof e> => e !== null && e.eventName === 'DuelIntentCreated',
    );
  assert.ok(events.length >= 1, 'DuelIntentCreated event emitted');
  return BigInt(events[0].args.intentId);
}

/** Extract duelId from a DuelCreated event in the tx receipt. */
function getDuelId(receipt: Awaited<ReturnType<any['waitForTransactionReceipt']>>): bigint {
  const events = receipt.logs
    .map((l: any) => {
      try {
        return decodeEventLog({
          data: l.data,
          topics: l.topics,
          abi: Artifact_CryptoDuelsVault.abi,
        });
      } catch {
        return null;
      }
    })
    .filter((e: any): e is NonNullable<typeof e> => e !== null && e.eventName === 'DuelCreated');
  assert.ok(events.length >= 1, 'DuelCreated event emitted');
  return BigInt(events[0].args.duelId);
}

// ─── 1. Happy path — chance game (CoinFlip) ──────────────────────────

describe('joinDuel — chance game (CoinFlip)', () => {
  it('happy path: escrow, duel creation, events, intent closed', async () => {
    const { vault, player1, player2, owner, publicClient } = await withDepositsFixture();

    // Ensure CoinFlip is a chance game (default)
    await vault.write.setSkillGameType([GameType.CoinFlip, false], { account: owner.account });

    // Player 1 creates an intent
    const createHash = await vault.write.createDuelIntent([GameType.CoinFlip, 1], {
      account: player1.account,
    });
    const createReceipt = await publicClient.waitForTransactionReceipt({ hash: createHash });
    const intentId = getIntentId(createReceipt);

    const creatorBalBefore = await vault.read.balances([player1.account.address]);
    const joinerBalBefore = await vault.read.balances([player2.account.address]);
    const escrowBefore = await vault.read.totalEscrow();

    // Vault balance before = 0 (no RON sent yet)
    assert.equal(
      await publicClient.getBalance({ address: vault.address }),
      0n,
      'vault native balance is zero before join',
    );

    const msgValue = 100_000_000_000_000_000n; // 0.1 RON for VRF

    // Player 2 joins with msg.value > 0
    const joinHash = await vault.write.joinDuel([intentId], {
      account: player2.account,
      value: msgValue,
    });
    const joinReceipt = await publicClient.waitForTransactionReceipt({ hash: joinHash });

    // --- Creator balance unchanged (already escrowed by intent) ---
    assert.equal(
      await vault.read.balances([player1.account.address]),
      creatorBalBefore,
      'creator balance unchanged after join',
    );

    // --- Joiner balance debited ---
    assert.equal(
      await vault.read.balances([player2.account.address]),
      joinerBalBefore - TIER_1.amount,
      'joiner balance debited by entry amount',
    );

    // --- Escrow increases by exactly joiner's entry ---
    assert.equal(
      await vault.read.totalEscrow(),
      escrowBefore + TIER_1.amount,
      'escrow increased by joiner entry',
    );
    // Total escrow = 2 × entry (creator from intent + joiner from join)
    assert.equal(
      await vault.read.totalEscrow(),
      TIER_1.amount * 2n,
      'total escrow = 2 × entry amount',
    );

    // --- msg.value forwarded to VRF coordinator — vault balance stays 0.
    //      The MockVRFCoordinator accepts msg.value and retains it;
    //      real Ronin VRF does the same (fee is the coordinator's revenue).
    assert.equal(
      await publicClient.getBalance({ address: vault.address }),
      0n,
      'vault native balance is 0 after forwarding msg.value to coordinator',
    );

    // --- Duel created and ACTIVE ---
    const duelId = getDuelId(joinReceipt);
    assert.ok(duelId > 0n, 'duelId > 0');

    const duel = await vault.read.duels([duelId]);
    assert.equal(
      duel[DUEL_FIELD.player1].toLowerCase(),
      player1.account.address.toLowerCase(),
      'player1 is creator',
    );
    assert.equal(
      duel[DUEL_FIELD.player2].toLowerCase(),
      player2.account.address.toLowerCase(),
      'player2 is joiner',
    );
    assert.equal(duel[DUEL_FIELD.amount], TIER_1.amount, 'amount matches tier');
    assert.equal(Number(duel[DUEL_FIELD.gameType]), GameType.CoinFlip, 'gameType is CoinFlip');
    assert.equal(Number(duel[DUEL_FIELD.tier]), 1, 'tier is 1');
    assert.equal(Number(duel[DUEL_FIELD.status]), DuelStatus.ACTIVE, 'status is ACTIVE');

    // --- inDuel set for both ---
    assert.equal(await vault.read.inDuel([player1.account.address]), true, 'player1 inDuel');
    assert.equal(await vault.read.inDuel([player2.account.address]), true, 'player2 inDuel');

    // --- VRF request hash is set ---
    assert.ok(
      duel[DUEL_FIELD.vrfRequestHash] !==
        '0x0000000000000000000000000000000000000000000000000000000000000000',
      'VRF request hash is set',
    );

    // --- vrfRequestToDuelId mapping ---
    assert.equal(
      await vault.read.vrfRequestToDuelId([duel[DUEL_FIELD.vrfRequestHash]]),
      duelId,
      'vrfRequestToDuelId maps to duelId',
    );

    // --- Intent closed and counter back to 0 ---
    const intent = await vault.read.readDuelIntent([intentId]);
    assert.equal(intent[INTENT_FIELD.open], false, 'intent.open is false after join');

    const countAfter = await vault.read.getOpenIntentCount([player1.account.address]);
    assert.equal(Number(countAfter), 0, '_openIntentCount back to 0');

    // --- Events ---
    const duelCreatedEvents = joinReceipt.logs
      .map((l: any) => {
        try {
          return decodeEventLog({
            data: l.data,
            topics: l.topics,
            abi: Artifact_CryptoDuelsVault.abi,
          });
        } catch {
          return null;
        }
      })
      .filter((e: any): e is NonNullable<typeof e> => e !== null && e.eventName === 'DuelCreated');
    assert.ok(duelCreatedEvents.length >= 1, 'DuelCreated event emitted');

    const consumedEvents: any[] = [];
    for (const l of joinReceipt.logs) {
      try {
        const e = decodeEventLog({
          data: l.data,
          topics: l.topics,
          abi: Artifact_CryptoDuelsVault.abi,
        });
        if ((e as any).eventName === 'DuelIntentConsumed') consumedEvents.push(e);
      } catch {
        /* skip */
      }
    }
    assert.ok(consumedEvents.length >= 1, 'DuelIntentConsumed event emitted');
    assert.equal(BigInt(consumedEvents[0].args.intentId), intentId, 'intentId in consumed event');
    assert.equal(BigInt(consumedEvents[0].args.duelId), duelId, 'duelId in consumed event');
    assert.equal(
      consumedEvents[0].args.joiner.toLowerCase(),
      player2.account.address.toLowerCase(),
      'joiner in consumed event',
    );
  });
});

// ─── 2. msg.value == 0 ────────────────────────────────────────────────

describe('joinDuel — zero msg.value', () => {
  it('reverts with VrfFeeRequired', async () => {
    const { vault, player1, player2, owner, publicClient } = await withDepositsFixture();
    await vault.write.setSkillGameType([GameType.CoinFlip, false], { account: owner.account });

    await vault.write.createDuelIntent([GameType.CoinFlip, 1], { account: player1.account });

    const vaultBalBefore = await publicClient.getBalance({ address: vault.address });
    const creatorBalBefore = await vault.read.balances([player1.account.address]);
    const joinerBalBefore = await vault.read.balances([player2.account.address]);
    const escrowBefore = await vault.read.totalEscrow();

    await assert.rejects(
      vault.write.joinDuel([0n], { account: player2.account, value: 0n }),
      /VrfFeeRequired/,
    );

    // Creator balance unchanged
    assert.equal(
      await vault.read.balances([player1.account.address]),
      creatorBalBefore,
      'creator balance unchanged',
    );
    // Joiner balance unchanged (reverted before debit)
    assert.equal(
      await vault.read.balances([player2.account.address]),
      joinerBalBefore,
      'joiner balance unchanged',
    );
    // Escrow unchanged
    assert.equal(await vault.read.totalEscrow(), escrowBefore, 'escrow unchanged after revert');
    // Vault balance unchanged
    assert.equal(
      await publicClient.getBalance({ address: vault.address }),
      vaultBalBefore,
      'vault native balance unchanged after revert',
    );
  });
});

// ─── 3. Creator joins own intent ──────────────────────────────────────

describe('joinDuel — own intent', () => {
  it('reverts with CannotJoinOwnIntent', async () => {
    const { vault, player1, owner } = await withDepositsFixture();
    await vault.write.setSkillGameType([GameType.CoinFlip, false], { account: owner.account });

    await vault.write.createDuelIntent([GameType.CoinFlip, 1], { account: player1.account });

    await assert.rejects(
      vault.write.joinDuel([0n], { account: player1.account, value: 100_000_000_000_000_000n }),
      /CannotJoinOwnIntent/,
    );
  });
});

// ─── 4. Expired intent ────────────────────────────────────────────────

describe('joinDuel — expired intent', () => {
  it('reverts with IntentNotOpen after explicit expire', async () => {
    const { vault, player1, player2, owner, testClient } = await withDepositsFixture();
    await vault.write.setSkillGameType([GameType.CoinFlip, false], { account: owner.account });

    await vault.write.createDuelIntent([GameType.CoinFlip, 1], { account: player1.account });

    // Warp past TTL
    await testClient.request({ method: 'evm_increaseTime', params: [toHex(65n)] });
    await testClient.mine({ blocks: 1 });

    // Anyone can expire, then join attempt fails
    await vault.write.expireDuelIntent([0n], { account: player2.account });

    // Now the intent is closed, join reverts with IntentNotOpen
    await assert.rejects(
      vault.write.joinDuel([0n], { account: player2.account, value: 100_000_000_000_000_000n }),
      /IntentNotOpen/,
    );
  });
});

// ─── 4b. Open-but-expired intent ──────────────────────────────────────

describe('joinDuel — open-but-expired intent', () => {
  it('reverts with IntentExpired and intent stays open', async () => {
    const { vault, player1, player2, owner, testClient, publicClient } =
      await withDepositsFixture();
    await vault.write.setSkillGameType([GameType.CoinFlip, false], { account: owner.account });

    // Player 1 creates an intent
    const hash = await vault.write.createDuelIntent([GameType.CoinFlip, 1], {
      account: player1.account,
    });
    await publicClient.waitForTransactionReceipt({ hash });

    // Vault balance before = 0
    assert.equal(
      await publicClient.getBalance({ address: vault.address }),
      0n,
      'vault native balance is zero before expiry',
    );

    // Warp past TTL WITHOUT calling expireDuelIntent
    await testClient.request({ method: 'evm_increaseTime', params: [toHex(65n)] });
    await testClient.mine({ blocks: 1 });

    // Intent is still open (nobody called expire)
    const intentOpenBefore = await vault.read.readDuelIntent([0n]);
    assert.equal(intentOpenBefore[5], true, 'intent is still open after TTL');

    // Join attempt fails with IntentExpired (not IntentNotOpen)
    await assert.rejects(
      vault.write.joinDuel([0n], { account: player2.account, value: 100_000_000_000_000_000n }),
      /IntentExpired/,
    );

    // Intent stays open
    const intentOpenAfter = await vault.read.readDuelIntent([0n]);
    assert.equal(intentOpenAfter[5], true, 'intent is still open after join revert');

    // Vault balance unchanged
    assert.equal(
      await publicClient.getBalance({ address: vault.address }),
      0n,
      'vault native balance unchanged after revert',
    );

    // Creator can still expire the intent
    await vault.write.expireDuelIntent([0n], { account: player1.account });
    const intentFinal = await vault.read.readDuelIntent([0n]);
    assert.equal(intentFinal[5], false, 'intent is closed after expire');
  });
});

// ─── 5. Cancelled intent ──────────────────────────────────────────────

describe('joinDuel — cancelled intent', () => {
  it('reverts with IntentNotOpen', async () => {
    const { vault, player1, player2, owner } = await withDepositsFixture();
    await vault.write.setSkillGameType([GameType.CoinFlip, false], { account: owner.account });

    await vault.write.createDuelIntent([GameType.CoinFlip, 1], { account: player1.account });

    // Cancel by creator
    await vault.write.cancelDuelIntent([0n], { account: player1.account });

    // Join attempt fails — intent is closed
    await assert.rejects(
      vault.write.joinDuel([0n], { account: player2.account, value: 100_000_000_000_000_000n }),
      /IntentNotOpen/,
    );
  });
});

// ─── 6. Double join ───────────────────────────────────────────────────

describe('joinDuel — double join', () => {
  it('first join succeeds, second join reverts with IntentNotOpen', async () => {
    const { vault, player1, player2, owner, publicClient } = await withDepositsFixture();
    await vault.write.setSkillGameType([GameType.CoinFlip, false], { account: owner.account });

    // Create intent for player1
    const createHash = await vault.write.createDuelIntent([GameType.CoinFlip, 1], {
      account: player1.account,
    });
    const createReceipt = await publicClient.waitForTransactionReceipt({ hash: createHash });
    const intentId = getIntentId(createReceipt);

    // First join by player2 succeeds
    await vault.write.joinDuel([intentId], {
      account: player2.account,
      value: 100_000_000_000_000_000n,
    });

    // Second join by player1 fails — intent is now closed
    await assert.rejects(
      vault.write.joinDuel([intentId], {
        account: player1.account,
        value: 100_000_000_000_000_000n,
      }),
      /IntentNotOpen/,
    );
  });
});

// ─── 7. Insufficient balance ──────────────────────────────────────────

describe('joinDuel — insufficient balance', () => {
  it('reverts with InsufficientBalance and leaves intent open', async () => {
    const { vault, player1, player2, owner, publicClient, testClient } = await deployFixture();
    await vault.write.setSkillGameType([GameType.CoinFlip, false], { account: owner.account });

    // Player 1 deposits and creates intent
    await vault.write.deposit([TIER_1.amount], { account: player1.account });
    const hash1 = await vault.write.createDuelIntent([GameType.CoinFlip, 1], {
      account: player1.account,
    });
    const receipt1 = await publicClient.waitForTransactionReceipt({ hash: hash1 });
    const intentId = getIntentId(receipt1);

    // Player 2 has no deposit — insufficient balance
    const escrowBefore = await vault.read.totalEscrow();
    const countBefore = await vault.read.getOpenIntentCount([player1.account.address]);

    // Warp time so if there was any timing issue, the intent is still open
    await testClient.request({ method: 'evm_increaseTime', params: [toHex(5n)] });
    await testClient.mine({ blocks: 1 });

    await assert.rejects(
      vault.write.joinDuel([intentId], {
        account: player2.account,
        value: 100_000_000_000_000_000n,
      }),
      /InsufficientBalance/,
    );

    // Intent is still open
    const countAfter = await vault.read.getOpenIntentCount([player1.account.address]);
    assert.equal(Number(countAfter), Number(countBefore), '_openIntentCount unchanged');

    const intent = await vault.read.readDuelIntent([intentId]);
    assert.equal(intent[INTENT_FIELD.open], true, 'intent.open is still true');
    assert.equal(await vault.read.totalEscrow(), escrowBefore, 'escrow unchanged');
  });
});

// ─── 8. Pause behavior ────────────────────────────────────────────────

describe('joinDuel — pause behavior', () => {
  it('paused blocks join but creator can still cancel', async () => {
    const { vault, player1, player2, owner, publicClient } = await withDepositsFixture();
    await vault.write.setSkillGameType([GameType.CoinFlip, false], { account: owner.account });

    const hash = await vault.write.createDuelIntent([GameType.CoinFlip, 1], {
      account: player1.account,
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash: hash });
    const intentId = getIntentId(receipt);

    // Pause
    await vault.write.pause({ account: owner.account });

    // Join blocked
    await assert.rejects(
      vault.write.joinDuel([intentId], {
        account: player2.account,
        value: 100_000_000_000_000_000n,
      }),
      /EnforcedPause/,
    );

    // Creator can still cancel
    const cancelHash = await vault.write.cancelDuelIntent([intentId], {
      account: player1.account,
    });
    assert.ok(
      typeof cancelHash === 'string' && cancelHash.startsWith('0x'),
      'cancelDuelIntent returns tx hash',
    );

    const intent = await vault.read.readDuelIntent([intentId]);
    assert.equal(intent[INTENT_FIELD.open], false, 'intent.open is false after cancel');
  });
});

// ─── 9. Insufficient joiner balance (creator has plenty) ──────────────

describe('joinDuel — joiner has zero balance', () => {
  it('creator has ample balance, joiner has zero — reverts InsufficientBalance', async () => {
    const { vault, player1, player2, owner } = await deployFixture();
    await vault.write.setSkillGameType([GameType.CoinFlip, false], { account: owner.account });

    // Creator deposits plenty
    await vault.write.deposit([parseUnits('100', 6)], { account: player1.account });
    // Joiner has zero balance (no deposit)

    await vault.write.createDuelIntent([GameType.CoinFlip, 1], { account: player1.account });

    await assert.rejects(
      vault.write.joinDuel([0n], {
        account: player2.account,
        value: 100_000_000_000_000_000n,
      }),
      /InsufficientBalance/,
    );
  });
});

// ─── 10. Accounting invariant ─────────────────────────────────────────

describe('joinDuel — accounting invariant', () => {
  it('post-join: sum(balances) + totalEscrow == USDC.balanceOf(vault)', async () => {
    const { vault, player1, player2, owner, publicClient, usdc } = await withDepositsFixture();

    const p1Addr = player1.account.address;
    const p2Addr = player2.account.address;

    // Create intent + join (skill game — msg.value == 0)
    await vault.write.setSkillGameType([GameType.RockPaperScissors, true], {
      account: owner.account,
    });
    const createHash = await vault.write.createDuelIntent([GameType.RockPaperScissors, 1], {
      account: player1.account,
    });
    await publicClient.waitForTransactionReceipt({ hash: createHash });

    await vault.write.joinDuel([0n], {
      account: player2.account,
      value: 0n,
    });

    // Verify invariant after join (before resolution):
    // - Both players' entry amounts are escrowed
    // - No fees yet (not resolved)
    const p1Bal = await vault.read.balances([p1Addr]);
    const p2Bal = await vault.read.balances([p2Addr]);
    const escrow = await vault.read.totalEscrow();
    const vaultUsdc = await usdc.read.balanceOf([vault.address]);

    assert.equal(
      p1Bal + p2Bal + escrow,
      vaultUsdc,
      'ACCOUNTING INVARIANT holds (balances + escrow == vault USDC)',
    );
  });
});

// ─── 11. Unique duel IDs ──────────────────────────────────────────────

describe('joinDuel — unique duel IDs', () => {
  it('a player already in a duel cannot open or join a second one', async () => {
    const { vault, player1, player2, owner, publicClient } = await withDepositsFixture();

    // Skill games keep msg.value at zero for this fixture.
    await vault.write.setSkillGameType([GameType.RockPaperScissors, true], {
      account: owner.account,
    });

    // Both intents exist first: an open intent does not put anyone in a duel.
    const hash1 = await vault.write.createDuelIntent([GameType.RockPaperScissors, 1], {
      account: player1.account,
    });
    const receipt1 = await publicClient.waitForTransactionReceipt({ hash: hash1 });
    const intentId1 = getIntentId(receipt1);
    const hash2 = await vault.write.createDuelIntent([GameType.RockPaperScissors, 1], {
      account: player1.account,
    });
    const receipt2 = await publicClient.waitForTransactionReceipt({ hash: hash2 });
    const intentId2 = getIntentId(receipt2);

    // Duel 1: player2 joins the first intent.
    await vault.write.joinDuel([intentId1], { account: player2.account, value: 0n });

    // Joining the second must now revert: both players already have a live
    // duel. Without this guard a player could be escrowed in two duels at once,
    // which is exactly what the inDuel flag exists to prevent.

    await assert.rejects(
      vault.write.joinDuel([intentId2], { account: player2.account, value: 0n }),
      /PlayerInDuel/,
    );

    // And a player inside a duel cannot open another one.
    await assert.rejects(
      vault.write.createDuelIntent([GameType.RockPaperScissors, 1], { account: player1.account }),
      /PlayerInDuel/,
    );
  });
});

// ─── 12. Skill game join ─────────────────────────────────────────────

describe('joinDuel — skill game (RPS)', () => {
  it('joinDuel works for skill games with msg.value == 0', async () => {
    const { vault, player1, player2, owner, publicClient } = await withDepositsFixture();
    await vault.write.setSkillGameType([GameType.RockPaperScissors, true], {
      account: owner.account,
    });

    const hash = await vault.write.createDuelIntent([GameType.RockPaperScissors, 1], {
      account: player1.account,
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash: hash });
    const intentId = getIntentId(receipt);

    // Vault balance before = 0
    assert.equal(
      await publicClient.getBalance({ address: vault.address }),
      0n,
      'vault native balance is zero before join',
    );

    const joinHash = await vault.write.joinDuel([intentId], {
      account: player2.account,
      value: 0n,
    });
    const joinReceipt = await publicClient.waitForTransactionReceipt({ hash: joinHash });

    const duelId = getDuelId(joinReceipt);
    const duel = await vault.read.duels([duelId]);
    assert.equal(Number(duel[DUEL_FIELD.gameType]), GameType.RockPaperScissors, 'gameType is RPS');
    assert.equal(Number(duel[DUEL_FIELD.status]), DuelStatus.ACTIVE, 'status is ACTIVE');
    // Skill games: vrfRequestHash is bytes32(0) — seed requested lazily
    assert.equal(
      duel[DUEL_FIELD.vrfRequestHash],
      '0x0000000000000000000000000000000000000000000000000000000000000000',
      'skill game VRF hash is zero',
    );

    // Vault balance still zero (no RON sent)
    assert.equal(
      await publicClient.getBalance({ address: vault.address }),
      0n,
      'vault native balance is zero after skill join with msg.value==0',
    );

    // Intent closed
    const intent = await vault.read.readDuelIntent([intentId]);
    assert.equal(intent[INTENT_FIELD.open], false, 'intent closed after skill game join');
  });
});

// ─── 13. Skill game rejects msg.value > 0 ─────────────────────────────

describe('joinDuel — skill game rejects msg.value > 0', () => {
  it('reverts with RonNotAcceptedForSkillGames and vault balance unchanged', async () => {
    const { vault, player1, player2, owner, publicClient } = await withDepositsFixture();
    await vault.write.setSkillGameType([GameType.RockPaperScissors, true], {
      account: owner.account,
    });

    await vault.write.createDuelIntent([GameType.RockPaperScissors, 1], {
      account: player1.account,
    });

    const vaultBalBefore = await publicClient.getBalance({ address: vault.address });

    await assert.rejects(
      vault.write.joinDuel([0n], {
        account: player2.account,
        value: 100_000_000_000_000_000n,
      }),
      /RonNotAcceptedForSkillGames/,
    );

    // Vault balance unchanged (no RON trapped)
    assert.equal(
      await publicClient.getBalance({ address: vault.address }),
      vaultBalBefore,
      'vault native balance unchanged after reject',
    );
  });
});
