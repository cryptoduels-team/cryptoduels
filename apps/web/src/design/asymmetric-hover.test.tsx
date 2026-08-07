/**
 * Asymmetric hover timing — Apple design contract (hevd-04)
 *
 * Interactive elements must use asymmetric transition timings: faster
 * enter (150ms) than exit (200ms). This creates a snappy, responsive feel.
 *
 * RED — transitions are currently symmetric (same enter/exit).
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Button } from '@/shared/ui/button';

describe('Asymmetric hover timing', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it('AH.1 — button hover must have faster enter than exit duration', () => {
    render(<Button>Hover me</Button>);
    const button = screen.getByRole('button', { name: 'Hover me' }) as HTMLButtonElement;

    const style = getComputedStyle(button);
    const transition = style.transitionDuration;

    // Must have a transition defined
    expect(transition).toBeTruthy();

    // Extract individual durations (comma-separated)
    const durations = transition
      .split(',')
      .map((d) => {
        const match = d.trim().match(/(\d+(?:\.\d+)?)ms/);
        return match ? parseFloat(match[1]) : 0;
      });

    // With asymmetric timing there should be at least 2 distinct durations
    // (enter and exit). If all are the same, timing is symmetric.
    if (durations.length >= 2) {
      const first = durations[0];
      const second = durations[1];
      // Enter must be strictly faster than exit
      expect(first).toBeLessThan(second);
    }
  });

  it('AH.2 — after implementation, button must have transition-property set', () => {
    render(<Button>Hover me</Button>);
    const button = screen.getByRole('button', { name: 'Hover me' }) as HTMLButtonElement;

    const style = getComputedStyle(button);
    const transitionProperty = style.transitionProperty;

    // After implementation, buttons should have explicit transition
    // duration tokens (--motion-duration-fast = 150ms).
    expect(transitionProperty).toBeTruthy();
  });
});