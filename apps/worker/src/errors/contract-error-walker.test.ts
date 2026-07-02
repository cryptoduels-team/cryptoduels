import { describe, it, expect } from 'vitest';
import { extractContractRevert } from './contract-error-walker.js';
import { BaseError } from 'viem';

describe('extractContractRevert', () => {
  it('returns null for non-BaseError', () => {
    expect(extractContractRevert(new Error('plain'))).toBeNull();
    expect(extractContractRevert('string')).toBeNull();
    expect(extractContractRevert(null)).toBeNull();
  });

  it('returns null for BaseError without revert', () => {
    const err = new BaseError('generic viem error');
    expect(extractContractRevert(err)).toBeNull();
  });
});
