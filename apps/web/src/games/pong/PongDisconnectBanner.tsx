'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useWsContext } from '@/ws/WebSocketProvider';
import { spring } from '@/shared/lib/motion';

const TICK_INTERVAL_MS = 250;
const DEFAULT_SECONDS_LEFT = 5;

// Banner shown while opponent is disconnected; countdown is derived from
// (startedAtMs, graceMs, Date.now()) on every render — no cascading setState.
export function PongDisconnectBanner() {
  const { pongOpponentDisconnect } = useWsContext();
  // Re-render tick; the displayed countdown is computed below, not stored.
  const [, setTick] = useState(0);

  const startedAtMs = pongOpponentDisconnect?.startedAtMs ?? null;
  const graceMs = pongOpponentDisconnect?.graceMs ?? null;

  useEffect(() => {
    if (startedAtMs === null || graceMs === null) return;
    const id = setInterval(() => setTick((t) => t + 1), TICK_INTERVAL_MS);
    return () => clearInterval(id);
  }, [startedAtMs, graceMs]);

  const secondsLeft =
    startedAtMs !== null && graceMs !== null
      // react-doctor-disable-next-line react-hooks-js/purity -- tick-driven countdown display; component re-renders every 250ms to show live wall-clock (canonical tick-display pattern)
      ? Math.max(0, Math.ceil((graceMs - (Date.now() - startedAtMs)) / 1000))
      : DEFAULT_SECONDS_LEFT;

  return (
    <AnimatePresence>
      {pongOpponentDisconnect && (
        <m.div
          key="disconnect-banner"
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={spring.smooth}
          className="mt-4 rounded-md bg-background-elevated px-4 py-2 text-text-dimmed"
        >
          {/* @security: countdown is informational only; forfeit decision is made by worker on-chain. */}
          Esperando oponente: {secondsLeft}s
        </m.div>
      )}
    </AnimatePresence>
  );
}
