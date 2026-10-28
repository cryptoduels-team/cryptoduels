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

// MobileTabBar reads the pathname; the router is out of scope for this test.
vi.mock('next/navigation', () => ({
  usePathname: () => '/lobby',
}));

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

  it('AS.3 — mounts the mobile tab bar and leaves room for it', () => {
    render(
      <AppShell>
        <p>content</p>
      </AppShell>,
    );
    // The bar is fixed; without bottom padding on <main> the last row of any
    // page would sit underneath it.
    expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveClass('pb-[60px]');
  });
});
