/**
 * StickyFloatingNav tests — thin wrapper that reads wallet state and forwards
 * to FloatingNav with the right variant + props. Tests check the prop wiring
 * for both connected and disconnected states. FloatingNav is stubbed to
 * observe what it receives.
 */

import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockUseWallet, capturedProps } = vi.hoisted(() => ({
  mockUseWallet: vi.fn(),
  capturedProps: { value: null as unknown },
}));

vi.mock('@/wallet/context/WalletContext', () => ({
  useWallet: mockUseWallet,
}));

vi.mock('@/shared/hooks/useRoutePrefetch', () => ({
  useRoutePrefetch: vi.fn(),
}));

// Stub FloatingNav to capture the props it receives — we test the wiring,
// not the FloatingNav internals (those are covered in FloatingNav.test.tsx).
vi.mock('@/shared/ui/FloatingNav', () => ({
  FloatingNav: (props: Record<string, unknown>) => {
    capturedProps.value = props;
    return <nav data-testid="floating-nav-stub" />;
  },
}));

// eslint-disable-next-line import/order
import { StickyFloatingNav } from '@/shared/ui/StickyFloatingNav';

beforeEach(() => {
  capturedProps.value = null;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('StickyFloatingNav — disconnected state', () => {
  it('SFN.1 — isConnected=false: variant="public", balance/address undefined', () => {
    mockUseWallet.mockReturnValue({
      isConnected: false,
      address: null,
      balance: '0.00',
      openConnectModal: vi.fn(),
      disconnect: vi.fn(),
    });
    render(<StickyFloatingNav />);
    expect(screen.getByTestId('floating-nav-stub')).toBeInTheDocument();
    const props = capturedProps.value as Record<string, unknown>;
    expect(props.variant).toBe('public');
    expect(props.balance).toBeUndefined();
    expect(props.address).toBeUndefined();
    expect(props.onDisconnectClick).toBeUndefined();
  });

  it('SFN.2 — disconnected: onConnectClick wired to openConnectModal', () => {
    const openConnectModal = vi.fn();
    mockUseWallet.mockReturnValue({
      isConnected: false,
      address: null,
      balance: '0.00',
      openConnectModal,
      disconnect: vi.fn(),
    });
    render(<StickyFloatingNav />);
    const props = capturedProps.value as Record<string, unknown>;
    expect(props.onConnectClick).toBe(openConnectModal);
  });
});

describe('StickyFloatingNav — connected state', () => {
  it('SFN.3 — isConnected=true with address: variant="authenticated" + props passed', () => {
    const disconnect = vi.fn();
    mockUseWallet.mockReturnValue({
      isConnected: true,
      address: '0xabc1234567890abcdef1234567890abcdef12345',
      balance: '100.00',
      openConnectModal: vi.fn(),
      disconnect,
    });
    render(<StickyFloatingNav />);
    const props = capturedProps.value as Record<string, unknown>;
    expect(props.variant).toBe('authenticated');
    expect(props.balance).toBe('100.00');
    expect(props.address).toBe('0xabc1234567890abcdef1234567890abcdef12345');
    expect(props.onDisconnectClick).toBe(disconnect);
  });

  it('SFN.4 — isConnected=true but address null: address coerced to undefined', () => {
    mockUseWallet.mockReturnValue({
      isConnected: true,
      address: null,
      balance: '100.00',
      openConnectModal: vi.fn(),
      disconnect: vi.fn(),
    });
    render(<StickyFloatingNav />);
    const props = capturedProps.value as Record<string, unknown>;
    // The `?? undefined` nullish-coalescing branch — exercised when address is null.
    expect(props.address).toBeUndefined();
  });
});
