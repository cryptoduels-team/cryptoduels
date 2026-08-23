/**
 * Web3Provider tests — composition root that selects which bridge populates
 * WalletContext based on `IS_INTEGRATION`. Covers:
 *   - IS_INTEGRATION=true  → renders WagmiProvider + IntegrationWalletBridge, NO TantoProvider
 *   - IS_INTEGRATION=false → renders WagmiProvider + TantoProvider + Web3WalletBridge
 *   - WagmiProvider receives config from getWagmiConfig() in both branches
 *   - TantoProvider receives theme (darkTheme), clientId (env var or ''), initialChainId (CHAIN_ID)
 *
 * IS_INTEGRATION is a top-level `const` in @/wallet/config/wagmi — mocked via a hoisted
 * mutable ref + getter so each test can flip the branch without re-importing.
 * tanto-widget and the bridges are mocked with identity components that mark
 * themselves in the DOM via data-testid for assertion.
 */

import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockIsIntegration, mockGetWagmiConfig, mockDarkTheme, fakeWagmiConfig, fakeTantoTheme } =
  vi.hoisted(() => ({
    mockIsIntegration: { value: false },
    mockGetWagmiConfig: vi.fn(),
    mockDarkTheme: vi.fn(),
    fakeWagmiConfig: { __wagmi: 'fake-config' },
    fakeTantoTheme: { __tanto: 'fake-theme' },
  }));

vi.mock('@/wallet/config/wagmi', () => ({
  get IS_INTEGRATION() {
    return mockIsIntegration.value;
  },
  getWagmiConfig: () => mockGetWagmiConfig(),
}));

vi.mock('@/contracts/addresses', () => ({
  CHAIN_ID: 2021,
}));

vi.mock('wagmi', () => ({
  WagmiProvider: ({ config, children }: { config: unknown; children: ReactNode }) => (
    <div data-testid="wagmi-provider" data-config={JSON.stringify(config)}>
      {children}
    </div>
  ),
}));

vi.mock('@sky-mavis/tanto-widget', () => ({
  TantoProvider: ({
    theme,
    config,
    children,
  }: {
    theme: unknown;
    config: { clientId: string; initialChainId: number };
    children: ReactNode;
  }) => (
    <div
      data-testid="tanto-provider"
      data-theme={JSON.stringify(theme)}
      data-client-id={config.clientId}
      data-initial-chain-id={config.initialChainId}
    >
      {children}
    </div>
  ),
  darkTheme: (opts: unknown) => mockDarkTheme(opts),
}));

vi.mock('@/wallet/providers/IntegrationWalletBridge', () => ({
  IntegrationWalletBridge: ({ children }: { children: ReactNode }) => (
    <div data-testid="integration-bridge">{children}</div>
  ),
}));

vi.mock('@/wallet/providers/Web3WalletBridge', () => ({
  Web3WalletBridge: ({ children }: { children: ReactNode }) => (
    <div data-testid="web3-bridge">{children}</div>
  ),
}));

beforeEach(() => {
  // Reset module cache so each test's dynamic import re-runs module
  // top-level expressions (darkTheme call, waypointClientId resolution).
  // Without this, WP.5's mockDarkTheme assertion would observe calls from
  // earlier tests rather than its own, making it order-coupled.
  vi.resetModules();
  mockIsIntegration.value = false;
  mockGetWagmiConfig.mockReset();
  mockGetWagmiConfig.mockReturnValue(fakeWagmiConfig);
  mockDarkTheme.mockReset();
  mockDarkTheme.mockReturnValue(fakeTantoTheme);
});

describe('Web3Provider', () => {
  it('WP.1 — IS_INTEGRATION=true renders WagmiProvider + IntegrationWalletBridge, no TantoProvider', async () => {
    mockIsIntegration.value = true;
    const { Web3Provider } = await import('./Web3Provider');

    render(
      <Web3Provider>
        <span data-testid="child">child</span>
      </Web3Provider>,
    );

    expect(screen.getByTestId('wagmi-provider')).toBeInTheDocument();
    expect(screen.getByTestId('integration-bridge')).toBeInTheDocument();
    expect(screen.queryByTestId('tanto-provider')).not.toBeInTheDocument();
    expect(screen.queryByTestId('web3-bridge')).not.toBeInTheDocument();
    expect(screen.getByTestId('child')).toBeInTheDocument();
  });

  it('WP.2 — IS_INTEGRATION=false renders WagmiProvider + TantoProvider + Web3WalletBridge', async () => {
    mockIsIntegration.value = false;
    const { Web3Provider } = await import('./Web3Provider');

    render(
      <Web3Provider>
        <span data-testid="child">child</span>
      </Web3Provider>,
    );

    expect(screen.getByTestId('wagmi-provider')).toBeInTheDocument();
    expect(screen.getByTestId('tanto-provider')).toBeInTheDocument();
    expect(screen.getByTestId('web3-bridge')).toBeInTheDocument();
    expect(screen.queryByTestId('integration-bridge')).not.toBeInTheDocument();
    expect(screen.getByTestId('child')).toBeInTheDocument();
  });

  it('WP.3 — WagmiProvider receives config from getWagmiConfig() (integration branch)', async () => {
    mockIsIntegration.value = true;
    const { Web3Provider } = await import('./Web3Provider');

    render(
      <Web3Provider>
        <span />
      </Web3Provider>,
    );

    expect(mockGetWagmiConfig).toHaveBeenCalled();
    const wagmi = screen.getByTestId('wagmi-provider');
    expect(wagmi.getAttribute('data-config')).toBe(JSON.stringify(fakeWagmiConfig));
  });

  it('WP.4 — WagmiProvider receives config from getWagmiConfig() (production branch)', async () => {
    mockIsIntegration.value = false;
    const { Web3Provider } = await import('./Web3Provider');

    render(
      <Web3Provider>
        <span />
      </Web3Provider>,
    );

    expect(mockGetWagmiConfig).toHaveBeenCalled();
    const wagmi = screen.getByTestId('wagmi-provider');
    expect(wagmi.getAttribute('data-config')).toBe(JSON.stringify(fakeWagmiConfig));
  });

  it('WP.5 — TantoProvider receives theme, clientId fallback, and CHAIN_ID', async () => {
    mockIsIntegration.value = false;
    const { Web3Provider } = await import('./Web3Provider');

    render(
      <Web3Provider>
        <span />
      </Web3Provider>,
    );

    // darkTheme() invoked at module load with the design-token oklch values.
    expect(mockDarkTheme).toHaveBeenCalledWith({
      buttonPrimaryBackground: 'oklch(0.71 0.097 111.7)',
      modalBorderRadius: '0.75rem',
    });

    const tanto = screen.getByTestId('tanto-provider');
    expect(tanto.getAttribute('data-theme')).toBe(JSON.stringify(fakeTantoTheme));
    // env var NEXT_PUBLIC_WAYPOINT_CLIENT_ID falls back to '' when unset
    // (vitest test env). Module sees the env value at top-level import time.
    expect(tanto.getAttribute('data-client-id')).toBe(
      process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID ?? '',
    );
    expect(tanto.getAttribute('data-initial-chain-id')).toBe('2021');
  });
});
