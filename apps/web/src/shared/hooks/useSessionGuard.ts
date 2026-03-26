'use client';

import { useState, useEffect } from 'react';

const CHANNEL_NAME = 'cryptoduels_session';

/**
 * Detects duplicate tabs via BroadcastChannel.
 * Returns true if another tab is already open.
 */
export function useSessionGuard(): boolean {
  const [isDuplicate, setIsDuplicate] = useState(false);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;

    const channel = new BroadcastChannel(CHANNEL_NAME);

    channel.onmessage = (event) => {
      if (event.data?.type === 'TAB_OPENED') {
        setIsDuplicate(true);
      }
    };

    channel.postMessage({ type: 'TAB_OPENED' });

    return () => channel.close();
  }, []);

  return isDuplicate;
}
