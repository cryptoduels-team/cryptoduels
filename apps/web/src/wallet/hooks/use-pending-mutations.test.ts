import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeQueryClient } from '@/shared/lib/query-client';
import { usePendingMutations } from './use-pending-mutations.js';

vi.mock('@tanstack/react-query', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-query')>();
  return {
    ...actual,
    useMutationState: vi.fn(),
  };
});

const { useMutationState } = await import('@tanstack/react-query');

function createWrapper() {
  const queryClient = makeQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return QueryClientProvider({ client: queryClient, children });
  };
}

describe('usePendingMutations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns empty array when no pending mutations exist', () => {
    vi.mocked(useMutationState).mockReturnValue([]);
    const { result } = renderHook(() => usePendingMutations(['deposit', '0xabc']), {
      wrapper: createWrapper(),
    });
    expect(result.current).toEqual([]);
  });

  it('returns variables for pending mutations matching the key', () => {
    vi.mocked(useMutationState).mockReturnValue(['1000000', '5000000']);
    const { result } = renderHook(() => usePendingMutations(['deposit', '0xabc']), {
      wrapper: createWrapper(),
    });
    expect(result.current).toEqual(['1000000', '5000000']);
  });

  it('returns correct count via pendingCount', () => {
    vi.mocked(useMutationState).mockReturnValue(['1000000', '5000000', '2500000']);
    const { result } = renderHook(() => usePendingMutations(['withdraw', '0xdef']), {
      wrapper: createWrapper(),
    });
    expect(result.current).toHaveLength(3);
  });

  it('passes correct filters to useMutationState', () => {
    vi.mocked(useMutationState).mockReturnValue([]);
    const mutationKey = ['deposit', '0x123'];
    renderHook(() => usePendingMutations(mutationKey), {
      wrapper: createWrapper(),
    });
    expect(useMutationState).toHaveBeenCalledWith({
      filters: { mutationKey, status: 'pending' },
      select: expect.any(Function),
    });
  });

  it('select function extracts variables from mutation state', () => {
    vi.mocked(useMutationState).mockImplementation((opts) => {
      const mockMutation = {
        state: { variables: '2000000' },
      };
      return opts?.select ? [opts.select(mockMutation as never)] : [];
    });
    const { result } = renderHook(() => usePendingMutations(['deposit', '0xabc']), {
      wrapper: createWrapper(),
    });
    expect(result.current).toEqual(['2000000']);
  });
});
