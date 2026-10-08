/**
 * One address rule, two entry points — they must agree.
 *
 * `normalizeAddress` (validation/normalize-address.ts) and `parseAddress`
 * (types/brands.ts, the branded `Address` type) both decide what a valid EVM
 * address is. Before this test they decided differently: the branded schema only
 * checked the shape, so it accepted a mixed-case address whose EIP-55 checksum
 * was wrong — exactly the spelling the runtime validator rejects.
 *
 * Every row below is asserted against BOTH entry points. If someone changes one
 * of them and not the other, this fails.
 */
import { describe, expect, it } from 'vitest';
import { parseAddress } from '../types/brands.js';
import { isCanonicalAddress, normalizeAddress } from './normalize-address.js';

const VALID_CHECKSUM = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
const BAD_CHECKSUM = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAeD';

type Row = { label: string; input: string; valid: boolean };

const ROWS: Row[] = [
  { label: 'all-lowercase', input: VALID_CHECKSUM.toLowerCase(), valid: true },
  { label: 'all-uppercase', input: `0x${VALID_CHECKSUM.slice(2).toUpperCase()}`, valid: true },
  { label: 'valid EIP-55 checksum', input: VALID_CHECKSUM, valid: true },
  { label: 'no letters at all', input: `0x${'1'.repeat(40)}`, valid: true },
  { label: 'bad EIP-55 checksum', input: BAD_CHECKSUM, valid: false },
  { label: 'zero address', input: `0x${'0'.repeat(40)}`, valid: true },
  { label: '39 hex chars', input: `0x${'a'.repeat(39)}`, valid: false },
  { label: '41 hex chars', input: `0x${'a'.repeat(41)}`, valid: false },
  { label: 'missing 0x prefix', input: 'a'.repeat(40), valid: false },
  { label: 'uppercase 0X prefix', input: `0X${'a'.repeat(40)}`, valid: false },
  { label: 'non-hex characters', input: `0x${'z'.repeat(40)}`, valid: false },
  { label: 'empty string', input: '', valid: false },
  { label: 'whitespace padded', input: ` ${VALID_CHECKSUM.toLowerCase()}`, valid: false },
];

describe('address contract parity', () => {
  for (const { label, input, valid } of ROWS) {
    it(`${valid ? 'accepts' : 'rejects'} ${label} — both entry points agree`, () => {
      expect(isCanonicalAddress(input)).toBe(valid);

      if (valid) {
        expect(() => normalizeAddress(input as `0x${string}`)).not.toThrow();
        expect(() => parseAddress(input)).not.toThrow();
      } else {
        expect(() => normalizeAddress(input as `0x${string}`)).toThrow();
        expect(() => parseAddress(input)).toThrow();
      }
    });
  }

  it('what normalizeAddress returns is accepted by the branded schema', () => {
    for (const { input, valid } of ROWS) {
      if (!valid) continue;
      expect(parseAddress(normalizeAddress(input as `0x${string}`))).toBe(
        normalizeAddress(input as `0x${string}`),
      );
    }
  });
});
