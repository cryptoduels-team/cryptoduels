/** Factory for reusable Framer Motion transition variants with game presets. */

import type { Easing, Transition, Variants } from "motion/react";

export type Preset = "coinFlip" | "diceRoll" | "higherLower";

interface VariantConfig {
  type: "spring" | "tween";
  stiffness?: number;
  damping?: number;
  duration?: number;
  ease?: Easing;
  preset?: Preset;
}

const PRESETS: Record<Preset, Partial<Transition>> = Object.freeze({
  coinFlip: Object.freeze({ stiffness: 200, damping: 20 }),
  diceRoll: Object.freeze({ stiffness: 400, damping: 15 }),
  higherLower: Object.freeze({ duration: 0.3, ease: "easeOut" as Easing }),
});

export type VariantsWithTransition = Variants & { transition: Transition };

export function createTransitionVariants(
  config: VariantConfig,
  overrides: Record<string, unknown> = {},
): VariantsWithTransition {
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

  // Overrides can customize transition too — merge, don't overwrite
  const mergedTransition = overrides.transition
    ? { ...transition, ...overrides.transition }
    : transition;

  // Exclude transition from the overrides spread to avoid double inclusion
  const { transition: _omit, ...restOverrides } = overrides as Record<
    string,
    unknown
  >;

  return {
    ...restOverrides,
    transition: mergedTransition,
  } as VariantsWithTransition;
}
