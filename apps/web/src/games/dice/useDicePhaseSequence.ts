import { useRef, useState } from 'react';
import { useMountEffect } from '@/shared/hooks/useMountEffect';

export type DicePhase =
  | 'suspense'
  | 'rolling'
  | 'tied-reveal'
  | 'tie-text'
  | 'reroll-tumble'
  | 'reroll-reveal'
  | 'reveal'
  | 'feedback';

interface PhaseStep {
  delay: number;
  phase: DicePhase | null; // null = onComplete sentinel
}

// Static choreography tables — pure data, mirror the original `schedule` chain.
// Each delay is relative to the previous step (cumulative, not absolute).
const NORMAL_FLOW: PhaseStep[] = [
  { delay: 2000, phase: 'rolling' },
  { delay: 2000, phase: 'reveal' },
  { delay: 1000, phase: 'feedback' },
  { delay: 800, phase: null }, // onComplete
];

const TIE_FLOW: PhaseStep[] = [
  { delay: 2000, phase: 'rolling' },
  { delay: 1500, phase: 'tied-reveal' },
  { delay: 1000, phase: 'tie-text' },
  { delay: 500, phase: 'reroll-tumble' },
  { delay: 1500, phase: 'reroll-reveal' },
  { delay: 1000, phase: 'feedback' },
  { delay: 800, phase: null }, // onComplete
];

interface UseDicePhaseSequenceArgs {
  isTie: boolean;
  forceSkip: boolean;
  onComplete: () => void;
}

/**
 * Drives the visual phase sequence of a dice duel animation.
 *
 * Two timelines are encoded as static tables (NORMAL_FLOW / TIE_FLOW). A single
 * mount effect chains setTimeout calls and tracks them for cleanup, so every
 * pending timer is cancelled on unmount.
 *
 * `forceSkip=true` (reduced-motion users) collapses the whole choreography to a
 * single 500ms feedback flash before onComplete fires.
 */
export function useDicePhaseSequence({
  isTie,
  forceSkip,
  onComplete,
}: UseDicePhaseSequenceArgs): DicePhase {
  const [phase, setPhase] = useState<DicePhase>(forceSkip ? 'feedback' : 'suspense');

  // Stable callback indirection — the mount effect captures `onCompleteRef`
  // (which is stable) and reads `.current` at firing time. This decouples the
  // timer chain from the onComplete identity, so a parent re-render with a new
  // callback reference (the host’s `handleAnimationComplete` recreated each
  // render under React Compiler) doesn't fire a stale closure.
  const onCompleteRef = useRef(onComplete);
  // react-doctor-disable-next-line react-hooks-js/refs -- latest-prop ref mirror; read only in the post-commit completion closure, not render
  onCompleteRef.current = onComplete;

  useMountEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const fireComplete = () => onCompleteRef.current();

    if (forceSkip) {
      timers.push(setTimeout(fireComplete, 500));
      return () => timers.forEach(clearTimeout);
    }

    const flow = isTie ? TIE_FLOW : NORMAL_FLOW;
    let elapsed = 0;
    for (const step of flow) {
      elapsed += step.delay;
      const action = step.phase;
      if (action === null) {
        timers.push(setTimeout(fireComplete, elapsed));
      } else {
        timers.push(setTimeout(() => setPhase(action), elapsed));
      }
    }

    return () => timers.forEach(clearTimeout);
  });

  return phase;
}
