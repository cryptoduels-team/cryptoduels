/**
 * Wallet error boundary — catches errors in wallet fund routes (deposit,
 * withdraw, wallet page). GGA rule: "Missing error boundary on routes
 * handling funds (wallet, duel, deposit, withdraw)".
 *
 * Renders a user-friendly fallback with role="alert" for screen readers
 * and a retry button that navigates back to /wallet.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { WalletErrorBoundary } from './error';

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
    const ThrowingChild = () => {
      throw new Error('USDC approval failed');
    };

    render(
      <WalletErrorBoundary>
        <ThrowingChild />
      </WalletErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Error en la billetera' })).toBeInTheDocument();
  });

  it('WEB.3 — error fallback shows retry link', () => {
    const ThrowingChild = () => {
      throw new Error('Network error');
    };

    render(
      <WalletErrorBoundary>
        <ThrowingChild />
      </WalletErrorBoundary>,
    );

    expect(screen.getByRole('link', { name: /Volver a billetera/ })).toHaveAttribute('href', '/wallet');
  });

  it('WEB.4 — error message is accessible to screen readers', () => {
    const ThrowingChild = () => {
      throw new Error('Transaction reverted');
    };

    render(
      <WalletErrorBoundary>
        <ThrowingChild />
      </WalletErrorBoundary>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Error en la billetera');
    // Error details NOT exposed to prevent information leakage
    expect(alert).not.toHaveTextContent('Transaction reverted');
  });
});
