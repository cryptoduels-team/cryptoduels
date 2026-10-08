/**
 * Parity guard: the TS motion tokens and the CSS custom properties in
 * `app/tokens/base.css` must describe the same timing. If this test fails,
 * update the CSS and the TS module together — never one alone.
 *
 * EVERY exported value is pinned here. The two easings that live in base.css
 * under their own names (`--ease-apple`, `--ease-premium`), the hover pair, the
 * legacy duration aliases and the derived seconds view used to be unchecked —
 * and a parity test that skips half the tokens guarantees nothing: it passes
 * while the very drift it exists to prevent happens.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { motionDurationMs, motionDurationS, motionEase, motionTokens } from './motion-tokens';

// Vitest runs with cwd = apps/web (see the package test script).
const css = readFileSync(resolve(process.cwd(), 'app/tokens/base.css'), 'utf8');

function cssVar(name: string): string {
  const match = new RegExp(`--${name}:\\s*([^;]+);`).exec(css);
  if (!match) throw new Error(`CSS variable --${name} not found`);
  return match[1].trim();
}

const asCss = (b: readonly [number, number, number, number]) => `cubic-bezier(${b.join(', ')})`;

describe('motion tokens ↔ base.css parity', () => {
  it('duration tokens match the CSS custom properties', () => {
    expect(cssVar('motion-fast')).toBe(`${motionDurationMs.fast}ms`);
    expect(cssVar('motion-base')).toBe(`${motionDurationMs.base}ms`);
    expect(cssVar('motion-slow')).toBe(`${motionDurationMs.slow}ms`);
    expect(cssVar('motion-duration-dramatic')).toBe(`${motionDurationMs.dramatic}ms`);
  });

  it('legacy duration aliases still agree with the tokens', () => {
    expect(cssVar('motion-duration-fast')).toBe(`${motionDurationMs.fast}ms`);
    expect(cssVar('motion-duration-normal')).toBe(`${motionDurationMs.base}ms`);
    expect(cssVar('motion-duration-slow')).toBe(`${motionDurationMs.slow}ms`);
  });

  it('every easing matches its CSS custom property (all four)', () => {
    expect(cssVar('motion-ease-out')).toBe(asCss(motionEase.out));
    expect(cssVar('motion-ease-in-out')).toBe(asCss(motionEase.inOut));
    // These two live under their own names in base.css, not under --motion-ease-*.
    expect(cssVar('ease-apple')).toBe(asCss(motionEase.apple));
    expect(cssVar('ease-premium')).toBe(asCss(motionEase.premium));
  });

  it('hover timings match the CSS custom properties', () => {
    expect(cssVar('hover-enter-duration')).toBe(`${motionTokens.hover.enterMs}ms`);
    expect(cssVar('hover-exit-duration')).toBe(`${motionTokens.hover.exitMs}ms`);
  });

  it('the hover push is the same perceptual value as `fast`', () => {
    // `hover.enterMs` duplicates `fast` by value, not by reference: pin the
    // relationship so changing one without the other fails loudly.
    expect(motionTokens.hover.enterMs).toBe(motionDurationMs.fast);
  });

  it('every easing is a valid cubic-bezier (x1 and x2 within [0, 1])', () => {
    // cubic-bezier() only accepts x coordinates in [0, 1]; a y outside the range
    // is legal (that is how overshoot easings work), an x outside is not.
    for (const [name, [x1, , x2]] of Object.entries(motionEase)) {
      expect(x1, `${name}: x1`).toBeGreaterThanOrEqual(0);
      expect(x1, `${name}: x1`).toBeLessThanOrEqual(1);
      expect(x2, `${name}: x2`).toBeGreaterThanOrEqual(0);
      expect(x2, `${name}: x2`).toBeLessThanOrEqual(1);
    }
  });

  it('the seconds view is derived from the millisecond view', () => {
    for (const [key, value] of Object.entries(motionDurationMs)) {
      expect(motionDurationS[key as keyof typeof motionDurationS]).toBe(value / 1000);
    }
  });
});
