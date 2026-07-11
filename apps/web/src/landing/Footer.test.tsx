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

// eslint-disable-next-line import/order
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
  it('FT.3 — renders internal links to /lobby and /docs', () => {
    render(<Footer />);
    expect(screen.getByRole('link', { name: 'Juegos' })).toHaveAttribute('href', '/lobby');
    expect(screen.getByRole('link', { name: 'Documentación' })).toHaveAttribute('href', '/docs');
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

  it('FT.5 — exposes nav with aria-label "Pie de página"', () => {
    render(<Footer />);
    expect(screen.getByRole('navigation', { name: 'Pie de página' })).toBeInTheDocument();
  });

  it('FT.6 — renders legal links to /privacy and /terms', () => {
    render(<Footer />);
    expect(screen.getByRole('link', { name: 'Privacidad' })).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('link', { name: 'Términos' })).toHaveAttribute('href', '/terms');
  });
});
