/**
 * `makeWalletValue` / `walletWrapper` replace ten suites that mocked our own
 * `WalletContext` module. The contract worth pinning is the one components rely
 * on: a real provider fills the context, and `useWallet` reads it back.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useWallet } from '@/wallet/context/WalletContext';
import { makeWalletValue, TEST_WALLET_ADDRESS, walletWrapper } from './wallet-context.js';

function Probe() {
  const { address, isConnected, balance, openConnectModal } = useWallet();
  return (
    <div>
      <span data-testid="address">{address ?? 'none'}</span>
      <span data-testid="connected">{String(isConnected)}</span>
      <span data-testid="balance">{balance}</span>
      <button type="button" onClick={openConnectModal}>
        connect
      </button>
    </div>
  );
}

describe('makeWalletValue', () => {
  it('defaults to a disconnected wallet with a zero balance', () => {
    const value = makeWalletValue();

    expect(value.address).toBeNull();
    expect(value.isConnected).toBe(false);
    expect(value.balance).toBe('0.00');
    expect(value.escrowBalance).toBe('0.00');
    expect(value.transactions).toEqual([]);
    expect(value.isConnectModalOpen).toBe(false);
  });

  it('keeps every override and fills the rest', () => {
    const value = makeWalletValue({ address: TEST_WALLET_ADDRESS, isConnected: true });

    expect(value.address).toBe(TEST_WALLET_ADDRESS);
    expect(value.isConnected).toBe(true);
    // Untouched fields still hold their defaults, so a partial override is safe.
    expect(value.balance).toBe('0.00');
    expect(typeof value.disconnect).toBe('function');
  });

  it('derives isConnected from address, so no fixture is state production cannot reach', () => {
    // A test that sets only the address used to build "address but disconnected".
    expect(makeWalletValue({ address: TEST_WALLET_ADDRESS }).isConnected).toBe(true);
    expect(makeWalletValue({ address: null }).isConnected).toBe(false);
    // An explicit value still wins: the pair is overridable on purpose.
    expect(makeWalletValue({ address: TEST_WALLET_ADDRESS, isConnected: false }).isConnected).toBe(
      false,
    );
  });
});

describe('walletWrapper', () => {
  it('lets useWallet read the value through the real context', () => {
    render(<Probe />, {
      wrapper: walletWrapper({ address: TEST_WALLET_ADDRESS, isConnected: true, balance: '42.50' }),
    });

    expect(screen.getByTestId('address')).toHaveTextContent(TEST_WALLET_ADDRESS);
    expect(screen.getByTestId('connected')).toHaveTextContent('true');
    expect(screen.getByTestId('balance')).toHaveTextContent('42.50');
  });

  it('passes the callbacks the component invokes', () => {
    const openConnectModal = vi.fn();
    render(<Probe />, { wrapper: walletWrapper({ openConnectModal }) });

    screen.getByRole('button', { name: 'connect' }).click();

    expect(openConnectModal).toHaveBeenCalledTimes(1);
  });

  it('makes useWallet throw when no provider is present', () => {
    // The guard is the reason a test must wrap the component, not mock the hook.
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => render(<Probe />)).toThrow(/useWallet must be used inside WalletShell/);
    } finally {
      quiet.mockRestore();
    }
  });
});

describe('walletWrapper with a getter', () => {
  it('re-reads the overrides on every render, so a ref change is visible', () => {
    const addressRef: { current: `0x${string}` | null } = { current: null };
    const Wrapper = walletWrapper(() => ({ address: addressRef.current }));

    const { rerender } = render(<Probe />, { wrapper: Wrapper });
    expect(screen.getByTestId('address')).toHaveTextContent('none');

    addressRef.current = TEST_WALLET_ADDRESS;
    rerender(<Probe />);
    expect(screen.getByTestId('address')).toHaveTextContent(TEST_WALLET_ADDRESS);
  });
});
