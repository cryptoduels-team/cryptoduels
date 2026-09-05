/**
 * RBF (Replace-By-Fee) gas bump tests — pure BigInt math, no mocks.
 *
 * Verifies: 10% bump, cap at 100/200 gwei, enforceGasCaps on already-capped values.
 */

import { parseGwei } from 'viem';
import { describe, expect, it } from 'vitest';
import { bumpGas, enforceGasCaps, type GasParams } from './rbf.js';

const gwei = (n: number): bigint => parseGwei(String(n));

function makeParams(priority: number, fee: number): GasParams {
  return { maxPriorityFeePerGas: gwei(priority), maxFeePerGas: gwei(fee) };
}

describe('rbf — bumpGas', () => {
  it('RBF.1 — basic 10% bump: 30 gwei → 33 gwei', () => {
    const result = bumpGas(makeParams(30, 60));
    expect(result.maxPriorityFeePerGas).toBe(gwei(33));
  });

  it('RBF.2 — basic 10% bump on maxFee: 60 gwei → 66 gwei', () => {
    const result = bumpGas(makeParams(30, 60));
    expect(result.maxFeePerGas).toBe(gwei(66));
  });

  it('RBF.3 — at cap boundary: 95 gwei bump → clamped to 100 gwei', () => {
    const result = bumpGas(makeParams(95, 200));
    // 95 * 1.1 = 104.5 → ceil via int math → but cap at 100
    expect(result.maxPriorityFeePerGas).toBe(gwei(100)); // capped
  });

  it('RBF.4 — already at cap: 100 gwei → stays 100 gwei (cap prevents bump above)', () => {
    const result = bumpGas(makeParams(100, 250));
    // 100 * 1.1 = 110 → capped at 100
    expect(result.maxPriorityFeePerGas).toBe(gwei(100));
  });

  it('RBF.5 — maxFeePerGas clamped at 200 gwei cap', () => {
    const result = bumpGas(makeParams(30, 250));
    // 250 * 1.1 = 275 → capped at 200
    expect(result.maxFeePerGas).toBe(gwei(200));
  });

  it('RBF.6 — below cap: no clamping, raw bump', () => {
    const result = bumpGas(makeParams(20, 50));
    expect(result.maxPriorityFeePerGas).toBe(gwei(22)); // 20 * 1.1 = 22
    expect(result.maxFeePerGas).toBe(gwei(55)); // 50 * 1.1 = 55
  });

  it('RBF.7 — BigInt arithmetic: 31 gwei × 1.1 = 34.1 gwei (no float loss)', () => {
    // 31_000_000_000 × 1100 / 1000 = 34_100_000_000 = 34.1 gwei
    const result = bumpGas(makeParams(31, 70));
    expect(result.maxPriorityFeePerGas).toBe(parseGwei('34.1'));
  });

  it('RBF.8 — allows custom factor (e.g. 50% bump for cancel)', () => {
    const result = bumpGas(makeParams(20, 50), 1500n); // 1.5×
    // 20 * 1500 / 1000 = 30
    expect(result.maxPriorityFeePerGas).toBe(gwei(30));
  });
});

describe('rbf — enforceGasCaps', () => {
  it('RBF.9 — clamps maxPriorityFee at 100 gwei', () => {
    const result = enforceGasCaps(makeParams(120, 60));
    expect(result.maxPriorityFeePerGas).toBe(gwei(100));
  });

  it('RBF.10 — clamps maxFee at 200 gwei', () => {
    const result = enforceGasCaps(makeParams(30, 250));
    expect(result.maxFeePerGas).toBe(gwei(200));
  });

  it('RBF.11 — no clamping when below both caps', () => {
    const params = makeParams(35, 80);
    const result = enforceGasCaps(params);
    expect(result.maxPriorityFeePerGas).toBe(gwei(35));
    expect(result.maxFeePerGas).toBe(gwei(80));
  });

  it('RBF.12 — clamps both when above both caps', () => {
    const result = enforceGasCaps(makeParams(150, 300));
    expect(result.maxPriorityFeePerGas).toBe(gwei(100));
    expect(result.maxFeePerGas).toBe(gwei(200));
  });
});
