/** create-context-hook.test.ts — factory for typed React context + hook pairs.
 *  Verifies Provider creation, hook throws outside Provider, value passing,
 *  value updates on prop change, and default value fallback. */

import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { createContextHook } from '@/shared/lib/create-context-hook';

describe('createContextHook', () => {
  it('creates a Provider and useContext hook pair', () => {
    const { Provider, useContext } = createContextHook<string>('TestContext');
    expect(Provider).toBeDefined();
    expect(typeof useContext).toBe('function');
  });

  it('throws when useContext is called outside its Provider', () => {
    const { useContext } = createContextHook<string>('TestContext');
    expect(() => renderHook(() => useContext())).toThrow(/TestContext/);
  });

  it('returns the context value when called inside Provider', () => {
    const { Provider, useContext } = createContextHook<string>('TestContext');
    const { result } = renderHook(() => useContext(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <Provider value="hello">{children}</Provider>
      ),
    });
    expect(result.current).toBe('hello');
  });

  it('updates value when Provider props change', () => {
    const { Provider, useContext } = createContextHook<number>('CounterContext');
    let currentValue = 0;
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <Provider value={currentValue}>{children}</Provider>
    );
    const { result, rerender } = renderHook(() => useContext(), {
      wrapper: Wrapper,
    });
    expect(result.current).toBe(0);
    currentValue = 42;
    rerender();
    expect(result.current).toBe(42);
  });

  it('supports default value fallback when provided', () => {
    const { useContext } = createContextHook<number>('DefaultContext', 99);
    const { result } = renderHook(() => useContext(), {
      wrapper: ({ children }: { children: ReactNode }) => children,
    });
    expect(result.current).toBe(99);
  });
});
