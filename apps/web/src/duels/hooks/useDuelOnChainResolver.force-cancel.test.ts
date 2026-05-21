import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useDuelOnChainResolver } from '@/duels/hooks/useDuelOnChainResolver';

/**
 * Focused coverage for the WS force-cancel fast path — the bridge between the
 * worker's `duel:force_cancelled` signal and the duel page leaving the
 * "Resolviendo…" screen. Phase is 'choosing' and wsMatchPhase is 'matched' so
 * neither the polling effect (needs 'resolving') nor the WS-verification effect
 * (needs 'resolved') runs — isolating the force-cancel effect under test.
 */
const baseParams = {
  duelId: '42',
  phase: 'choosing' as const,
  wsMatchPhase: 'matched' as const,
  wsDuelResult: null,
  publicClient: undefined,
  playerAddress: '0x1111111111111111111111111111111111111111' as `0x${string}`,
  opponentAddress: '0x2222222222222222222222222222222222222222' as `0x${string}`,
  playerChoice: null,
  gamePlugin: undefined,
  tierConfig: undefined,
  tierAmount: '5.00',
  onResolved: vi.fn(),
};

describe('useDuelOnChainResolver — WS force-cancel fast path', () => {
  it('calls onCancelled when wsForceCancelledDuelId matches the active duel', () => {
    const onCancelled = vi.fn();
    renderHook(() =>
      useDuelOnChainResolver({ ...baseParams, onCancelled, wsForceCancelledDuelId: '42' }),
    );
    expect(onCancelled).toHaveBeenCalledTimes(1);
  });

  it('does NOT call onCancelled when the force-cancel targets a different duel', () => {
    const onCancelled = vi.fn();
    renderHook(() =>
      useDuelOnChainResolver({ ...baseParams, onCancelled, wsForceCancelledDuelId: '99' }),
    );
    expect(onCancelled).not.toHaveBeenCalled();
  });

  it('does NOT call onCancelled when there is no force-cancel signal', () => {
    const onCancelled = vi.fn();
    renderHook(() =>
      useDuelOnChainResolver({ ...baseParams, onCancelled, wsForceCancelledDuelId: null }),
    );
    expect(onCancelled).not.toHaveBeenCalled();
  });
});
