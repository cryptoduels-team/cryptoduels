import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseUnits } from 'viem';
import { withDepositsFixture } from '../helpers/fixtures.js';
import { INSTANT_GAME_TYPES } from '@cryptoduels/shared/src/types/duel.js';

/**
 * Security: Self-match prevention.
 *
 * A self-duel (player vs themselves) would be exploitable:
 * - Player always "wins" their own money back, minus fees
 * - Could be used for fee-wash or to manipulate statistics
 * - The contract has an explicit SelfDuel(address) error for this
 */

describe('Security: Self-Match Prevention', () => {
  it('createDuel(player, player, ...) reverts with SelfDuel error', async () => {
    const { vault, player1, operator } = await withDepositsFixture();

    await assert.rejects(
      vault.write.createDuel([player1.account.address, player1.account.address, 0, 1], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      }),
      (err: unknown) => {
        assert.ok(
          (err as Error).message.includes('SelfDuel'),
          `Expected SelfDuel error, got: ${(err as Error).message}`,
        );
        return true;
      },
    );
  });

  it('operator cannot match same address against itself (any tier, any gameType)', async () => {
    const { vault, player1, operator } = await withDepositsFixture();

    // Try different tiers
    for (const tierId of [1, 2, 3]) {
      await assert.rejects(
        vault.write.createDuel([player1.account.address, player1.account.address, 0, tierId], {
          account: operator.account,
          value: parseUnits('0.02', 18),
        }),
        (err: unknown) => {
          assert.ok(
            (err as Error).message.includes('SelfDuel'),
            `Expected SelfDuel for tier ${tierId}, got: ${(err as Error).message}`,
          );
          return true;
        },
      );
    }

    // Try all instant game types
    for (const gameType of [...INSTANT_GAME_TYPES]) {
      await assert.rejects(
        vault.write.createDuel([player1.account.address, player1.account.address, gameType, 1], {
          account: operator.account,
          value: parseUnits('0.02', 18),
        }),
        (err: unknown) => {
          assert.ok(
            (err as Error).message.includes('SelfDuel'),
            `Expected SelfDuel for gameType ${gameType}, got: ${(err as Error).message}`,
          );
          return true;
        },
      );
    }

    // Verify no state was corrupted — player should have full balance, no duel
    const balance = await vault.read.balances([player1.account.address]);
    assert.equal(
      balance,
      parseUnits('100', 6),
      'Balance should be unchanged after rejected self-duels',
    );
    assert.equal(await vault.read.inDuel([player1.account.address]), false);
    assert.equal(await vault.read.duelCounter(), 0n, 'No duels should have been created');
  });
});
