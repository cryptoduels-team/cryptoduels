import { describe, expect, it } from 'vitest';
import { classifyDuelStatus } from '@/duels/lib/duel-status';

// On-chain CryptoDuelsVault.DuelStatus enum: NONE=0, ACTIVE=1, RESOLVED=2, CANCELLED=3.
describe('classifyDuelStatus', () => {
  it('maps 2 (RESOLVED) to "resolved"', () => {
    expect(classifyDuelStatus(2)).toBe('resolved');
  });

  it('maps 3 (CANCELLED) to "cancelled"', () => {
    expect(classifyDuelStatus(3)).toBe('cancelled');
  });

  it('maps NONE (0) and ACTIVE (1) to "pending"', () => {
    expect(classifyDuelStatus(0)).toBe('pending');
    expect(classifyDuelStatus(1)).toBe('pending');
  });

  it('treats any unexpected status as "pending" (never falsely resolve/cancel)', () => {
    expect(classifyDuelStatus(99)).toBe('pending');
  });
});
