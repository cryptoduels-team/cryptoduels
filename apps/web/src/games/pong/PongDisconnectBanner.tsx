'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useWsContext } from '@/ws/WebSocketProvider';
import { spring } from '@/shared/lib/motion';

// Banner shown while opponent is disconnected; countdown derived from reducer timestamp (pure).
export function PongDisconnectBanner() {
  const { pongOpponentDisconnect } = useWsContext();
  const [secondsLeft, setSecondsLeft] = useState(5);

  const startedAtMs = pongOpponentDisconnect?.startedAtMs ?? null;
  const graceMs = pongOpponentDisconnect?.graceMs ?? null;

  useEffect(() => {
    if (startedAtMs === null || graceMs === null) return;
    const computeRemaining = () => {
      const elapsed = Date.now() - startedAtMs;
      return Math.max(0, Math.ceil((graceMs - elapsed) / 1000));
    };
    setSecondsLeft(computeRemaining());
    const id = setInterval(() => setSecondsLeft(computeRemaining()), 250);
    return () => clearInterval(id);
  }, [startedAtMs, graceMs]);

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
          Esperando oponente — {secondsLeft}s
        </m.div>
      )}
    </AnimatePresence>
  );
}
