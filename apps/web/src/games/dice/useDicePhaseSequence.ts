import { useEffect, useRef, useState } from 'react';

/** `suspense` is the mount-only starting state; every other phase comes from NORMAL_FLOW. */
export type DicePhase = 'suspense' | 'rolling' | 'reveal' | 'feedback';

interface PhaseStep {
  delayMs: number;
  phase: DicePhase | null; // null = onComplete sentinel
}

// Static choreography tables — pure data, mirror the original `schedule` chain.
// Each delay is relative to the previous step (cumulative, not absolute).
const NORMAL_FLOW: PhaseStep[] = [
  { delayMs: 2000, phase: 'rolling' },
  { delayMs: 2000, phase: 'reveal' },
  { delayMs: 1000, phase: 'feedback' },
  { delayMs: 800, phase: null }, // onComplete
];

interface UseDicePhaseSequenceArgs {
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
  // eslint-disable-next-line react-hooks/refs -- latest-prop ref mirror; read only in the post-commit completion closure, not render
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const fireComplete = () => onCompleteRef.current();

    if (forceSkip) {
      setPhase('feedback');
      timers.push(setTimeout(fireComplete, 500));
      return () => timers.forEach(clearTimeout);
    }

    const flow = NORMAL_FLOW;
    let elapsed = 0;
    for (const step of flow) {
      elapsed += step.delayMs;
      const action = step.phase;
      if (action === null) {
        timers.push(setTimeout(fireComplete, elapsed));
      } else {
        timers.push(setTimeout(() => setPhase(action), elapsed));
      }
    }

    return () => timers.forEach(clearTimeout);
    // Only a preference change can restart the sequence; the flow is fixed.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a preference change can restart the fixed flow
  }, [forceSkip]);

  return phase;
}
