/**
 * receipt-check.ts — branch coverage for mutation survivors.
 *
 * Targets:
 *   - isValidTxHash: ConditionalExpression on non-string input (line 20)
 *   - isValidTxHash: Regex mutations on hex validation (line 23)
 *   - isReceiptNotYetMined: ConditionalExpression for non-Error (line 34)
 *   - isReceiptNotYetMined: LogicalOperator && vs || (line 36)
 *   - isReceiptNotYetMined: BooleanLiteral `false` return (line 34)
 *   - checkReceipt: null receipt return (line 64)
 *   - checkReceipt: failure status branch (line 65)
 *   - checkReceipt: invalid txHash throws (line 59)
 */
import { describe, expect, it, vi } from 'vitest';
import {
  checkReceipt,
  isReceiptNotYetMined,
  isValidTxHash,
  receiptRetryShouldRetry,
} from './receipt-check.js';

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('viem/actions', () => ({
  getTransactionReceipt: vi.fn(),
}));

import { getTransactionReceipt } from 'viem/actions';

// ── isValidTxHash: non-string input ───────────────────────────────

describe('isValidTxHash — non-string input', () => {
  it('rejects non-string input (null) → false', () => {
    expect(isValidTxHash(null as unknown as string)).toBe(false);
  });

  it('rejects non-string input (number) → false', () => {
    expect(isValidTxHash(42 as unknown as string)).toBe(false);
  });

  it('rejects non-string input (undefined) → false', () => {
    expect(isValidTxHash(undefined as unknown as string)).toBe(false);
  });

  it('rejects non-string input (object) → false', () => {
    expect(isValidTxHash({} as unknown as string)).toBe(false);
  });
});

// ── isValidTxHash: regex boundary tests ───────────────────────────

describe('isValidTxHash — regex boundaries', () => {
  it('rejects 65 hex chars (too short)', () => {
    expect(isValidTxHash(`0x${'a'.repeat(65)}`)).toBe(false);
  });

  it('rejects 67 hex chars (too long)', () => {
    expect(isValidTxHash(`0x${'a'.repeat(67)}`)).toBe(false);
  });

  it('rejects 64 chars with mixed case non-hex', () => {
    expect(isValidTxHash(`0x${'g'.repeat(64)}`)).toBe(false);
  });

  it('accepts 64 uppercase hex chars', () => {
    expect(isValidTxHash(`0x${'A'.repeat(64)}`)).toBe(true);
  });

  it('accepts 64 mixed-case hex chars', () => {
    expect(isValidTxHash(`0x${'aAbBcC'.repeat(11).slice(0, 64)}`)).toBe(true);
  });
});

// ── isReceiptNotYetMined: branch coverage ─────────────────────────

describe('isReceiptNotYetMined — branch coverage', () => {
  it('returns false for non-Error input (string)', () => {
    expect(isReceiptNotYetMined('not an error')).toBe(false);
  });

  it('returns false for non-Error input (number)', () => {
    expect(isReceiptNotYetMined(404)).toBe(false);
  });

  it('returns false for non-Error input (null)', () => {
    expect(isReceiptNotYetMined(null)).toBe(false);
  });

  it('returns false for Error with only "could not be found" (missing second pattern)', () => {
    expect(isReceiptNotYetMined(new Error('receipt could not be found'))).toBe(false);
  });

  it('returns false for Error with only "may not be processed" (missing first pattern)', () => {
    expect(isReceiptNotYetMined(new Error('may not be processed on a block yet'))).toBe(false);
  });

  it('returns true when BOTH patterns are present', () => {
    expect(
      isReceiptNotYetMined(
        new Error(
          'Transaction receipt with hash 0xabc could not be found. The Transaction may not be processed on a block yet.',
        ),
      ),
    ).toBe(true);
  });

  it('returns false for unrelated Error', () => {
    expect(isReceiptNotYetMined(new Error('ECONNREFUSED'))).toBe(false);
  });
});

// ── receiptRetryShouldRetry: combined classification ──────────────

describe('receiptRetryShouldRetry — combined classification', () => {
  it('returns true for receipt-not-yet-mined error', () => {
    const err = new Error(
      'Transaction receipt with hash 0xabc could not be found. The Transaction may not be processed on a block yet.',
    );
    expect(receiptRetryShouldRetry(err)).toBe(true);
  });

  it('returns true for transient network error', () => {
    expect(receiptRetryShouldRetry(new Error('ECONNREFUSED'))).toBe(true);
  });

  it('returns false for non-retryable business error', () => {
    expect(receiptRetryShouldRetry(new Error('execution reverted'))).toBe(false);
  });

  it('returns false for non-Error input', () => {
    expect(receiptRetryShouldRetry('not an error')).toBe(false);
  });
});

// ── checkReceipt: null receipt + failure status ───────────────────

describe('checkReceipt — null receipt and failure status', () => {
  it('returns null when receipt is null', async () => {
    vi.mocked(getTransactionReceipt).mockResolvedValue(null as never);
    const result = await checkReceipt({} as never, `0x${'ab'.repeat(32)}`);
    expect(result).toBeNull();
  });

  it('returns { status: "failure" } when receipt.status is "reverted"', async () => {
    vi.mocked(getTransactionReceipt).mockResolvedValue({ status: 'reverted' } as never);
    const result = await checkReceipt({} as never, `0x${'ab'.repeat(32)}`);
    expect(result).toEqual({ status: 'failure' });
  });

  it('returns { status: "success" } when receipt.status is "success"', async () => {
    vi.mocked(getTransactionReceipt).mockResolvedValue({ status: 'success' } as never);
    const result = await checkReceipt({} as never, `0x${'ab'.repeat(32)}`);
    expect(result).toEqual({ status: 'success' });
  });

  it('throws for invalid txHash', async () => {
    vi.mocked(getTransactionReceipt).mockClear();
    await expect(checkReceipt({} as never, 'not-a-hash')).rejects.toThrow('Invalid txHash');
    expect(getTransactionReceipt).not.toHaveBeenCalled();
  });
});
