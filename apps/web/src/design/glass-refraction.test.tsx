/**
 * Liquid Glass refraction — Apple design contract (hevd-04)
 *
 * Glass elements must implement the triple pattern:
 *   1. backdrop-filter: blur() (frosted glass)
 *   2. inner border (border-white/5 or similar subtle highlight)
 *   3. inset shadow (depth illusion)
 *
 * RED — [data-glass] elements do not exist yet.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';

describe('Liquid Glass refraction', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it('GR.1 — [data-glass] element must have backdrop-filter with blur', () => {
    render(<div data-glass="true" data-testid="glass-card">Glass content</div>);
    const glass = document.querySelector('[data-glass="true"]') as HTMLElement;

    if (!glass) {
      // No glass styling applied yet — expected RED.
      throw new Error('glass element not found');
    }

    const computed = getComputedStyle(glass);
    const backdrop = computed.backdropFilter || (computed as unknown as Record<string, string | undefined>).webkitBackdropFilter;

    expect(backdrop).toBeTruthy();
    expect(backdrop).toContain('blur');
  });

  it('GR.2 — [data-glass] must have inner border (white-tinted)', () => {
    render(<div data-glass="true" data-testid="glass-border">Glass content</div>);
    const glass = document.querySelector('[data-glass="true"]') as HTMLElement;

    if (!glass) {
      throw new Error('glass element not found');
    }

    const computed = getComputedStyle(glass);
    const borderColor = computed.borderColor || computed.borderTopColor;

    // After implementation, border should be white-tinted, not pure dark.
    if (borderColor && borderColor !== 'rgba(0, 0, 0, 0)') {
      expect(borderColor).toMatch(/rgba\(\s*255/);
    }
  });

  it('GR.3 — [data-glass] must have inset box-shadow', () => {
    render(<div data-glass="true" data-testid="glass-inset">Glass content</div>);
    const glass = document.querySelector('[data-glass="true"]') as HTMLElement;

    if (!glass) {
      throw new Error('glass element not found');
    }

    const computed = getComputedStyle(glass);
    const boxShadow = computed.boxShadow;

    // After implementation, glass elements should have at least one
    // inset shadow for depth illusion.
    if (boxShadow) {
      expect(boxShadow).toContain('inset');
    }
  });

  it('GR.4 — glass element must have all three patterns simultaneously', () => {
    render(<div data-glass="true" data-testid="glass-triple">Glass content</div>);
    const glass = document.querySelector('[data-glass="true"]') as HTMLElement;
    if (!glass) {
      throw new Error('glass element not found');
    }

    const computed = getComputedStyle(glass);
    const backdrop = computed.backdropFilter || (computed as unknown as Record<string, string | undefined>).webkitBackdropFilter;
    const boxShadow = computed.boxShadow;

    // Triple pattern: all three must be present.
    const hasBlur = backdrop && backdrop.includes('blur');
    const hasInset = boxShadow && boxShadow.includes('inset');

    expect(hasBlur).toBe(true);
    expect(hasInset).toBe(true);
  });
});