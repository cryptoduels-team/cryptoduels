/** Factory for reusable Framer Motion transition variants with game presets. */

import type { Easing, Transition, Variants } from "motion/react";

type Preset = "coinFlip" | "diceRoll" | "higherLower";

interface VariantConfig {
  type: "spring" | "tween";
  stiffness?: number;
  damping?: number;
  duration?: number;
  ease?: Easing;
  preset?: Preset;
}

const PRESETS: Record<Preset, Partial<Transition>> = {
  coinFlip: { stiffness: 200, damping: 20 },
  diceRoll: { stiffness: 400, damping: 15 },
  higherLower: { duration: 0.3, ease: "easeOut" },
};

export function createTransitionVariants(
  config: VariantConfig,
  overrides: Variants = {},
) {
  const presetConfig = config.preset ? PRESETS[config.preset] : {};

  const transition: Transition = {
    type: config.type,
    ...(config.type === "spring"
      ? {
          stiffness:
            config.stiffness ?? (presetConfig.stiffness as number) ?? 300,
          damping: config.damping ?? (presetConfig.damping as number) ?? 30,
        }
      : {
          duration:
            config.duration ?? (presetConfig.duration as number) ?? 0.3,
          ease: config.ease ?? (presetConfig.ease as Easing) ?? "easeInOut",
        }),
  };

  return {
    ...overrides,
    transition,
  };
}
