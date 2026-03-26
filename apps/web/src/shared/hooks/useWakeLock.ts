'use client';

import { useEffect, useRef } from 'react';

/**
 * Keeps screen awake during active duels.
 * Auto-releases on background, re-acquires on foreground.
 * Uses AbortController to prevent stale acquire after cleanup.
 */
export function useWakeLock(enabled: boolean): void {
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return;

    let aborted = false;

    async function acquire() {
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (aborted) {
          // Cleanup ran while we were awaiting — release immediately
          sentinel.release();
          return;
        }
        wakeLockRef.current = sentinel;
      } catch {
        // Silently fail — device may not support or page not visible
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible' && !aborted) {
        acquire();
      }
    }

    acquire();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      aborted = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      wakeLockRef.current?.release();
      wakeLockRef.current = null;
    };
  }, [enabled]);
}
