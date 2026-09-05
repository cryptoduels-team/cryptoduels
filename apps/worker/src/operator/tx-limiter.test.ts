/**
 * Transaction limiter — gas cap clamping.
 */

import { parseGwei } from 'viem';
import { describe, expect, it } from 'vitest';
import { clampGas } from './tx-limiter.js';

const gwei = (n: number): bigint => parseGwei(String(n));

describe('tx-limiter — clampGas', () => {
  it('limits maxPriorityFee to 100 gwei', () => {
    const result = clampGas({
      maxPriorityFeePerGas: gwei(150),
      maxFeePerGas: gwei(150),
    });
    expect(result.maxPriorityFeePerGas).toBe(gwei(100));
  });

  it('limits maxFee to 200 gwei', () => {
    const result = clampGas({
      maxPriorityFeePerGas: gwei(50),
      maxFeePerGas: gwei(250),
    });
    expect(result.maxFeePerGas).toBe(gwei(200));
  });

  it('passes through values within caps', () => {
    const params = {
      maxPriorityFeePerGas: gwei(35),
      maxFeePerGas: gwei(80),
    };
    const result = clampGas(params);
    expect(result.maxPriorityFeePerGas).toBe(gwei(35));
    expect(result.maxFeePerGas).toBe(gwei(80));
  });

  it('clamps both when above both caps', () => {
    const result = clampGas({
      maxPriorityFeePerGas: gwei(150),
      maxFeePerGas: gwei(300),
    });
    expect(result.maxPriorityFeePerGas).toBe(gwei(100));
    expect(result.maxFeePerGas).toBe(gwei(200));
  });
});
