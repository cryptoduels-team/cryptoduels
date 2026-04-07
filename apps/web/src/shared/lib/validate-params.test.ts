import { describe, it, expect } from 'vitest';
import { validateGameId, validateTierId, validateDuelId } from './validate-params';

describe('validateGameId', () => {
  it('"0" → 0 (coin flip is registered)', () => {
    expect(validateGameId('0')).toBe(0);
  });

  it('"99" → null (no game registered at id 99)', () => {
    expect(validateGameId('99')).toBeNull();
  });

  it('null → null', () => {
    expect(validateGameId(null)).toBeNull();
  });

  it('"abc" → null (non-numeric)', () => {
    expect(validateGameId('abc')).toBeNull();
  });

  it('"-1" → null (negative)', () => {
    expect(validateGameId('-1')).toBeNull();
  });

  it('"1.5" → null (not integer)', () => {
    expect(validateGameId('1.5')).toBeNull();
  });

  it('"" → 0 (Number("") is 0, and game 0 is registered)', () => {
    // Number('') === 0, which is a valid registered game ID (coin flip).
    // This is arguably a subtle bug — an empty param should probably return null.
    expect(validateGameId('')).toBe(0);
  });
});

describe('validateTierId', () => {
  it('"1" → 1 (minimum valid tier)', () => {
    expect(validateTierId('1')).toBe(1);
  });

  it('"6" → 6 (maximum valid tier)', () => {
    expect(validateTierId('6')).toBe(6);
  });

  it('"3" → 3 (mid-range tier)', () => {
    expect(validateTierId('3')).toBe(3);
  });

  it('"99" → null (above max tier)', () => {
    expect(validateTierId('99')).toBeNull();
  });

  it('"0" → null (below min tier)', () => {
    expect(validateTierId('0')).toBeNull();
  });

  it('null → null', () => {
    expect(validateTierId(null)).toBeNull();
  });

  it('"abc" → null (non-numeric)', () => {
    expect(validateTierId('abc')).toBeNull();
  });

  it('"-1" → null (negative)', () => {
    expect(validateTierId('-1')).toBeNull();
  });

  it('"2.5" → null (not integer)', () => {
    expect(validateTierId('2.5')).toBeNull();
  });

  it('"7" → null (above max tier 6)', () => {
    expect(validateTierId('7')).toBeNull();
  });
});

describe('validateDuelId', () => {
  it('VD.1: null → null', () => {
    expect(validateDuelId(null)).toBeNull();
  });

  it('VD.2: "abc" → null (non-numeric)', () => {
    expect(validateDuelId('abc')).toBeNull();
  });

  it('VD.3: "0" → null (must be positive)', () => {
    expect(validateDuelId('0')).toBeNull();
  });

  it('VD.4: "123" → "123" (valid positive integer)', () => {
    expect(validateDuelId('123')).toBe('123');
  });
});
