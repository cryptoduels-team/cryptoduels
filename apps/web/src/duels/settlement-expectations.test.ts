import { describe, expect, it } from 'vitest';
import {
  DUEL_EXPIRATION_BLOCKS,
  DUEL_EXPIRATION_MS,
  EMERGENCY_TIMEOUT_BLOCKS,
  EMERGENCY_TIMEOUT_MS,
  FALLBACK_ANNOUNCE_BLOCKS,
  FALLBACK_ANNOUNCE_MS,
  normalSettlementRange,
} from './settlement-expectations';

describe('settlement-expectations', () => {
  it('EMERGENCY_TIMEOUT_BLOCKS is 300', () => {
    expect(EMERGENCY_TIMEOUT_BLOCKS).toBe(300);
  });

  it('FALLBACK_ANNOUNCE_BLOCKS is 350 (300 + 50)', () => {
    expect(FALLBACK_ANNOUNCE_BLOCKS).toBe(350);
  });

  it('DUEL_EXPIRATION_BLOCKS is 300 — the 10-minute SLA', () => {
    expect(DUEL_EXPIRATION_BLOCKS).toBe(300);
  });

  it('EMERGENCY_TIMEOUT_MS = 300 blocks × 2000 ms = 600 000', () => {
    expect(EMERGENCY_TIMEOUT_MS).toBe(600_000);
  });

  it('FALLBACK_ANNOUNCE_MS = 350 blocks × 2000 ms = 700 000', () => {
    expect(FALLBACK_ANNOUNCE_MS).toBe(700_000);
  });

  it('DUEL_EXPIRATION_MS = 300 blocks × 2000 ms = 600 000', () => {
    expect(DUEL_EXPIRATION_MS).toBe(600_000);
  });

  it('normalSettlementRange returns strings in Spanish', () => {
    const range = normalSettlementRange();
    expect(range.min).toContain('segundo');
    expect(range.max).toContain('minuto');
  });

  it('normalSettlementRange max is "menos de 15 minutos"', () => {
    expect(normalSettlementRange().max).toBe('menos de 15 minutos');
  });
});
