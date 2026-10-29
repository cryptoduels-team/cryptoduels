import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FlowBackLink } from './FlowBackLink';

/**
 * FlowBackLink — the escape route from the deposit/withdraw panels.
 *
 * Contract: always returns to /wallet, is labelled for assistive tech,
 * and hides its decorative arrow from the accessible tree.
 */
describe('FlowBackLink', () => {
  it('FBL.1 — links back to /wallet with an accessible name', () => {
    render(<FlowBackLink />);

    const link = screen.getByRole('link', { name: 'Volver a billetera' });
    expect(link).toHaveAttribute('href', '/wallet');
  });

  it('FBL.2 — shows the Volver text and keeps the arrow decorative', () => {
    const { container } = render(<FlowBackLink />);

    expect(screen.getByText('Volver')).toBeInTheDocument();
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });
});
