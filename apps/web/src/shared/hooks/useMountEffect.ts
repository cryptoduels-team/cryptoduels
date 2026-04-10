import { useEffect } from 'react';

/**
 * Escape hatch for syncing with an external system on mount only.
 * Prefer derived state or event handlers for all other cases.
 */
export function useMountEffect(effect: () => undefined | (() => void)) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional mount-only effect
  useEffect(effect, []);
}
