/**
 * 8pt/4pt grid compliance — Apple design contract
 *
 * Verifies that modified components use spacing values on the 8pt/4pt grid.
 * Tests actual component renders, not hardcoded test data.
 */

import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { DoubleBezelCard } from '@/shared/ui/DoubleBezelCard';
import { TierCard } from '@/lobby/tier-select/TierCard';

/** Check if a className contains arbitrary spacing not on 8pt/4pt grid */
function hasOffGridSpacing(className: string): boolean {
  const regex =
    /\b(?:p|pl|pr|pt|pb|py|px|m|ml|mr|mt|mb|my|mx|h|w|max-w|min-w|gap)-\[(\d+(?:\.\d+)?)px\]/g;
  let match = regex.exec(className);
  while (match !== null) {
    const px = parseFloat(match[1]);
    if (px % 4 !== 0 && px !== 0) return true;
    match = regex.exec(className);
  }
  return false;
}

describe('8pt/4pt grid compliance', () => {
  it('DoubleBezelCard uses 8pt grid spacing', () => {
    const result = render(
      <DoubleBezelCard>
        <div>Content</div>
      </DoubleBezelCard>,
    );
    const elements = result.container.querySelectorAll('*');
    for (const el of elements) {
      expect(hasOffGridSpacing(el.className)).toBe(false);
    }
  });

  it('TierCard uses 8pt grid spacing', () => {
    const result = render(
      <TierCard
        tier="bronze"
        label="Bronce"
        entryFee="10"
        isSelected={false}
        isDisabled={false}
        onSelect={() => {}}
      />,
    );
    const elements = result.container.querySelectorAll('*');
    for (const el of elements) {
      expect(hasOffGridSpacing(el.className)).toBe(false);
    }
  });
});
