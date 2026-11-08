/**
 * FloatingNav tests — top floating nav with logo + nav links + variant-driven
 * authenticated controls (balance pill, address pill, disconnect) or public
 * connect CTA. Covers:
 *   - Nav role + aria-label
 *   - 3 nav links (Lobby / Billetera / Historial) with aria-current per path
 *   - Logo click on "/" calls smoothScrollToTop + preventDefault
 *   - Logo click off "/" navigates normally
 *   - variant=public: "Conectar billetera" button + onConnectClick
 *   - variant=authenticated: balance + truncated address + disconnect button
 *   - active link styling per pathname
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPathname, mockSmoothScrollToTop } = vi.hoisted(() => ({
  mockPathname: { value: '/' as string },
  mockSmoothScrollToTop: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname.value,
}));

vi.mock('@/shared/motion/smooth-scroll', () => ({
  smoothScrollToTop: mockSmoothScrollToTop,
}));

import { FloatingNav } from '@/shared/ui/FloatingNav';

beforeEach(() => {
  mockPathname.value = '/';
  mockSmoothScrollToTop.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('FloatingNav — render contract', () => {
  it('FN.1 — nav role + aria-label "Navegación principal"', () => {
    render(<FloatingNav />);
    expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeInTheDocument();
  });

  it('FN.2 — CryptoDuels logo link points to "/"', () => {
    render(<FloatingNav />);
    expect(screen.getByRole('link', { name: 'CryptoDuels' })).toHaveAttribute('href', '/');
  });

  it('FN.3 — 3 nav links: Lobby, Billetera, Historial', () => {
    render(<FloatingNav />);
    expect(screen.getByRole('link', { name: 'Lobby' })).toHaveAttribute('href', '/lobby');
    expect(screen.getByRole('link', { name: 'Billetera' })).toHaveAttribute('href', '/wallet');
    expect(screen.getByRole('link', { name: 'Historial' })).toHaveAttribute('href', '/history');
  });
});

describe('FloatingNav — active link aria-current per pathname', () => {
  it('FN.4 — pathname="/lobby": Lobby has aria-current="page"', () => {
    mockPathname.value = '/lobby';
    render(<FloatingNav />);
    expect(screen.getByRole('link', { name: 'Lobby' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Billetera' })).not.toHaveAttribute('aria-current');
  });

  it('FN.5 — pathname="/wallet/deposit": Billetera nested-path matches', () => {
    mockPathname.value = '/wallet/deposit';
    render(<FloatingNav />);
    expect(screen.getByRole('link', { name: 'Billetera' })).toHaveAttribute('aria-current', 'page');
  });

  it('FN.6 — pathname="/": no nav link is active', () => {
    mockPathname.value = '/';
    render(<FloatingNav />);
    expect(screen.getByRole('link', { name: 'Lobby' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Billetera' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Historial' })).not.toHaveAttribute('aria-current');
  });
});

describe('FloatingNav — logo click behavior', () => {
  it('FN.7 — pathname="/": logo click calls smoothScrollToTop + preventDefault', () => {
    mockPathname.value = '/';
    render(<FloatingNav />);
    const logo = screen.getByRole('link', { name: 'CryptoDuels' });
    const evt = new MouseEvent('click', { bubbles: true, cancelable: true });
    logo.dispatchEvent(evt);
    expect(mockSmoothScrollToTop).toHaveBeenCalledTimes(1);
    expect(evt.defaultPrevented).toBe(true);
  });

  it('FN.8 — pathname="/lobby": logo click does NOT call smoothScrollToTop', () => {
    mockPathname.value = '/lobby';
    render(<FloatingNav />);
    fireEvent.click(screen.getByRole('link', { name: 'CryptoDuels' }));
    expect(mockSmoothScrollToTop).not.toHaveBeenCalled();
  });
});

describe('FloatingNav — public variant', () => {
  it('FN.9 — variant=public (default): renders "Conectar billetera" button', () => {
    const onConnect = vi.fn();
    render(<FloatingNav onConnectClick={onConnect} />);
    const btn = screen.getByRole('button', { name: 'Conectar billetera' });
    expect(btn).toBeInTheDocument();
    fireEvent.click(btn);
    expect(onConnect).toHaveBeenCalledTimes(1);
  });

  it('FN.10 — public variant: no balance, no address pill', () => {
    render(<FloatingNav variant="public" />);
    expect(screen.queryByText('USDC')).not.toBeInTheDocument();
  });
});

describe('FloatingNav — authenticated variant', () => {
  it('FN.11 — authenticated + balance + address: balance, address pill, disconnect button', () => {
    const onDisconnect = vi.fn();
    render(
      <FloatingNav
        variant="authenticated"
        balance="100.00"
        address="0xabc1234567890abcdef1234567890abcdef12345"
        onDisconnectClick={onDisconnect}
      />,
    );
    expect(screen.getByText('100.00')).toBeInTheDocument();
    expect(screen.getByText('USDC')).toBeInTheDocument();
    // Truncated address visible inside the status pill.
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-label', expect.stringContaining('Billetera conectada'));
    fireEvent.click(screen.getByRole('button', { name: 'Desconectar billetera' }));
    expect(onDisconnect).toHaveBeenCalledTimes(1);
  });

  it('FN.12 — authenticated WITHOUT onDisconnectClick: no disconnect button', () => {
    render(
      <FloatingNav
        variant="authenticated"
        balance="100.00"
        address="0xabc1234567890abcdef1234567890abcdef12345"
      />,
    );
    expect(screen.queryByRole('button', { name: 'Desconectar billetera' })).not.toBeInTheDocument();
  });

  it('FN.13 — authenticated MISSING balance: falls through to public branch (Conectar)', () => {
    render(<FloatingNav variant="authenticated" address="0xabc" onConnectClick={() => {}} />);
    // When balance is undefined the conditional falls to the public branch.
    expect(screen.getByRole('button', { name: 'Conectar billetera' })).toBeInTheDocument();
  });
});

describe('FloatingNav — public variant without onConnectClick (no wallet provider)', () => {
  // Regression 2026-10-01: on the landing there is no WalletShell (SEO route
  // groups), so a click handler for the connect modal does not exist. The CTA
  // must become a navigation link instead of a dead button.
  it('FN.14 — no onConnectClick: renders "Jugar ahora" link to /lobby, no connect button', () => {
    render(<FloatingNav variant="public" />);
    expect(screen.queryByRole('button', { name: 'Conectar billetera' })).toBeNull();
    const cta = screen.getByRole('link', { name: 'Jugar ahora' });
    expect(cta).toHaveAttribute('href', '/lobby');
  });

  it('FN.15 — with onConnectClick: keeps the connect button, no CTA link', () => {
    render(<FloatingNav variant="public" onConnectClick={() => {}} />);
    expect(screen.getByRole('button', { name: 'Conectar billetera' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Jugar ahora' })).toBeNull();
  });
});
