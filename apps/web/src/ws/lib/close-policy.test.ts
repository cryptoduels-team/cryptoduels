/**
 * close-policy — unit tests for pure close-handling policy.
 *
 * Covers evaluateAuthFailure across all circuit states and thresholds, plus
 * NO_RETRY_CLOSE_CODES composition.
 */

import { describe, expect, it } from 'vitest';

import { evaluateAuthFailure, NO_RETRY_CLOSE_CODES } from './close-policy';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_INPUT = {
  circuit: 'closed' as const,
  circuitOpenAt: 0,
  authFailures: 0,
  maxAuthFailures: 3,
  circuitOpenMs: 30_000,
};

// ---------------------------------------------------------------------------
// NO_RETRY_CLOSE_CODES
// ---------------------------------------------------------------------------

describe('NO_RETRY_CLOSE_CODES', () => {
  it('contains all four terminal close codes', () => {
    expect(NO_RETRY_CLOSE_CODES).toContain(4002);
    expect(NO_RETRY_CLOSE_CODES).toContain(4003);
    expect(NO_RETRY_CLOSE_CODES).toContain(4004);
    expect(NO_RETRY_CLOSE_CODES).toContain(4008);
  });

  it('rejects unknown codes', () => {
    expect(NO_RETRY_CLOSE_CODES).not.toContain(1000);
    expect(NO_RETRY_CLOSE_CODES).not.toContain(4001);
    expect(NO_RETRY_CLOSE_CODES).not.toContain(9999);
  });

  it('does not contain non-terminal codes', () => {
    expect(NO_RETRY_CLOSE_CODES).not.toContain(1006);
    expect(NO_RETRY_CLOSE_CODES).not.toContain(4001);
  });
});

// ---------------------------------------------------------------------------
// evaluateAuthFailure — non-4001 passthrough
// ---------------------------------------------------------------------------

describe('evaluateAuthFailure — non-4001 codes', () => {
  it('returns pass-through for 1006 (transport close)', () => {
    const result = evaluateAuthFailure({ ...DEFAULT_INPUT, code: 1006 });
    expect(result).toEqual({ stop: false, authFailures: 0 });
  });

  it('returns pass-through for 4002 (auth_failure close code)', () => {
    const result = evaluateAuthFailure({ ...DEFAULT_INPUT, code: 4002 });
    expect(result).toEqual({ stop: false, authFailures: 0 });
  });

  it('returns pass-through with unchanged counter for any non-4001 code', () => {
    const input = { ...DEFAULT_INPUT, code: 1000, authFailures: 2 };
    const result = evaluateAuthFailure(input);
    expect(result).toEqual({ stop: false, authFailures: 2 });
  });
});

// ---------------------------------------------------------------------------
// evaluateAuthFailure — circuit closed (incremental)
// ---------------------------------------------------------------------------

describe('evaluateAuthFailure — circuit closed', () => {
  it('under threshold: increments and proceeds', () => {
    const result = evaluateAuthFailure({ ...DEFAULT_INPUT, code: 4001, authFailures: 0 });
    expect(result).toEqual({ stop: false, authFailures: 1 });
  });

  it('second increment under threshold', () => {
    const result = evaluateAuthFailure({ ...DEFAULT_INPUT, code: 4001, authFailures: 1 });
    expect(result).toEqual({ stop: false, authFailures: 2 });
  });

  it('at threshold (2 → 3): stops with circuit_opened log', () => {
    const result = evaluateAuthFailure({ ...DEFAULT_INPUT, code: 4001, authFailures: 2 });
    expect(result.stop).toBe(true);
    if (result.stop) {
      expect(result.log.action).toBe('ws:circuit_opened');
      expect(result.log.fields).toEqual({ failures: 3, openMs: 30_000 });
    }
  });

  it('already at threshold: still stops', () => {
    const result = evaluateAuthFailure({ ...DEFAULT_INPUT, code: 4001, authFailures: 3 });
    expect(result.stop).toBe(true);
    if (result.stop) {
      expect(result.log.action).toBe('ws:circuit_opened');
      expect(result.log.fields).toEqual({ failures: 4, openMs: 30_000 });
    }
  });
});

// ---------------------------------------------------------------------------
// evaluateAuthFailure — circuit half-open
// ---------------------------------------------------------------------------

describe('evaluateAuthFailure — circuit half-open', () => {
  it('under threshold: increments and proceeds', () => {
    const input = { ...DEFAULT_INPUT, code: 4001, circuit: 'half-open' as const, authFailures: 0 };
    const result = evaluateAuthFailure(input);
    expect(result).toEqual({ stop: false, authFailures: 1 });
  });

  it('reaches threshold: stops with circuit_opened log', () => {
    const input = {
      ...DEFAULT_INPUT,
      code: 4001,
      circuit: 'half-open' as const,
      authFailures: 2,
    };
    const result = evaluateAuthFailure(input);
    expect(result.stop).toBe(true);
    if (result.stop) {
      expect(result.log.action).toBe('ws:circuit_opened');
      expect(result.log.fields).toEqual({ failures: 3, openMs: 30_000 });
    }
  });
});

// ---------------------------------------------------------------------------
// evaluateAuthFailure — circuit open (cooldown window)
// ---------------------------------------------------------------------------

describe('evaluateAuthFailure — circuit open, within window', () => {
  it('stops with circuit_open log and remainingMs', () => {
    // Opened 10s ago → elapsed ≈ 10_000 → remainingMs ≈ 20_000
    const input = {
      ...DEFAULT_INPUT,
      code: 4001,
      circuit: 'open' as const,
      circuitOpenAt: Date.now() - 10_000,
      authFailures: 2,
    };
    const result = evaluateAuthFailure(input);
    expect(result.stop).toBe(true);
    if (result.stop) {
      expect(result.log.action).toBe('ws:circuit_open');
      expect(result.log.fields.failures).toBe(2);
      // remainingMs ≈ 20_000 ± small drift
      expect(result.log.fields.remainingMs).toBeGreaterThanOrEqual(19_998);
      expect(result.log.fields.remainingMs).toBeLessThanOrEqual(20_002);
    }
  });

  it('does NOT increment authFailures when blocked by open circuit', () => {
    const input = {
      ...DEFAULT_INPUT,
      code: 4001,
      circuit: 'open' as const,
      circuitOpenAt: Date.now() - 5_000,
      authFailures: 0,
    };
    const result = evaluateAuthFailure(input);
    expect(result.stop).toBe(true);
    if (result.stop) {
      // Should NOT be circuit_opened since failures didn't increment
      expect(result.log.action).toBe('ws:circuit_open');
    }
  });
});

// ---------------------------------------------------------------------------
// evaluateAuthFailure — circuit open (cooldown elapsed → half-open)
// ---------------------------------------------------------------------------

describe('evaluateAuthFailure — circuit open, past cooldown', () => {
  it('returns halfOpen flag, does NOT increment authFailures', () => {
    const input = {
      ...DEFAULT_INPUT,
      code: 4001,
      circuit: 'open' as const,
      circuitOpenAt: Date.now() - 60_000, // opened 60s ago (> 30s window)
      authFailures: 2,
    };
    const result = evaluateAuthFailure(input);
    expect(result.stop).toBe(false);
    if (!result.stop) {
      expect(result.halfOpen).toBe(true);
      // authFailures unchanged — caller increments after half-open is granted
      expect(result.authFailures).toBe(2);
    }
  });

  it('halfOpen when authFailures at zero', () => {
    const input = {
      ...DEFAULT_INPUT,
      code: 4001,
      circuit: 'open' as const,
      circuitOpenAt: Date.now() - 100_000,
      authFailures: 0,
    };
    const result = evaluateAuthFailure(input);
    expect(result).toEqual({ stop: false, authFailures: 0, halfOpen: true });
  });
});

// ---------------------------------------------------------------------------
// evaluateAuthFailure — edge cases
// ---------------------------------------------------------------------------

describe('evaluateAuthFailure — edge cases', () => {
  it('custom maxAuthFailures threshold', () => {
    // At 2/5: under threshold, increments to 3
    const input = {
      ...DEFAULT_INPUT,
      code: 4001,
      authFailures: 2,
      maxAuthFailures: 5,
    };
    const result = evaluateAuthFailure(input);
    expect(result).toEqual({ stop: false, authFailures: 3 });

    // At 3/5: under threshold, increments to 4
    const nextInput = { ...input, authFailures: 3 };
    const nextResult = evaluateAuthFailure(nextInput);
    expect(nextResult).toEqual({ stop: false, authFailures: 4 });

    // At 4/5: hits threshold (4+1=5 >= 5), stops with circuit_opened
    const finalInput = { ...input, authFailures: 4 };
    const finalResult = evaluateAuthFailure(finalInput);
    expect(finalResult.stop).toBe(true);
    if (finalResult.stop) {
      expect(finalResult.log.action).toBe('ws:circuit_opened');
      expect(finalResult.log.fields.failures).toBe(5);
    }
  });

  it('custom circuitOpenMs', () => {
    const input = {
      ...DEFAULT_INPUT,
      code: 4001,
      circuit: 'open' as const,
      circuitOpenAt: Date.now() - 60_000,
      circuitOpenMs: 60_000,
    };
    const result = evaluateAuthFailure(input);
    expect(result.stop).toBe(false);
    if (!result.stop) {
      expect(result.halfOpen).toBe(true);
    }
  });
});