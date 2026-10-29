/**
 * Footer tests — landing footer with brand, theme/language toggles, and link nav.
 * Covers brand block, internal links (Juegos, Documentación), external links
 * (GitHub, Twitter), and presence of ThemeToggle + LanguageSwitcher renders.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// Stub the two interactive widgets — they have their own dedicated tests and
// pull window.matchMedia + storage / radix internals that aren't relevant here.
vi.mock('@/shared/ui/ThemeToggle', () => ({
  ThemeToggle: () => <button type="button" data-testid="theme-toggle-stub" aria-label="Tema" />,
}));
vi.mock('@/shared/ui/LanguageSwitcher', () => ({
  LanguageSwitcher: () => <div role="radiogroup" data-testid="language-switcher-stub" />,
}));

import { Footer } from '@/landing/Footer';

describe('Footer — brand block', () => {
  it('FT.1 — renders brand name and copyright year 2026', () => {
    render(<Footer />);
    expect(screen.getByText('CryptoDuels')).toBeInTheDocument();
    expect(screen.getByText('© 2026 CryptoDuels')).toBeInTheDocument();
  });

  it('FT.2 — renders ThemeToggle and LanguageSwitcher widgets', () => {
    render(<Footer />);
    expect(screen.getByTestId('theme-toggle-stub')).toBeInTheDocument();
    expect(screen.getByTestId('language-switcher-stub')).toBeInTheDocument();
  });
});

describe('Footer — nav links', () => {
  it('FT.3 — renders internal link to /lobby; no dead /docs link (route does not exist)', () => {
    render(<Footer />);
    expect(screen.getByRole('link', { name: 'Juegos' })).toHaveAttribute('href', '/lobby');
    // Regression: the footer used to link /docs, a route that has never existed
    // — every landing visit prefetched it and logged a 404 in production.
    expect(screen.queryByRole('link', { name: 'Documentación' })).not.toBeInTheDocument();
  });

  it('FT.3b — renders footer product column with Historial link', () => {
    render(<Footer />);
    expect(screen.getByRole('link', { name: 'Historial' })).toHaveAttribute('href', '/history');
  });

  it('FT.3c — renders footer resources column with Transparencia link', () => {
    render(<Footer />);
    expect(screen.getByRole('link', { name: 'Transparencia' })).toHaveAttribute(
      'href',
      '/transparency',
    );
  });

  it('FT.3d — renders footer legal column with Estado del sistema, Cookies, Accesibilidad', () => {
    render(<Footer />);
    expect(screen.getByRole('link', { name: 'Estado del sistema' })).toHaveAttribute(
      'href',
      '/status',
    );
    expect(screen.getByRole('link', { name: 'Cookies' })).toHaveAttribute(
      'href',
      '/privacy#cookies',
    );
    expect(screen.getByRole('link', { name: 'Accesibilidad' })).toHaveAttribute(
      'href',
      '/accessibility',
    );
  });

  it('FT.3e — renders footer bottom row with copyright, Discord, Privacidad, Términos', () => {
    render(<Footer />);
    expect(
      screen.getByText('© 2026 CryptoDuels · Todos los derechos reservados'),
    ).toBeInTheDocument();
    expect(screen.getByText('Hecho en Ronin')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Discord' })).toHaveAttribute(
      'href',
      'https://discord.com/invite/cryptoduels',
    );
    expect(screen.getByRole('link', { name: 'Discord' })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
    expect(screen.getByRole('link', { name: 'Discord' })).toHaveAttribute('target', '_blank');
  });

  it('FT.4 — renders external links to GitHub and Twitter with rel="noopener noreferrer"', () => {
    render(<Footer />);
    const github = screen.getByRole('link', { name: 'GitHub' });
    expect(github).toHaveAttribute('href', 'https://github.com/cryptoduels');
    expect(github).toHaveAttribute('rel', 'noopener noreferrer');
    expect(github).toHaveAttribute('target', '_blank');

    const twitter = screen.getByRole('link', { name: 'Twitter / X' });
    expect(twitter).toHaveAttribute('href', 'https://x.com/cryptoduels');
    expect(twitter).toHaveAttribute('rel', 'noopener noreferrer');
    expect(twitter).toHaveAttribute('target', '_blank');
  });

  it('FT.5 — exposes nav for footer columns', () => {
    render(<Footer />);
    expect(
      screen.getByRole('navigation', { name: 'Navegación del pie de página' }),
    ).toBeInTheDocument();
  });

  it('FT.6 — renders legal links to /privacy and /terms', () => {
    render(<Footer />);
    expect(screen.getByRole('link', { name: 'Privacidad' })).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('link', { name: 'Términos' })).toHaveAttribute('href', '/terms');
  });
});
