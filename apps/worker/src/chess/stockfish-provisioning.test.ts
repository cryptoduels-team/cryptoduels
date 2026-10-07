/**
 * Tests for stockfish-provisioning.ts — unit tests for the variant selector,
 * probe, and manifest verification.
 *
 * All tests use injected data — no network, no host CPU assumptions.
 */

import { describe, expect, it } from 'vitest';

import {
  type CpuFlags,
  parseCpuFlags,
  probeStockfish,
  selectVariant,
  verifyStockfishBinary,
} from './stockfish-provisioning.js';

// ── Helper: build cpuinfo string ───────────────────────────────────────

function buildCpuinfo(overrides: Record<string, boolean> = {}): string {
  const lines: string[] = ['cpu family  : 6', 'model  : 154', 'model name  : AMD Ryzen 9 5900X'];
  const flagChars: string[] = [];
  if (overrides.avx2) flagChars.push('avx2');
  if (overrides.bmi2) flagChars.push('bmi2');
  if (overrides.sse41) flagChars.push('sse4_1');
  if (overrides.x86_64) flagChars.push('lm');
  if (flagChars.length > 0) {
    lines.push(`flags  : ${flagChars.join(' ')}`);
  } else {
    lines.push('flags  :');
  }
  return lines.join('\n');
}

// ── parseCpuFlags tests ──────────────────────────────────────────────

describe('parseCpuFlags', () => {
  it('AVX2 + BMI2 detected', () => {
    const cpuinfo = buildCpuinfo({ avx2: true, bmi2: true, sse41: true, x86_64: true });
    const flags = parseCpuFlags(cpuinfo);
    expect(flags.avx2).toBe(true);
    expect(flags.bmi2).toBe(true);
    expect(flags.sse41).toBe(true);
    expect(flags.x86_64).toBe(true);
  });

  it('SSE4.1 only', () => {
    const cpuinfo = buildCpuinfo({ sse41: true, x86_64: true });
    const flags = parseCpuFlags(cpuinfo);
    expect(flags.avx2).toBe(false);
    expect(flags.bmi2).toBe(false);
    expect(flags.sse41).toBe(true);
    expect(flags.x86_64).toBe(true);
  });

  it('No special flags (generic x86_64)', () => {
    const cpuinfo = buildCpuinfo({ x86_64: true });
    const flags = parseCpuFlags(cpuinfo);
    expect(flags.avx2).toBe(false);
    expect(flags.bmi2).toBe(false);
    expect(flags.sse41).toBe(false);
    expect(flags.x86_64).toBe(true);
  });

  it('Empty cpuinfo', () => {
    const flags = parseCpuFlags('');
    expect(flags.avx2).toBe(false);
    expect(flags.bmi2).toBe(false);
    expect(flags.sse41).toBe(false);
    expect(flags.x86_64).toBe(false);
  });

  it('Flags field missing', () => {
    const flags = parseCpuFlags('cpu family  : 6\n');
    expect(flags.avx2).toBe(false);
    expect(flags.x86_64).toBe(false);
  });
});

// ── selectVariant tests ──────────────────────────────────────────────

describe('selectVariant', () => {
  it('AVX2 + BMI2 → universal', () => {
    const result = selectVariant({ avx2: true, bmi2: true, sse41: true, x86_64: true });
    expect(result.variant).toBe('universal');
    expect(result.reason).toContain('AVX2+BMI2');
    expect(result.reason).toContain('universal');
  });

  it('SSE4.1 only → universal', () => {
    const result = selectVariant({ avx2: false, bmi2: false, sse41: true, x86_64: true });
    expect(result.variant).toBe('universal');
    expect(result.reason).toContain('SSE4.1');
    expect(result.reason).toContain('universal');
  });

  it('x86_64 only (no special flags) → universal', () => {
    const result = selectVariant({ avx2: false, bmi2: false, sse41: false, x86_64: true });
    expect(result.variant).toBe('universal');
    expect(result.reason).toContain('x86_64');
  });

  it('No x86_64 → empty variant', () => {
    const result = selectVariant({});
    expect(result.variant).toBe('');
    expect(result.reason).toContain('No x86_64');
  });

  it('Undefined flags → empty variant', () => {
    const result = selectVariant({} as CpuFlags);
    expect(result.variant).toBe('');
  });
});

// ── probeStockfish tests (full probe with injected cpuinfo) ──────────

describe('probeStockfish', () => {
  it('empty path → unusable with reason', () => {
    const result = probeStockfish('');
    expect(result.usable).toBe(false);
    expect(result.unusableReason).toBe('STOCKFISH_PATH is empty');
  });

  it('non-existent path + AVX2 → variant selected but UCI fails', () => {
    const cpuinfo = buildCpuinfo({ avx2: true, bmi2: true, x86_64: true });
    const result = probeStockfish('/nonexistent/path/stockfish', cpuinfo);
    expect(result.variant).toBe('universal');
    expect(result.usable).toBe(false);
    expect(result.unusableReason).toContain('does not speak UCI');
  });

  it('non-existent path + no x86_64 → variant empty, unusable', () => {
    const cpuinfo = buildCpuinfo({});
    const result = probeStockfish('/nonexistent/path/stockfish', cpuinfo);
    expect(result.variant).toBe('');
    expect(result.usable).toBe(false);
    expect(result.unusableReason).toContain('No x86_64');
  });

  it('empty path + AVX2 → still unusable (no binary)', () => {
    const cpuinfo = buildCpuinfo({ avx2: true, bmi2: true, x86_64: true });
    const result = probeStockfish('', cpuinfo);
    expect(result.variant).toBe('');
    expect(result.usable).toBe(false);
    expect(result.unusableReason).toBe('STOCKFISH_PATH is empty');
  });
});

// ── verifyStockfishBinary (async) tests ──────────────────────────────

describe('verifyStockfishBinary', () => {
  it('non-existent binary → false', async () => {
    const result = await verifyStockfishBinary('/nonexistent/binary/path');
    expect(result).toBe(false);
  });
});
