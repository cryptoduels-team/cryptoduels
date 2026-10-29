/**
 * FloatingNav tests — top floating nav with logo + nav links + variant-driven
 * product controls (balance chip ⊙, Depositar, avatar/disconnect), landing
 * controls (Iniciar sesión, Entrar a la arena), or public connect CTA.
 *
 * Covers:
 *   - Nav role + aria-label
 *   - Orange-square logo with CRYPTODUELS uppercase
 *   - Product variant: Arena/Juegos/Historial/Billetera links
 *   - Landing variant: Juegos/Cómo funciona/Transparencia/FAQ links
 *   - Active link aria-current per pathname
 *   - variant=authenticated: balance chip + Depositar + avatar + disconnect
 *   - variant=public: "Conectar billetera" button
 *   - variant=landing: "Iniciar sesión" + "Entrar a la arena"
 *   - No wallet provider → "Jugar ahora" link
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

vi.mock('@/shared/lib/smooth-scroll', () => ({
  smoothScrollToTop: mockSmoothScrollToTop,
}));

import { FloatingNav } from '@/shared/ui/FloatingNav';

beforeEach(() => {
  mockPathname.value = '/lobby';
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

  it('FN.2 — logo: orange square + CRYPTODUELS uppercase link', () => {
    render(<FloatingNav />);
    const logo = screen.getByRole('link', { name: /CRYPTODUELS/i });
    expect(logo).toHaveAttribute('href', '/');
    // Orange square visible inside the link.
    expect(logo.querySelector('.bg-accent')).toBeInTheDocument();
  });

  it('FN.3 — product links: Arena / Juegos / Historial / Billetera', () => {
    render(<FloatingNav />);
    expect(screen.getByRole('link', { name: 'Arena' })).toHaveAttribute('href', '/lobby');
    expect(screen.getByRole('link', { name: 'Juegos' })).toHaveAttribute('href', '/games');
    expect(screen.getByRole('link', { name: 'Historial' })).toHaveAttribute('href', '/history');
    expect(screen.getByRole('link', { name: 'Billetera' })).toHaveAttribute('href', '/wallet');
  });

  it('FN.4 — landing links: Juegos / Cómo funciona / Transparencia / FAQ', () => {
    render(<FloatingNav variant="landing" />);
    expect(screen.getByRole('link', { name: 'Juegos' })).toHaveAttribute('href', '#juegos');
    expect(screen.getByRole('link', { name: 'Cómo funciona' })).toHaveAttribute(
      'href',
      '#how-it-works',
    );
    expect(screen.getByRole('link', { name: 'Transparencia' })).toHaveAttribute('href', '#facts');
    expect(screen.getByRole('link', { name: 'FAQ' })).toHaveAttribute('href', '#faq');
  });
});

describe('FloatingNav — active link aria-current per pathname', () => {
  it('FN.5 — product pathname="/lobby": Arena has aria-current="page"', () => {
    mockPathname.value = '/lobby';
    render(<FloatingNav />);
    expect(screen.getByRole('link', { name: 'Arena' })).toHaveAttribute('aria-current', 'page');
  });

  it('FN.6 — product pathname="/games/123": Juegos matches nested', () => {
    mockPathname.value = '/games/123';
    render(<FloatingNav />);
    expect(screen.getByRole('link', { name: 'Juegos' })).toHaveAttribute('aria-current', 'page');
  });

  it('FN.7 — product pathname="/": no nav link active', () => {
    mockPathname.value = '/';
    render(<FloatingNav />);
    for (const link of [
      screen.getByRole('link', { name: 'Arena' }),
      screen.getByRole('link', { name: 'Juegos' }),
      screen.getByRole('link', { name: 'Historial' }),
      screen.getByRole('link', { name: 'Billetera' }),
    ]) {
      expect(link).not.toHaveAttribute('aria-current');
    }
  });

  it('FN.8 — landing links are section anchors: no aria-current even on "/"', () => {
    mockPathname.value = '/';
    render(<FloatingNav variant="landing" />);
    // Anchors are never a current page; the design paints them in ink, so the
    // accent "active" treatment stays exclusive to product routes.
    expect(screen.getByRole('link', { name: 'Juegos' })).not.toHaveAttribute('aria-current');
  });
});

describe('FloatingNav — authenticated variant', () => {
  it('FN.9 — authenticated: balance chip (⊙), Depositar, avatar + disconnect', () => {
    const onDisconnect = vi.fn();
    render(
      <FloatingNav
        variant="authenticated"
        balance="38,50"
        address="0xabc1234567890abcdef1234567890abcdef12345"
        onDisconnectClick={onDisconnect}
      />,
    );
    // Balance chip shows the amount and USDC.
    expect(screen.getByText('38,50')).toBeInTheDocument();
    expect(screen.getByText('USDC')).toBeInTheDocument();
    // Depositar button.
    expect(screen.getByRole('link', { name: 'Depositar' })).toHaveAttribute(
      'href',
      '/wallet/deposit',
    );
    // Truncated address (0xabc1...2345).
    const addressEl = screen.getByText(/0xabc1\.\.\.2345/);
    expect(addressEl).toBeInTheDocument();
    // Disconnect button.
    const disconnectBtn = screen.getByRole('button', { name: 'Desconectar billetera' });
    expect(disconnectBtn).toBeInTheDocument();
    fireEvent.click(disconnectBtn);
    expect(onDisconnect).toHaveBeenCalledTimes(1);
  });

  it('FN.10 — authenticated without onDisconnectClick: no disconnect button', () => {
    render(<FloatingNav variant="authenticated" balance="10,00" address="0xdef456" />);
    expect(screen.queryByRole('button', { name: 'Desconectar billetera' })).not.toBeInTheDocument();
  });
});

describe('FloatingNav — public variant', () => {
  it('FN.11 — public: "Conectar billetera" button', () => {
    const onConnect = vi.fn();
    render(<FloatingNav onConnectClick={onConnect} />);
    const btn = screen.getByRole('button', { name: 'Conectar billetera' });
    expect(btn).toBeInTheDocument();
    fireEvent.click(btn);
    expect(onConnect).toHaveBeenCalledTimes(1);
  });

  it('FN.12 — public without onConnectClick: "Jugar ahora" link', () => {
    render(<FloatingNav />);
    const link = screen.getByRole('link', { name: 'Jugar ahora' });
    expect(link).toHaveAttribute('href', '/lobby');
  });
});

describe('FloatingNav — landing variant', () => {
  it('FN.13 — landing: "Iniciar sesión" button + "Entrar a la arena" link', () => {
    const onConnect = vi.fn();
    render(<FloatingNav variant="landing" onConnectClick={onConnect} />);
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeInTheDocument();
    const cta = screen.getByRole('link', { name: 'Entrar a la arena' });
    expect(cta).toHaveAttribute('href', '/lobby');
  });

  it('FN.14 — landing without onConnectClick: "Iniciar sesión" without handler', () => {
    render(<FloatingNav variant="landing" />);
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeInTheDocument();
    // No connect button should exist.
    expect(screen.queryByRole('button', { name: 'Conectar billetera' })).toBeNull();
  });

  it('FN.15 — landing: no balance chip, no deposit button', () => {
    render(<FloatingNav variant="landing" />);
    expect(screen.queryByText('USDC')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Depositar' })).toBeNull();
  });
});

describe('FloatingNav — logo click behavior', () => {
  it('FN.16 — product on "/": logo click scrolls to top', () => {
    mockPathname.value = '/';
    render(<FloatingNav />);
    const logo = screen.getByRole('link', { name: /CRYPTODUELS/i });
    const evt = new MouseEvent('click', { bubbles: true, cancelable: true });
    logo.dispatchEvent(evt);
    expect(mockSmoothScrollToTop).toHaveBeenCalledTimes(1);
    expect(evt.defaultPrevented).toBe(true);
  });
});
