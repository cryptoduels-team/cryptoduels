/**
 * Contract guard for the motion tokens.
 *
 * `design/HANDOFF-v2.md` §3.5 is the contract, and the user's rule "Mantén la
 * mayoría de las animaciones de UI bajo 300 ms" is the ceiling. Both live here as
 * assertions so a future edit cannot quietly raise a duration or invent a curve
 * that no document names.
 *
 * The parity half is deliberately strict: the TS module and the CSS custom
 * properties in `app/tokens/base.css` are two copies of one contract, and a
 * parity test that skips half the tokens passes while the drift it exists to
 * prevent happens.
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

/** design/HANDOFF-v2.md §3.5, verbatim. */
const CONTRACT = {
  interaction: 120,
  enter: 180,
  overlay: 240,
  reveal: 420,
} as const;

describe('motion contract', () => {
  it('matches design/HANDOFF-v2.md §3.5 exactly', () => {
    for (const [name, ms] of Object.entries(CONTRACT)) {
      expect(motionDurationMs[name as keyof typeof CONTRACT], name).toBe(ms);
    }
  });

  it('keeps every UI duration at or under 300 ms, except the documented reveal', () => {
    for (const [name, ms] of Object.entries(motionDurationMs)) {
      if (name === 'reveal') continue; // the one exception named by the contract
      if (name === 'loop') continue; // a loop, not a transition — checked below
      expect(ms, `${name} must stay under the 300 ms ceiling`).toBeLessThanOrEqual(
        motionTokens.maxUiMs,
      );
    }
  });

  it('the reveal exception is the only duration above the ceiling', () => {
    const above = Object.entries(motionDurationMs)
      .filter(([name]) => name !== 'loop')
      .filter(([, ms]) => ms > motionTokens.maxUiMs)
      .map(([name]) => name);
    expect(above).toEqual(['reveal']);
  });

  it('keeps a loading loop fast enough to read as progress', () => {
    expect(motionDurationMs.loop).toBeLessThanOrEqual(1500);
  });

  it('names every easing the contract allows, and nothing else', () => {
    expect(Object.keys(motionEase).sort()).toEqual(['inOut', 'interaction', 'out', 'reveal']);
  });

  it('interaction uses the built-in keyword the design document names', () => {
    // HANDOFF-v2 §3.5 says "ease-out" for hover and press. A custom bezier here
    // would be a different decision wearing the same name.
    expect(motionEase.interaction).toBe('easeOut');
  });

  it('the enter/overlay curve is the one HANDOFF-v2 names', () => {
    expect(motionEase.out).toEqual([0.2, 0.7, 0.3, 1]);
    expect(motionEase.reveal).toEqual([0.2, 0.8, 0.2, 1]);
  });

  it('every easing is a valid cubic-bezier (x1 and x2 within [0, 1])', () => {
    // cubic-bezier() only accepts x coordinates in [0, 1]; a y outside the range
    // is legal (that is how overshoot easings work), an x outside is not.
    for (const [name, value] of Object.entries(motionEase)) {
      if (!Array.isArray(value)) continue; // the keyword easing has no control points
      const [x1, , x2] = value;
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

describe('motion tokens ↔ base.css parity', () => {
  it('duration tokens match the CSS custom properties', () => {
    expect(cssVar('motion-interaction')).toBe(`${motionDurationMs.interaction}ms`);
    expect(cssVar('motion-enter')).toBe(`${motionDurationMs.enter}ms`);
    expect(cssVar('motion-overlay')).toBe(`${motionDurationMs.overlay}ms`);
    expect(cssVar('motion-reveal')).toBe(`${motionDurationMs.reveal}ms`);
    expect(cssVar('motion-loop')).toBe(`${motionDurationMs.loop}ms`);
  });

  it('every easing matches its CSS custom property', () => {
    expect(cssVar('motion-ease-out')).toBe(asCss(motionEase.out));
    expect(cssVar('motion-ease-in-out')).toBe(asCss(motionEase.inOut));
    expect(cssVar('motion-ease-reveal')).toBe(asCss(motionEase.reveal));
  });

  it('keeps no second, unused copy of the contract in CSS', () => {
    // The previous layer carried six curves and two duration scales, none of them
    // referenced by a single component. A contract with a spare copy is not a
    // contract: the next author picks whichever they find first.
    for (const dead of [
      'ease-apple',
      'ease-decelerate',
      'ease-interactive',
      'ease-premium',
      'motion-fast',
      'motion-base',
      'motion-slow',
      'motion-duration-fast',
      'motion-duration-normal',
      'motion-duration-slow',
      'motion-duration-dramatic',
      'hover-enter-duration',
      'hover-exit-duration',
    ]) {
      expect(() => cssVar(dead), `--${dead} should be gone`).toThrow();
    }
  });
});
