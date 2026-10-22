import { describe, expect, it } from 'vitest';
import { BUSY_STEPS, type IntentStep, intentTransition, TERMINAL_STEPS } from './machine';

describe('intentTransition', () => {
  // ── idle ───────────────────────────────────────────────────────────────

  it('idle + CREATE → signing', () => {
    expect(intentTransition('idle', 'CREATE')).toBe('signing');
  });

  it('idle + RESET → idle', () => {
    expect(intentTransition('idle', 'RESET')).toBe('idle');
  });

  it('idle + unknown event → idle', () => {
    expect(intentTransition('idle', 'RESET')).toBe('idle');
  });

  // ── signing ────────────────────────────────────────────────────────────

  it('signing + TX_SUBMITTED → pending', () => {
    expect(intentTransition('signing', 'TX_SUBMITTED')).toBe('pending');
  });

  it('signing + TX_FAILED → failed', () => {
    expect(intentTransition('signing', 'TX_FAILED')).toBe('failed');
  });

  it('signing + unknown → signing (no-op)', () => {
    expect(intentTransition('signing', 'RESET')).toBe('signing');
  });

  // ── pending ────────────────────────────────────────────────────────────

  it('pending + TX_CONFIRMED → open', () => {
    expect(intentTransition('pending', 'TX_CONFIRMED')).toBe('open');
  });

  it('pending + TX_FAILED → failed', () => {
    expect(intentTransition('pending', 'TX_FAILED')).toBe('failed');
  });

  it('pending + RESET → idle', () => {
    expect(intentTransition('pending', 'RESET')).toBe('idle');
  });

  // ── open ───────────────────────────────────────────────────────────────

  it('open + INTENT_EXPIRED → expired', () => {
    expect(intentTransition('open', 'INTENT_EXPIRED')).toBe('expired');
  });

  it('open + INTENT_CANCELLED → cancelled', () => {
    expect(intentTransition('open', 'INTENT_CANCELLED')).toBe('cancelled');
  });

  it('open + INTENT_FILLED → idle (duel created)', () => {
    expect(intentTransition('open', 'INTENT_FILLED')).toBe('idle');
  });

  it('open + unknown → open (no-op)', () => {
    expect(intentTransition('open', 'RESET')).toBe('open');
  });

  // ── failed ─────────────────────────────────────────────────────────────

  it('failed + RESET → idle', () => {
    expect(intentTransition('failed', 'RESET')).toBe('idle');
  });

  it('failed + CREATE → failed (must reset first)', () => {
    expect(intentTransition('failed', 'CREATE')).toBe('failed');
  });

  // ── expired ────────────────────────────────────────────────────────────

  it('expired + RESET → idle', () => {
    expect(intentTransition('expired', 'RESET')).toBe('idle');
  });

  it('expired + CREATE → expired (must reset first)', () => {
    expect(intentTransition('expired', 'CREATE')).toBe('expired');
  });

  // ── cancelled ──────────────────────────────────────────────────────────

  it('cancelled + RESET → idle', () => {
    expect(intentTransition('cancelled', 'RESET')).toBe('idle');
  });

  // ── Full happy path ────────────────────────────────────────────────────

  it('full happy path: idle → signing → pending → open', () => {
    let s: IntentStep = 'idle';

    s = intentTransition(s, 'CREATE');
    expect(s).toBe('signing');

    s = intentTransition(s, 'TX_SUBMITTED');
    expect(s).toBe('pending');

    s = intentTransition(s, 'TX_CONFIRMED');
    expect(s).toBe('open');
  });

  it('full failure path: idle → signing → failed → idle (reset)', () => {
    let s: IntentStep = 'idle';

    s = intentTransition(s, 'CREATE');
    expect(s).toBe('signing');

    s = intentTransition(s, 'TX_FAILED');
    expect(s).toBe('failed');

    s = intentTransition(s, 'RESET');
    expect(s).toBe('idle');
  });

  // ── BUSY_STEPS ─────────────────────────────────────────────────────────

  it('BUSY_STEPS includes signing and pending', () => {
    expect(BUSY_STEPS.has('signing')).toBe(true);
    expect(BUSY_STEPS.has('pending')).toBe(true);
    expect(BUSY_STEPS.has('idle')).toBe(false);
  });

  // ── TERMINAL_STEPS ─────────────────────────────────────────────────────

  it('TERMINAL_STEPS includes expired and cancelled', () => {
    expect(TERMINAL_STEPS.has('expired')).toBe(true);
    expect(TERMINAL_STEPS.has('cancelled')).toBe(true);
    expect(TERMINAL_STEPS.has('open')).toBe(false);
  });
});
