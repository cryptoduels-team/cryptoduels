'use client';

import type { CoinSide } from '@cryptoduels/shared/src/types/duel';
import { CoinVerticalIcon } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { spring } from '@/shared/lib/motion';

const CHOICE_TIMEOUT_MS = 10_000;
const TICK_INTERVAL_MS = 100;
const URGENCY_THRESHOLD_MS = 3_000;

interface CoinFlipChoiceProps {
  isChooser: boolean;
  onChoice: (choice: CoinSide) => void;
  onTimeout: () => void;
}

const enterAnim = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
};

export function CoinFlipChoice({ isChooser, onChoice, onTimeout }: CoinFlipChoiceProps) {
  const [timeLeft, setTimeLeft] = useState(CHOICE_TIMEOUT_MS);
  const [chosen, setChosen] = useState<CoinSide | null>(null);

  // `timedOut` is gate-only state — read inside the interval callback, never
  // in render. Keeping it as `useState` triggered a re-render at timeout that
  // never showed any new UI (the `Has elegido…` view depends on `chosen`, not
  // on `timedOut`). Refs avoid that wasted commit and satisfy
  // react-doctor/rerender-state-only-in-handlers + no-cascading-set-state.
  //
  // `chosenRef` is also updated SYNCHRONOUSLY inside `handleChoice` to close a
  // race window: if a click lands between the last interval tick and React's
  // commit, the tick callback would still read `chosenRef.current === null`
  // (state not committed yet) and fire `onTimeout` despite the choice being
  // already made.
  const timedOutRef = useRef(false);
  const chosenRef = useRef<CoinSide | null>(null);
  const onTimeoutRef = useRef(onTimeout);

  // Align with useChessTimer's convention: sync prop-mirroring refs via an
  // effect rather than during render. Idempotent assignment in render is
  // permitted by React 19 but the effect form is the codebase's evolving
  // standard (post-React-Compiler).
  useEffect(() => {
    onTimeoutRef.current = onTimeout;
  }, [onTimeout]);

  useEffect(() => {
    if (chosen !== null || timedOutRef.current) return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        const next = Math.max(0, prev - TICK_INTERVAL_MS);
        if (next <= 0 && !timedOutRef.current && chosenRef.current === null) {
          timedOutRef.current = true;
          // Defensive: the effect WILL re-run when `chosen` changes (cleanup
          // clears this interval), but a race-free path needs explicit
          // clearInterval here too — between this tick and the next React
          // commit, another tick could be queued by the runtime.
          clearInterval(interval);
          onTimeoutRef.current();
        }
        return next;
      });
    }, TICK_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [chosen]);

  const handleChoice = (side: CoinSide) => {
    // Read the ref, not the state — closes the race window described above.
    if (chosenRef.current !== null) return;
    chosenRef.current = side;
    setChosen(side);
    onChoice(side);
  };

  const secondsLeft = Math.ceil(timeLeft / 1000);
  const progress = timeLeft / CHOICE_TIMEOUT_MS;
  const isUrgent = timeLeft <= URGENCY_THRESHOLD_MS && timeLeft > 0;

  // Determine which state to render
  const stateKey = !isChooser ? 'non-chooser' : chosen !== null ? 'post-choice' : 'chooser';

  return (
    <AnimatePresence mode="wait">
      {stateKey === 'non-chooser' && (
        <m.div
          key="non-chooser"
          {...enterAnim}
          transition={spring.smooth}
          className="flex flex-col items-center gap-5 py-12"
        >
          <m.div
            animate={{ rotateY: 360 }}
            transition={{ duration: 3, repeat: Infinity, ease: [0.45, 0.05, 0.55, 0.95] }}
            style={{ transformStyle: 'preserve-3d' }}
          >
            <CoinVerticalIcon size={48} weight="light" className="text-accent" />
          </m.div>
          <m.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={spring.snappy}
            className="font-display text-lg text-text-secondary"
          >
            Tu oponente está eligiendo lado…
          </m.p>
          <div className="flex items-center gap-2">
            <m.div className="h-1.5 w-32 overflow-hidden rounded-full bg-surface-elevated">
              <m.div
                className="h-full origin-left rounded-full bg-accent"
                style={{ scaleX: progress }}
                transition={{ duration: 0.1 }}
              />
            </m.div>
            <p className="font-mono text-sm text-text-dimmed" aria-live="polite">
              {secondsLeft}s
            </p>
          </div>
        </m.div>
      )}

      {stateKey === 'post-choice' && (
        <m.div
          key="post-choice"
          {...enterAnim}
          transition={spring.playful}
          className="flex flex-col items-center gap-5 py-12"
          aria-live="assertive"
        >
          <m.div
            initial={{ scale: 0.8 }}
            animate={{ scale: 1.05 }}
            transition={spring.bouncy}
            className="relative"
          >
            {/* Glow behind chosen icon */}
            <m.div
              className="absolute inset-0 rounded-full blur-xl"
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.4 }}
              transition={{ duration: 0.6 }}
              style={{
                background: chosen === 'CARA' ? 'var(--color-accent)' : 'var(--color-foreground)',
              }}
            />
            <CoinVerticalIcon
              size={48}
              weight={chosen === 'CARA' ? 'fill' : 'light'}
              className={chosen === 'CARA' ? 'text-accent relative' : 'text-foreground relative'}
            />
          </m.div>
          <m.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring.playful, delay: 0.1 }}
            className="font-display text-lg text-foreground"
          >
            Has elegido{' '}
            <span className="font-bold text-accent">{chosen === 'CARA' ? 'Cara' : 'Cruz'}</span>
          </m.p>
          <m.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.3 }}
            className="font-display text-sm text-text-secondary"
          >
            Esperando al lanzamiento…
          </m.p>
        </m.div>
      )}

      {stateKey === 'chooser' && (
        <m.div
          key="chooser"
          {...enterAnim}
          transition={spring.smooth}
          className="flex flex-col items-center gap-8 py-16"
          role="group"
          aria-label="Elige un lado de la moneda"
        >
          {/* Ambient glow */}
          <m.div
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
            animate={{
              opacity: isUrgent ? [0.15, 0.35] : [0.05, 0.15],
            }}
            transition={{
              duration: isUrgent ? 0.4 : 1.5,
              repeat: Infinity,
              repeatType: 'reverse',
            }}
          >
            <div
              className="size-48 rounded-full blur-3xl"
              style={{ background: isUrgent ? 'var(--color-warning)' : 'var(--color-accent)' }}
            />
          </m.div>

          {/* Spinning coin icon */}
          <m.div
            animate={{ rotateY: 360 }}
            transition={{
              duration: isUrgent ? 1 : 2.5,
              repeat: Infinity,
              ease: [0.45, 0.05, 0.55, 0.95],
            }}
            style={{ transformStyle: 'preserve-3d' }}
          >
            <CoinVerticalIcon size={40} weight="duotone" className="text-accent" />
          </m.div>

          {/* Heading */}
          <m.h2
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={spring.bouncy}
            className="font-display text-2xl font-semibold tracking-tight text-foreground md:text-3xl"
          >
            {isUrgent ? '¡Decide ya!' : '¡Te toca elegir!'}
          </m.h2>

          {/* Choice buttons */}
          <div className="flex gap-6">
            <m.button
              type="button"
              onClick={() => handleChoice('CARA')}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring.bouncy, delay: 0.1 }}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              className="flex flex-col items-center gap-3 rounded-2xl bg-accent/10 px-10 py-5 ring-2 ring-accent/20 transition-colors hover:bg-accent/15 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            >
              <CoinVerticalIcon size={44} weight="fill" className="text-accent" />
              <span className="font-display text-lg font-semibold text-foreground">Cara</span>
            </m.button>

            <m.button
              type="button"
              onClick={() => handleChoice('CRUZ')}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring.bouncy, delay: 0.2 }}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              className="flex flex-col items-center gap-3 rounded-2xl bg-foreground/5 px-10 py-5 ring-2 ring-foreground/10 transition-colors hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            >
              <CoinVerticalIcon size={44} weight="light" className="text-foreground/70" />
              <span className="font-display text-lg font-semibold text-foreground">Cruz</span>
            </m.button>
          </div>

          {/* Countdown bar */}
          <div className="w-full max-w-xs">
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated">
              <m.div
                className="h-full origin-left rounded-full"
                style={{
                  scaleX: progress,
                  backgroundColor: isUrgent ? 'var(--color-warning)' : 'var(--color-accent)',
                }}
                animate={isUrgent ? { opacity: [1, 0.6, 1] } : { opacity: 1 }}
                transition={
                  isUrgent
                    ? { duration: 0.4, repeat: Infinity, ease: 'easeInOut' }
                    : { duration: 0.1 }
                }
              />
            </div>
            <p className="mt-1.5 text-center font-mono text-sm text-text-dimmed" aria-live="polite">
              {secondsLeft}s para elegir
            </p>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
