/** motion-variants.test.ts — factory for reusable Framer Motion transition variants.
 *  Verifies spring/tween creation, override merging, and initial/animate/exit
 *  state production for game animations (coin flip, dice roll, higher-lower). */

import { describe, expect, it } from "vitest";
import { createTransitionVariants } from "@/shared/lib/motion-variants";

describe("createTransitionVariants", () => {
  it("creates spring variants with correct type", () => {
    const variants = createTransitionVariants({
      type: "spring",
      stiffness: 300,
      damping: 30,
    });
    expect(variants.transition).toMatchObject({
      type: "spring",
      stiffness: 300,
      damping: 30,
    });
  });

  it("creates tween variants with correct duration and ease", () => {
    const variants = createTransitionVariants({
      type: "tween",
      duration: 0.4,
      ease: "easeInOut",
    });
    expect(variants.transition).toMatchObject({
      type: "tween",
      duration: 0.4,
      ease: "easeInOut",
    });
  });

  it("produces initial, animate, and exit states", () => {
    const variants = createTransitionVariants(
      { type: "spring", stiffness: 200 },
      {
        initial: { opacity: 0, scale: 0.8 },
        animate: { opacity: 1, scale: 1 },
        exit: { opacity: 0, scale: 0.8 },
      },
    );
    expect(variants.initial).toEqual({ opacity: 0, scale: 0.8 });
    expect(variants.animate).toEqual({ opacity: 1, scale: 1 });
    expect(variants.exit).toEqual({ opacity: 0, scale: 0.8 });
  });

  it("merges custom overrides over defaults", () => {
    const variants = createTransitionVariants(
      { type: "spring", stiffness: 100 },
      {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
      },
    );
    expect(variants.initial).toEqual({ opacity: 0 });
    expect(variants.transition).toMatchObject({ stiffness: 100 });
  });

  it("applies game-specific presets (coinFlip, diceRoll, higherLower)", () => {
    const coinFlip = createTransitionVariants({
      type: "spring",
      preset: "coinFlip",
    });
    expect(coinFlip.transition).toMatchObject({
      type: "spring",
      stiffness: expect.any(Number),
      damping: expect.any(Number),
    });

    const diceRoll = createTransitionVariants({
      type: "spring",
      preset: "diceRoll",
    });
    expect(diceRoll.transition).toMatchObject({ type: "spring" });
    expect((diceRoll.transition as Record<string, number>).stiffness).toBeGreaterThan(
      (coinFlip.transition as Record<string, number>).stiffness,
    );

    const higherLower = createTransitionVariants({
      type: "tween",
      preset: "higherLower",
    });
    expect(higherLower.transition).toMatchObject({ type: "tween" });
  });

  it("allows overrides to customize transition properties", () => {
    const variants = createTransitionVariants(
      { type: "spring", stiffness: 300, damping: 30 },
      {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
        transition: { type: "tween", duration: 0.5 },
      },
    );
    expect(variants.transition).toMatchObject({ type: "tween", duration: 0.5 });
  });
});
