'use client';

import type { CoinSide } from '@cryptoduels/shared/src/types/duel';
import { CoinVertical } from '@phosphor-icons/react';
import { AnimatePresence, motion } from 'framer-motion';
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
  const [timedOut, setTimedOut] = useState(false);

  // Stable refs for values used inside the interval closure to avoid stale captures
  const timedOutRef = useRef(false);
  const chosenRef = useRef<CoinSide | null>(null);
  const onTimeoutRef = useRef(onTimeout);
  timedOutRef.current = timedOut;
  chosenRef.current = chosen;
  onTimeoutRef.current = onTimeout;

  useEffect(() => {
    if (chosen !== null || timedOut) return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        const next = Math.max(0, prev - TICK_INTERVAL_MS);
        if (next <= 0 && !timedOutRef.current && chosenRef.current === null) {
          timedOutRef.current = true;
          setTimedOut(true);
          onTimeoutRef.current();
        }
        return next;
      });
    }, TICK_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [chosen, timedOut]);

  const handleChoice = (side: CoinSide) => {
    if (chosen !== null) return;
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
        <motion.div
          key="non-chooser"
          {...enterAnim}
          transition={spring.smooth}
          className="flex flex-col items-center gap-5 py-12"
        >
          <motion.div
            animate={{ rotateY: 360 }}
            transition={{ duration: 3, repeat: Infinity, ease: [0.45, 0.05, 0.55, 0.95] }}
            style={{ transformStyle: 'preserve-3d' }}
          >
            <CoinVertical size={48} weight="light" className="text-accent" />
          </motion.div>
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={spring.snappy}
            className="font-display text-lg text-text-secondary"
          >
            Tu oponente está eligiendo lado...
          </motion.p>
          <div className="flex items-center gap-2">
            <motion.div className="h-1.5 w-32 overflow-hidden rounded-full bg-surface-elevated">
              <motion.div
                className="h-full origin-left rounded-full bg-accent"
                style={{ scaleX: progress }}
                transition={{ duration: 0.1, ease: 'linear' }}
              />
            </motion.div>
            <p className="font-mono text-sm text-text-dimmed">{secondsLeft}s</p>
          </div>
        </motion.div>
      )}

      {stateKey === 'post-choice' && (
        <motion.div
          key="post-choice"
          {...enterAnim}
          transition={spring.playful}
          className="flex flex-col items-center gap-5 py-12"
          aria-live="assertive"
        >
          <motion.div
            initial={{ scale: 0.8 }}
            animate={{ scale: 1.05 }}
            transition={spring.bouncy}
            className="relative"
          >
            {/* Glow behind chosen icon */}
            <motion.div
              className="absolute inset-0 rounded-full blur-xl"
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.4 }}
              transition={{ duration: 0.6 }}
              style={{
                background: chosen === 'CARA' ? 'var(--color-accent)' : 'var(--color-foreground)',
              }}
            />
            <CoinVertical
              size={48}
              weight={chosen === 'CARA' ? 'fill' : 'light'}
              className={chosen === 'CARA' ? 'text-accent relative' : 'text-foreground relative'}
            />
          </motion.div>
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring.playful, delay: 0.1 }}
            className="font-display text-lg text-foreground"
          >
            Has elegido{' '}
            <span className="font-bold text-accent">{chosen === 'CARA' ? 'Cara' : 'Cruz'}</span>
          </motion.p>
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.3 }}
            className="font-display text-sm text-text-secondary"
          >
            Esperando al lanzamiento...
          </motion.p>
        </motion.div>
      )}

      {stateKey === 'chooser' && (
        <motion.div
          key="chooser"
          {...enterAnim}
          transition={spring.smooth}
          className="flex flex-col items-center gap-8 py-16"
          role="group"
          aria-label="Elige un lado de la moneda"
        >
          {/* Ambient glow */}
          <motion.div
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
              className="h-48 w-48 rounded-full blur-3xl"
              style={{ background: isUrgent ? 'var(--color-warning)' : 'var(--color-accent)' }}
            />
          </motion.div>

          {/* Spinning coin icon */}
          <motion.div
            animate={{ rotateY: 360 }}
            transition={{
              duration: isUrgent ? 1 : 2.5,
              repeat: Infinity,
              ease: [0.45, 0.05, 0.55, 0.95],
            }}
            style={{ transformStyle: 'preserve-3d' }}
          >
            <CoinVertical size={40} weight="duotone" className="text-accent" />
          </motion.div>

          {/* Heading */}
          <motion.h2
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={spring.bouncy}
            className="font-display text-2xl font-bold tracking-tight text-foreground md:text-3xl"
          >
            {isUrgent ? '¡Decide ya!' : '¡Te toca elegir!'}
          </motion.h2>

          {/* Choice buttons */}
          <div className="flex gap-6">
            <motion.button
              type="button"
              onClick={() => handleChoice('CARA')}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring.bouncy, delay: 0.1 }}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              className="flex flex-col items-center gap-3 rounded-2xl bg-accent/10 px-10 py-5 ring-1 ring-accent/20 transition-colors hover:bg-accent/15 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            >
              <CoinVertical size={44} weight="fill" className="text-accent" />
              <span className="font-display text-lg font-semibold text-foreground">Cara</span>
            </motion.button>

            <motion.button
              type="button"
              onClick={() => handleChoice('CRUZ')}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring.bouncy, delay: 0.2 }}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              className="flex flex-col items-center gap-3 rounded-2xl bg-foreground/5 px-10 py-5 ring-1 ring-foreground/10 transition-colors hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            >
              <CoinVertical size={44} weight="light" className="text-foreground/70" />
              <span className="font-display text-lg font-semibold text-foreground">Cruz</span>
            </motion.button>
          </div>

          {/* Countdown bar */}
          <div className="w-full max-w-xs">
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated">
              <motion.div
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
        </motion.div>
      )}
    </AnimatePresence>
  );
}
