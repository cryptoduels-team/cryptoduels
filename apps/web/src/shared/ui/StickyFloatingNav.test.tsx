/**
 * StickyFloatingNav tests — thin wrapper that reads wallet state and forwards
 * to FloatingNav with the right variant + props. Tests check the prop wiring
 * for both connected and disconnected states, plus the `landing` prop.
 *
 * FloatingNav is stubbed to observe what it receives.
 */

import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { capturedProps } = vi.hoisted(() => ({
  capturedProps: { value: null as unknown },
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

vi.mock('@/shared/ui/PlatformStats', () => ({
  PlatformStats: () => <div data-testid="platform-stats-stub" />,
}));

import type { ReactNode } from 'react';
import { StickyFloatingNav } from '@/shared/ui/StickyFloatingNav';
import { makeWalletValue } from '@/test/wallet-context';
import type { WalletContextValue } from '@/wallet/context/WalletContext';
import { WalletContext } from '@/wallet/context/WalletContext';

let walletOverrides: Partial<WalletContextValue> = {};

function WalletWrapper({ children }: { children: ReactNode }) {
  return (
    <WalletContext.Provider value={makeWalletValue(walletOverrides)}>
      {children}
    </WalletContext.Provider>
  );
}

beforeEach(() => {
  capturedProps.value = null;
  walletOverrides = {};
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('StickyFloatingNav — disconnected state', () => {
  it('SFN.1 — isConnected=false: variant="public", balance/address undefined', () => {
    walletOverrides = {
      isConnected: false,
      address: null,
      balance: '0.00',
      openConnectModal: vi.fn(),
      disconnect: vi.fn(),
    };
    render(<StickyFloatingNav />, { wrapper: WalletWrapper });
    expect(screen.getByTestId('floating-nav-stub')).toBeInTheDocument();
    expect(screen.getByTestId('platform-stats-stub')).toBeInTheDocument();
    const props = capturedProps.value as Record<string, unknown>;
    expect(props.variant).toBe('public');
    expect(props.balance).toBeUndefined();
    expect(props.address).toBeUndefined();
    expect(props.onDisconnectClick).toBeUndefined();
  });

  it('SFN.2 — disconnected: onConnectClick wired to openConnectModal', () => {
    const openConnectModal = vi.fn();
    walletOverrides = {
      isConnected: false,
      address: null,
      balance: '0.00',
      openConnectModal,
      disconnect: vi.fn(),
    };
    render(<StickyFloatingNav />, { wrapper: WalletWrapper });
    const props = capturedProps.value as Record<string, unknown>;
    expect(props.onConnectClick).toBe(openConnectModal);
  });
});

describe('StickyFloatingNav — connected state', () => {
  it('SFN.3 — isConnected=true: variant="authenticated" + props passed', () => {
    const disconnect = vi.fn();
    walletOverrides = {
      isConnected: true,
      address: '0xabc1234567890abcdef1234567890abcdef12345',
      balance: '100.00',
      openConnectModal: vi.fn(),
      disconnect,
    };
    render(<StickyFloatingNav />, { wrapper: WalletWrapper });
    const props = capturedProps.value as Record<string, unknown>;
    expect(props.variant).toBe('authenticated');
    expect(props.balance).toBe('100.00');
    expect(props.address).toBe('0xabc1234567890abcdef1234567890abcdef12345');
    expect(props.onDisconnectClick).toBe(disconnect);
  });

  it('SFN.4 — isConnected=true but address null: address coerced to undefined', () => {
    walletOverrides = {
      isConnected: true,
      address: null,
      balance: '100.00',
      openConnectModal: vi.fn(),
      disconnect: vi.fn(),
    };
    render(<StickyFloatingNav />, { wrapper: WalletWrapper });
    const props = capturedProps.value as Record<string, unknown>;
    expect(props.address).toBeUndefined();
  });
});

describe('StickyFloatingNav — landing variant', () => {
  it('SFN.5 — landing=true: variant="landing", no wallet props', () => {
    walletOverrides = {
      isConnected: true,
      address: '0xabc',
      balance: '100.00',
      openConnectModal: vi.fn(),
      disconnect: vi.fn(),
    };
    render(<StickyFloatingNav landing />, { wrapper: WalletWrapper });
    const props = capturedProps.value as Record<string, unknown>;
    expect(props.variant).toBe('landing');
    expect(props.balance).toBeUndefined();
    expect(props.address).toBeUndefined();
    expect(props.onConnectClick).toBeUndefined();
    expect(props.onDisconnectClick).toBeUndefined();
  });

  it('SFN.6 — landing: PlatformStats NOT rendered', () => {
    walletOverrides = {
      isConnected: true,
      address: '0xabc',
      balance: '100.00',
      openConnectModal: vi.fn(),
      disconnect: vi.fn(),
    };
    render(<StickyFloatingNav landing />, { wrapper: WalletWrapper });
    expect(screen.queryByTestId('platform-stats-stub')).toBeNull();
  });
});
