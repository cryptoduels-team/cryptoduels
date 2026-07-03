/** motion-variants.ts — factory for reusable Framer Motion transition variants.
 *
 *  Standardizes game animation patterns (coin flip, dice roll, higher-lower)
 *  with typed presets. Returns a variants object compatible with
 *  `<m.div variants={...} initial="initial" animate="animate" exit="exit" />`.
 *
 *  @example
 *    const variants = createTransitionVariants(
 *      { type: 'spring', preset: 'coinFlip' },
 *      { initial: { rotateY: 0 }, animate: { rotateY: 180 }, exit: { rotateY: 0 } },
 *    );
 */

import type { Transition, Variants } from 'motion/react';

type Preset = 'coinFlip' | 'diceRoll' | 'higherLower';

interface BaseConfig {
  type: 'spring' | 'tween';
  stiffness?: number;
  damping?: number;
  duration?: number;
  ease?: string;
  preset?: Preset;
}

interface StateOverrides {
  initial?: Record<string, number | string>;
  animate?: Record<string, number | string>;
  exit?: Record<string, number | string>;
}

const PRESETS: Record<Preset, Partial<Transition>> = {
  coinFlip: { stiffness: 200, damping: 20 },
  diceRoll: { stiffness: 400, damping: 15 },
  higherLower: { duration: 0.3, ease: 'easeOut' },
};

export function createTransitionVariants(
  config: BaseConfig,
  overrides: StateOverrides = {},
): Variants & { transition: Transition } {
  const presetConfig = config.preset ? PRESETS[config.preset] : {};

  const transition: Transition = {
    type: config.type,
    ...(config.type === 'spring'
      ? {
          stiffness: config.stiffness ?? (presetConfig.stiffness as number) ?? 300,
          damping: config.damping ?? (presetConfig.damping as number) ?? 30,
        }
      : {
          duration: config.duration ?? (presetConfig.duration as number) ?? 0.3,
          ease: config.ease ?? (presetConfig.ease as string) ?? 'easeInOut',
        }),
  };

  return {
    initial: overrides.initial ?? {},
    animate: overrides.animate ?? {},
    exit: overrides.exit ?? {},
    transition,
  };
}
