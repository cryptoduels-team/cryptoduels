/**
 * AppShell tests — minimal wrapper that mounts StickyFloatingNav and a <main>
 * slot wrapping children. No props beyond children. Pure layout primitive.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// StickyFloatingNav is rendered unconditionally; replace with a stub so we
// don't pull in motion/router/scroll listeners (out of scope for this test).
vi.mock('@/shared/ui/StickyFloatingNav', () => ({
  StickyFloatingNav: () => <div data-testid="sticky-floating-nav-stub" />,
}));

// eslint-disable-next-line import/order
import { AppShell } from '@/shared/ui/AppShell';

describe('AppShell', () => {
  it('AS.1 — renders StickyFloatingNav', () => {
    render(
      <AppShell>
        <p>content</p>
      </AppShell>,
    );
    expect(screen.getByTestId('sticky-floating-nav-stub')).toBeInTheDocument();
  });

  it('AS.2 — renders <main data-slot="main"> wrapping children', () => {
    render(
      <AppShell>
        <p>hello world</p>
      </AppShell>,
    );
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('data-slot', 'main');
    expect(main).toHaveTextContent('hello world');
  });
});
