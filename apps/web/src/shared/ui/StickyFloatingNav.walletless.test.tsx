/**
 * StickyFloatingNav — regression tests for rendering OUTSIDE a wallet provider.
 *
 * Production regression (2026-10-01): commit 1118a0a0 moved WalletShell out of
 * the root layout into the (app) route groups (no-web3-providers-on-landing),
 * but the landing still renders LandingNav -> StickyFloatingNav. useWallet()
 * threw during SSR of "/" and Vercel served HTTP 500.
 *
 * Contract: StickyFloatingNav must degrade gracefully without a provider —
 * no wallet CTA that requires the modal, navigation-only CTA instead.
 *
 * Unlike StickyFloatingNav.test.tsx, these tests use the REAL WalletContext
 * module (no provider) — that is what makes them catch the regression.
 */

import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/hooks/useRoutePrefetch', () => ({
  useRoutePrefetch: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
}));

import { StickyFloatingNav } from '@/shared/ui/StickyFloatingNav';

afterEach(() => {
  vi.clearAllMocks();
});

describe('StickyFloatingNav — outside wallet provider (landing SSR)', () => {
  it('renders without throwing when no WalletProvider is present', () => {
    expect(() => render(<StickyFloatingNav />)).not.toThrow();
  });

  it('does not render a wallet connect button that would be a no-op', () => {
    render(<StickyFloatingNav />);
    expect(screen.queryByRole('button', { name: /conectar billetera/i })).toBeNull();
  });

  it('renders a navigation CTA to the lobby instead', () => {
    render(<StickyFloatingNav />);
    const cta = screen.getByRole('link', { name: /jugar ahora/i });
    expect(cta).toHaveAttribute('href', '/lobby');
  });

  it('renders the product nav links (Arena, Juegos, Historial, Billetera)', () => {
    render(<StickyFloatingNav />);
    expect(screen.getByRole('link', { name: 'Arena' })).toHaveAttribute('href', '/lobby');
    expect(screen.getByRole('link', { name: 'Juegos' })).toHaveAttribute('href', '/games');
    expect(screen.getByRole('link', { name: 'Historial' })).toHaveAttribute('href', '/history');
    expect(screen.getByRole('link', { name: 'Billetera' })).toHaveAttribute('href', '/wallet');
  });

  it('renders the logo with CRYPTODUELS text', () => {
    render(<StickyFloatingNav />);
    expect(screen.getByText('CRYPTODUELS')).toBeInTheDocument();
  });
});
