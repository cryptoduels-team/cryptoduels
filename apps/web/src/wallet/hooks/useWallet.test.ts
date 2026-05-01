/**
 * Tests for useWalletWeb3 — thin wrapper over wagmi + usePlayerBalance.
 */

import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('wagmi', () => ({
  useAccount: vi.fn(),
  useDisconnect: vi.fn(),
}));

vi.mock('@/wallet/hooks/usePlayerBalance', () => ({
  usePlayerBalance: vi.fn(),
}));

import { useAccount, useDisconnect } from 'wagmi';
import { usePlayerBalance } from '@/wallet/hooks/usePlayerBalance';
import { useWalletWeb3 } from './useWallet';

const mockUseAccount = vi.mocked(useAccount);
const mockUseDisconnect = vi.mocked(useDisconnect);
const mockUsePlayerBalance = vi.mocked(usePlayerBalance);

describe('useWalletWeb3', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseDisconnect.mockReturnValue({ disconnect: vi.fn() } as unknown as ReturnType<
      typeof useDisconnect
    >);
    mockUsePlayerBalance.mockReturnValue({
      balance: 0n,
      formatted: '0.00',
      isLoading: false,
    } as ReturnType<typeof usePlayerBalance>);
  });

  it('returns address, isConnected, balance when connected', () => {
    const addr = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
    mockUseAccount.mockReturnValue({
      address: addr,
      isConnected: true,
      isConnecting: false,
    } as ReturnType<typeof useAccount>);
    mockUsePlayerBalance.mockReturnValue({
      balance: 250_000000n,
      formatted: '250.00',
      isLoading: false,
    } as ReturnType<typeof usePlayerBalance>);

    const { result } = renderHook(() => useWalletWeb3());

    expect(result.current.address).toBe(addr);
    expect(result.current.isConnected).toBe(true);
    expect(result.current.balance).toBe('250.00');
    expect(result.current.balanceRaw).toBe(250_000000n);
  });

  it('returns null address when disconnected', () => {
    mockUseAccount.mockReturnValue({
      address: undefined,
      isConnected: false,
      isConnecting: false,
    } as ReturnType<typeof useAccount>);

    const { result } = renderHook(() => useWalletWeb3());

    expect(result.current.address).toBeNull();
    expect(result.current.isConnected).toBe(false);
  });

  it('disconnect function is exposed', () => {
    const disconnectFn = vi.fn();
    mockUseAccount.mockReturnValue({
      address: undefined,
      isConnected: false,
      isConnecting: false,
    } as ReturnType<typeof useAccount>);
    mockUseDisconnect.mockReturnValue({ disconnect: disconnectFn } as unknown as ReturnType<
      typeof useDisconnect
    >);

    const { result } = renderHook(() => useWalletWeb3());

    expect(result.current.disconnect).toBe(disconnectFn);

    act(() => {
      result.current.disconnect();
    });
    expect(disconnectFn).toHaveBeenCalledOnce();
  });
});
