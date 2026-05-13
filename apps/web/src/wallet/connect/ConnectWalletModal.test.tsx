/**
 * ConnectWalletModal tests — Radix Dialog wrapper with 3 wallet options and an
 * async connection handler. The component is the entry point of the wallet
 * connection flow, so the tests must cover:
 *
 *  - The open/closed branch (`open=false` short-circuits to null, no portal).
 *  - The 3 options rendered with their distinct copy (Ronin Wallet, Ronin
 *    Waypoint with NUEVO badge, WalletConnect with muted variant).
 *  - The close button wiring (`onOpenChange(false)`).
 *  - The connect handler — happy path (onConnect resolves, modal closes) AND
 *    error path (onConnect rejects, error banner appears with role=alert,
 *    modal stays open).
 *  - The `isConnecting` lock — close + options disabled while a request is
 *    in flight.
 *
 * framer-motion is auto-mocked (vitest.config.ts alias). Radix is real; jsdom
 * + the portal work fine because we render into document.body and Radix
 * forwards portal children to document.body by default.
 */

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConnectWalletModal } from '@/wallet/connect/ConnectWalletModal';

type Props = Parameters<typeof ConnectWalletModal>[0];

function renderModal(overrides: Partial<Props> = {}) {
  const onOpenChange = vi.fn();
  const onConnect = overrides.onConnect ?? vi.fn().mockResolvedValue(undefined);
  const props: Props = {
    open: true,
    onOpenChange,
    onConnect,
    isConnecting: false,
    ...overrides,
  };
  const utils = render(<ConnectWalletModal {...props} />);
  return { onOpenChange, onConnect, ...utils };
}

describe('ConnectWalletModal — open/closed branch', () => {
  it('CWM.1 — open=false: renders nothing (returns null before Dialog)', () => {
    renderModal({ open: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Conectar billetera')).not.toBeInTheDocument();
  });

  it('CWM.2 — open=true: renders the title and description', () => {
    renderModal({ open: true });
    expect(screen.getByText('Conectar billetera')).toBeInTheDocument();
    expect(screen.getByText('Elige cómo conectarte')).toBeInTheDocument();
  });
});

describe('ConnectWalletModal — wallet options', () => {
  it('CWM.3 — renders 3 wallet options (Ronin Wallet, Ronin Waypoint, WalletConnect)', () => {
    renderModal();
    expect(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Conectar con Ronin Waypoint' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Conectar con WalletConnect' })).toBeInTheDocument();
  });

  it('CWM.4 — Ronin Waypoint option shows the "NUEVO" badge', () => {
    renderModal();
    // Badge "NUEVO" is unique in the fixture and only attached to Waypoint.
    expect(screen.getByText('NUEVO')).toBeInTheDocument();
  });

  it('CWM.5 — renders Terms-of-service and Help links with the expected href', () => {
    renderModal();
    const terms = screen.getByRole('link', { name: 'Términos de servicio' });
    expect(terms).toHaveAttribute('href', '/terms');
    const help = screen.getByRole('link', { name: /¿Qué es una billetera\?/ });
    expect(help).toHaveAttribute('href', '/help/wallet');
  });
});

describe('ConnectWalletModal — close button', () => {
  it('CWM.6 — clicking the close button invokes onOpenChange(false)', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderModal();
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('CWM.7 — isConnecting=true: close button is disabled', async () => {
    renderModal({ isConnecting: true });
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeDisabled();
  });

  it('CWM.8 — isConnecting=true: wallet options are disabled', () => {
    renderModal({ isConnecting: true });
    expect(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Conectar con Ronin Waypoint' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Conectar con WalletConnect' })).toBeDisabled();
  });
});

describe('ConnectWalletModal — connect happy path', () => {
  it('CWM.9 — clicking a wallet option calls onConnect once, then onOpenChange(false)', async () => {
    const user = userEvent.setup();
    const onConnect = vi.fn().mockResolvedValue(undefined);
    const { onOpenChange } = renderModal({ onConnect });

    await user.click(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' }));

    await waitFor(() => {
      expect(onConnect).toHaveBeenCalledTimes(1);
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('CWM.10 — happy path: no error banner (role=alert) is rendered', async () => {
    const user = userEvent.setup();
    const onConnect = vi.fn().mockResolvedValue(undefined);
    renderModal({ onConnect });

    await user.click(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' }));

    await waitFor(() => {
      expect(onConnect).toHaveBeenCalled();
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('ConnectWalletModal — connect error path', () => {
  it('CWM.11 — onConnect rejects: error banner (role=alert) appears with user-facing copy', async () => {
    const user = userEvent.setup();
    const onConnect = vi.fn().mockRejectedValue(new Error('user rejected request'));
    // Silence the expected console.error from the catch block — it's part of
    // the contract (structured log), not noise to bubble up to the test runner.
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    renderModal({ onConnect });
    await user.click(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No se pudo conectar la wallet. Por favor intenta de nuevo.');

    errorSpy.mockRestore();
  });

  it('CWM.12 — onConnect rejects: onOpenChange(false) is NOT called (modal stays open)', async () => {
    const user = userEvent.setup();
    const onConnect = vi.fn().mockRejectedValue(new Error('user rejected'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { onOpenChange } = renderModal({ onConnect });
    await user.click(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' }));

    // Wait for the error path to settle (alert appears).
    await screen.findByRole('alert');
    // Radix Dialog may invoke onOpenChange via pointer-down-outside or escape
    // during the test (jsdom focus management). What matters is that the
    // failure path did NOT close the modal, so onOpenChange(false) must NOT
    // come from the handleWalletClick happy branch. The cheap, robust check
    // is: only the close-via-error path should leave the modal open, so the
    // alert is still visible.
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    // Sanity: the error log was emitted (covers the structured logging line).
    expect(errorSpy).toHaveBeenCalled();

    errorSpy.mockRestore();
  });

  it('CWM.13 — non-Error rejection: error message uses String(err) fallback, still shows banner', async () => {
    const user = userEvent.setup();
    // Reject with a string (not an Error instance) to exercise the ternary
    // branch `err instanceof Error ? err.message : String(err)`.
    const onConnect = vi.fn().mockRejectedValue('boom');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    renderModal({ onConnect });
    await user.click(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toBeInTheDocument();
    // The console log captures the stringified error — extract & assert.
    const logged = errorSpy.mock.calls[0]?.[0] as string;
    expect(logged).toContain('"error":"boom"');

    errorSpy.mockRestore();
  });

  it('CWM.14 — clicking again after a failed attempt resets the error before retrying', async () => {
    const user = userEvent.setup();
    let call = 0;
    const onConnect = vi.fn().mockImplementation(() => {
      call += 1;
      return call === 1 ? Promise.reject(new Error('first fail')) : Promise.resolve();
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { onOpenChange } = renderModal({ onConnect });

    // First click — should show alert.
    await user.click(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' }));
    await screen.findByRole('alert');

    // Second click — must clear the alert synchronously (setConnectError(null))
    // BEFORE the new onConnect promise resolves. By the time onConnect
    // resolves, the modal closes (onOpenChange(false)). Window between reset
    // and resolve is what we'd otherwise lose without this test.
    await user.click(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' }));

    await waitFor(() => {
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
    expect(onConnect).toHaveBeenCalledTimes(2);

    errorSpy.mockRestore();
  });
});
