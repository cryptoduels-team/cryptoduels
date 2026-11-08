'use client';

/**
 * The result moment, shared by the three VRF game status lines.
 *
 * The wrapper, the reveal transition and the caption used to be copied into each
 * game file; the copies drifted in class names and had to be re-fixed three times
 * whenever the contract moved. The score itself stays with the caller, because
 * that is what actually differs per game.
 */
import { m } from 'motion/react';
import type { ReactNode } from 'react';
import { motionDelayS, motionDurationS, motionEase } from '@/shared/lib/motion-tokens';

export function StatusFeedback({ caption, children }: { caption: ReactNode; children: ReactNode }) {
  return (
    <m.div
      key="feedback"
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: motionDurationS.reveal, ease: motionEase.reveal }}
      className="flex flex-col items-center gap-1"
    >
      {children}
      <m.span
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          delay: motionDelayS.stagger,
          duration: motionDurationS.enter,
          ease: motionEase.out,
        }}
        className="text-xs tracking-widest uppercase"
        style={{ color: 'var(--text-muted)' }}
      >
        {caption}
      </m.span>
    </m.div>
  );
}
