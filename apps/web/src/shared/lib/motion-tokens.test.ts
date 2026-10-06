/**
 * Parity guard: the TS motion tokens and the CSS custom properties in
 * `app/tokens/base.css` must describe the same timing. If this test fails,
 * update the CSS and the TS module together — never one alone.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { motionDurationMs, motionEase } from './motion-tokens';

// Vitest runs with cwd = apps/web (see the package test script).
const css = readFileSync(resolve(process.cwd(), 'app/tokens/base.css'), 'utf8');

function cssVar(name: string): string {
  const match = new RegExp(`--${name}:\\s*([^;]+);`).exec(css);
  if (!match) throw new Error(`CSS variable --${name} not found`);
  return match[1].trim();
}

describe('motion tokens ↔ base.css parity', () => {
  it('duration tokens match the CSS custom properties', () => {
    expect(cssVar('motion-fast')).toBe(`${motionDurationMs.fast}ms`);
    expect(cssVar('motion-base')).toBe(`${motionDurationMs.base}ms`);
    expect(cssVar('motion-slow')).toBe(`${motionDurationMs.slow}ms`);
    expect(cssVar('motion-duration-dramatic')).toBe(`${motionDurationMs.dramatic}ms`);
  });

  it('easing tokens match the CSS custom properties', () => {
    const asCss = (b: readonly [number, number, number, number]) => `cubic-bezier(${b.join(', ')})`;
    expect(cssVar('motion-ease-out')).toBe(asCss(motionEase.out));
    expect(cssVar('motion-ease-in-out')).toBe(asCss(motionEase.inOut));
  });
});
