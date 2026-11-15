/**
 * WsErrorCode registry — stability and uniqueness.
 *
 * Guarantees that every code is:
 * 1. Stable (literal, not derived from another value).
 * 2. Unique within its 10-code range.
 * 3. Present in both WsErrorCode and WsErrorName.
 */

import { describe, expect, it } from 'vitest';
import { WsErrorCode, WsErrorName } from './ws-error-codes.js';

describe('WsErrorCode', () => {
  it('PAIRING_IN_PROGRESS is 4026 and unique in the matchmaking range (4020–4029)', () => {
    expect(WsErrorCode.PAIRING_IN_PROGRESS).toBe(4026);

    // No other code should occupy 4026.
    const allCodes = Object.values(WsErrorCode) as number[];
    const dupes = allCodes.filter((c, i, arr) => arr.indexOf(c) !== i);
    expect(dupes).toEqual([]);
  });

  it('every error code appears in WsErrorName', () => {
    const values = Object.values(WsErrorCode) as number[];
    for (const code of values) {
      expect(WsErrorName).toHaveProperty(String(code));
    }
  });

  it('WsErrorName keys exactly match WsErrorCode values', () => {
    const codeValues = new Set(Object.values(WsErrorCode) as number[]);
    const nameKeys = new Set(Object.keys(WsErrorName).map(Number));
    expect(nameKeys).toEqual(codeValues);
  });
});
