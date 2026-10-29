/**
 * canvas-tokens tests — pure utility that reads CSS custom properties from the
 * <html> element via getComputedStyle. Used by Canvas 2D renderers (Pong, Dice,
 * etc.) which cannot consume CSS variables directly.
 *
 * Strategy: spy on getComputedStyle to return a stub Map; verify each token
 * key maps to the right CSS variable name and that the empty-string fallback
 * coerces to "black".
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCanvasTokens } from '@/games/shared/canvas-tokens';

// Per-test storage for CSS variable values used by the stub.
const cssVars: Record<string, string> = {};

beforeEach(() => {
  Object.keys(cssVars).forEach((k) => {
    delete cssVars[k];
  });
  vi.spyOn(window, 'getComputedStyle').mockImplementation(
    () =>
      ({
        getPropertyValue: (name: string) => cssVars[name] ?? '',
      }) as unknown as CSSStyleDeclaration,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('getCanvasTokens — happy path', () => {
  it('CT.1 — reads all 11 CSS variables into a CanvasTokens object', () => {
    cssVars['--background'] = 'black';
    cssVars['--background-subtle'] = 'slateblue';
    cssVars['--surface-elevated'] = 'teal';
    cssVars['--foreground'] = 'white';
    cssVars['--accent'] = 'lime';
    cssVars['--danger'] = 'red';
    cssVars['--text-dimmed'] = 'gray';
    cssVars['--text-secondary'] = 'lightgray';
    cssVars['--border-subtle'] = 'dimgray';
    cssVars['--background-elevated'] = 'olive';
    cssVars['--background-surface'] = 'maroon';

    const tokens = getCanvasTokens();

    expect(tokens.background).toBe('black');
    expect(tokens.backgroundSubtle).toBe('slateblue');
    expect(tokens.surfaceElevated).toBe('teal');
    expect(tokens.foreground).toBe('white');
    expect(tokens.accent).toBe('lime');
    expect(tokens.danger).toBe('red');
    expect(tokens.textDimmed).toBe('gray');
    expect(tokens.textSecondary).toBe('lightgray');
    expect(tokens.borderSubtle).toBe('dimgray');
    expect(tokens.backgroundElevated).toBe('olive');
    expect(tokens.backgroundSurface).toBe('maroon');
  });
});

describe('getCanvasTokens — fallback branch', () => {
  it('CT.2 — missing CSS variable falls back to "black" sentinel', () => {
    // No CSS vars set — getPropertyValue returns '' for every key.
    const tokens = getCanvasTokens();
    expect(tokens.background).toBe('black');
    expect(tokens.accent).toBe('black');
    expect(tokens.danger).toBe('black');
  });

  it('CT.3 — partial coverage: defined vars keep their value, undefined fall back', () => {
    cssVars['--accent'] = 'lime';
    cssVars['--foreground'] = 'white';

    const tokens = getCanvasTokens();

    expect(tokens.accent).toBe('lime');
    expect(tokens.foreground).toBe('white');
    expect(tokens.background).toBe('black'); // not set → fallback
    expect(tokens.danger).toBe('black'); // not set → fallback
  });
});

describe('getCanvasTokens — whitespace handling', () => {
  it('CT.4 — value with leading/trailing whitespace is trimmed', () => {
    cssVars['--accent'] = '  lime  ';
    const tokens = getCanvasTokens();
    expect(tokens.accent).toBe('lime');
  });

  it('CT.5 — whitespace-only value falls back to "black"', () => {
    cssVars['--accent'] = '   ';
    const tokens = getCanvasTokens();
    expect(tokens.accent).toBe('black');
  });
});
