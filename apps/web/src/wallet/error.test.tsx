/**
 * Wallet error boundary — catches errors in wallet fund routes (deposit,
 * withdraw, wallet page). GGA rule: "Missing error boundary on routes
 * handling funds (wallet, duel, deposit, withdraw)".
 *
 * Renders a user-friendly fallback with role="alert" for screen readers,
 * a reload reset ("Reintentar" → location.reload, JD-W-1806) and a link
 * back to /wallet.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WalletErrorBoundary } from './error';

// One component, a message per case. Declared at module scope because a
// component created inside a test is a new React type on every call.
const ThrowingChild = ({ message }: { message: string }) => {
  throw new Error(message);
};

// Mock next/navigation for useRouter
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

describe('WalletErrorBoundary', () => {
  it('WEB.1 — renders children when no error', () => {
    render(
      <WalletErrorBoundary>
        <div>Wallet content</div>
      </WalletErrorBoundary>,
    );
    expect(screen.getByText('Wallet content')).toBeInTheDocument();
  });

  it('WEB.2 — renders error fallback with role="alert" when child throws', () => {
    render(
      <WalletErrorBoundary>
        <ThrowingChild message="USDC approval failed" />
      </WalletErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Error en la billetera' })).toBeInTheDocument();
  });

  it('WEB.3 — error fallback shows retry link', () => {
    render(
      <WalletErrorBoundary>
        <ThrowingChild message="Network error" />
      </WalletErrorBoundary>,
    );

    expect(screen.getByRole('link', { name: /Volver a billetera/ })).toHaveAttribute(
      'href',
      '/wallet',
    );
  });

  it('WEB.4 — error message is accessible to screen readers', () => {
    render(
      <WalletErrorBoundary>
        <ThrowingChild message="Transaction reverted" />
      </WalletErrorBoundary>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Error en la billetera');
    // Error details NOT exposed to prevent information leakage
    expect(alert).not.toHaveTextContent('Transaction reverted');
  });

  it('WEB.5 — the fallback offers a real reset: "Reintentar" calls location.reload (JD-W-1806)', () => {
    // The boundary must not be a dead end: the /wallet link lives inside the
    // same broken shell, so the reload is the actual recovery affordance.
    // jsdom's window.location is unforgeable (not spiable), so the window
    // binding is stubbed around the click.
    const reloadSpy = vi.fn();
    try {
      vi.stubGlobal('window', { location: { reload: reloadSpy } });
      render(
        <WalletErrorBoundary>
          <ThrowingChild message="config build failed" />
        </WalletErrorBoundary>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
      expect(reloadSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
