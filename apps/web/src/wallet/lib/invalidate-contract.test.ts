import type { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('wagmi/query', () => ({
  readContractQueryKey: vi.fn((params: Record<string, unknown>) => [
    'readContract',
    params.address,
    params.functionName,
    params.args,
  ]),
}));

const { readContractQueryKey } = await import('wagmi/query');
const { invalidateContractRead } = await import('./invalidate-contract.js');

describe('invalidateContractRead', () => {
  const mockInvalidate = vi.fn().mockResolvedValue(undefined);
  const mockQueryClient = {
    invalidateQueries: mockInvalidate,
  } as unknown as QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls invalidateQueries with queryKey from readContractQueryKey', () => {
    const params = {
      address: '0xVault000000000000000000000000000000000000' as const,
      abi: [],
      functionName: 'escrowBalance',
      args: ['0xPlayer0000000000000000000000000000000000000000'],
    };
    invalidateContractRead(mockQueryClient, params);
    expect(readContractQueryKey).toHaveBeenCalledWith(params);
    expect(mockInvalidate).toHaveBeenCalledWith({
      queryKey: expect.arrayContaining([
        'readContract',
        '0xVault000000000000000000000000000000000000',
        'escrowBalance',
      ]),
    });
  });

  it('passes args correctly to readContractQueryKey', () => {
    const params = {
      address: '0xUsdc00000000000000000000000000000000000000' as const,
      abi: [],
      functionName: 'balanceOf',
      args: ['0xPlayer0000000000000000000000000000000000000000'] as const,
    };
    invalidateContractRead(mockQueryClient, params);
    expect(readContractQueryKey).toHaveBeenCalledWith(params);
  });

  it('returns the promise from invalidateQueries', () => {
    const params = {
      address: '0xVault000000000000000000000000000000000000' as const,
      abi: [],
      functionName: 'playerBalance',
      args: ['0xPlayer0000000000000000000000000000000000000000'] as const,
    };
    const result = invalidateContractRead(mockQueryClient, params);
    expect(result).toBeInstanceOf(Promise);
  });

  it('supports refetchType option', () => {
    const params = {
      address: '0xVault000000000000000000000000000000000000' as const,
      abi: [],
      functionName: 'playerBalance',
      args: ['0xPlayer0000000000000000000000000000000000000000'] as const,
    };
    invalidateContractRead(mockQueryClient, params, { refetchType: 'active' as const });
    expect(mockInvalidate).toHaveBeenCalledWith(expect.objectContaining({ refetchType: 'active' }));
  });
});
