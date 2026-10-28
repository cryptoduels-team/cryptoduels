/**
 * Chip — status/tier chip contract.
 *
 * The design rule this pins (design/HANDOFF-v2.md §5): state is conveyed by
 * colour AND a word, never colour alone, so the dot is decorative and the
 * label is always rendered as text.
 */
import { render, screen } from '@testing-library/react';
import { describe, it } from 'vitest';

import { Chip } from './Chip';

describe('Chip — contract', () => {
  it('CH.1 — renders its label and defaults to the neutral variant', () => {
    render(<Chip>Ganaste</Chip>);
    const chip = screen.getByText('Ganaste').closest('[data-slot="chip"]');
    expect(chip).toHaveAttribute('data-variant', 'neutral');
  });

  it.each([['neutral'], ['win'], ['loss'], ['warn'], ['usdc'], ['tier']])(
    'CH.2 — variant=%s sets data-variant',
    (variant) => {
      render(<Chip variant={variant as 'win'}>Estado</Chip>);
      expect(screen.getByText('Estado').closest('[data-slot="chip"]')).toHaveAttribute(
        'data-variant',
        variant,
      );
    },
  );

  it('CH.3 — the label is real text and the dot is hidden from assistive tech', () => {
    const { container } = render(<Chip variant="loss">Perdiste</Chip>);
    expect(screen.getByText('Perdiste')).toBeVisible();
    expect(container.querySelector('[data-slot="chip-dot"]')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });
});
