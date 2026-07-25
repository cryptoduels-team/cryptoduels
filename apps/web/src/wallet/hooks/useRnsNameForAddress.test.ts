import { describe, expect, it, vi } from 'vitest';

vi.mock('@sky-mavis/tanto-widget', () => ({
  useRnsName: vi.fn(() => ({ data: undefined, isLoading: true })),
}));

import { useRnsName } from '@sky-mavis/tanto-widget';
import { useRnsNameForAddress } from './useRnsNameForAddress';

describe('useRnsNameForAddress', () => {
  it('exports a function', () => {
    expect(typeof useRnsNameForAddress).toBe('function');
  });

  it('calls useRnsName from tanto-widget', () => {
    const mockAddress = '0x1234567890abcdef1234567890abcdef12345678' as `0x${string}`;
    useRnsNameForAddress({ address: mockAddress });
    expect(useRnsName).toHaveBeenCalledWith({
      address: mockAddress,
      chainId: expect.any(Number),
    });
  });

  it('passes undefined address gracefully', () => {
    useRnsNameForAddress({ address: undefined });
    expect(useRnsName).toHaveBeenCalledWith({
      address: undefined,
      chainId: expect.any(Number),
    });
  });
});
