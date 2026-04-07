import { describe, it, expect } from 'vitest';
import {
  isPlayerBalanceQuery,
  isUsdcBalanceQuery,
  isAllowanceQuery,
} from './usePlayerBalance';
import { VAULT_ADDRESS } from '@/contracts/addresses';

const PLAYER = '0xABCDabcdABCDabcdABCDabcdABCDabcdABCDabcd' as `0x${string}`;
const OTHER = '0x1111111111111111111111111111111111111111' as `0x${string}`;

/**
 * Wagmi v2 readContract queryKey shape:
 *   ['readContract', { address, functionName, args, chainId, ... }]
 */

describe('isPlayerBalanceQuery', () => {
  it('returns true for a matching vault balances query key', () => {
    const queryKey = [
      'readContract',
      { address: VAULT_ADDRESS, functionName: 'balances', args: [PLAYER], chainId: 2020 },
    ] as const;
    expect(isPlayerBalanceQuery(queryKey, PLAYER)).toBe(true);
  });

  it('returns false when functionName is not balances', () => {
    const queryKey = [
      'readContract',
      { address: VAULT_ADDRESS, functionName: 'allowance', args: [PLAYER], chainId: 2020 },
    ] as const;
    expect(isPlayerBalanceQuery(queryKey, PLAYER)).toBe(false);
  });

  it('returns false for a malformed query key (too short)', () => {
    expect(isPlayerBalanceQuery(['readContract'] as readonly unknown[], PLAYER)).toBe(false);
  });
});

describe('isUsdcBalanceQuery', () => {
  it('returns true for a matching balanceOf query key', () => {
    const queryKey = [
      'readContract',
      { functionName: 'balanceOf', args: [PLAYER], chainId: 2020 },
    ] as const;
    expect(isUsdcBalanceQuery(queryKey, PLAYER)).toBe(true);
  });

  it('returns false when args contain a different wallet address', () => {
    const queryKey = [
      'readContract',
      { functionName: 'balanceOf', args: [OTHER], chainId: 2020 },
    ] as const;
    expect(isUsdcBalanceQuery(queryKey, PLAYER)).toBe(false);
  });
});

describe('isAllowanceQuery', () => {
  it('returns true for a matching allowance query key', () => {
    const queryKey = [
      'readContract',
      { functionName: 'allowance', args: [PLAYER, VAULT_ADDRESS], chainId: 2020 },
    ] as const;
    expect(isAllowanceQuery(queryKey, PLAYER)).toBe(true);
  });

  it('returns false when owner address differs', () => {
    const queryKey = [
      'readContract',
      { functionName: 'allowance', args: [OTHER, VAULT_ADDRESS], chainId: 2020 },
    ] as const;
    expect(isAllowanceQuery(queryKey, PLAYER)).toBe(false);
  });
});
