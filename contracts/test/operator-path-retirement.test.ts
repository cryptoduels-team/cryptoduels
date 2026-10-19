/**
 * Tests for ADR-0022 operator retirement: one-way switch to disable
 * the operator's `createDuel` path before player-funded AA lands.
 *
 * Storage: `operatorDuelCreationDisabled` appended at slot 27, gap shrunk 24→23.
 * Error: `OperatorDuelCreationDisabledError()` in `createDuel` when switch is on.
 * Event: `OperatorDuelCreationDisabled(address indexed admin)` on disable.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeEventLog, parseUnits } from 'viem';
import { DUEL_FIELD, DuelStatus, GameType, TIER_1 } from './helpers/constants.js';
import { type DeployFixture, deployFixture } from './helpers/fixtures.js';

// ─── Helpers ──────────────────────────────────────────────────────────

/** Deploy + deposit only — no active duels. */
async function deployWithDeposits(): Promise<DeployFixture> {
  const base = await deployFixture();
  const amount = parseUnits('100', 6);

  await base.vault.write.deposit([amount], { account: base.player1.account });
  await base.vault.write.deposit([amount], { account: base.player2.account });

  return base;
}

/** Deploy + deposit + create an operator-path duel, return fixture. */
async function deployWithOperatorDuel(): Promise<DeployFixture> {
  const base = await deployWithDeposits();

  // Create a duel via operator path
  const hash = await base.vault.write.createDuel(
    [base.player1.account.address, base.player2.account.address, GameType.CoinFlip, TIER_1.id],
    { account: base.operator.account, value: parseUnits('0.02', 18) },
  );
  await base.publicClient.waitForTransactionReceipt({ hash });
  await base.testClient.mine({ blocks: 1 });

  return base;
}

// ─── Tests ────────────────────────────────────────────────────────────

describe('operatorDuelCreationDisabled switch', () => {
  // ─── S1: Switch starts off ────────────────────────────────────────

  it('S1: operatorDuelCreationDisabled starts as false', async () => {
    const { vault } = await deployFixture();
    assert.equal(await vault.read.operatorDuelCreationDisabled(), false);
  });

  // ─── S2: createDuel works while off ─────────────────────────────────

  it('S2: createDuel works when switch is off (pre-disable)', async () => {
    const { vault, operator, player1, player2, publicClient } = await deployWithDeposits();

    // Create a duel — should succeed when switch is off.
    const hash = await vault.write.createDuel(
      [player1.account.address, player2.account.address, GameType.CoinFlip, TIER_1.id],
      { account: operator.account, value: parseUnits('0.02', 18) },
    );
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    assert.equal(receipt.status, 'success');

    const duel = await vault.read.duels([1n]);
    assert.equal(duel[DUEL_FIELD.status], DuelStatus.ACTIVE);
  });

  // ─── S3: createDuel reverts after disabling ─────────────────────────

  it('S3: createDuel reverts with OperatorDuelCreationDisabledError after disabling', async () => {
    const base = await deployWithOperatorDuel();
    const { vault, operator, player1, publicClient, owner } = base;

    // Disable the switch using the owner wallet
    const disableHash = await vault.write.disableOperatorDuelCreation({ account: owner.account });
    const disableReceipt = await publicClient.waitForTransactionReceipt({ hash: disableHash });

    // Verify the event was emitted
    const event = disableReceipt.logs.find((log: any) => {
      try {
        const decoded = decodeEventLog({
          abi: vault.abi,
          data: log.data,
          topics: log.topics,
        });
        return decoded.eventName === 'OperatorDuelCreationDisabled';
      } catch {
        return false;
      }
    });
    assert.ok(event, 'OperatorDuelCreationDisabled event must be emitted on disable');

    // Now createDuel should revert
    await assert.rejects(
      vault.write.createDuel(
        [player1.account.address, player1.account.address, GameType.CoinFlip, TIER_1.id],
        { account: operator.account, value: parseUnits('0.02', 18) },
      ),
      (err: unknown) => {
        assert.ok(
          (err as Error).message.includes('OperatorDuelCreationDisabledError'),
          `Expected OperatorDuelCreationDisabledError, got: ${err}`,
        );
        return true;
      },
    );
  });

  // ─── S4: Disabling twice — idempotent ──────────────────────────────

  it('S4: disabling twice is idempotent — second call succeeds silently', async () => {
    const base = await deployFixture();
    const { vault, publicClient, owner } = base;

    // First disable
    await vault.write.disableOperatorDuelCreation({ account: owner.account });
    assert.equal(await vault.read.operatorDuelCreationDisabled(), true);

    // Second disable — should not revert (idempotent)
    const hash2 = await vault.write.disableOperatorDuelCreation({ account: owner.account });
    const receipt2 = await publicClient.waitForTransactionReceipt({ hash: hash2 });

    // Verify the switch is still true (no state corruption)
    assert.equal(await vault.read.operatorDuelCreationDisabled(), true);
    // Success = no revert on second call
    assert.equal(receipt2.status, 'success');
  });

  // ─── S5: Only DEFAULT_ADMIN can disable ─────────────────────────────

  it('S5: only DEFAULT_ADMIN_ROLE can disable', async () => {
    const { vault, outsider, testClient } = await deployFixture();

    await testClient.mine({ blocks: 1 });

    await assert.rejects(
      vault.write.disableOperatorDuelCreation({ account: outsider.account }),
      (err: unknown) => {
        assert.ok(
          (err as Error).message.includes('AccessControlUnauthorizedAccount'),
          `Expected AccessControlUnauthorizedAccount, got: ${err}`,
        );
        return true;
      },
    );
  });

  // ─── S6: Other functions still work after disable ───────────────────

  it('S6: deposit, withdraw, emergencyCancel keep working after disable', async () => {
    const base = await deployWithOperatorDuel();
    const { vault, operator, player1, player2, publicClient, testClient, owner } = base;

    // Disable the operator's createDuel
    await vault.write.disableOperatorDuelCreation({ account: owner.account });

    // deposit works — deposit more to player2
    await vault.write.deposit([parseUnits('50', 6)], { account: player2.account });

    // withdraw works
    await vault.write.withdraw([parseUnits('20', 6)], { account: player1.account });

    // emergencyCancel works (duel 1 is ACTIVE, need to wait for timeout)
    // Default emergencyTimeoutBlocks = 300. Duel 1 was created a few blocks ago.
    await testClient.mine({ blocks: 305 });
    const cancelHash = await vault.write.emergencyCancel([1n], { account: operator.account });
    const cancelReceipt = await publicClient.waitForTransactionReceipt({ hash: cancelHash });

    const duel = await vault.read.duels([1n]);
    assert.equal(duel[DUEL_FIELD.status], DuelStatus.CANCELLED);

    // Verify EmergencyCancelled event was emitted
    const event = cancelReceipt.logs.find((log: any) => {
      try {
        const decoded = decodeEventLog({
          abi: vault.abi,
          data: log.data,
          topics: log.topics,
        });
        return decoded.eventName === 'EmergencyCancelled';
      } catch {
        return false;
      }
    });
    assert.ok(event, 'EmergencyCancelled event must be emitted');

    // inDuel cleared
    assert.equal(await vault.read.inDuel([player1.account.address]), false);
    assert.equal(await vault.read.inDuel([player2.account.address]), false);

    // emergencyCancel on non-active duel should revert
    await assert.rejects(
      vault.write.emergencyCancel([1n], { account: operator.account }),
      (err: unknown) => {
        assert.ok(
          (err as Error).message.includes('DuelNotActive'),
          `Expected DuelNotActive, got: ${err}`,
        );
        return true;
      },
    );
  });

  // ─── S7: Switch cannot be turned back on ────────────────────────────

  it('S7: no re-enable function exists (ABI inspection)', async () => {
    const { vault } = await deployFixture();

    const abi = vault.abi as any[];
    const hasReenable = abi.some(
      (item: any) =>
        item.type === 'function' &&
        (item.name === 'enableOperatorDuelCreation' ||
          item.name === 'reenableOperatorDuelCreation' ||
          item.name === 'setOperatorDuelCreationEnabled' ||
          item.name === 'operatorDuelCreationEnabled' ||
          item.name === 'undoDisableOperatorDuelCreation'),
    );

    assert.equal(
      hasReenable,
      false,
      'A re-enable function exists — this violates the one-way switch design (ADR-0022)',
    );
  });

  // ─── S8: isOperatorDuelCreationDisabled view ────────────────────────

  it('S8: isOperatorDuelCreationDisabled returns correct value', async () => {
    const base = await deployFixture();
    const { vault, owner } = base;

    assert.equal(await vault.read.isOperatorDuelCreationDisabled(), false);
    await vault.write.disableOperatorDuelCreation({ account: owner.account });
    assert.equal(await vault.read.isOperatorDuelCreationDisabled(), true);
  });

  // ─── S9: Accounting invariant preserved after disable ───────────────

  it('S9: accounting invariant preserved after disable (no state corruption)', async () => {
    const base = await deployWithOperatorDuel();
    const { vault, usdc, owner, player1, player2, feeRON, feeTreasury, feeOps } = base;

    // Disable
    await vault.write.disableOperatorDuelCreation({ account: owner.account });

    // Do non-operator operations
    await vault.write.deposit([parseUnits('30', 6)], { account: player2.account });
    await vault.write.withdraw([parseUnits('10', 6)], { account: player1.account });

    // Verify accounting invariant
    let sumBalances = 0n;
    sumBalances += await vault.read.balances([player1.account.address]);
    sumBalances += await vault.read.balances([player2.account.address]);
    const escrow = await vault.read.totalEscrow();
    let sumFees = 0n;
    sumFees += await vault.read.accumulatedFees([feeRON.account.address]);
    sumFees += await vault.read.accumulatedFees([feeTreasury.account.address]);
    sumFees += await vault.read.accumulatedFees([feeOps.account.address]);
    const contractUsdc = await usdc.read.balanceOf([vault.address]);

    assert.equal(
      sumBalances + escrow + sumFees,
      contractUsdc,
      `INVARIANT VIOLATED after disable: ${sumBalances} + ${escrow} + ${sumFees} != ${contractUsdc}`,
    );
  });
});
