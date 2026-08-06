/**
 * 8pt/4pt grid compliance — Apple design contract (hevd-04)
 *
 * All spacing values in the UI must conform to the 8pt/4pt grid.
 * Arbitrary values like p-[37px] or h-[123px] break the design system.
 *
 * RED — this test scans rendered elements for arbitrary Tailwind spacing
 * tokens. After implementation, arbitrary spacing values should be eliminated.
 */

import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

describe('8pt/4pt grid compliance', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it('E8.1 — elements must not use arbitrary spacing outside 8pt/4pt grid', () => {
    render(
      <div data-testid="app-content" className="p-[32px]">
        Content
      </div>,
    );

    const appContent = screen.getByTestId('app-content');
    const allElements = appContent.querySelectorAll('*');

    // Collect elements with arbitrary spacing brackets.
    const violations: string[] = [];

    for (const el of allElements) {
      const className = el.className || '';
      // Regex to find arbitrary spacing values like p-[7px], h-[33px].
      const spacingRegex =
        /\b(?:p|pl|pr|pt|pb|py|px|m|ml|mr|mt|mb|my|mx|h|w|max-w|min-w|gap|gap-x|gap-y|rounded[rblt]{0,2})-\[(\d+(?:\.\d+)?)px\]/g;

      let match: RegExpExecArray | null;
      while ((match = spacingRegex.exec(className)) !== null) {
        const pxValue = parseFloat(match[1]);
        if (pxValue % 4 !== 0 && pxValue !== 0) {
          violations.push(
            `${el.tagName}: ${JSON.stringify(match[0])} (${pxValue}px)`,
          );
        }
      }
    }

    // After implementation: ZERO violations.
    // Currently RED: arbitrary spacing may exist.
    expect(violations).toHaveLength(0);
  });

  it('E8.2 — padding values must be 8pt multiples', () => {
    render(
      <div data-testid="padding-test" className="p-[32px] py-[27px]">
        Test
      </div>,
    );

    // Find all elements with p-[...] or py-[...] classes.
    const allEls = document.querySelectorAll<HTMLElement>('*');
    let foundArbitrary = false;

    for (const el of allEls) {
      const classes = el.getAttribute('class') || '';
      // Check for arbitrary padding values not on the 8pt/4pt grid.
      const paddingRegex =
        /\b(?:p|pt|pb|pl|pr|py)-\[([^\]]*)\]/g;
      let m: RegExpExecArray | null;
      while ((m = paddingRegex.exec(classes)) !== null) {
        const val = m[1];
        // Skip if it's a CSS variable or Tailwind arbitrary value using a token.
        if (val.startsWith('var(') || val.startsWith('#')) continue;
        const num = parseFloat(val);
        if (!isNaN(num) && num % 4 !== 0 && num > 0) {
          foundArbitrary = true;
          break;
        }
      }
    }

    expect(foundArbitrary).toBe(false);
  });
});