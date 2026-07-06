/** Factory for typed React context + hook pairs with error boundary. */

import { createContext, useContext } from "react";

type ContextHookResult<T> = {
  Provider: React.Provider<T>;
  useContext: () => T;
};

export function createContextHook<T>(
  name: string,
  defaultValue?: T,
): ContextHookResult<T> {
  const context = createContext<T | undefined>(defaultValue);
  context.displayName = `${name}.Provider`;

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
