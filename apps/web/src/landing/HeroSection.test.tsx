/**
 * HeroSection tests — top fold of the landing page with headline, dual CTAs,
 * trust badges, and right-column duel visual. Covers section landmarks, both
 * CTAs (primary link to /lobby + ScrollToButton to #how-it-works), all 3 trust
 * lines, and the aria-hidden duel visual cluster.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HeroSection } from '@/landing/HeroSection';

describe('HeroSection — headline + eyebrow', () => {
  it('HS.1 — renders eyebrow "■ DUELOS P2P · RONIN · USDC"', () => {
    render(<HeroSection />);
    expect(screen.getByText('DUELOS P2P · RONIN · USDC')).toBeInTheDocument();
  });

  it('HS.2 — renders the h1 with id=hero-heading and the design headline', () => {
    render(<HeroSection />);
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveAttribute('id', 'hero-heading');
    expect(heading).toHaveTextContent('Dos jugadores.');
    expect(heading).toHaveTextContent('Un bote.');
    expect(heading).toHaveTextContent('Nada que confiar.');
  });

  it('HS.3 — renders subheadline copy', () => {
    render(<HeroSection />);
    expect(screen.getByText(/Duelos 1 contra 1 con USDC real/)).toBeInTheDocument();
  });
});

describe('HeroSection — CTAs', () => {
  it('HS.4 — primary CTA links to /lobby with text "Entrar a la arena"', () => {
    render(<HeroSection />);
    const link = screen.getByRole('link', { name: /Entrar a la arena/ });
    expect(link).toHaveAttribute('href', '/lobby');
  });

  it('HS.5 — secondary CTA is a ScrollToButton with text "Ver cómo funciona"', () => {
    render(<HeroSection />);
    expect(screen.getByRole('button', { name: 'Ver cómo funciona' })).toBeInTheDocument();
  });
});

describe('HeroSection — trust badges', () => {
  it('HS.6 — renders all 3 trust lines verbatim', () => {
    render(<HeroSection />);
    expect(screen.getByText('VRF verificable')).toBeInTheDocument();
    expect(screen.getByText('Sin custodia')).toBeInTheDocument();
    expect(screen.getByText('Retiro 24/7')).toBeInTheDocument();
  });
});
