/**
 * Break-glass balance gate — the absolute floor the `duelsServable` alert
 * deliberately does not cover (B7, repo-side half).
 *
 * Why a second threshold exists: `duelsServable < 2000` measures the VRF
 * fulfilment runway. `emergencyCancel` is a different consumer with a
 * different cost: it must never depend on the duelsServable threshold, because
 * the scenario it guards (operator nearly dry, disputes pending) is precisely
 * the one where fulfilment well-being says nothing about the cancel path.
 * The runbook calls for an absolute minimum reserved for break-glass.
 *
 * Pure functions + constants so the monitor, the alert payload, the Axiom
 * monitor spec and these tests share one definition.
 */

import { parseEther } from 'viem';

/**
 * Absolute RON floor for break-glass (`emergencyCancel` + residual fees).
 *
 * Calibration: the same runbook measured 0.002226 RON per VRF fulfilment; a
 * cancel is a comparable single transfer-class tx (state change + one refund
 * per player). The floor reserves gas for a small number of cancels plus
 * noise, NOT for sustained operation — sustained operation is the
 * duelsServable alert's job. 0.1 RON ≈ 45 fulfilments ≈ 5+ cancels with
 * slack; below it, break-glass is not assured.
 */
export const BREAK_GLASS_MIN_WEI = parseEther('0.1');

/**
 * Whether the balance still guarantees break-glass capacity.
 *
 * Pure; degrades to false for degenerate inputs (negative balance) since the
 * safe direction is "cannot guarantee".
 */
export function breakGlassAssured(
  balanceWei: bigint,
  floorWei: bigint = BREAK_GLASS_MIN_WEI,
): boolean {
  return balanceWei >= floorWei;
}

/**
 * The logger action emitted when break-glass capacity is lost.
 *
 * The Axiom monitor spec adds its own alert on this action, so the string is
 * exported (the alert-contract gate R1 verifies the query tokens against
 * emitted actions like this one).
 */
export const BREAK_GLASS_LOST_ACTION = 'balance:break_glass_lost';
