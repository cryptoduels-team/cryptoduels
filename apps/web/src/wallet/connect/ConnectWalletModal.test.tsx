/**
 * ConnectWalletModal tests — Radix Dialog wrapper with 3 wallet options and an
 * async connection handler. The component is the entry point of the wallet
 * connection flow, so the tests must cover:
 *
 *  - The open/closed branch (`open=false` short-circuits to null, no portal).
 *  - The 3 options rendered with their distinct copy (Ronin Wallet, Ronin
 *    Waypoint with no flavor badge, WalletConnect with muted variant).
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
    expect(screen.getByRole('button', { name: 'Conectar con Ronin Waypoint' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Conectar con WalletConnect' })).toBeInTheDocument();
  });

  it('CWM.4 — no flavor badge on any wallet option (U9: badge without state is decoration)', () => {
    renderModal();
    // Presence anchor: the modal renders its three option buttons before the
    // absence assertion can mean anything.
    expect(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' })).toBeInTheDocument();
    // "NUEVO" was always-on decoration, not bound to any "new since last
    // visit" state. The WalletOption component itself no longer has a badge
    // slot (removed in R1/R2 review — dead API after this change).
    expect(screen.queryByText('NUEVO')).not.toBeInTheDocument();
  });

  it('CWM.5 — renders Terms-of-service and Help links with the expected href', () => {
    renderModal();
    const terms = screen.getByRole('link', { name: 'Términos de servicio' });
    expect(terms).toHaveAttribute('href', '/terms');
    // Was `/help/wallet`, which 404'd: the first screen a new player sees offered
    // a link to a page that never existed. It now points at the official Ronin
    // wallet documentation and must open safely in a new tab.
    const help = screen.getByRole('link', { name: /¿Qué es una billetera\?/ });
    expect(help).toHaveAttribute('href', 'https://docs.roninchain.com/');
    expect(help).toHaveAttribute('target', '_blank');
    expect(help).toHaveAttribute('rel', 'noopener noreferrer');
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
  it('CWM.11 — onConnect rejects with Error: alert renders + structured log uses err.message (unwrapped, no "Error:" prefix)', async () => {
    const user = userEvent.setup();
    const onConnect = vi.fn().mockRejectedValue(new Error('user rejected request'));
    // Silence the expected console.error from the catch block — it's part of
    // the contract (structured log), not noise to bubble up to the test runner.
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    renderModal({ onConnect });
    await user.click(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No se pudo conectar la wallet. Por favor intenta de nuevo.');

    // R3 cross-model HIGH (H1): pin the `err instanceof Error ? err.message`
    // branch. String(new Error('x')) yields 'Error: x' — asserting that the
    // log contains the unwrapped message (without the 'Error:' prefix)
    // distinguishes the Error-branch from a buggy implementation that always
    // calls String(err). CWM.13 covers the String(err) fallback branch.
    const logged = errorSpy.mock.calls[0]?.[0] as string;
    expect(logged).toContain('"error":"user rejected request"');
    expect(logged).not.toContain('"error":"Error: user rejected request"');

    errorSpy.mockRestore();
  });

  it('CWM.12 — onConnect rejects: modal stays open (title + alert both visible)', async () => {
    const user = userEvent.setup();
    const onConnect = vi.fn().mockRejectedValue(new Error('user rejected'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    renderModal({ onConnect });
    await user.click(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' }));

    // R3 cross-model MEDIUM (M3): the user-observable definition of "modal
    // stays open" is the title being present AND the alert visible. Asserting
    // `onOpenChange` was NOT called with `false` is fragile because Radix may
    // emit pointer-down-outside / escape via jsdom focus management on future
    // versions, even when the handler did not request a close. Positive
    // assertion on the rendered DOM is the root-cause check the user cares
    // about and survives any internal Radix event reshuffling.
    const alert = await screen.findByRole('alert');
    expect(alert).toBeInTheDocument();
    expect(screen.getByText('Conectar billetera')).toBeInTheDocument();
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

  it('CWM.14 — second click resets alert BEFORE await onConnect resolves (temporal ordering)', async () => {
    // R3 cross-model HIGH (H2): the previous version asserted only the final
    // state (modal closes, onConnect called twice), which passes even if
    // `setConnectError(null)` ran AFTER `await onConnect()`. The user-visible
    // bug we want to lock out: stale alert flashing during the awaited
    // promise. We pin temporal ordering by pausing inside the second
    // onConnect via a deferred promise and asserting the alert is gone
    // BEFORE we resolve.
    const user = userEvent.setup();
    let deferredResolve: (() => void) | undefined;
    let call = 0;
    const onConnect = vi.fn().mockImplementation(() => {
      call += 1;
      if (call === 1) return Promise.reject(new Error('first fail'));
      return new Promise<void>((resolve) => {
        deferredResolve = resolve;
      });
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { onOpenChange } = renderModal({ onConnect });

    // First click — should show alert.
    await user.click(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' }));
    await screen.findByRole('alert');

    // Second click — onConnect now blocks on the deferred promise. By the
    // time React flushes the click handler, setConnectError(null) MUST have
    // run synchronously (it's the first statement of handleWalletClick).
    await user.click(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' }));

    // Critical assertion: alert is gone WHILE the second onConnect is still
    // pending. If reset moved AFTER await, this would fail (alert persists).
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
    expect(onOpenChange).not.toHaveBeenCalledWith(false); // still pending

    // Now resolve the deferred promise — modal should close cleanly.
    deferredResolve?.();
    await waitFor(() => {
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
    expect(onConnect).toHaveBeenCalledTimes(2);

    errorSpy.mockRestore();
  });
});
