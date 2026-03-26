'use client';

import { useState, useEffect } from 'react';

const CHANNEL_NAME = 'cryptoduels_session';

/**
 * Detects duplicate tabs via BroadcastChannel probe/response pattern.
 * Returns true if this tab is the DUPLICATE (another tab was already open).
 *
 * Flow:
 * 1. New tab sends TAB_CHECK probe
 * 2. Existing tab responds with TAB_ACK
 * 3. New tab receives TAB_ACK → marks itself as duplicate
 * 4. Existing tab is unaffected
 */
export function useSessionGuard(): boolean {
  const [isDuplicate, setIsDuplicate] = useState(false);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;

    const channel = new BroadcastChannel(CHANNEL_NAME);

    channel.onmessage = (event) => {
      if (event.data?.type === 'TAB_CHECK') {
        // Another tab is asking if anyone is here — respond
        channel.postMessage({ type: 'TAB_ACK' });
      }
      if (event.data?.type === 'TAB_ACK') {
        // An existing tab responded — we are the duplicate
        setIsDuplicate(true);
      }
    };

    // Probe: ask if any other tab is already open
    channel.postMessage({ type: 'TAB_CHECK' });

    return () => channel.close();
  }, []);

  return isDuplicate;
}
