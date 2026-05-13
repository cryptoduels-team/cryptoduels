/**
 * LandingNav tests — thin wrapper around StickyFloatingNav. Mocking the
 * underlying nav lets us assert delegation without dragging usePathname/Link
 * mocks into this test.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/ui/StickyFloatingNav', () => ({
  StickyFloatingNav: () => <div data-testid="sticky-floating-nav-stub" />,
}));

// eslint-disable-next-line import/order
import { LandingNav } from '@/landing/LandingNav';

describe('LandingNav', () => {
  it('LN.1 — renders StickyFloatingNav (delegation only)', () => {
    render(<LandingNav />);
    expect(screen.getByTestId('sticky-floating-nav-stub')).toBeInTheDocument();
  });
});
