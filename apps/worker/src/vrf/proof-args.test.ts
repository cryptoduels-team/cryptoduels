import { describe, expect, it } from 'vitest';
import { proofToContractArgs } from './proof-args.js';

/**
 * Regression for the defect that made every fulfilment fail in production:
 * the uWitness was truncated to 19 bytes, so viem rejected it with
 * `Address "0x…" is invalid` and the duel waited until it expired.
 *
 * The invariant is structural, not cosmetic: the coordinator's Proof struct
 * carries `uWitness` as an address, which is exactly 20 bytes.
 */
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

function proofWith(uWitness: `0x${string}`): Parameters<typeof proofToContractArgs>[0] {
  return {
    pk: [1n, 2n],
    gamma: [3n, 4n],
    c: 5n,
    s: 6n,
    seed: 7n,
    uWitness,
    cGammaWitness: [8n, 9n],
    sHashWitness: [10n, 11n],
    zInv: 12n,
  };
}

describe('proofToContractArgs', () => {
  it('keeps all 20 bytes of the uWitness point', () => {
    const encoded = `0x${'ab'.repeat(64)}` as `0x${string}`;
    const args = proofToContractArgs(proofWith(encoded));
    expect(args.uWitness).toMatch(ADDRESS_RE);
  });

  it('takes the leading 20 bytes, not an interior slice', () => {
    const encoded = `0x1122334455667788990011223344556677889900aabbccdd` as `0x${string}`;
    expect(proofToContractArgs(proofWith(encoded)).uWitness).toBe(
      '0x1122334455667788990011223344556677889900',
    );
  });

  it('leaves the scalar fields untouched', () => {
    const args = proofToContractArgs(proofWith(`0x${'cd'.repeat(64)}` as `0x${string}`));
    expect(args.c).toBe(5n);
    expect(args.zInv).toBe(12n);
    expect(args.pk).toEqual([1n, 2n]);
  });
});
