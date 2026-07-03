/** create-context-hook.ts — factory for typed React context + hook pairs.
 *
 *  Creates a Provider component and a useContext hook with automatic
 *  error boundary for missing provider. Eliminates boilerplate of
 *  createContext + useContext + null check pattern.
 *
 *  @example
 *    const { Provider, useContext: useDuelState } = createContextHook<DuelState>('DuelState');
 *    // In component tree:
 *    <Provider value={duelState}>...</Provider>
 *    // In child:
 *    const duelState = useDuelState(); // throws if outside Provider
 */

import { createContext, useContext, type ReactNode } from 'react';

export function createContextHook<T>(
  name: string,
  defaultValue?: T,
): {
  Provider: React.Provider<T>;
  useContext: () => T;
} {
  const context = createContext<T | undefined>(defaultValue);

  function useContextHook(): T {
    const value = useContext(context);
    if (value === undefined) {
      throw new Error(
        `useContext("${name}") was called outside of its <${name}.Provider>. ` +
          `Ensure the component is wrapped in <${name}.Provider value={...}>.`,
      );
    }
    return value;
  }

  return {
    Provider: context.Provider as React.Provider<T>,
    useContext: useContextHook,
  };
}
