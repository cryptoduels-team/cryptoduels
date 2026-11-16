/**
 * `servableDuels` — the unit the operator balance is actually judged in.
 *
 * An absolute RON threshold goes stale the moment gas moves; "how many duels
 * can I still serve" self-corrects when the cost constant is re-measured. These
 * tests pin the boundaries, including the two degenerate inputs that would
 * otherwise divide by zero or report a misleading count.
 */

import { parseEther } from 'viem';
import { describe, expect, it } from 'vitest';
import { servableDuels } from './balance-monitor.js';

const COST = parseEther('0.002226');

describe('servableDuels', () => {
  it('divides the balance by the measured fulfilment cost', () => {
    // 4.452 RON / 0.002226 = exactly 2000 duels.
    expect(servableDuels(parseEther('4.452'), COST)).toBe(2000);
  });

  it('rounds down: a partial duel cannot be served', () => {
    const justUnder = COST * 2n - 1n;
    expect(servableDuels(justUnder, COST)).toBe(1);
  });

  it('reports 0 for an empty wallet instead of failing', () => {
    expect(servableDuels(0n, COST)).toBe(0);
  });

  it('reports 0 for a negative balance rather than a negative count', () => {
    // A balance cannot be negative on-chain, but the function is called from a
    // periodic check and must never throw or mislead if it ever receives one.
    expect(servableDuels(-parseEther('1'), COST)).toBe(0);
  });

  it('degrades to 0 when the cost constant is zero, instead of dividing by zero', () => {
    expect(servableDuels(parseEther('10'), 0n)).toBe(0);
  });

  it('defaults to the measured cost, so callers cannot drift from the calibration', () => {
    expect(servableDuels(parseEther('2.226'))).toBe(1000);
  });
});
