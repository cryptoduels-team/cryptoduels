import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@tanstack/react-query', () => ({
  useMutationState: vi.fn(),
}));

import { useMutationState } from '@tanstack/react-query';
import { usePendingMutations, type PendingMutationsConfig } from './use-pending-mutations';

describe('usePendingMutations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns count of pending mutations for given mutationKey', () => {
    vi.mocked(useMutationState).mockReturnValue([
      { state: { variables: '100' } },
      { state: { variables: '200' } },
    ]);

    const config: PendingMutationsConfig = {
      mutationKey: ['deposit', '0xabc'],
    };

    const result = usePendingMutations(config);

    expect(result).toBe(2);
    expect(useMutationState).toHaveBeenCalledWith({
      filters: { mutationKey: ['deposit', '0xabc'], status: 'pending' },
      select: undefined,
    });
  });

  it('returns 0 when no pending mutations exist', () => {
    vi.mocked(useMutationState).mockReturnValue([]);

    const result = usePendingMutations({
      mutationKey: ['withdraw', '0xdef'],
    });

    expect(result).toBe(0);
  });

  it('passes select callback to useMutationState when provided', () => {
    const select = vi.fn();
    vi.mocked(useMutationState).mockReturnValue([]);

    usePendingMutations({
      mutationKey: ['duel-entry'],
      select,
    });

    expect(useMutationState).toHaveBeenCalledWith({
      filters: { mutationKey: ['duel-entry'], status: 'pending' },
      select,
    });
  });

  it('uses pending status filter always', () => {
    vi.mocked(useMutationState).mockReturnValue([]);

    usePendingMutations({
      mutationKey: ['approve'],
    });

    const call = vi.mocked(useMutationState).mock.calls[0][0];
    expect(call.filters.status).toBe('pending');
  });

  it('handles complex mutationKey arrays', () => {
    vi.mocked(useMutationState).mockReturnValue([
      { state: { variables: 1 } },
    ]);

    const result = usePendingMutations({
      mutationKey: ['deposit', '0xabc', 'USDC', 'tier1'],
    });

    expect(result).toBe(1);
    expect(useMutationState).toHaveBeenCalledWith({
      filters: {
        mutationKey: ['deposit', '0xabc', 'USDC', 'tier1'],
        status: 'pending',
      },
      select: undefined,
    });
  });
});
