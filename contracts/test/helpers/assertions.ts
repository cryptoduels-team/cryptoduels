import assert from 'node:assert/strict';
import { type Abi, decodeEventLog } from 'viem';
import type { deployFixture } from './fixtures.js';

type Fixture = Awaited<ReturnType<typeof deployFixture>>;

/**
 * Verifies the vault's global accounting invariant:
 *
 *   sum(balances[]) + totalEscrow + sum(accumulatedFees[]) == USDC.balanceOf(vault)
 *
 * This is the `INV-Accounting` property formalized in
 * `docs/constitutions/VAULT-CONSTITUTION.md` §1. A violation means funds are
 * created or destroyed — both are catastrophic custodian failures.
 *
 * Usage (all call sites pass explicit lists — no auto-discovery):
 *
 *   await assertAccountingInvariant({
 *     vault, usdc,
 *     players:      [player1.account.address, player2.account.address],
 *     feeReceivers: [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
 *   });
 */
export async function assertAccountingInvariant(opts: {
  vault: Fixture['vault'];
  usdc: Fixture['usdc'];
  players: readonly string[];
  feeReceivers: readonly string[];
}): Promise<void> {
  const { vault, usdc, players, feeReceivers } = opts;

  // Reads in parallel — the calls are independent and N can grow.
  const [balances, escrow, fees, contractUsdc] = await Promise.all([
    Promise.all(players.map((p) => vault.read.balances([p as `0x${string}`]))),
    vault.read.totalEscrow(),
    Promise.all(feeReceivers.map((r) => vault.read.accumulatedFees([r as `0x${string}`]))),
    usdc.read.balanceOf([vault.address]),
  ]);

  const sumBalances = balances.reduce((acc, b) => acc + b, 0n);
  const sumFees = fees.reduce((acc, f) => acc + f, 0n);

  assert.equal(
    sumBalances + escrow + sumFees,
    contractUsdc,
    `INV-Accounting violated: balances(${sumBalances}) + escrow(${escrow}) + fees(${sumFees}) = ${sumBalances + escrow + sumFees} != USDC(${contractUsdc})`,
  );
}

/**
 * CEI log-order contract (Engram #1559): the resolution event of any duel
 * settlement path must land BEFORE the first `FeesAccumulated` event, so any
 * future external interaction inside fee distribution cannot run before the
 * state-change event is on chain.
 *
 * Single source of truth shared by the three settlement-path tests
 * (VRF chance, resolveSkillDuel, resolveSkillDraw).
 */
export function assertCEIOrder(opts: {
  receipt: { logs: readonly { data: `0x${string}`; topics: readonly `0x${string}`[] }[] };
  vaultAbi: Abi;
  resolutionEvent: string;
}): void {
  const { receipt, vaultAbi, resolutionEvent } = opts;

  let resolvedIdx = -1;
  let firstFeeIdx = -1;
  for (let i = 0; i < receipt.logs.length; i++) {
    try {
      const decoded = decodeEventLog({
        abi: vaultAbi,
        data: receipt.logs[i].data,
        topics: receipt.logs[i].topics as [`0x${string}`, ...Array<`0x${string}`>],
      });
      if (decoded.eventName === resolutionEvent && resolvedIdx < 0) resolvedIdx = i;
      if (decoded.eventName === 'FeesAccumulated' && firstFeeIdx < 0) firstFeeIdx = i;
    } catch {
      // Non-vault log, skip.
    }
  }
  assert.ok(resolvedIdx >= 0, `${resolutionEvent} event should be present`);
  assert.ok(firstFeeIdx >= 0, 'At least one FeesAccumulated event should be present');
  assert.ok(
    resolvedIdx < firstFeeIdx,
    `CEI violation: ${resolutionEvent} (idx ${resolvedIdx}) should emit BEFORE FeesAccumulated (idx ${firstFeeIdx})`,
  );
}
