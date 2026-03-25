import { useEffect } from 'react';

/**
 * Escape hatch for syncing with an external system on mount only.
 * Prefer derived state or event handlers for all other cases.
 */
export function useMountEffect(effect: () => void | (() => void)) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(effect, []);
}
