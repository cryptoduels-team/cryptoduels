/**
 * canvas-tokens tests — pure utility that reads CSS custom properties from the
 * <html> element via getComputedStyle. Used by Canvas 2D renderers (Pong, Dice,
 * etc.) which cannot consume CSS variables directly.
 *
 * Strategy: spy on getComputedStyle to return a stub Map; verify each token
 * key maps to the right CSS variable name and that the empty-string fallback
 * coerces to "#000".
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
    cssVars['--background'] = '#0a0a0a';
    cssVars['--background-subtle'] = '#111';
    cssVars['--surface-elevated'] = '#1a1a1a';
    cssVars['--foreground'] = '#fff';
    cssVars['--accent'] = '#7fff00';
    cssVars['--danger'] = '#ff4444';
    cssVars['--text-dimmed'] = '#888';
    cssVars['--text-secondary'] = '#ccc';
    cssVars['--border-subtle'] = '#222';
    cssVars['--background-elevated'] = '#151515';
    cssVars['--background-surface'] = '#0f0f0f';

    const tokens = getCanvasTokens();

    expect(tokens.background).toBe('#0a0a0a');
    expect(tokens.backgroundSubtle).toBe('#111');
    expect(tokens.surfaceElevated).toBe('#1a1a1a');
    expect(tokens.foreground).toBe('#fff');
    expect(tokens.accent).toBe('#7fff00');
    expect(tokens.danger).toBe('#ff4444');
    expect(tokens.textDimmed).toBe('#888');
    expect(tokens.textSecondary).toBe('#ccc');
    expect(tokens.borderSubtle).toBe('#222');
    expect(tokens.backgroundElevated).toBe('#151515');
    expect(tokens.backgroundSurface).toBe('#0f0f0f');
  });
});

describe('getCanvasTokens — fallback branch', () => {
  it('CT.2 — missing CSS variable falls back to "#000" sentinel', () => {
    // No CSS vars set — getPropertyValue returns '' for every key.
    const tokens = getCanvasTokens();
    expect(tokens.background).toBe('#000');
    expect(tokens.accent).toBe('#000');
    expect(tokens.danger).toBe('#000');
  });

  it('CT.3 — partial coverage: defined vars keep their value, undefined fall back', () => {
    cssVars['--accent'] = '#7fff00';
    cssVars['--foreground'] = '#fff';

    const tokens = getCanvasTokens();

    expect(tokens.accent).toBe('#7fff00');
    expect(tokens.foreground).toBe('#fff');
    expect(tokens.background).toBe('#000'); // not set → fallback
    expect(tokens.danger).toBe('#000'); // not set → fallback
  });
});

describe('getCanvasTokens — whitespace handling', () => {
  it('CT.4 — value with leading/trailing whitespace is trimmed', () => {
    cssVars['--accent'] = '  #7fff00  ';
    const tokens = getCanvasTokens();
    expect(tokens.accent).toBe('#7fff00');
  });

  it('CT.5 — whitespace-only value falls back to "#000"', () => {
    cssVars['--accent'] = '   ';
    const tokens = getCanvasTokens();
    expect(tokens.accent).toBe('#000');
  });
});
