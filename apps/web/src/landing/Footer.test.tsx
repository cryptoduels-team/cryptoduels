/**
 * Footer tests — frame 16 redesign.
 *
 * Covers brand (CRYPTODUELS), three columns (Producto/Recursos/Legal),
 * social links (X, Discord), copyright line, and "Hecho en Ronin".
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// Stub the two interactive widgets — they have their own dedicated tests.
vi.mock('@/shared/ui/ThemeToggle', () => ({
  ThemeToggle: () => <button type="button" data-testid="theme-toggle-stub" aria-label="Tema" />,
}));
vi.mock('@/shared/ui/LanguageSwitcher', () => ({
  LanguageSwitcher: () => <div role="radiogroup" data-testid="language-switcher-stub" />,
}));

import { Footer } from '@/landing/Footer';

describe('Footer — brand block', () => {
  it('FT.1 — renders CRYPTODUELS brand and 2026 copyright', () => {
    render(<Footer />);
    expect(screen.getByText('CRYPTODUELS')).toBeInTheDocument();
    // The bottom row uses "© 2026 · Todos los derechos reservados".
    expect(screen.getByText('© 2026 · Todos los derechos reservados')).toBeInTheDocument();
  });

  it('FT.2 — renders ThemeToggle and LanguageSwitcher widgets', () => {
    render(<Footer />);
    expect(screen.getByTestId('theme-toggle-stub')).toBeInTheDocument();
    expect(screen.getByTestId('language-switcher-stub')).toBeInTheDocument();
  });

  it('FT.2b — renders brand tagline', () => {
    render(<Footer />);
    expect(screen.getByText('Duelos P2P con resultado verificable.')).toBeInTheDocument();
  });
});

describe('Footer — product columns', () => {
  it('FT.3 — renders Producto column with Arena, Juegos, Historial, Billetera', () => {
    render(<Footer />);
    expect(screen.getByRole('link', { name: 'Arena' })).toHaveAttribute('href', '/lobby');
    expect(screen.getByRole('link', { name: 'Juegos' })).toHaveAttribute('href', '#juegos');
    expect(screen.getByRole('link', { name: 'Historial' })).toHaveAttribute('href', '/history');
    expect(screen.getByRole('link', { name: 'Billetera' })).toHaveAttribute('href', '/wallet');
  });

  it('FT.3c — renders Recursos column with Transparencia, Contrato, Estado del sistema, Documentación', () => {
    render(<Footer />);
    expect(screen.getByRole('link', { name: 'Transparencia' })).toHaveAttribute(
      'href',
      '#transparency',
    );
    expect(screen.getByRole('link', { name: 'Contrato' })).toHaveAttribute(
      'href',
      'https://github.com/cryptoduels/contracts',
    );
    // No status page exists yet; the health endpoint IS the real status.
    expect(screen.getByRole('link', { name: 'Estado del sistema' })).toHaveAttribute(
      'href',
      '/api/healthcheck',
    );
    expect(screen.getByRole('link', { name: 'Documentación' })).toHaveAttribute(
      'href',
      'https://docs.cryptoduels.com',
    );
  });

  it('FT.3d — renders Legal column with Términos, Privacidad, Cookies, Accesibilidad', () => {
    render(<Footer />);
    expect(screen.getByRole('link', { name: 'Términos' })).toHaveAttribute('href', '/terms');
    expect(screen.getByRole('link', { name: 'Privacidad' })).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('link', { name: 'Cookies' })).toHaveAttribute(
      'href',
      '/privacy#cookies',
    );
    expect(screen.getByRole('link', { name: 'Accesibilidad' })).toHaveAttribute(
      'href',
      '/accesibilidad',
    );
  });

  it('FT.3e — has labelled nav for footer columns', () => {
    render(<Footer />);
    expect(
      screen.getByRole('navigation', { name: 'Navegación del pie de página' }),
    ).toBeInTheDocument();
  });
});

describe('Footer — social links', () => {
  it('FT.4 — renders X link', () => {
    render(<Footer />);
    const xLink = screen.getByRole('link', { name: 'X' });
    expect(xLink).toHaveAttribute('href', 'https://x.com/cryptoduels');
    expect(xLink).toHaveAttribute('target', '_blank');
    expect(xLink).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('FT.5 — renders Discord link (bottom row)', () => {
    render(<Footer />);
    const discordLink = screen.getByRole('link', { name: 'Discord' });
    expect(discordLink).toHaveAttribute('href', 'https://discord.com/invite/cryptoduels');
    expect(discordLink).toHaveAttribute('target', '_blank');
    expect(discordLink).toHaveAttribute('rel', 'noopener noreferrer');
  });
});

describe('Footer — no duplicates', () => {
  it('FT.7 — X and Discord appear only once each (bottom row)', () => {
    render(<Footer />);
    expect(screen.getAllByRole('link', { name: 'X' })).toHaveLength(1);
    expect(screen.getAllByRole('link', { name: 'Discord' })).toHaveLength(1);
  });
});

describe('Footer — bottom row', () => {
  it('FT.6 — renders copyright, Hecho en Ronin, language tag, Discord, X', () => {
    render(<Footer />);
    expect(screen.getByText('© 2026 · Todos los derechos reservados')).toBeInTheDocument();
    expect(screen.getByText('Hecho en Ronin')).toBeInTheDocument();
    // The bottom row has: copyright · Hecho en Ronin · ES · Discord · X
  });
});
