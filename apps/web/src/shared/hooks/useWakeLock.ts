'use client';

import { useEffect, useRef } from 'react';

/**
 * Keeps screen awake during active duels.
 * Auto-releases on background, re-acquires on foreground.
 */
export function useWakeLock(enabled: boolean): void {
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return;

    async function acquire() {
      try {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
      } catch {
        // Silently fail — device may not support or page not visible
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible' && enabled) {
        acquire();
      }
    }

    acquire();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      wakeLockRef.current?.release();
      wakeLockRef.current = null;
    };
  }, [enabled]);
}
