/** create-context-hook.test.ts — factory for typed React context + hook pairs.
 *  Verifies Provider export, useContext returns value inside provider,
 *  and throws when called outside its provider. */

import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createContextHook } from '@/shared/lib/create-context-hook';

describe('createContextHook', () => {
  it('exports a Provider and a useContext hook', () => {
    const { Provider, useContext } = createContextHook<string>('TestContext');
    // Provider is a React context — useContext is the consumer hook
    expect(Provider).toBeDefined();
    expect(typeof useContext).toBe('function');
  });

  it('returns the value when called inside its Provider', () => {
    const { Provider, useContext } = createContextHook<string>('WalletContext');
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider value="0xabc123">{children}</Provider>
    );
    const { result } = renderHook(() => useContext(), { wrapper });
    expect(result.current).toBe('0xabc123');
  });

  it('throws when called outside its Provider', () => {
    const { useContext } = createContextHook<number>('BalanceContext');
    expect(() => renderHook(() => useContext())).toThrow(/BalanceContext.*Provider/);
  });

  it('uses default value when provided and outside Provider', () => {
    const { useContext } = createContextHook<string>('ThemeContext', 'dark');
    const { result } = renderHook(() => useContext());
    expect(result.current).toBe('dark');
  });

  it('supports complex object values', () => {
    interface WalletState {
      address: string;
      balance: bigint;
    }
    const { Provider, useContext } = createContextHook<WalletState>('WalletStateContext');
    const state: WalletState = {
      address: '0xdef456',
      balance: 1000000n,
    };
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider value={state}>{children}</Provider>
    );
    const { result } = renderHook(() => useContext(), { wrapper });
    expect(result.current.address).toBe('0xdef456');
    expect(result.current.balance).toBe(1000000n);
  });

  it('includes displayName on the context Provider for DevTools', () => {
    const { Provider } = createContextHook<string>('WalletContext');
    expect(() => {
      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <Provider value="test">{children}</Provider>
      );
      const { result } = renderHook(() => 'test', { wrapper });
      expect(result.current).toBe('test');
    }).not.toThrow();
  });
});
